import { Hono } from 'hono';
import { and, desc, eq } from 'drizzle-orm';
import type { AppEnv } from '../types';
import { agreements, budgetCategories, expenses, leads, providers } from '../db/schema';
import { body, conflict, notFound } from '../lib/http';
import { uid } from '../lib/ids';
import { hireSchema, leadCreateSchema } from '../../shared/schemas';
import { validAgreementWhere } from '../services/providers';
import { audit } from '../services/audit';

/** Proveedores desde el panel del evento: cotizaciones (leads) y contrataciones. */
export const eventProviderRoutes = new Hono<AppEnv>();

eventProviderRoutes.get('/', async (c) => {
  const db = c.get('db');
  const event = c.get('event');
  const ls = await db
    .select({ id: leads.id, status: leads.status, message: leads.message, createdAt: leads.createdAt, providerId: providers.id, providerName: providers.name, providerSlug: providers.slug, category: providers.category, agreementTitle: agreements.title, agreementCode: agreements.code })
    .from(leads)
    .innerJoin(providers, eq(providers.id, leads.providerId))
    .leftJoin(agreements, eq(agreements.id, leads.agreementId))
    .where(eq(leads.eventId, event.id))
    .orderBy(desc(leads.createdAt))
    .all();
  const hired = await db
    .select({ expenseId: expenses.id, providerId: expenses.providerId, totalClp: expenses.totalClp, status: expenses.status, description: expenses.description })
    .from(expenses)
    .where(eq(expenses.eventId, event.id))
    .all();
  return c.json({ leads: ls, hired: hired.filter((h) => h.providerId) });
});

eventProviderRoutes.post('/:providerId/lead', async (c) => {
  const db = c.get('db');
  const event = c.get('event');
  const p = await db.select().from(providers).where(and(eq(providers.id, c.req.param('providerId')), eq(providers.active, true))).get();
  if (!p) throw notFound('Proveedor');
  const input = await body(c, leadCreateSchema);
  let agreementId: string | null;
  if (input.agreementId) {
    const a = await db.select().from(agreements).where(and(eq(agreements.id, input.agreementId), eq(agreements.providerId, p.id), validAgreementWhere())).get();
    if (!a) throw notFound('Convenio');
    agreementId = a.id;
  } else {
    // Si el proveedor tiene un convenio vigente, el lead queda asociado a él.
    agreementId = (await db.select({ id: agreements.id }).from(agreements).where(and(eq(agreements.providerId, p.id), validAgreementWhere())).get())?.id ?? null;
  }
  const id = uid();
  await db.insert(leads).values({ id, providerId: p.id, eventId: event.id, agreementId, message: input.message, status: 'new' });
  await audit(db, c.get('user')!.id, 'lead.create', 'lead', id, { providerId: p.id, eventId: event.id });
  return c.json({ lead: await db.select().from(leads).where(eq(leads.id, id)).get() }, 201);
});

/** "Marcar contratado": crea un gasto vinculado al proveedor (y marca su lead como ganado). */
eventProviderRoutes.post('/:providerId/hire', async (c) => {
  const db = c.get('db');
  const event = c.get('event');
  const p = await db.select().from(providers).where(eq(providers.id, c.req.param('providerId'))).get();
  if (!p) throw notFound('Proveedor');
  const input = await body(c, hireSchema);
  const existing = await db.select({ id: expenses.id }).from(expenses).where(and(eq(expenses.eventId, event.id), eq(expenses.providerId, p.id))).get();
  if (existing) throw conflict('ALREADY_HIRED', `${p.name} ya está registrado como gasto`);
  let categoryId = input.categoryId ?? null;
  if (!categoryId) {
    // Busca o crea una categoría con el nombre de la categoría del proveedor.
    const cat = await db.select().from(budgetCategories).where(and(eq(budgetCategories.eventId, event.id), eq(budgetCategories.name, p.category))).get();
    categoryId = cat?.id ?? null;
    if (!categoryId) {
      categoryId = uid();
      await db.insert(budgetCategories).values({ id: categoryId, eventId: event.id, name: p.category, estimatedClp: 0, sort: 50 });
    }
  }
  const id = uid();
  await db.insert(expenses).values({ id, eventId: event.id, categoryId, providerId: p.id, description: input.description || p.name, totalClp: input.totalClp, status: 'hired' });
  await db.update(leads).set({ status: 'won' }).where(and(eq(leads.eventId, event.id), eq(leads.providerId, p.id)));
  await audit(db, c.get('user')!.id, 'provider.hire', 'expense', id, { providerId: p.id });
  return c.json({ expense: await db.select().from(expenses).where(eq(expenses.id, id)).get() }, 201);
});
