import { Hono } from 'hono';
import { and, desc, eq, inArray } from 'drizzle-orm';
import type { AppEnv } from '../types';
import type { DB } from '../db/client';
import { events, giftContributions, giftItems } from '../db/schema';
import { body, badRequest, conflict, notFound } from '../lib/http';
import { uid } from '../lib/ids';
import { requireEntitlement } from '../middleware/entitlement';
import { contributeSchema, giftItemSchema } from '../../shared/schemas';
import { giftFee } from '../../shared/gifts';
import { getEntitlements } from '../services/plans';
import { getSettingInt } from '../services/settings';
import { createIntent, getPaymentProvider } from '../services/payments';
import { putImage } from './media';

export async function giftItemsWithProgress(db: DB, eventId: string) {
  const items = await db.select().from(giftItems).where(eq(giftItems.eventId, eventId)).all();
  const contribs = items.length ? await db.select().from(giftContributions).where(and(inArray(giftContributions.giftItemId, items.map((i) => i.id)), eq(giftContributions.status, 'paid'))).all() : [];
  return items.map((i) => {
    const mine = contribs.filter((c) => c.giftItemId === i.id);
    const raised = mine.reduce((s, c) => s + c.amountClp, 0);
    return { ...i, imageUrl: i.imageR2Key ? `/api/media/${i.imageR2Key}` : null, raised, net: mine.reduce((s, c) => s + c.netClp, 0), contributions: mine.length, remaining: Math.max(0, i.targetClp - raised), completed: i.type === 'item' && raised >= i.targetClp };
  });
}

// ---------- Panel del organizador ----------
export const giftAdminRoutes = new Hono<AppEnv>();
giftAdminRoutes.use('*', requireEntitlement('feature_gifts'));

giftAdminRoutes.get('/', async (c) => {
  const db = c.get('db');
  const event = c.get('event');
  const items = await giftItemsWithProgress(db, event.id);
  const contributions = items.length
    ? await db.select({ c: giftContributions, title: giftItems.title }).from(giftContributions).innerJoin(giftItems, eq(giftItems.id, giftContributions.giftItemId)).where(eq(giftItems.eventId, event.id)).orderBy(desc(giftContributions.createdAt)).all()
    : [];
  const paid = contributions.filter((x) => x.c.status === 'paid');
  return c.json({
    items,
    contributions: contributions.map(({ c: x, title }) => ({ ...x, giftTitle: title })),
    totals: { raised: paid.reduce((s, x) => s + x.c.amountClp, 0), fees: paid.reduce((s, x) => s + x.c.feeClp, 0), net: paid.reduce((s, x) => s + x.c.netClp, 0) },
    feeBps: await getSettingInt(db, 'gift_fee_bps'),
    minContributionClp: await getSettingInt(db, 'gift_min_contribution_clp'),
  });
});

giftAdminRoutes.post('/', async (c) => {
  const db = c.get('db');
  const input = await body(c, giftItemSchema);
  const id = uid();
  await db.insert(giftItems).values({ id, eventId: c.get('event').id, ...input, description: input.description ?? null, minContributionClp: input.minContributionClp ?? null });
  return c.json({ item: await db.select().from(giftItems).where(eq(giftItems.id, id)).get() }, 201);
});

giftAdminRoutes.patch('/:giftId', async (c) => {
  const db = c.get('db');
  const input = await body(c, giftItemSchema.partial());
  const r = await db.update(giftItems).set(input).where(and(eq(giftItems.id, c.req.param('giftId')), eq(giftItems.eventId, c.get('event').id))).returning();
  if (!r.length) throw notFound('Regalo');
  return c.json({ item: r[0] });
});

giftAdminRoutes.post('/:giftId/image', async (c) => {
  const db = c.get('db');
  const event = c.get('event');
  const g = await db.select().from(giftItems).where(and(eq(giftItems.id, c.req.param('giftId')), eq(giftItems.eventId, event.id))).get();
  if (!g) throw notFound('Regalo');
  const form = await c.req.formData().catch(() => null);
  const file = form?.get('file');
  if (!file || typeof file === 'string') throw badRequest('Adjunta una imagen');
  const key = await putImage(c.env.MEDIA, `gifts/${event.id}`, file);
  await db.update(giftItems).set({ imageR2Key: key }).where(eq(giftItems.id, g.id));
  return c.json({ imageUrl: `/api/media/${key}` });
});

giftAdminRoutes.delete('/:giftId', async (c) => {
  const db = c.get('db');
  const id = c.req.param('giftId');
  const paid = await db.select({ id: giftContributions.id }).from(giftContributions).where(and(eq(giftContributions.giftItemId, id), eq(giftContributions.status, 'paid'))).get();
  if (paid) throw conflict('HAS_CONTRIBUTIONS', 'Este regalo ya tiene aportes y no se puede eliminar');
  const r = await db.delete(giftItems).where(and(eq(giftItems.id, id), eq(giftItems.eventId, c.get('event').id))).returning({ id: giftItems.id });
  if (!r.length) throw notFound('Regalo');
  return c.json({ ok: true });
});

// ---------- Página pública /r/:slug ----------
export const registryRoutes = new Hono<AppEnv>();

async function registryEvent(db: DB, slug: string) {
  const ev = await db.select().from(events).where(eq(events.slug, slug)).get();
  if (!ev || ev.status !== 'active') throw notFound('Lista de regalos');
  const ent = await getEntitlements(db, ev.id);
  if (!(ent.limits.feature_gifts ?? 0)) throw notFound('Lista de regalos');
  return ev;
}

registryRoutes.get('/:slug', async (c) => {
  const db = c.get('db');
  const ev = await registryEvent(db, c.req.param('slug'));
  const inv = JSON.parse(ev.invitationJson || '{}') as { headline?: string; primaryColor?: string };
  return c.json({
    event: { title: inv.headline || ev.title, date: ev.date, slug: ev.slug, primaryColor: inv.primaryColor ?? null, coverUrl: ev.coverR2Key ? `/api/media/${ev.coverR2Key}` : null },
    items: (await giftItemsWithProgress(db, ev.id)).map(({ net: _net, imageR2Key: _k, ...i }) => i),
    feeBps: await getSettingInt(db, 'gift_fee_bps'),
    minContributionClp: await getSettingInt(db, 'gift_min_contribution_clp'),
  });
});

registryRoutes.post('/:slug/contribute', async (c) => {
  const db = c.get('db');
  const ev = await registryEvent(db, c.req.param('slug'));
  const input = await body(c, contributeSchema);
  const item = await db.select().from(giftItems).where(and(eq(giftItems.id, input.giftItemId), eq(giftItems.eventId, ev.id))).get();
  if (!item) throw notFound('Regalo');
  const globalMin = await getSettingInt(db, 'gift_min_contribution_clp');
  const min = Math.max(globalMin, item.minContributionClp ?? 0);
  if (input.amountClp < min) throw badRequest(`El aporte mínimo es $${min.toLocaleString('es-CL')}`);
  if (item.type === 'item') {
    const progress = (await giftItemsWithProgress(db, ev.id)).find((i) => i.id === item.id)!;
    if (progress.remaining <= 0) throw conflict('GIFT_COMPLETED', 'Este regalo ya fue completado');
    if (input.amountClp > progress.remaining) throw badRequest(`Faltan solo $${progress.remaining.toLocaleString('es-CL')} para completar este regalo`);
  }
  const { fee, net } = giftFee(input.amountClp, await getSettingInt(db, 'gift_fee_bps'));
  const origin = new URL(c.req.url).origin;
  const contributionId = uid();
  const { ref, checkoutUrl } = await createIntent(db, getPaymentProvider(c.env), {
    kind: 'gift', targetId: contributionId, userId: null, amountClp: input.amountClp,
    description: `Aporte a "${item.title}" · ${ev.title}`, returnUrl: `${origin}/r/${ev.slug}?gracias=1`,
  });
  await db.insert(giftContributions).values({ id: contributionId, giftItemId: item.id, contributorName: input.contributorName, message: input.message ?? null, amountClp: input.amountClp, feeClp: fee, netClp: net, status: 'pending', paymentRef: ref });
  return c.json({ checkoutUrl, ref, fee, net }, 201);
});
