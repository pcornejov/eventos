import { Hono } from 'hono';
import { and, asc, eq, sql } from 'drizzle-orm';
import type { AppEnv } from '../types';
import type { DB } from '../db/client';
import { guestGroups, guests, seatingRules, tables } from '../db/schema';
import { body, conflict, notFound } from '../lib/http';
import { uid } from '../lib/ids';
import { requireEntitlement } from '../middleware/entitlement';
import { assignSchema, seatingRuleSchema, tableSchema } from '../../shared/schemas';
import { seatingWarnings } from '../../shared/seating';

export const tableRoutes = new Hono<AppEnv>();

// Todo el módulo de mesas está bloqueado en planes sin `feature_tables`.
tableRoutes.use('*', requireEntitlement('feature_tables'));

async function getTable(db: DB, eventId: string, id: string) {
  const t = await db.select().from(tables).where(and(eq(tables.id, id), eq(tables.eventId, eventId))).get();
  if (!t) throw notFound('Mesa');
  return t;
}
async function seatedCount(db: DB, tableId: string) {
  const r = await db.select({ n: sql<number>`COUNT(*)` }).from(guests).where(eq(guests.tableId, tableId)).get();
  return Number(r?.n ?? 0);
}

tableRoutes.get('/', async (c) => {
  const db = c.get('db');
  const event = c.get('event');
  const ts = await db.select().from(tables).where(eq(tables.eventId, event.id)).orderBy(asc(tables.name)).all();
  const gs = await db
    .select({ id: guests.id, fullName: guests.fullName, tableId: guests.tableId, seatNo: guests.seatNo, rsvpStatus: guests.rsvpStatus, isChild: guests.isChild, diet: guests.diet, groupName: guestGroups.name, groupId: guests.groupId })
    .from(guests)
    .leftJoin(guestGroups, eq(guestGroups.id, guests.groupId))
    .where(and(eq(guests.eventId, event.id), eq(guests.rsvpStatus, 'yes')))
    .orderBy(guestGroups.name, guests.fullName)
    .all();
  const rules = await db.select().from(seatingRules).where(eq(seatingRules.eventId, event.id)).all();
  return c.json({ tables: ts, guests: gs, rules, warnings: seatingWarnings(gs, ts, rules) });
});

tableRoutes.post('/', async (c) => {
  const db = c.get('db');
  const input = await body(c, tableSchema);
  const id = uid();
  await db.insert(tables).values({ id, eventId: c.get('event').id, ...input });
  return c.json({ table: await getTable(db, c.get('event').id, id) }, 201);
});

tableRoutes.patch('/:tableId', async (c) => {
  const db = c.get('db');
  const t = await getTable(db, c.get('event').id, c.req.param('tableId'));
  const input = await body(c, tableSchema.partial());
  if (input.capacity !== undefined && input.capacity < t.capacity) {
    const n = await seatedCount(db, t.id);
    if (n > input.capacity) throw conflict('TABLE_OVER_CAPACITY', `${t.name} ya tiene ${n} invitados`, { seated: n, capacity: input.capacity });
  }
  await db.update(tables).set(input).where(eq(tables.id, t.id));
  return c.json({ table: await getTable(db, t.eventId, t.id) });
});

tableRoutes.delete('/:tableId', async (c) => {
  const db = c.get('db');
  const t = await getTable(db, c.get('event').id, c.req.param('tableId'));
  await db.update(guests).set({ tableId: null, seatNo: null }).where(eq(guests.tableId, t.id));
  await db.delete(tables).where(eq(tables.id, t.id));
  return c.json({ ok: true });
});

/**
 * Asigna (o quita) la mesa de un invitado. Como `guests.table_id` es único por
 * invitado, asignarlo a otra mesa lo mueve: nunca puede quedar en dos mesas.
 */
tableRoutes.put('/assign', async (c) => {
  const db = c.get('db');
  const event = c.get('event');
  const input = await body(c, assignSchema);
  const g = await db.select().from(guests).where(and(eq(guests.id, input.guestId), eq(guests.eventId, event.id))).get();
  if (!g) throw notFound('Invitado');
  if (input.tableId) {
    if (g.rsvpStatus !== 'yes') throw conflict('NOT_CONFIRMED', 'Solo puedes sentar a invitados confirmados');
    const t = await getTable(db, event.id, input.tableId);
    if (g.tableId !== t.id) {
      // Escritura condicional atómica: solo asigna si queda espacio (evita carreras).
      const res = await db.run(sql`UPDATE guests SET table_id = ${t.id}, seat_no = NULL WHERE id = ${g.id} AND (SELECT COUNT(*) FROM guests gx WHERE gx.table_id = ${t.id}) < ${t.capacity}`);
      if (!res.meta.changes) {
        throw conflict('TABLE_FULL', `${t.name} está completa (${t.capacity} personas)`, { capacity: t.capacity, seated: await seatedCount(db, t.id) });
      }
    }
  } else {
    await db.update(guests).set({ tableId: null, seatNo: null }).where(eq(guests.id, g.id));
  }
  return c.json({ guest: await db.select().from(guests).where(eq(guests.id, g.id)).get() });
});

tableRoutes.post('/rules', async (c) => {
  const db = c.get('db');
  const event = c.get('event');
  const input = await body(c, seatingRuleSchema);
  for (const gid of [input.guestAId, input.guestBId]) {
    const g = await db.select({ id: guests.id }).from(guests).where(and(eq(guests.id, gid), eq(guests.eventId, event.id))).get();
    if (!g) throw notFound('Invitado');
  }
  const id = uid();
  await db.insert(seatingRules).values({ id, eventId: event.id, ...input });
  return c.json({ rule: { id, ...input } }, 201);
});

tableRoutes.delete('/rules/:ruleId', async (c) => {
  await c.get('db').delete(seatingRules).where(and(eq(seatingRules.id, c.req.param('ruleId')), eq(seatingRules.eventId, c.get('event').id)));
  return c.json({ ok: true });
});
