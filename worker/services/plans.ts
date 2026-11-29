import { and, count, eq, gt, sql } from 'drizzle-orm';
import type { DB } from '../db/client';
import { events, guestGroups, guests, planLimits, plans, subscriptions } from '../db/schema';
import { HttpError, notFound } from '../lib/http';
import { UNLIMITED, type Entitlements, type FeatureKey, type LimitKey, LIMIT_LABELS } from '../../shared/plans';

export const FREE_CODE = 'free';

async function limitsFor(db: DB, planId: string) {
  const rows = await db.select().from(planLimits).where(eq(planLimits.planId, planId)).all();
  return Object.fromEntries(rows.map((r) => [r.key, r.value])) as Entitlements['limits'];
}

export async function getPlanByCode(db: DB, code: string) {
  return db.select().from(plans).where(eq(plans.code, code)).get();
}

/** Suscripción vigente del usuario (plan Planner), si existe. */
export async function activeSubscription(db: DB, userId: string) {
  return db
    .select({ planId: subscriptions.planId, id: subscriptions.id })
    .from(subscriptions)
    .where(and(eq(subscriptions.userId, userId), eq(subscriptions.status, 'active'), gt(subscriptions.currentPeriodEnd, new Date().toISOString())))
    .get();
}

async function entitlementsForPlan(db: DB, planId: string, source: Entitlements['source']): Promise<Entitlements | null> {
  const p = await db.select().from(plans).where(eq(plans.id, planId)).get();
  if (!p) return null;
  return { plan: { id: p.id, code: p.code, name: p.name }, source, limits: await limitsFor(db, p.id) };
}

async function freeEntitlements(db: DB): Promise<Entitlements> {
  const free = await getPlanByCode(db, FREE_CODE);
  if (!free) return { plan: { id: '', code: FREE_CODE, name: 'Free' }, source: 'default', limits: {} };
  return { plan: { id: free.id, code: free.code, name: free.name }, source: 'default', limits: await limitsFor(db, free.id) };
}

/**
 * Resuelve el plan efectivo de un evento:
 * 1) plan asignado al evento (compra Pro o cambio manual del admin) si no es Free,
 * 2) suscripción Planner vigente del owner,
 * 3) Free.
 */
export async function getEntitlements(db: DB, eventId: string): Promise<Entitlements> {
  const ev = await db.select({ planId: events.planId, ownerId: events.ownerId }).from(events).where(eq(events.id, eventId)).get();
  if (!ev) throw notFound('Evento');
  if (ev.planId) {
    const p = await db.select({ code: plans.code }).from(plans).where(eq(plans.id, ev.planId)).get();
    if (p && p.code !== FREE_CODE) {
      const e = await entitlementsForPlan(db, ev.planId, 'event');
      if (e) return e;
    }
  }
  const sub = await activeSubscription(db, ev.ownerId);
  if (sub) {
    const e = await entitlementsForPlan(db, sub.planId, 'subscription');
    if (e) return e;
  }
  return freeEntitlements(db);
}

/** Entitlements a nivel de usuario (para crear eventos). */
export async function getUserEntitlements(db: DB, userId: string): Promise<Entitlements> {
  const sub = await activeSubscription(db, userId);
  if (sub) {
    const e = await entitlementsForPlan(db, sub.planId, 'subscription');
    if (e) return e;
  }
  return freeEntitlements(db);
}

export function planLimitError(key: LimitKey, limit: number, current: number) {
  const label = LIMIT_LABELS[key] ?? key;
  const message = key.startsWith('feature_')
    ? `${label} no está incluido en tu plan. Mejora tu plan para usarlo.`
    : `Tu plan permite hasta ${limit} en "${label}" (tienes ${current}). Mejora tu plan para agregar más.`;
  return new HttpError(402, 'PLAN_LIMIT', message, { key, limit, current });
}

export function assertFeature(ent: Entitlements, key: FeatureKey) {
  if ((ent.limits[key] ?? 0) === 0) throw planLimitError(key, 0, 0);
}

/** Verifica que `current + adding` no exceda el límite numérico. */
export function assertWithinLimit(ent: Entitlements, key: LimitKey, current: number, adding: number) {
  const limit = ent.limits[key] ?? 0;
  if (limit === UNLIMITED) return;
  if (current + adding > limit) throw planLimitError(key, limit, current);
}

/**
 * Personas contadas para el límite: invitados registrados + cupos de
 * acompañantes reservados en grupos aún sin nombre.
 */
export async function countGuestSeats(db: DB, eventId: string): Promise<number> {
  const g = await db.select({ n: count() }).from(guests).where(eq(guests.eventId, eventId)).get();
  const reserved = await db
    .select({
      extra: sql<number>`COALESCE(SUM(MAX(0, guest_groups.max_seats - (SELECT COUNT(*) FROM guests gx WHERE gx.group_id = guest_groups.id))), 0)`,
    })
    .from(guestGroups)
    .where(eq(guestGroups.eventId, eventId))
    .get();
  return (g?.n ?? 0) + Number(reserved?.extra ?? 0);
}

export async function assertGuestCapacity(db: DB, eventId: string, adding: number, ent?: Entitlements) {
  const e = ent ?? (await getEntitlements(db, eventId));
  const current = await countGuestSeats(db, eventId);
  assertWithinLimit(e, 'max_guests', current, adding);
}
