import { Hono } from 'hono';
import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { AppEnv } from '../types';
import type { DB } from '../db/client';
import { agreements, events, leads, providers, users } from '../db/schema';
import { badRequest, body, conflict, forbidden, notFound } from '../lib/http';
import { slugify, token, uid } from '../lib/ids';
import { leadStatusSchema, providerProfileSchema } from '../../shared/schemas';
import { putImage } from './media';
import { audit } from '../services/audit';

/** Panel del proveedor (rol provider). Todo se limita al proveedor del usuario. */
export const providerPanelRoutes = new Hono<AppEnv>();

async function myProvider(db: DB, userId: string) {
  return db.select().from(providers).where(eq(providers.userId, userId)).get();
}
async function requireMine(db: DB, userId: string) {
  const p = await myProvider(db, userId);
  if (!p) throw notFound('Perfil de proveedor');
  return p;
}
const toDto = (p: typeof providers.$inferSelect) => ({ ...p, logoUrl: p.logoR2Key ? `/api/media/${p.logoR2Key}` : null, gallery: (JSON.parse(p.galleryJson || '[]') as string[]).map((k) => ({ key: k, url: `/api/media/${k}` })) });

providerPanelRoutes.get('/me', async (c) => {
  const p = await myProvider(c.get('db'), c.get('user')!.id);
  return c.json({ provider: p ? toDto(p) : null });
});

providerPanelRoutes.post('/me', async (c) => {
  const db = c.get('db');
  const user = c.get('user')!;
  if (await myProvider(db, user.id)) throw conflict('EXISTS', 'Ya tienes un perfil de proveedor');
  const input = await body(c, providerProfileSchema);
  const id = uid();
  // Los perfiles nuevos quedan inactivos hasta que el admin los apruebe.
  await db.insert(providers).values({ id, userId: user.id, slug: `${slugify(input.name)}-${token(4)}`, ...input, active: false });
  await audit(db, user.id, 'provider.create', 'provider', id, input);
  return c.json({ provider: toDto((await myProvider(db, user.id))!) }, 201);
});

providerPanelRoutes.put('/me', async (c) => {
  const db = c.get('db');
  const p = await requireMine(db, c.get('user')!.id);
  const input = await body(c, providerProfileSchema);
  await db.update(providers).set(input).where(eq(providers.id, p.id));
  return c.json({ provider: toDto((await myProvider(db, c.get('user')!.id))!) });
});

providerPanelRoutes.post('/me/media', async (c) => {
  const db = c.get('db');
  const p = await requireMine(db, c.get('user')!.id);
  const kind = c.req.query('kind') === 'logo' ? 'logo' : 'gallery';
  const form = await c.req.formData().catch(() => null);
  const file = form?.get('file');
  if (!file || typeof file === 'string') throw badRequest('Adjunta una imagen');
  const key = await putImage(c.env.MEDIA, `providers/${p.id}`, file);
  if (kind === 'logo') await db.update(providers).set({ logoR2Key: key }).where(eq(providers.id, p.id));
  else {
    const g = JSON.parse(p.galleryJson || '[]') as string[];
    if (g.length >= 12) throw badRequest('Máximo 12 fotos');
    await db.update(providers).set({ galleryJson: JSON.stringify([...g, key]) }).where(eq(providers.id, p.id));
  }
  return c.json({ key, url: `/api/media/${key}` }, 201);
});

providerPanelRoutes.delete('/me/gallery', async (c) => {
  const db = c.get('db');
  const p = await requireMine(db, c.get('user')!.id);
  const { key } = await body(c, z.object({ key: z.string() }));
  const g = (JSON.parse(p.galleryJson || '[]') as string[]).filter((k) => k !== key);
  await db.update(providers).set({ galleryJson: JSON.stringify(g) }).where(eq(providers.id, p.id));
  await c.env.MEDIA?.delete(key).catch(() => undefined);
  return c.json({ ok: true });
});

providerPanelRoutes.get('/agreements', async (c) => {
  const db = c.get('db');
  const p = await requireMine(db, c.get('user')!.id);
  return c.json({ agreements: await db.select().from(agreements).where(eq(agreements.providerId, p.id)).orderBy(desc(agreements.validTo)).all() });
});

providerPanelRoutes.post('/agreements/:id/accept', async (c) => {
  const db = c.get('db');
  const p = await requireMine(db, c.get('user')!.id);
  const a = await db.select().from(agreements).where(eq(agreements.id, c.req.param('id'))).get();
  if (!a) throw notFound('Convenio');
  if (a.providerId !== p.id) throw forbidden();
  await db.update(agreements).set({ providerAccepted: true }).where(eq(agreements.id, a.id));
  await audit(db, c.get('user')!.id, 'agreement.accept', 'agreement', a.id);
  return c.json({ ok: true });
});

providerPanelRoutes.get('/leads', async (c) => {
  const db = c.get('db');
  const p = await requireMine(db, c.get('user')!.id);
  const rows = await db
    .select({ id: leads.id, status: leads.status, message: leads.message, createdAt: leads.createdAt, eventTitle: events.title, eventDate: events.date, eventType: events.type, organizerName: users.name, organizerEmail: users.email, agreementTitle: agreements.title })
    .from(leads)
    .innerJoin(events, eq(events.id, leads.eventId))
    .innerJoin(users, eq(users.id, events.ownerId))
    .leftJoin(agreements, eq(agreements.id, leads.agreementId))
    .where(eq(leads.providerId, p.id))
    .orderBy(desc(leads.createdAt))
    .all();
  const stats = { total: rows.length, new: 0, contacted: 0, won: 0, lost: 0 };
  for (const r of rows) stats[r.status]++;
  return c.json({ leads: rows, stats: { ...stats, conversionPct: rows.length ? Math.round((stats.won * 100) / rows.length) : 0 } });
});

providerPanelRoutes.patch('/leads/:id', async (c) => {
  const db = c.get('db');
  const p = await requireMine(db, c.get('user')!.id);
  const lead = await db.select().from(leads).where(eq(leads.id, c.req.param('id'))).get();
  if (!lead) throw notFound('Lead');
  if (lead.providerId !== p.id) throw forbidden();
  const { status } = await body(c, z.object({ status: leadStatusSchema }));
  await db.update(leads).set({ status }).where(and(eq(leads.id, lead.id), eq(leads.providerId, p.id)));
  return c.json({ lead: { ...lead, status } });
});

providerPanelRoutes.get('/leads/:id', async (c) => {
  const db = c.get('db');
  const p = await requireMine(db, c.get('user')!.id);
  const lead = await db.select().from(leads).where(eq(leads.id, c.req.param('id'))).get();
  if (!lead) throw notFound('Lead');
  if (lead.providerId !== p.id) throw forbidden();
  return c.json({ lead });
});

