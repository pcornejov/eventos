import { Hono } from 'hono';
import { and, count, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import type { AppEnv } from '../types';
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
