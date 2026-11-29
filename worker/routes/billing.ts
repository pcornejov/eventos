import { Hono } from 'hono';
import { desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { AppEnv } from '../types';
import { plans, purchases } from '../db/schema';
import { body, conflict, forbidden } from '../lib/http';
import { uid } from '../lib/ids';
import { getEntitlements } from '../services/plans';
import { createIntent, getPaymentProvider, planByCode } from '../services/payments';
import { planLimits } from '../db/schema';

export const billingRoutes = new Hono<AppEnv>();

billingRoutes.get('/', async (c) => {
  const db = c.get('db');
  const event = c.get('event');
  const all = await db.select().from(plans).where(eq(plans.active, true)).all();
  const limits = await db.select().from(planLimits).all();
  return c.json({
    current: await getEntitlements(db, event.id),
    plans: all.map((p) => ({ ...p, limits: Object.fromEntries(limits.filter((l) => l.planId === p.id).map((l) => [l.key, l.value])) })),
    purchases: await db.select().from(purchases).where(eq(purchases.eventId, event.id)).orderBy(desc(purchases.createdAt)).all(),
  });
});

/** Compra del plan Pro para ESTE evento (pago único, checkout mock). */
billingRoutes.post('/checkout', async (c) => {
  const db = c.get('db');
  const event = c.get('event');
  if (c.get('memberRole') !== 'owner') throw forbidden();
  await body(c, z.object({ plan: z.literal('pro') }));
  const ent = await getEntitlements(db, event.id);
  if (ent.plan.code !== 'free') throw conflict('ALREADY_UPGRADED', `Este evento ya tiene el plan ${ent.plan.name}`);
  const pro = await planByCode(db, 'pro');
  const origin = new URL(c.req.url).origin;
  const { ref, checkoutUrl } = await createIntent(db, getPaymentProvider(c.env), {
    kind: 'pro', targetId: event.id, userId: c.get('user')!.id, amountClp: pro.priceClp,
    description: `Plan ${pro.name} · ${event.title}`, returnUrl: `${origin}/app/e/${event.id}/plan?ok=1`,
  });
  await db.insert(purchases).values({ id: uid(), eventId: event.id, planId: pro.id, amountClp: pro.priceClp, status: 'pending', providerRef: ref });
  return c.json({ checkoutUrl, ref }, 201);
});

/** Suscripción Planner (a nivel de usuario). */
export const subscriptionRoutes = new Hono<AppEnv>().post('/checkout', async (c) => {
  const db = c.get('db');
  const user = c.get('user')!;
  const planner = await planByCode(db, 'planner');
  const origin = new URL(c.req.url).origin;
  const { ref, checkoutUrl } = await createIntent(db, getPaymentProvider(c.env), {
    kind: 'planner', targetId: planner.id, userId: user.id, amountClp: planner.priceClp, description: `Suscripción ${planner.name} (mensual)`, returnUrl: `${origin}/app?planner=1`,
  });
  return c.json({ checkoutUrl, ref }, 201);
});
