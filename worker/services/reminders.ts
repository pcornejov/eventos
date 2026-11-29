import { and, eq, gt, isNull, sql } from 'drizzle-orm';
import type { DB } from '../db/client';
import { events, guestGroups, reminderQueue } from '../db/schema';
import { getEntitlements } from './plans';
import { uid } from '../lib/ids';

const WEEK = 7 * 86400_000;

/**
 * Cron diario: para cada evento futuro con `feature_reminders`, encola los
 * grupos con invitados pendientes que no se recordaron en la última semana.
 * La cola se muestra en "Envío" como links de WhatsApp listos para enviar.
 */
export async function generateReminderQueue(db: DB, now = new Date()) {
  const nowIso = now.toISOString();
  const weekAgo = new Date(now.getTime() - WEEK).toISOString();
  const upcoming = await db.select({ id: events.id }).from(events).where(and(eq(events.status, 'active'), gt(events.date, nowIso))).all();
  let queued = 0;
  for (const ev of upcoming) {
    const ent = await getEntitlements(db, ev.id);
    if (!(ent.limits.feature_reminders ?? 0)) continue;
    const groups = await db
      .select({ id: guestGroups.id, remindedAt: guestGroups.remindedAt, pending: sql<number>`(SELECT COUNT(*) FROM guests gx WHERE gx.group_id = guest_groups.id AND gx.rsvp_status = 'pending')` })
      .from(guestGroups)
      .where(eq(guestGroups.eventId, ev.id))
      .all();
    const recent = await db.select({ groupId: reminderQueue.groupId, sentAt: reminderQueue.sentAt, createdAt: reminderQueue.createdAt }).from(reminderQueue).where(eq(reminderQueue.eventId, ev.id)).all();
    for (const g of groups) {
      if (Number(g.pending) === 0) continue;
      if (g.remindedAt && g.remindedAt > weekAgo) continue;
      if (recent.some((r) => r.groupId === g.id && (!r.sentAt || r.createdAt > weekAgo))) continue;
      await db.insert(reminderQueue).values({ id: uid(), eventId: ev.id, groupId: g.id, pending: Number(g.pending) });
      queued++;
    }
  }
  return { queued };
}

export async function pendingQueue(db: DB, eventId: string) {
  return db
    .select({ id: reminderQueue.id, groupId: reminderQueue.groupId, pending: reminderQueue.pending, createdAt: reminderQueue.createdAt, name: guestGroups.name, token: guestGroups.token, phone: sql<string | null>`(SELECT gx.phone FROM guests gx WHERE gx.group_id = guest_groups.id AND gx.phone IS NOT NULL LIMIT 1)` })
    .from(reminderQueue)
    .innerJoin(guestGroups, eq(guestGroups.id, reminderQueue.groupId))
    .where(and(eq(reminderQueue.eventId, eventId), isNull(reminderQueue.sentAt)))
    .orderBy(guestGroups.name)
    .all();
}

