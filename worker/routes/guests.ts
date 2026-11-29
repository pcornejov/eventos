import { Hono } from 'hono';
import { and, eq, inArray, sql } from 'drizzle-orm';
import type { AppEnv } from '../types';
import { guestGroups, guests, rsvpAnswers, rsvpQuestions, tables } from '../db/schema';
import { badRequest, body, notFound } from '../lib/http';
import { token, uid } from '../lib/ids';
import { requireEntitlement } from '../middleware/entitlement';
import { assertWithinLimit, countGuestSeats, getEntitlements } from '../services/plans';
import {
  groupCreateSchema,
  groupUpdateSchema,
  guestBulkSchema,
  guestCreateSchema,
  guestUpdateSchema,
  rsvpQuestionSchema,
  RSVP_LABELS,
  SIDE_LABELS,
} from '../../shared/schemas';
import { GUEST_CSV_HEADERS, parseGuestCsv, toCsv } from '../../shared/csv';
import { z } from 'zod';

export const guestRoutes = new Hono<AppEnv>();

async function groupMemberCount(db: AppEnv['Variables']['db'], groupId: string) {
  const r = await db.select({ n: sql<number>`COUNT(*)` }).from(guests).where(eq(guests.groupId, groupId)).get();
  return Number(r?.n ?? 0);
}

async function getGroup(db: AppEnv['Variables']['db'], eventId: string, groupId: string) {
  const g = await db.select().from(guestGroups).where(and(eq(guestGroups.id, groupId), eq(guestGroups.eventId, eventId))).get();
  if (!g) throw notFound('Grupo');
  return g;
}

interface SeatState { groups: Map<string, { maxSeats: number; members: number }>; ungrouped: number }

/** Foto en memoria de los cupos del evento, para simular cambios antes de escribir. */
async function seatState(db: AppEnv['Variables']['db'], eventId: string): Promise<SeatState> {
  const gs = await db
    .select({ id: guestGroups.id, maxSeats: guestGroups.maxSeats, members: sql<number>`(SELECT COUNT(*) FROM guests gx WHERE gx.group_id = guest_groups.id)` })
    .from(guestGroups)
    .where(eq(guestGroups.eventId, eventId))
    .all();
  const u = await db.select({ n: sql<number>`COUNT(*)` }).from(guests).where(and(eq(guests.eventId, eventId), sql`${guests.groupId} IS NULL`)).get();
  return { groups: new Map(gs.map((g) => [g.id, { maxSeats: g.maxSeats, members: Number(g.members) }])), ungrouped: Number(u?.n ?? 0) };
}
const seatTotal = (s: SeatState) => s.ungrouped + [...s.groups.values()].reduce((a, g) => a + Math.max(g.maxSeats, g.members), 0);
function moveInState(s: SeatState, from: string | null, to: string | null) {
  if (from === to) return;
  if (from) { const g = s.groups.get(from); if (g) g.members--; } else s.ungrouped--;
  if (to) { const g = s.groups.get(to); if (g) g.members++; } else s.ungrouped++;
}

/** Cuántos asientos nuevos consume agregar un invitado (0 si ocupa un cupo ya reservado en su grupo). */
async function seatsNeededForNewGuest(db: AppEnv['Variables']['db'], eventId: string, groupId: string | null | undefined) {
  if (!groupId) return 1;
  const g = await getGroup(db, eventId, groupId);
  const members = await groupMemberCount(db, groupId);
  return members < g.maxSeats ? 0 : 1;
}

// ---------- Grupos ----------
guestRoutes.get('/groups', async (c) => {
  const db = c.get('db');
  const event = c.get('event');
  const rows = await db
    .select({
      id: guestGroups.id,
      name: guestGroups.name,
      side: guestGroups.side,
      token: guestGroups.token,
      maxSeats: guestGroups.maxSeats,
      notes: guestGroups.notes,
      remindedAt: guestGroups.remindedAt,
      members: sql<number>`(SELECT COUNT(*) FROM guests gx WHERE gx.group_id = guest_groups.id)`,
      confirmed: sql<number>`(SELECT COUNT(*) FROM guests gx WHERE gx.group_id = guest_groups.id AND gx.rsvp_status = 'yes')`,
      pending: sql<number>`(SELECT COUNT(*) FROM guests gx WHERE gx.group_id = guest_groups.id AND gx.rsvp_status = 'pending')`,
    })
    .from(guestGroups)
    .where(eq(guestGroups.eventId, event.id))
    .orderBy(guestGroups.name)
    .all();
  return c.json({ groups: rows });
});

guestRoutes.post('/groups', requireEntitlement(), async (c) => {
  const db = c.get('db');
  const event = c.get('event');
  const input = await body(c, groupCreateSchema);
  assertWithinLimit(c.get('ent'), 'max_guests', await countGuestSeats(db, event.id), input.maxSeats);
  const id = uid();
  await db.insert(guestGroups).values({ id, eventId: event.id, name: input.name, side: input.side, maxSeats: input.maxSeats, notes: input.notes ?? null, token: token(12) });
  return c.json({ group: await getGroup(db, event.id, id) }, 201);
});

guestRoutes.patch('/groups/:groupId', requireEntitlement(), async (c) => {
  const db = c.get('db');
  const event = c.get('event');
  const g = await getGroup(db, event.id, c.req.param('groupId'));
  const input = await body(c, groupUpdateSchema);
  if (input.maxSeats !== undefined && input.maxSeats > g.maxSeats) {
    const members = await groupMemberCount(db, g.id);
    const extra = Math.max(input.maxSeats, members) - Math.max(g.maxSeats, members);
    if (extra > 0) assertWithinLimit(c.get('ent'), 'max_guests', await countGuestSeats(db, event.id), extra);
  }
  await db.update(guestGroups).set(input).where(eq(guestGroups.id, g.id));
  return c.json({ group: await getGroup(db, event.id, g.id) });
});

guestRoutes.post('/groups/:groupId/regenerate-token', async (c) => {
  const db = c.get('db');
  const g = await getGroup(db, c.get('event').id, c.req.param('groupId'));
  await db.update(guestGroups).set({ token: token(12) }).where(eq(guestGroups.id, g.id));
  return c.json({ group: await getGroup(db, g.eventId, g.id) });
});

guestRoutes.delete('/groups/:groupId', async (c) => {
  const db = c.get('db');
  const g = await getGroup(db, c.get('event').id, c.req.param('groupId'));
  const withGuests = c.req.query('withGuests') === '1';
  if (withGuests) await db.delete(guests).where(eq(guests.groupId, g.id));
  await db.delete(guestGroups).where(eq(guestGroups.id, g.id));
  return c.json({ ok: true });
});

// ---------- Invitados ----------
guestRoutes.get('/guests', async (c) => {
  const db = c.get('db');
  const event = c.get('event');
  const rows = await db
    .select({
      id: guests.id,
      groupId: guests.groupId,
      groupName: guestGroups.name,
      side: guestGroups.side,
      fullName: guests.fullName,
      email: guests.email,
      phone: guests.phone,
      isChild: guests.isChild,
      diet: guests.diet,
      tagsJson: guests.tagsJson,
      rsvpStatus: guests.rsvpStatus,
      rsvpAt: guests.rsvpAt,
      tableId: guests.tableId,
      tableName: tables.name,
      checkedInAt: guests.checkedInAt,
    })
    .from(guests)
    .leftJoin(guestGroups, eq(guestGroups.id, guests.groupId))
    .leftJoin(tables, eq(tables.id, guests.tableId))
    .where(eq(guests.eventId, event.id))
    .orderBy(guestGroups.name, guests.fullName)
    .all();
  return c.json({
    guests: rows.map(({ tagsJson, ...r }) => ({ ...r, tags: JSON.parse(tagsJson || '[]') as string[] })),
    usage: { guestSeats: await countGuestSeats(db, event.id) },
  });
});

guestRoutes.post('/guests', requireEntitlement(), async (c) => {
  const db = c.get('db');
  const event = c.get('event');
  const input = await body(c, guestCreateSchema);
  const needed = await seatsNeededForNewGuest(db, event.id, input.groupId);
  assertWithinLimit(c.get('ent'), 'max_guests', await countGuestSeats(db, event.id), needed);
  const id = uid();
  await db.insert(guests).values({
    id,
    eventId: event.id,
    groupId: input.groupId || null,
    fullName: input.fullName,
    email: input.email || null,
    phone: input.phone || null,
    isChild: input.isChild,
    diet: input.diet || null,
    tagsJson: JSON.stringify(input.tags),
    rsvpStatus: input.rsvpStatus ?? 'pending',
    rsvpAt: input.rsvpStatus && input.rsvpStatus !== 'pending' ? new Date().toISOString() : null,
  });
  return c.json({ guest: await db.select().from(guests).where(eq(guests.id, id)).get() }, 201);
});

guestRoutes.patch('/guests/:guestId', requireEntitlement(), async (c) => {
  const db = c.get('db');
  const event = c.get('event');
  const g = await db.select().from(guests).where(and(eq(guests.id, c.req.param('guestId')), eq(guests.eventId, event.id))).get();
  if (!g) throw notFound('Invitado');
  const input = await body(c, guestUpdateSchema);
  if (input.groupId !== undefined && (input.groupId || null) !== g.groupId) {
    // Mover de grupo puede liberar o consumir cupos.
    if (input.groupId) await getGroup(db, event.id, input.groupId);
    const st = await seatState(db, event.id);
    const before = seatTotal(st);
    moveInState(st, g.groupId, input.groupId || null);
    const after = seatTotal(st);
    if (after > before) assertWithinLimit(c.get('ent'), 'max_guests', before, after - before);
  }
  const { tags, ...rest } = input;
  const patch: Partial<typeof guests.$inferInsert> = { ...rest, email: rest.email === '' ? null : rest.email };
  if (tags) patch.tagsJson = JSON.stringify(tags);
  if (input.rsvpStatus && input.rsvpStatus !== g.rsvpStatus) {
    patch.rsvpAt = new Date().toISOString();
    if (input.rsvpStatus !== 'yes') patch.tableId = null;
  }
  await db.update(guests).set(patch).where(eq(guests.id, g.id));
  return c.json({ guest: await db.select().from(guests).where(eq(guests.id, g.id)).get() });
});

guestRoutes.delete('/guests/:guestId', async (c) => {
  const db = c.get('db');
  const r = await db.delete(guests).where(and(eq(guests.id, c.req.param('guestId')), eq(guests.eventId, c.get('event').id))).returning({ id: guests.id });
  if (r.length === 0) throw notFound('Invitado');
  return c.json({ ok: true });
});

guestRoutes.post('/guests/bulk', async (c) => {
  const db = c.get('db');
  const event = c.get('event');
  const input = await body(c, guestBulkSchema);
  const where = and(eq(guests.eventId, event.id), inArray(guests.id, input.ids));
  if (input.delete) {
    const r = await db.delete(guests).where(where).returning({ id: guests.id });
    return c.json({ affected: r.length });
  }
  if (!input.patch) throw badRequest('Nada que actualizar');
  const { addTag, groupId, ...p } = input.patch;
  if (groupId !== undefined) {
    if (groupId) await getGroup(db, event.id, groupId);
    const st = await seatState(db, event.id);
    const before = seatTotal(st);
    const rows = await db.select({ groupId: guests.groupId }).from(guests).where(where).all();
    for (const r of rows) moveInState(st, r.groupId, groupId);
    const after = seatTotal(st);
    if (after > before) assertWithinLimit(await getEntitlements(db, event.id), 'max_guests', before, after - before);
    await db.update(guests).set({ groupId }).where(where);
  }
  const patch: Partial<typeof guests.$inferInsert> = { ...p };
  if (p.rsvpStatus) {
    patch.rsvpAt = new Date().toISOString();
    if (p.rsvpStatus !== 'yes') patch.tableId = null;
  }
  if (Object.keys(patch).length) await db.update(guests).set(patch).where(where);
  if (addTag) {
    const rows = await db.select({ id: guests.id, tagsJson: guests.tagsJson }).from(guests).where(where).all();
    const stmts = rows.map((r) => {
      const tags = new Set<string>(JSON.parse(r.tagsJson || '[]'));
      tags.add(addTag);
      return db.update(guests).set({ tagsJson: JSON.stringify([...tags]) }).where(eq(guests.id, r.id));
    });
    if (stmts.length) await db.batch(stmts as [typeof stmts[number], ...typeof stmts]);
  }
  return c.json({ affected: input.ids.length });
});

// ---------- CSV ----------
guestRoutes.post('/guests/import', requireEntitlement(), async (c) => {
  const db = c.get('db');
  const event = c.get('event');
  const { csv } = await body(c, z.object({ csv: z.string().min(1).max(2_000_000) }));
  const { rows, errors } = parseGuestCsv(csv);
  if (rows.length === 0) throw badRequest(errors[0] ?? 'No hay filas válidas');

  // Simula el resultado para validar el límite antes de escribir nada.
  const existing = await db.select().from(guestGroups).where(eq(guestGroups.eventId, event.id)).all();
  const byName = new Map<string, { id: string }>(existing.map((g) => [g.name.trim().toLowerCase(), g]));
  const st = await seatState(db, event.id);
  const before = seatTotal(st);
  const newGroups: (typeof guestGroups.$inferInsert)[] = [];
  const newGuests: (typeof guests.$inferInsert)[] = [];
  for (const r of rows) {
    let groupId: string | null = null;
    if (r.groupName) {
      const key = r.groupName.trim().toLowerCase();
      let g = byName.get(key);
      if (!g) {
        const ng = { id: uid(), eventId: event.id, name: r.groupName.trim(), side: r.side, token: token(12), maxSeats: r.seats ?? 0 };
        byName.set(key, ng);
        newGroups.push(ng);
        st.groups.set(ng.id, { maxSeats: ng.maxSeats, members: 0 });
        g = ng;
      }
      groupId = g.id;
      st.groups.get(g.id)!.members++;
    } else st.ungrouped++;
    newGuests.push({ id: uid(), eventId: event.id, groupId, fullName: r.fullName, email: r.email, phone: r.phone, isChild: r.isChild, diet: r.diet, tagsJson: JSON.stringify(r.tags) });
  }
  // Grupos nuevos sin "cupos" explícito: tantos cupos como miembros importados.
  for (const g of newGroups) {
    const sg = st.groups.get(g.id)!;
    g.maxSeats = Math.max(g.maxSeats ?? 0, sg.members, 1);
    sg.maxSeats = g.maxSeats;
  }
  const after = seatTotal(st);
  if (after > before) assertWithinLimit(c.get('ent'), 'max_guests', before, after - before);

  const stmts = [
    ...newGroups.map((g) => db.insert(guestGroups).values(g)),
    ...newGuests.map((g) => db.insert(guests).values(g)),
  ];
  for (let i = 0; i < stmts.length; i += 50) {
    const chunk = stmts.slice(i, i + 50);
    await db.batch(chunk as [typeof chunk[number], ...typeof chunk]);
  }
  return c.json({ imported: newGuests.length, groupsCreated: newGroups.length, errors }, 201);
});

guestRoutes.get('/guests/export.csv', async (c) => {
  const db = c.get('db');
  const event = c.get('event');
  const rows = await db
    .select({ g: guests, group: guestGroups, tableName: tables.name })
    .from(guests)
    .leftJoin(guestGroups, eq(guestGroups.id, guests.groupId))
    .leftJoin(tables, eq(tables.id, guests.tableId))
    .where(eq(guests.eventId, event.id))
    .orderBy(guestGroups.name, guests.fullName)
    .all();
  const csv = toCsv([
    [...GUEST_CSV_HEADERS, 'confirmacion', 'mesa'],
    ...rows.map(({ g, group, tableName }) => [
      g.fullName,
      group?.name ?? '',
      group ? SIDE_LABELS[group.side] : '',
      group?.maxSeats ?? '',
      g.email ?? '',
      g.phone ?? '',
      g.isChild ? 'si' : '',
      g.diet ?? '',
      (JSON.parse(g.tagsJson || '[]') as string[]).join('|'),
      RSVP_LABELS[g.rsvpStatus],
      tableName ?? '',
    ]),
  ]);
  return new Response(csv, {
    headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="invitados-${event.slug}.csv"` },
  });
});

guestRoutes.get('/rsvp/export.csv', requireEntitlement('feature_exports'), async (c) => {
  const db = c.get('db');
  const event = c.get('event');
  const qs = await db.select().from(rsvpQuestions).where(eq(rsvpQuestions.eventId, event.id)).all();
  const gs = await db.select({ g: guests, groupName: guestGroups.name }).from(guests).leftJoin(guestGroups, eq(guestGroups.id, guests.groupId)).where(eq(guests.eventId, event.id)).all();
  const ans = gs.length ? await db.select().from(rsvpAnswers).where(inArray(rsvpAnswers.guestId, gs.map((x) => x.g.id))).all() : [];
  const map = new Map(ans.map((a) => [`${a.guestId}:${a.questionId}`, a.answer]));
  const csv = toCsv([
    ['nombre', 'grupo', 'confirmacion', 'fecha_respuesta', 'dieta', ...qs.map((q) => q.label)],
    ...gs.map(({ g, groupName }) => [g.fullName, groupName ?? '', RSVP_LABELS[g.rsvpStatus], g.rsvpAt ?? '', g.diet ?? '', ...qs.map((q) => map.get(`${g.id}:${q.id}`) ?? '')]),
  ]);
  return new Response(csv, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="confirmaciones-${event.slug}.csv"` } });
});

// ---------- Preguntas RSVP ----------
guestRoutes.get('/questions', async (c) => {
  const db = c.get('db');
  const rows = await db.select().from(rsvpQuestions).where(eq(rsvpQuestions.eventId, c.get('event').id)).all();
  return c.json({ questions: rows.map((q) => ({ ...q, options: JSON.parse(q.optionsJson) })) });
});

guestRoutes.post('/questions', async (c) => {
  const db = c.get('db');
  const input = await body(c, rsvpQuestionSchema);
  const id = uid();
  await db.insert(rsvpQuestions).values({ id, eventId: c.get('event').id, label: input.label, type: input.type, optionsJson: JSON.stringify(input.options) });
  return c.json({ question: { id, ...input } }, 201);
});

guestRoutes.delete('/questions/:qid', async (c) => {
  const db = c.get('db');
  await db.delete(rsvpQuestions).where(and(eq(rsvpQuestions.id, c.req.param('qid')), eq(rsvpQuestions.eventId, c.get('event').id)));
  return c.json({ ok: true });
});

