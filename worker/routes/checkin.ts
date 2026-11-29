import { Hono } from 'hono';
import { and, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { AppEnv } from '../types';
import { guestGroups, guests } from '../db/schema';
import { body, notFound } from '../lib/http';
import { requireEntitlement } from '../middleware/entitlement';

/** Check-in con QR (Pro). El QR de cada grupo contiene su link personal (/i/:slug?g=token). */
export const checkinRoutes = new Hono<AppEnv>();
checkinRoutes.use('*', requireEntitlement('feature_checkin'));

checkinRoutes.get('/', async (c) => {
  const db = c.get('db');
  const event = c.get('event');
  const stats = await db
    .select({
      confirmed: sql<number>`SUM(CASE WHEN ${guests.rsvpStatus} = 'yes' THEN 1 ELSE 0 END)`,
      arrived: sql<number>`SUM(CASE WHEN ${guests.checkedInAt} IS NOT NULL THEN 1 ELSE 0 END)`,
      total: sql<number>`COUNT(*)`,
    })
    .from(guests)
    .where(eq(guests.eventId, event.id))
    .get();
  const recent = await db
    .select({ id: guests.id, fullName: guests.fullName, checkedInAt: guests.checkedInAt, groupName: guestGroups.name })
    .from(guests)
    .leftJoin(guestGroups, eq(guestGroups.id, guests.groupId))
    .where(and(eq(guests.eventId, event.id), isNotNull(guests.checkedInAt)))
    .orderBy(sql`${guests.checkedInAt} DESC`)
    .limit(15)
    .all();
  const groups = await db.select({ id: guestGroups.id, name: guestGroups.name, token: guestGroups.token, maxSeats: guestGroups.maxSeats }).from(guestGroups).where(eq(guestGroups.eventId, event.id)).orderBy(guestGroups.name).all();
  return c.json({
    event: { id: event.id, title: event.title, slug: event.slug, date: event.date },
    stats: { confirmed: Number(stats?.confirmed ?? 0), arrived: Number(stats?.arrived ?? 0), total: Number(stats?.total ?? 0) },
    recent,
    groups,
  });
});

/** Busca el grupo por token (lo que trae el QR) o por texto. */
checkinRoutes.post('/lookup', async (c) => {
  const db = c.get('db');
  const event = c.get('event');
  const { code } = await body(c, z.object({ code: z.string().trim().min(1).max(500) }));
  let tok = code;
  try {
    const u = new URL(code);
    tok = u.searchParams.get('g') ?? code;
  } catch {}
  const g = await db.select().from(guestGroups).where(and(eq(guestGroups.eventId, event.id), eq(guestGroups.token, tok))).get();
  if (!g) throw notFound('Invitación');
  const members = await db.select({ id: guests.id, fullName: guests.fullName, rsvpStatus: guests.rsvpStatus, checkedInAt: guests.checkedInAt, isChild: guests.isChild, tableId: guests.tableId }).from(guests).where(eq(guests.groupId, g.id)).orderBy(guests.fullName).all();
  return c.json({ group: { id: g.id, name: g.name, maxSeats: g.maxSeats }, guests: members });
});

checkinRoutes.get('/search', async (c) => {
  const db = c.get('db');
  const q = (c.req.query('q') ?? '').trim();
  if (q.length < 2) return c.json({ guests: [] });
  const rows = await db
    .select({ id: guests.id, fullName: guests.fullName, rsvpStatus: guests.rsvpStatus, checkedInAt: guests.checkedInAt, groupName: guestGroups.name })
    .from(guests)
    .leftJoin(guestGroups, eq(guestGroups.id, guests.groupId))
    .where(and(eq(guests.eventId, c.get('event').id), sql`${guests.fullName} LIKE ${`%${q}%`}`))
    .limit(20)
    .all();
  return c.json({ guests: rows });
});

checkinRoutes.post('/mark', async (c) => {
  const db = c.get('db');
  const event = c.get('event');
  const input = await body(c, z.object({ guestIds: z.array(z.string()).min(1).max(50), arrived: z.boolean() }));
  const r = await db
    .update(guests)
    .set({ checkedInAt: input.arrived ? new Date().toISOString() : null })
    .where(and(eq(guests.eventId, event.id), inArray(guests.id, input.guestIds)))
    .returning({ id: guests.id });
  return c.json({ updated: r.length });
});
