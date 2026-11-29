import { Hono, type Context } from 'hono';
import { and, count, desc, eq, like, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { setCookie, getCookie, deleteCookie } from 'hono/cookie';
import type { AppEnv } from '../types';
import {
  agreements, auditLog, events, giftContributions, giftItems, guests, leads, paymentIntents, planLimits, plans, providers, purchases, settings, subscriptions, templates, users,
} from '../db/schema';
import { body, conflict, forbidden, notFound } from '../lib/http';
import { slugify, token, uid } from '../lib/ids';
import { audit } from '../services/audit';
import { createSession, destroySession, hashPassword, SESSION_COOKIE } from '../services/auth';
import { agreementSchema, providerProfileSchema, roleSchema } from '../../shared/schemas';
import { LIMIT_KEYS } from '../../shared/plans';
import { getEntitlements } from '../services/plans';
import { getPaymentProvider } from '../services/payments';
import { SETTING_DEFAULTS, getSettings } from '../services/settings';

export const adminRoutes = new Hono<AppEnv>();
const actor = (c: { get: (k: 'user') => AppEnv['Variables']['user'] }) => c.get('user')!.id;
export const ADMIN_SID_COOKIE = 'admin_sid';

// ---------- Resumen ----------
adminRoutes.get('/overview', async (c) => {
  const db = c.get('db');
  const n = async (q: Promise<{ n: number } | undefined>) => (await q)?.n ?? 0;
  return c.json({
    users: await n(db.select({ n: count() }).from(users).get()),
    events: await n(db.select({ n: count() }).from(events).get()),
    guests: await n(db.select({ n: count() }).from(guests).get()),
    providers: await n(db.select({ n: count() }).from(providers).get()),
    pendingProviders: await n(db.select({ n: count() }).from(providers).where(eq(providers.active, false)).get()),
    leads: await n(db.select({ n: count() }).from(leads).get()),
  });
});

// ---------- Planes y límites ----------
const planSchema = z.object({
  code: z.string().trim().min(2).max(30).regex(/^[a-z0-9_-]+$/),
  name: z.string().trim().min(2).max(60),
  priceClp: z.number().int().nonnegative(),
  billing: z.enum(['free', 'one_time', 'monthly']),
  active: z.boolean().default(true),
});

adminRoutes.get('/plans', async (c) => {
  const db = c.get('db');
  const ps = await db.select().from(plans).all();
  const ls = await db.select().from(planLimits).all();
  return c.json({ plans: ps.map((p) => ({ ...p, limits: Object.fromEntries(ls.filter((l) => l.planId === p.id).map((l) => [l.key, l.value])) })), limitKeys: LIMIT_KEYS });
});

adminRoutes.post('/plans', async (c) => {
  const db = c.get('db');
  const input = await body(c, planSchema);
  if (await db.select().from(plans).where(eq(plans.code, input.code)).get()) throw conflict('CODE_TAKEN', 'Ya existe un plan con ese código');
  const id = uid();
  await db.insert(plans).values({ id, ...input });
  await audit(db, actor(c), 'plan.create', 'plan', id, input);
  return c.json({ plan: await db.select().from(plans).where(eq(plans.id, id)).get() }, 201);
});

adminRoutes.patch('/plans/:id', async (c) => {
  const db = c.get('db');
  const input = await body(c, planSchema.partial().omit({ code: true }));
  const r = await db.update(plans).set(input).where(eq(plans.id, c.req.param('id'))).returning();
  if (!r.length) throw notFound('Plan');
  await audit(db, actor(c), 'plan.update', 'plan', r[0].id, input);
  return c.json({ plan: r[0] });
});

adminRoutes.put('/plans/:id/limits', async (c) => {
  const db = c.get('db');
  const p = await db.select().from(plans).where(eq(plans.id, c.req.param('id'))).get();
  if (!p) throw notFound('Plan');
  const input = await body(c, z.partialRecord(z.enum(LIMIT_KEYS), z.number().int().min(-1)));
  const before = Object.fromEntries((await db.select().from(planLimits).where(eq(planLimits.planId, p.id)).all()).map((l) => [l.key, l.value]));
  for (const [key, value] of Object.entries(input)) {
    await db.insert(planLimits).values({ planId: p.id, key, value }).onConflictDoUpdate({ target: [planLimits.planId, planLimits.key], set: { value } });
  }
  await audit(db, actor(c), 'plan.limits', 'plan', p.id, { before, after: input });
  return c.json({ ok: true });
});

// ---------- Plantillas ----------
adminRoutes.get('/templates', async (c) => c.json({ templates: (await c.get('db').select().from(templates).all()).map((t) => ({ ...t, config: JSON.parse(t.configJson) })) }));

adminRoutes.patch('/templates/:id', async (c) => {
  const db = c.get('db');
  const input = await body(c, z.object({ name: z.string().min(2).max(60).optional(), isPremium: z.boolean().optional(), active: z.boolean().optional(), config: z.record(z.string(), z.string()).optional() }));
  const { config, ...rest } = input;
  const r = await db.update(templates).set({ ...rest, ...(config ? { configJson: JSON.stringify(config) } : {}) }).where(eq(templates.id, c.req.param('id'))).returning();
  if (!r.length) throw notFound('Plantilla');
  await audit(db, actor(c), 'template.update', 'template', r[0].id, input);
  return c.json({ template: r[0] });
});

// ---------- Proveedores ----------
adminRoutes.get('/providers', async (c) => {
  const db = c.get('db');
  const ps = await db.select({ p: providers, ownerEmail: users.email }).from(providers).leftJoin(users, eq(users.id, providers.userId)).orderBy(providers.name).all();
  const lc = await db.select({ providerId: leads.providerId, n: count() }).from(leads).groupBy(leads.providerId).all();
  return c.json({ providers: ps.map(({ p, ownerEmail }) => ({ ...p, ownerEmail, leads: lc.find((x) => x.providerId === p.id)?.n ?? 0 })) });
});

const adminProviderSchema = providerProfileSchema.extend({ active: z.boolean().optional(), ownerEmail: z.string().email().nullable().optional() });

async function resolveOwner(db: AppEnv['Variables']['db'], email: string | null | undefined) {
  if (email === undefined) return undefined;
  if (email === null || email === '') return null;
  const u = await db.select().from(users).where(eq(users.email, email.toLowerCase())).get();
  if (!u) throw notFound('Usuario');
  if (u.role !== 'provider') throw conflict('NOT_PROVIDER', 'El usuario debe tener rol proveedor');
  return u.id;
}

adminRoutes.post('/providers', async (c) => {
  const db = c.get('db');
  const { ownerEmail, ...input } = await body(c, adminProviderSchema);
  const id = uid();
  const userId = await resolveOwner(db, ownerEmail);
  await db.insert(providers).values({ id, slug: `${slugify(input.name)}-${token(3)}`, ...input, userId: userId ?? null, active: input.active ?? true });
  await audit(db, actor(c), 'provider.create', 'provider', id, input);
  return c.json({ provider: await db.select().from(providers).where(eq(providers.id, id)).get() }, 201);
});

adminRoutes.patch('/providers/:id', async (c) => {
  const db = c.get('db');
  const { ownerEmail, ...input } = await body(c, adminProviderSchema.partial());
  const userId = await resolveOwner(db, ownerEmail);
  const r = await db.update(providers).set({ ...input, ...(userId !== undefined ? { userId } : {}) }).where(eq(providers.id, c.req.param('id'))).returning();
  if (!r.length) throw notFound('Proveedor');
  await audit(db, actor(c), input.active === true ? 'provider.approve' : 'provider.update', 'provider', r[0].id, { ...input, ownerEmail });
  return c.json({ provider: r[0] });
});

// ---------- Convenios ----------
adminRoutes.get('/agreements', async (c) => {
  const db = c.get('db');
  const rows = await db.select({ a: agreements, providerName: providers.name }).from(agreements).innerJoin(providers, eq(providers.id, agreements.providerId)).orderBy(providers.name).all();
  return c.json({ agreements: rows.map(({ a, providerName }) => ({ ...a, providerName })) });
});

adminRoutes.post('/agreements', async (c) => {
  const db = c.get('db');
  const input = await body(c, agreementSchema);
  if (!(await db.select().from(providers).where(eq(providers.id, input.providerId)).get())) throw notFound('Proveedor');
  const id = uid();
  await db.insert(agreements).values({ id, ...input, validFrom: new Date(input.validFrom).toISOString(), validTo: new Date(input.validTo).toISOString(), providerAccepted: false });
  await audit(db, actor(c), 'agreement.create', 'agreement', id, input);
  return c.json({ agreement: await db.select().from(agreements).where(eq(agreements.id, id)).get() }, 201);
});

adminRoutes.patch('/agreements/:id', async (c) => {
  const db = c.get('db');
  const raw = await c.req.json().catch(() => ({}));
  const input = z.object({
    title: z.string().min(3).max(160), discountType: z.enum(['percent', 'fixed']), discountValue: z.number().int().positive(), conditions: z.string().max(1000).nullable(),
    code: z.string().max(40).nullable(), validFrom: z.string(), validTo: z.string(), feeType: z.enum(['percent', 'fixed', 'per_lead']), feeValue: z.number().int().nonnegative(), active: z.boolean(),
  }).partial().parse(raw);
  const patch = { ...input, ...(input.validFrom ? { validFrom: new Date(input.validFrom).toISOString() } : {}), ...(input.validTo ? { validTo: new Date(input.validTo).toISOString() } : {}) };
  const r = await db.update(agreements).set(patch).where(eq(agreements.id, c.req.param('id'))).returning();
  if (!r.length) throw notFound('Convenio');
  await audit(db, actor(c), 'agreement.update', 'agreement', r[0].id, input);
  return c.json({ agreement: r[0] });
});

adminRoutes.delete('/agreements/:id', async (c) => {
  const db = c.get('db');
  const r = await db.delete(agreements).where(eq(agreements.id, c.req.param('id'))).returning({ id: agreements.id });
  if (!r.length) throw notFound('Convenio');
  await audit(db, actor(c), 'agreement.delete', 'agreement', r[0].id);
  return c.json({ ok: true });
});

// ---------- Usuarios ----------
adminRoutes.get('/users', async (c) => {
  const db = c.get('db');
  const q = c.req.query('q');
  const rows = await db
    .select({ id: users.id, email: users.email, name: users.name, role: users.role, disabled: users.disabled, createdAt: users.createdAt, events: sql<number>`(SELECT COUNT(*) FROM events ex WHERE ex.owner_id = users.id)` })
    .from(users)
    .where(q ? or(like(users.email, `%${q}%`), like(users.name, `%${q}%`)) : undefined)
    .orderBy(desc(users.createdAt))
    .limit(200)
    .all();
  return c.json({ users: rows });
});

adminRoutes.post('/users', async (c) => {
  const db = c.get('db');
  const input = await body(c, z.object({ email: z.string().trim().toLowerCase().email(), name: z.string().trim().min(2).max(120), role: roleSchema, password: z.string().min(8) }));
  if (await db.select().from(users).where(eq(users.email, input.email)).get()) throw conflict('EMAIL_TAKEN', 'Ya existe una cuenta con ese email');
  const id = uid();
  await db.insert(users).values({ id, email: input.email, name: input.name, role: input.role, passwordHash: await hashPassword(input.password) });
  await audit(db, actor(c), 'user.create', 'user', id, { email: input.email, role: input.role });
  return c.json({ user: { id, email: input.email, name: input.name, role: input.role } }, 201);
});

adminRoutes.patch('/users/:id', async (c) => {
  const db = c.get('db');
  const input = await body(c, z.object({ role: roleSchema.optional(), disabled: z.boolean().optional(), name: z.string().min(2).max(120).optional() }));
  if (c.req.param('id') === actor(c) && (input.disabled || (input.role && input.role !== 'admin'))) throw conflict('SELF', 'No puedes deshabilitarte ni quitarte el rol de admin');
  const r = await db.update(users).set(input).where(eq(users.id, c.req.param('id'))).returning({ id: users.id, email: users.email, role: users.role, disabled: users.disabled });
  if (!r.length) throw notFound('Usuario');
  await audit(db, actor(c), 'user.update', 'user', r[0].id, input);
  return c.json({ user: r[0] });
});

/** Impersonar en solo lectura: crea una sesión del usuario marcada con el admin y guarda la del admin. */
adminRoutes.post('/users/:id/impersonate', async (c) => {
  const db = c.get('db');
  const target = await db.select().from(users).where(eq(users.id, c.req.param('id'))).get();
  if (!target) throw notFound('Usuario');
  if (target.role === 'admin') throw forbidden();
  const s = await createSession(db, target.id, actor(c));
  const secure = new URL(c.req.url).protocol === 'https:';
  setCookie(c, ADMIN_SID_COOKIE, c.get('sessionId')!, { httpOnly: true, secure, sameSite: 'Lax', path: '/' });
  setCookie(c, SESSION_COOKIE, s.id, { httpOnly: true, secure, sameSite: 'Lax', path: '/', expires: new Date(Date.now() + 2 * 3600_000) });
  await audit(db, actor(c), 'user.impersonate', 'user', target.id, { email: target.email });
  return c.json({ ok: true, user: { id: target.id, email: target.email, role: target.role } });
});

/** Fin de impersonación (montado en /api/auth: lo llama la sesión impersonada). */
export async function stopImpersonation(c: Context<AppEnv>) {
  const db = c.get('db');
  const user = c.get('user');
  const adminSid = getCookie(c, ADMIN_SID_COOKIE);
  if (!user?.impersonatorId || !adminSid) throw forbidden();
  await destroySession(db, c.get('sessionId')!);
  const secure = new URL(c.req.url).protocol === 'https:';
  setCookie(c, SESSION_COOKIE, adminSid, { httpOnly: true, secure, sameSite: 'Lax', path: '/', expires: new Date(Date.now() + 14 * 86400_000) });
  deleteCookie(c, ADMIN_SID_COOKIE, { path: '/' });
  return c.json({ ok: true });
}

// ---------- Eventos ----------
adminRoutes.get('/events', async (c) => {
  const db = c.get('db');
  const q = c.req.query('q');
  const rows = await db
    .select({ id: events.id, title: events.title, slug: events.slug, type: events.type, date: events.date, status: events.status, planId: events.planId, planCode: plans.code, ownerEmail: users.email, ownerId: events.ownerId, guests: sql<number>`(SELECT COUNT(*) FROM guests gx WHERE gx.event_id = events.id)` })
    .from(events)
    .innerJoin(users, eq(users.id, events.ownerId))
    .leftJoin(plans, eq(plans.id, events.planId))
    .where(q ? or(like(events.title, `%${q}%`), like(users.email, `%${q}%`), like(events.slug, `%${q}%`)) : undefined)
    .orderBy(desc(events.createdAt))
    .limit(200)
    .all();
  return c.json({ events: rows });
});

adminRoutes.patch('/events/:id/plan', async (c) => {
  const db = c.get('db');
  const { planId } = await body(c, z.object({ planId: z.string() }));
  if (!(await db.select().from(plans).where(eq(plans.id, planId)).get())) throw notFound('Plan');
  const r = await db.update(events).set({ planId }).where(eq(events.id, c.req.param('id'))).returning({ id: events.id });
  if (!r.length) throw notFound('Evento');
  await audit(db, actor(c), 'event.plan_change', 'event', r[0].id, { planId });
  return c.json({ ok: true, entitlements: await getEntitlements(db, r[0].id) });
});

// ---------- Finanzas (demo) ----------
adminRoutes.get('/finance', async (c) => {
  const db = c.get('db');
  const ps = await db.select({ p: purchases, eventTitle: events.title, planName: plans.name }).from(purchases).innerJoin(events, eq(events.id, purchases.eventId)).innerJoin(plans, eq(plans.id, purchases.planId)).orderBy(desc(purchases.createdAt)).limit(100).all();
  const subs = await db.select({ s: subscriptions, email: users.email, planName: plans.name }).from(subscriptions).innerJoin(users, eq(users.id, subscriptions.userId)).innerJoin(plans, eq(plans.id, subscriptions.planId)).all();
  const contribs = await db.select({ c: giftContributions, giftTitle: giftItems.title, eventTitle: events.title }).from(giftContributions).innerJoin(giftItems, eq(giftItems.id, giftContributions.giftItemId)).innerJoin(events, eq(events.id, giftItems.eventId)).orderBy(desc(giftContributions.createdAt)).limit(200).all();
  const paid = contribs.filter((x) => x.c.status === 'paid');
  const leadRows = await db
    .select({ providerId: providers.id, providerName: providers.name, feeType: agreements.feeType, feeValue: agreements.feeValue, total: count(), won: sql<number>`SUM(CASE WHEN ${leads.status} = 'won' THEN 1 ELSE 0 END)` })
    .from(leads)
    .innerJoin(providers, eq(providers.id, leads.providerId))
    .leftJoin(agreements, eq(agreements.id, leads.agreementId))
    .groupBy(providers.id, agreements.id)
    .all();
  const byProvider = new Map<string, { providerId: string; providerName: string; leads: number; won: number; perLeadFeesClp: number }>();
  for (const r of leadRows) {
    const cur = byProvider.get(r.providerId) ?? { providerId: r.providerId, providerName: r.providerName, leads: 0, won: 0, perLeadFeesClp: 0 };
    cur.leads += r.total;
    cur.won += Number(r.won ?? 0);
    if (r.feeType === 'per_lead') cur.perLeadFeesClp += r.total * (r.feeValue ?? 0);
    byProvider.set(r.providerId, cur);
  }
  return c.json({
    totals: {
      purchasesClp: ps.filter((x) => x.p.status === 'paid').reduce((s, x) => s + x.p.amountClp, 0),
      activeSubscriptions: subs.filter((x) => x.s.status === 'active' && x.s.currentPeriodEnd > new Date().toISOString()).length,
      giftsGrossClp: paid.reduce((s, x) => s + x.c.amountClp, 0),
      giftsFeesClp: paid.reduce((s, x) => s + x.c.feeClp, 0),
      giftsNetClp: paid.reduce((s, x) => s + x.c.netClp, 0),
      leadFeesClp: [...byProvider.values()].reduce((s, x) => s + x.perLeadFeesClp, 0),
    },
    purchases: ps.map(({ p, eventTitle, planName }) => ({ ...p, eventTitle, planName })),
    subscriptions: subs.map(({ s, email, planName }) => ({ ...s, email, planName })),
    contributions: contribs.map(({ c: x, giftTitle, eventTitle }) => ({ ...x, giftTitle, eventTitle })),
    leadsByProvider: [...byProvider.values()].sort((a, b) => b.leads - a.leads),
  });
});

adminRoutes.post('/contributions/:id/refund', async (c) => {
  const db = c.get('db');
  const x = await db.select().from(giftContributions).where(eq(giftContributions.id, c.req.param('id'))).get();
  if (!x) throw notFound('Aporte');
  if (x.status !== 'paid' || !x.paymentRef) throw conflict('NOT_PAID', 'Solo se pueden reembolsar aportes pagados');
  await getPaymentProvider(c.env).refund(x.paymentRef, x.amountClp);
  await db.update(giftContributions).set({ status: 'refunded' }).where(eq(giftContributions.id, x.id));
  await db.update(paymentIntents).set({ status: 'refunded' }).where(eq(paymentIntents.ref, x.paymentRef));
  await audit(db, actor(c), 'contribution.refund', 'gift_contribution', x.id, { amountClp: x.amountClp });
  return c.json({ ok: true });
});

// ---------- Configuración ----------
adminRoutes.get('/settings', async (c) => c.json({ settings: await getSettings(c.get('db')) }));

adminRoutes.put('/settings', async (c) => {
  const db = c.get('db');
  const keys = Object.keys(SETTING_DEFAULTS) as [keyof typeof SETTING_DEFAULTS, ...(keyof typeof SETTING_DEFAULTS)[]];
  const input = await body(c, z.partialRecord(z.enum(keys), z.string().max(5000)).superRefine((v, ctx) => {
    for (const k of ['gift_fee_bps', 'gift_min_contribution_clp'] as const) {
      if (v[k] !== undefined && !/^\d+$/.test(v[k]!)) ctx.addIssue({ code: 'custom', message: `${k} debe ser un entero`, path: [k] });
    }
    if (v.gift_fee_bps !== undefined && Number(v.gift_fee_bps) > 5000) ctx.addIssue({ code: 'custom', message: 'La comisión no puede superar 50%', path: ['gift_fee_bps'] });
  }));
  const before = await getSettings(db);
  for (const [key, value] of Object.entries(input)) {
    await db.insert(settings).values({ key, value: value! }).onConflictDoUpdate({ target: settings.key, set: { value: value! } });
  }
  await audit(db, actor(c), 'settings.update', 'settings', null, { before: Object.fromEntries(Object.keys(input).map((k) => [k, before[k as keyof typeof before]])), after: input });
  return c.json({ settings: await getSettings(db) });
});

// ---------- Auditoría ----------
adminRoutes.get('/audit', async (c) => {
  const db = c.get('db');
  const { entity, action } = c.req.query();
  const limit = Math.min(500, Number(c.req.query('limit') ?? 100));
  const conds = [entity ? eq(auditLog.entity, entity) : undefined, action ? like(auditLog.action, `${action}%`) : undefined].filter(Boolean);
  const rows = await db
    .select({ a: auditLog, actorEmail: users.email })
    .from(auditLog)
    .leftJoin(users, eq(users.id, auditLog.actorId))
    .where(conds.length ? and(...conds) : undefined)
    .orderBy(desc(auditLog.createdAt))
    .limit(limit)
    .all();
  return c.json({ entries: rows.map(({ a, actorEmail }) => ({ ...a, actorEmail, payload: JSON.parse(a.payloadJson) })) });
});

