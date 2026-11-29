import { Hono } from 'hono';
import { and, count, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import type { AppEnv } from '../types';
import { z } from 'zod';
import { eventMembers, events, plans, templates } from '../db/schema';
import { body, forbidden, notFound } from '../lib/http';
import { slugify, token, uid } from '../lib/ids';
import { eventAccess } from '../middleware/event';
import { activeSubscription, assertFeature, assertWithinLimit, countGuestSeats, FREE_CODE, getEntitlements, getPlanByCode, getUserEntitlements } from '../services/plans';
import { eventCreateSchema, eventUpdateSchema, invitationContentSchema } from '../../shared/schemas';
import { audit } from '../services/audit';
import { guestRoutes } from './guests';
import { budgetRoutes } from './budget';
import { checklistRoutes, seedChecklist } from './checklist';
import { tableRoutes } from './tables';
import { giftAdminRoutes } from './gifts';
import { memberRoutes } from './members';
import { eventProviderRoutes } from './providers';
import { checkinRoutes } from './checkin';
import { summaryRoutes } from './summary';
import { billingRoutes } from './billing';
import { putImage } from './media';
import { badRequest } from '../lib/http';
import { guestGroups, guests } from '../db/schema';
import { inviteMessage, inviteUrl, waLink } from '../../shared/whatsapp';
import { pendingQueue } from '../services/reminders';
import { reminderQueue } from '../db/schema';

export const eventRoutes = new Hono<AppEnv>();

/** Cuenta eventos activos del usuario que consumen el cupo de su plan base. */
async function countQuotaEvents(db: AppEnv['Variables']['db'], userId: string, hasSubscription: boolean) {
  const free = await getPlanByCode(db, FREE_CODE);
  const base = and(eq(events.ownerId, userId), eq(events.status, 'active'));
  const where = hasSubscription ? base : and(base, or(isNull(events.planId), free ? eq(events.planId, free.id) : sql`0`));
  const r = await db.select({ n: count() }).from(events).where(where).get();
  return r?.n ?? 0;
}

eventRoutes.get('/', async (c) => {
  const db = c.get('db');
  const user = c.get('user')!;
  const memberOf = db.select({ id: eventMembers.eventId }).from(eventMembers).where(eq(eventMembers.userId, user.id));
  const rows = await db
    .select({
      id: events.id,
      title: events.title,
      type: events.type,
      date: events.date,
      slug: events.slug,
      status: events.status,
      ownerId: events.ownerId,
      venueName: events.venueName,
      planCode: plans.code,
      guestCount: sql<number>`(SELECT COUNT(*) FROM guests gx WHERE gx.event_id = events.id)`,
      confirmed: sql<number>`(SELECT COUNT(*) FROM guests gx WHERE gx.event_id = events.id AND gx.rsvp_status = 'yes')`,
    })
    .from(events)
    .leftJoin(plans, eq(plans.id, events.planId))
    .where(or(eq(events.ownerId, user.id), inArray(events.id, memberOf)))
    .orderBy(events.date)
    .all();
  const sub = await activeSubscription(db, user.id);
  const subPlan = sub ? await db.select({ code: plans.code }).from(plans).where(eq(plans.id, sub.planId)).get() : null;
  return c.json({
    events: rows.map((r) => ({ ...r, isOwner: r.ownerId === user.id, planCode: r.planCode && r.planCode !== FREE_CODE ? r.planCode : (subPlan?.code ?? FREE_CODE) })),
    subscription: subPlan ? { planCode: subPlan.code } : null,
  });
});

eventRoutes.post('/', async (c) => {
  const db = c.get('db');
  const user = c.get('user')!;
  const input = await body(c, eventCreateSchema);
  const ent = await getUserEntitlements(db, user.id);
  const current = await countQuotaEvents(db, user.id, ent.source === 'subscription');
  assertWithinLimit(ent, 'max_events', current, 1);
  if (input.templateId) {
    const t = await db.select().from(templates).where(eq(templates.id, input.templateId)).get();
    if (!t || !t.active) throw notFound('Plantilla');
    if (t.isPremium) assertFeature(ent, 'feature_premium_templates');
  }
  const free = await getPlanByCode(db, FREE_CODE);
  const id = uid();
  const slug = `${slugify(input.title) || 'evento'}-${token(4)}`;
  await db.insert(events).values({
    id,
    ownerId: user.id,
    type: input.type,
    title: input.title,
    date: new Date(input.date).toISOString(),
    venueName: input.venueName ?? null,
    venueAddress: input.venueAddress ?? null,
    lat: input.lat ?? null,
    lng: input.lng ?? null,
    templateId: input.templateId ?? null,
    slug,
    planId: free?.id ?? null,
    invitationJson: JSON.stringify({ headline: input.title, showMap: true }),
  });
  await db.insert(eventMembers).values({ eventId: id, userId: user.id, role: 'owner' });
  await seedChecklist(db, id, input.type, new Date(input.date).toISOString());
  await audit(db, user.id, 'event.create', 'event', id, { title: input.title });
  return c.json({ event: await db.select().from(events).where(eq(events.id, id)).get() }, 201);
});

// Todo lo que cuelga de un evento exige acceso.
eventRoutes.use('/:eventId', eventAccess());
eventRoutes.use('/:eventId/*', eventAccess());

eventRoutes.get('/:eventId', async (c) => {
  const db = c.get('db');
  const event = c.get('event');
  const ent = await getEntitlements(db, event.id);
  const seats = await countGuestSeats(db, event.id);
  const template = event.templateId ? await db.select().from(templates).where(eq(templates.id, event.templateId)).get() : null;
  return c.json({
    event: { ...event, invitation: JSON.parse(event.invitationJson || '{}') },
    template: template ? { ...template, config: JSON.parse(template.configJson) } : null,
    role: c.get('memberRole'),
    entitlements: ent,
    usage: { guestSeats: seats },
  });
});

eventRoutes.patch('/:eventId', async (c) => {
  const db = c.get('db');
  const event = c.get('event');
  const input = await body(c, eventUpdateSchema);
  if (input.templateId && input.templateId !== event.templateId) {
    const t = await db.select().from(templates).where(eq(templates.id, input.templateId)).get();
    if (!t || !t.active) throw notFound('Plantilla');
    if (t.isPremium) assertFeature(await getEntitlements(db, event.id), 'feature_premium_templates');
  }
  if (input.status === 'active' && event.status === 'archived') {
    // Reactivar un evento vuelve a consumir cupo de eventos del plan base.
    const ent = await getUserEntitlements(db, event.ownerId);
    const ev = await getEntitlements(db, event.id);
    if (ev.plan.code === FREE_CODE || ev.source === 'subscription') {
      assertWithinLimit(ent, 'max_events', await countQuotaEvents(db, event.ownerId, ent.source === 'subscription'), 1);
    }
  }
  const patch: Partial<typeof events.$inferInsert> = { ...input };
  if (input.date) patch.date = new Date(input.date).toISOString();
  await db.update(events).set(patch).where(eq(events.id, event.id));
  await audit(db, c.get('user')!.id, 'event.update', 'event', event.id, input);
  return c.json({ event: await db.select().from(events).where(eq(events.id, event.id)).get() });
});

eventRoutes.put('/:eventId/invitation', async (c) => {
  const db = c.get('db');
  const event = c.get('event');
  const input = await body(c, invitationContentSchema);
  if (input.brandName) assertFeature(await getEntitlements(db, event.id), 'feature_branding');
  await db.update(events).set({ invitationJson: JSON.stringify(input) }).where(eq(events.id, event.id));
  return c.json({ invitation: input });
});

eventRoutes.post('/:eventId/cover', async (c) => {
  const db = c.get('db');
  const event = c.get('event');
  const form = await c.req.formData().catch(() => null);
  const file = form?.get('file');
  if (!file || typeof file === 'string') throw badRequest('Adjunta una imagen');
  const key = await putImage(c.env.MEDIA, `events/${event.id}`, file);
  if (event.coverR2Key) await c.env.MEDIA?.delete(event.coverR2Key).catch(() => undefined);
  await db.update(events).set({ coverR2Key: key }).where(eq(events.id, event.id));
  return c.json({ coverUrl: `/api/media/${key}` });
});

/** Links de invitación por grupo (WhatsApp). `?pending=1` = solo grupos con pendientes (recordatorio). */
eventRoutes.get('/:eventId/links', async (c) => {
  const db = c.get('db');
  const event = c.get('event');
  const pendingOnly = c.req.query('pending') === '1';
  if (pendingOnly) assertFeature(await getEntitlements(db, event.id), 'feature_reminders');
  const origin = new URL(c.req.url).origin;
  const groups = await db.select().from(guestGroups).where(eq(guestGroups.eventId, event.id)).orderBy(guestGroups.name).all();
  const members = await db.select({ groupId: guests.groupId, phone: guests.phone, rsvpStatus: guests.rsvpStatus }).from(guests).where(eq(guests.eventId, event.id)).all();
  const links = groups
    .map((g) => {
      const ms = members.filter((m) => m.groupId === g.id);
      const pending = ms.filter((m) => m.rsvpStatus === 'pending').length;
      const phone = ms.find((m) => m.phone)?.phone ?? null;
      const url = inviteUrl(origin, event.slug, g.token);
      const text = inviteMessage({ eventTitle: event.title, groupName: g.name, url, reminder: pendingOnly });
      return { groupId: g.id, name: g.name, url, phone, pending, members: ms.length, remindedAt: g.remindedAt, whatsapp: waLink(phone, text) };
    })
    .filter((l) => !pendingOnly || l.pending > 0 || l.members === 0);
  return c.json({ links });
});

eventRoutes.post('/:eventId/links/reminded', async (c) => {
  const db = c.get('db');
  const event = c.get('event');
  assertFeature(await getEntitlements(db, event.id), 'feature_reminders');
  const { groupIds } = await body(c, z.object({ groupIds: z.array(z.string()).min(1).max(1000) }));
  await db.update(guestGroups).set({ remindedAt: new Date().toISOString() }).where(and(eq(guestGroups.eventId, event.id), inArray(guestGroups.id, groupIds)));
  return c.json({ ok: true });
});

/** Cola de recordatorios generada por el cron diario (Pro). */
eventRoutes.get('/:eventId/reminders', async (c) => {
  const db = c.get('db');
  const event = c.get('event');
  assertFeature(await getEntitlements(db, event.id), 'feature_reminders');
  const origin = new URL(c.req.url).origin;
  const queue = await pendingQueue(db, event.id);
  return c.json({
    queue: queue.map((q) => {
      const url = inviteUrl(origin, event.slug, q.token);
      return { ...q, url, whatsapp: waLink(q.phone, inviteMessage({ eventTitle: event.title, groupName: q.name, url, reminder: true })) };
    }),
  });
});

eventRoutes.post('/:eventId/reminders/:qid/sent', async (c) => {
  const db = c.get('db');
  const event = c.get('event');
  const r = await db.update(reminderQueue).set({ sentAt: new Date().toISOString() }).where(and(eq(reminderQueue.id, c.req.param('qid')), eq(reminderQueue.eventId, event.id))).returning();
  if (!r.length) throw notFound('Recordatorio');
  await db.update(guestGroups).set({ remindedAt: new Date().toISOString() }).where(eq(guestGroups.id, r[0].groupId));
  return c.json({ ok: true });
});

eventRoutes.delete('/:eventId', async (c) => {
  if (c.get('memberRole') !== 'owner') throw forbidden();
  const db = c.get('db');
  const event = c.get('event');
  await db.delete(events).where(eq(events.id, event.id));
  await audit(db, c.get('user')!.id, 'event.delete', 'event', event.id, { title: event.title });
  return c.json({ ok: true });
});

eventRoutes.route('/:eventId/summary', summaryRoutes);
eventRoutes.route('/:eventId', guestRoutes);
eventRoutes.route('/:eventId/budget', budgetRoutes);
eventRoutes.route('/:eventId/checklist', checklistRoutes);
eventRoutes.route('/:eventId/tables', tableRoutes);
eventRoutes.route('/:eventId/gifts', giftAdminRoutes);
eventRoutes.route('/:eventId/members', memberRoutes);
eventRoutes.route('/:eventId/providers', eventProviderRoutes);
eventRoutes.route('/:eventId/checkin', checkinRoutes);
eventRoutes.route('/:eventId/billing', billingRoutes);
