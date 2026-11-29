import { Hono } from 'hono';
import { and, asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { AppEnv } from '../types';
import type { DB } from '../db/client';
import { checklistItems } from '../db/schema';
import { body, notFound } from '../lib/http';
import { uid } from '../lib/ids';
import { CHECKLIST_TEMPLATES, dueDateFor } from '../../shared/checklist';
import { checklistItemSchema } from '../../shared/schemas';
import type { EventType } from '../../shared/schemas';

export async function seedChecklist(db: DB, eventId: string, type: EventType, eventDateIso: string) {
  const items = CHECKLIST_TEMPLATES[type] ?? CHECKLIST_TEMPLATES.other;
  const rows = items.map((it, i) => ({ id: uid(), eventId, title: it.title, category: it.category, dueDate: dueDateFor(eventDateIso, it.days), sort: i }));
  // D1 admite máx. 100 parámetros por sentencia: se insertan de a 10 filas (6 columnas).
  for (let i = 0; i < rows.length; i += 10) await db.insert(checklistItems).values(rows.slice(i, i + 10));
}

export const checklistRoutes = new Hono<AppEnv>();

checklistRoutes.get('/', async (c) => {
  const items = await c.get('db').select().from(checklistItems).where(eq(checklistItems.eventId, c.get('event').id)).orderBy(asc(checklistItems.dueDate), asc(checklistItems.sort)).all();
  return c.json({ items });
});

checklistRoutes.post('/', async (c) => {
  const db = c.get('db');
  const input = await body(c, checklistItemSchema);
  const id = uid();
  await db.insert(checklistItems).values({ id, eventId: c.get('event').id, title: input.title, category: input.category ?? null, dueDate: input.dueDate ? new Date(input.dueDate).toISOString() : null, sort: 999 });
  return c.json({ item: await db.select().from(checklistItems).where(eq(checklistItems.id, id)).get() }, 201);
});

checklistRoutes.patch('/:itemId', async (c) => {
  const db = c.get('db');
  const where = and(eq(checklistItems.id, c.req.param('itemId')), eq(checklistItems.eventId, c.get('event').id));
  const item = await db.select().from(checklistItems).where(where).get();
  if (!item) throw notFound('Tarea');
  const input = await body(c, checklistItemSchema.partial().extend({ done: z.boolean().optional() }));
  const { done, ...rest } = input;
  await db
    .update(checklistItems)
    .set({
      ...rest,
      ...(rest.dueDate !== undefined ? { dueDate: rest.dueDate ? new Date(rest.dueDate).toISOString() : null } : {}),
      ...(done !== undefined ? { doneAt: done ? new Date().toISOString() : null } : {}),
    })
    .where(where);
  return c.json({ item: await db.select().from(checklistItems).where(where).get() });
});

checklistRoutes.delete('/:itemId', async (c) => {
  await c.get('db').delete(checklistItems).where(and(eq(checklistItems.id, c.req.param('itemId')), eq(checklistItems.eventId, c.get('event').id)));
  return c.json({ ok: true });
});

/** Recalcula las fechas de las tareas pendientes de la plantilla según la fecha del evento. */
checklistRoutes.post('/reset-template', async (c) => {
  const db = c.get('db');
  const ev = c.get('event');
  await db.delete(checklistItems).where(eq(checklistItems.eventId, ev.id));
  await seedChecklist(db, ev.id, ev.type, ev.date);
  return c.json({ ok: true });
});
