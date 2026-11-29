import { Hono } from 'hono';
import { and, eq, inArray } from 'drizzle-orm';
import type { AppEnv } from '../types';
import { budgetCategories, checklistItems, expenses, giftContributions, giftItems, guests, paymentsOut, providers } from '../db/schema';
import { budgetSummary, upcomingPayments } from '../../shared/budget';
import { countGuestSeats, getEntitlements } from '../services/plans';

export const summaryRoutes = new Hono<AppEnv>();

summaryRoutes.get('/', async (c) => {
  const db = c.get('db');
  const event = c.get('event');
  const gs = await db.select({ rsvpStatus: guests.rsvpStatus, isChild: guests.isChild, checkedInAt: guests.checkedInAt, tableId: guests.tableId, rsvpAt: guests.rsvpAt }).from(guests).where(eq(guests.eventId, event.id)).all();
  const rsvp = { total: gs.length, yes: 0, no: 0, maybe: 0, pending: 0, children: 0, seated: 0, checkedIn: 0 };
  for (const g of gs) {
    rsvp[g.rsvpStatus]++;
    if (g.isChild) rsvp.children++;
    if (g.tableId) rsvp.seated++;
    if (g.checkedInAt) rsvp.checkedIn++;
  }
  // Respuestas por día (últimos 30 días) para el gráfico del funnel.
  const byDay = new Map<string, number>();
  for (const g of gs) if (g.rsvpAt) { const d = g.rsvpAt.slice(0, 10); byDay.set(d, (byDay.get(d) ?? 0) + 1); }

  const cats = await db.select().from(budgetCategories).where(eq(budgetCategories.eventId, event.id)).orderBy(budgetCategories.sort).all();
  const exps = await db.select({ e: expenses, providerName: providers.name }).from(expenses).leftJoin(providers, eq(providers.id, expenses.providerId)).where(eq(expenses.eventId, event.id)).all();
  const pays = exps.length ? await db.select().from(paymentsOut).where(inArray(paymentsOut.expenseId, exps.map((x) => x.e.id))).all() : [];
  const budget = budgetSummary(cats, exps.map((x) => x.e), pays);
  const expById = new Map(exps.map((x) => [x.e.id, x]));
  const upcoming = upcomingPayments(pays, new Date(), 15).map((p) => ({ ...p, description: expById.get(p.expenseId)?.e.description ?? '', providerName: expById.get(p.expenseId)?.providerName ?? null }));

  const items = await db.select({ id: giftItems.id, targetClp: giftItems.targetClp }).from(giftItems).where(eq(giftItems.eventId, event.id)).all();
  const contribs = items.length ? await db.select().from(giftContributions).where(and(inArray(giftContributions.giftItemId, items.map((i) => i.id)), eq(giftContributions.status, 'paid'))).all() : [];
  const gifts = {
    items: items.length,
    contributions: contribs.length,
    raised: contribs.reduce((s, x) => s + x.amountClp, 0),
    net: contribs.reduce((s, x) => s + x.netClp, 0),
    target: items.reduce((s, i) => s + i.targetClp, 0),
  };

  const cl = await db.select({ doneAt: checklistItems.doneAt, dueDate: checklistItems.dueDate, title: checklistItems.title, id: checklistItems.id }).from(checklistItems).where(eq(checklistItems.eventId, event.id)).all();
  const nowIso = new Date().toISOString();
  const checklist = {
    total: cl.length,
    done: cl.filter((x) => x.doneAt).length,
    overdue: cl.filter((x) => !x.doneAt && x.dueDate && x.dueDate < nowIso).length,
    next: cl.filter((x) => !x.doneAt).sort((a, b) => (a.dueDate ?? '9').localeCompare(b.dueDate ?? '9')).slice(0, 5),
  };

  const ent = await getEntitlements(db, event.id);
  return c.json({
    event: { id: event.id, title: event.title, date: event.date, slug: event.slug },
    plan: ent.plan,
    limits: ent.limits,
    seats: await countGuestSeats(db, event.id),
    rsvp,
    rsvpByDay: [...byDay.entries()].sort().slice(-30).map(([date, count]) => ({ date, count })),
    budget,
    upcoming,
    gifts,
    checklist,
  });
});
