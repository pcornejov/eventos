import { Hono } from 'hono';
import { and, asc, eq, inArray, like, or } from 'drizzle-orm';
import type { AppEnv } from '../types';
import { agreements, providers } from '../db/schema';
import { notFound } from '../lib/http';
import { publicAgreement, validAgreementWhere } from '../services/providers';

/** Directorio público de la red con convenio. */
export const directoryRoutes = new Hono<AppEnv>();

const publicProvider = (p: typeof providers.$inferSelect) => ({
  id: p.id, slug: p.slug, name: p.name, category: p.category, region: p.region, commune: p.commune, description: p.description,
  logoUrl: p.logoR2Key ? `/api/media/${p.logoR2Key}` : null,
  gallery: (JSON.parse(p.galleryJson || '[]') as string[]).map((k) => `/api/media/${k}`),
  priceFromClp: p.priceFromClp,
});

directoryRoutes.get('/', async (c) => {
  const db = c.get('db');
  const { category, region, q } = c.req.query();
  const conds = [eq(providers.active, true)];
  if (category) conds.push(eq(providers.category, category));
  if (region) conds.push(eq(providers.region, region));
  if (q) conds.push(or(like(providers.name, `%${q}%`), like(providers.description, `%${q}%`))!);
  const rows = await db.select().from(providers).where(and(...conds)).orderBy(asc(providers.name)).all();
  const ags = rows.length ? await db.select().from(agreements).where(and(inArray(agreements.providerId, rows.map((r) => r.id)), validAgreementWhere())).all() : [];
  const all = await db.select({ category: providers.category, region: providers.region }).from(providers).where(eq(providers.active, true)).all();
  return c.json({
    providers: rows.map((p) => ({ ...publicProvider(p), agreement: (() => { const a = ags.find((x) => x.providerId === p.id); return a ? publicAgreement(a) : null; })() })),
    facets: { categories: [...new Set(all.map((x) => x.category))].sort(), regions: [...new Set(all.map((x) => x.region))].sort() },
  });
});

directoryRoutes.get('/:slug', async (c) => {
  const db = c.get('db');
  const p = await db.select().from(providers).where(and(eq(providers.slug, c.req.param('slug')), eq(providers.active, true))).get();
  if (!p) throw notFound('Proveedor');
  const ags = await db.select().from(agreements).where(and(eq(agreements.providerId, p.id), validAgreementWhere())).all();
  return c.json({ provider: publicProvider(p), agreements: ags.map(publicAgreement) });
});
