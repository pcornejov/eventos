import { Hono } from 'hono';
import { and, asc, eq, inArray } from 'drizzle-orm';
import type { AppEnv } from '../types';
import type { DB } from '../db/client';
import { budgetCategories, expenses, paymentsOut, providers } from '../db/schema';
import { body, conflict, notFound } from '../lib/http';
import { uid } from '../lib/ids';
import { requireEntitlement } from '../middleware/entitlement';
import { budgetCategorySchema, expenseSchema, paymentOutSchema } from '../../shared/schemas';
import { budgetSummary, expenseBalance, upcomingPayments } from '../../shared/budget';

export const budgetRoutes = new Hono<AppEnv>();

const iso = (d: string) => new Date(d).toISOString();

async function getExpense(db: DB, eventId: string, id: string) {
  const e = await db.select().from(expenses).where(and(eq(expenses.id, id), eq(expenses.eventId, eventId))).get();
  if (!e) throw notFound('Gasto');
  return e;
}

async function assertCategory(db: DB, eventId: string, categoryId: string | null | undefined) {
  if (!categoryId) return;
  const c = await db.select({ id: budgetCategories.id }).from(budgetCategories).where(and(eq(budgetCategories.id, categoryId), eq(budgetCategories.eventId, eventId))).get();
  if (!c) throw notFound('Categoría');
}

async function assertProvider(db: DB, providerId: string | null | undefined) {
  if (!providerId) return;
  const p = await db.select({ id: providers.id }).from(providers).where(eq(providers.id, providerId)).get();
  if (!p) throw notFound('Proveedor');
}

/** La suma de abonos programados no puede superar el total del gasto. */
async function assertScheduleFits(db: DB, expenseId: string, total: number, excludePaymentId?: string, adding = 0) {
  const pays = await db.select().from(paymentsOut).where(eq(paymentsOut.expenseId, expenseId)).all();
  const scheduled = pays.filter((p) => p.id !== excludePaymentId).reduce((s, p) => s + p.amountClp, 0) + adding;
  if (scheduled > total) {
    throw conflict('PAYMENTS_EXCEED_TOTAL', `Los abonos (${scheduled}) superan el total del gasto (${total})`, { scheduled, total });
  }
}

budgetRoutes.get('/', async (c) => {
  const db = c.get('db');
  const event = c.get('event');
  const cats = await db.select().from(budgetCategories).where(eq(budgetCategories.eventId, event.id)).orderBy(asc(budgetCategories.sort), asc(budgetCategories.name)).all();
  const rows = await db.select({ e: expenses, providerName: providers.name, providerSlug: providers.slug }).from(expenses).leftJoin(providers, eq(providers.id, expenses.providerId)).where(eq(expenses.eventId, event.id)).all();
  const exps = rows.map((r) => r.e);
  const pays = exps.length ? await db.select().from(paymentsOut).where(inArray(paymentsOut.expenseId, exps.map((e) => e.id))).orderBy(asc(paymentsOut.dueDate)).all() : [];
  return c.json({
    categories: cats,
    expenses: rows.map(({ e, providerName, providerSlug }) => ({ ...e, providerName, providerSlug, payments: pays.filter((p) => p.expenseId === e.id), ...expenseBalance(e, pays) })),
    summary: budgetSummary(cats, exps, pays),
    upcoming: upcomingPayments(pays, new Date(), 15).map((p) => ({ ...p, description: exps.find((e) => e.id === p.expenseId)?.description ?? '' })),
  });
});

// ---- Categorías ----
budgetRoutes.post('/categories', async (c) => {
  const db = c.get('db');
  const input = await body(c, budgetCategorySchema);
  const id = uid();
  await db.insert(budgetCategories).values({ id, eventId: c.get('event').id, name: input.name, estimatedClp: input.estimatedClp, sort: input.sort ?? 99 });
  return c.json({ category: await db.select().from(budgetCategories).where(eq(budgetCategories.id, id)).get() }, 201);
});

budgetRoutes.patch('/categories/:id', async (c) => {
  const db = c.get('db');
  const where = and(eq(budgetCategories.id, c.req.param('id')), eq(budgetCategories.eventId, c.get('event').id));
  const input = await body(c, budgetCategorySchema.partial());
  const r = await db.update(budgetCategories).set(input).where(where).returning();
  if (!r.length) throw notFound('Categoría');
  return c.json({ category: r[0] });
});

budgetRoutes.delete('/categories/:id', async (c) => {
  const db = c.get('db');
  const r = await db.delete(budgetCategories).where(and(eq(budgetCategories.id, c.req.param('id')), eq(budgetCategories.eventId, c.get('event').id))).returning({ id: budgetCategories.id });
  if (!r.length) throw notFound('Categoría');
  return c.json({ ok: true });
});

// ---- Gastos ----
budgetRoutes.post('/expenses', async (c) => {
  const db = c.get('db');
  const event = c.get('event');
  const input = await body(c, expenseSchema);
  await assertCategory(db, event.id, input.categoryId);
  await assertProvider(db, input.providerId);
  const id = uid();
  await db.insert(expenses).values({ id, eventId: event.id, description: input.description, categoryId: input.categoryId ?? null, providerId: input.providerId ?? null, totalClp: input.totalClp, status: input.status });
  return c.json({ expense: await getExpense(db, event.id, id) }, 201);
});

budgetRoutes.patch('/expenses/:id', async (c) => {
  const db = c.get('db');
  const event = c.get('event');
  const e = await getExpense(db, event.id, c.req.param('id'));
  const input = await body(c, expenseSchema.partial());
  await assertCategory(db, event.id, input.categoryId);
  await assertProvider(db, input.providerId);
  if (input.totalClp !== undefined && input.totalClp < e.totalClp) await assertScheduleFits(db, e.id, input.totalClp);
  await db.update(expenses).set(input).where(eq(expenses.id, e.id));
  return c.json({ expense: await getExpense(db, event.id, e.id) });
});

budgetRoutes.delete('/expenses/:id', async (c) => {
  const db = c.get('db');
  const e = await getExpense(db, c.get('event').id, c.req.param('id'));
  await db.delete(expenses).where(eq(expenses.id, e.id));
  return c.json({ ok: true });
});

// ---- Abonos (Pro: presupuesto completo) ----
budgetRoutes.post('/expenses/:id/payments', requireEntitlement('feature_budget_full'), async (c) => {
  const db = c.get('db');
  const e = await getExpense(db, c.get('event').id, c.req.param('id'));
  const input = await body(c, paymentOutSchema);
  await assertScheduleFits(db, e.id, e.totalClp, undefined, input.amountClp);
  const id = uid();
  await db.insert(paymentsOut).values({ id, expenseId: e.id, amountClp: input.amountClp, dueDate: iso(input.dueDate), paidAt: input.paidAt ? iso(input.paidAt) : null, method: input.method ?? null });
  await syncPaidStatus(db, e.id);
  return c.json({ payment: await db.select().from(paymentsOut).where(eq(paymentsOut.id, id)).get() }, 201);
});

budgetRoutes.patch('/payments/:pid', requireEntitlement('feature_budget_full'), async (c) => {
  const db = c.get('db');
  const event = c.get('event');
  const p = await db.select({ p: paymentsOut, e: expenses }).from(paymentsOut).innerJoin(expenses, eq(expenses.id, paymentsOut.expenseId)).where(and(eq(paymentsOut.id, c.req.param('pid')), eq(expenses.eventId, event.id))).get();
  if (!p) throw notFound('Abono');
  const input = await body(c, paymentOutSchema.partial());
  if (input.amountClp !== undefined) await assertScheduleFits(db, p.e.id, p.e.totalClp, p.p.id, input.amountClp);
  await db.update(paymentsOut).set({
    ...(input.amountClp !== undefined ? { amountClp: input.amountClp } : {}),
    ...(input.dueDate ? { dueDate: iso(input.dueDate) } : {}),
    ...(input.paidAt !== undefined ? { paidAt: input.paidAt ? iso(input.paidAt) : null } : {}),
    ...(input.method !== undefined ? { method: input.method } : {}),
  }).where(eq(paymentsOut.id, p.p.id));
  await syncPaidStatus(db, p.e.id);
  return c.json({ payment: await db.select().from(paymentsOut).where(eq(paymentsOut.id, p.p.id)).get() });
});

budgetRoutes.delete('/payments/:pid', requireEntitlement('feature_budget_full'), async (c) => {
  const db = c.get('db');
  const p = await db.select({ id: paymentsOut.id, expenseId: paymentsOut.expenseId }).from(paymentsOut).innerJoin(expenses, eq(expenses.id, paymentsOut.expenseId)).where(and(eq(paymentsOut.id, c.req.param('pid')), eq(expenses.eventId, c.get('event').id))).get();
  if (!p) throw notFound('Abono');
  await db.delete(paymentsOut).where(eq(paymentsOut.id, p.id));
  await syncPaidStatus(db, p.expenseId);
  return c.json({ ok: true });
});

/** Un gasto contratado pasa a "pagado" cuando los abonos pagados cubren el total (y vuelve si se desmarca). */
async function syncPaidStatus(db: DB, expenseId: string) {
  const e = await db.select().from(expenses).where(eq(expenses.id, expenseId)).get();
  if (!e || e.status === 'quote') return;
  const pays = await db.select().from(paymentsOut).where(eq(paymentsOut.expenseId, expenseId)).all();
  const { pending } = expenseBalance(e, pays);
  const status = pending === 0 && e.totalClp > 0 ? 'paid' : 'hired';
  if (status !== e.status) await db.update(expenses).set({ status }).where(eq(expenses.id, expenseId));
}
