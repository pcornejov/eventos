import { Hono } from 'hono';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import type { AppEnv } from '../types';
import { paymentIntents } from '../db/schema';
import { body, notFound } from '../lib/http';
import { applyPaymentResult, getPaymentProvider } from '../services/payments';

export const paymentRoutes = new Hono<AppEnv>();

/** Webhook del proveedor (firmado). */
paymentRoutes.post('/webhook', async (c) => {
  const provider = getPaymentProvider(c.env);
  const { providerRef, status } = await provider.verifyWebhook(c.req.raw);
  const r = await applyPaymentResult(c.get('db'), providerRef, status);
  return c.json({ ok: true, applied: r.applied, status: r.intent.status });
});

// ---- Checkout simulado (solo PAYMENTS_MODE=mock) ----
paymentRoutes.get('/mock/:ref', async (c) => {
  const i = await c.get('db').select().from(paymentIntents).where(eq(paymentIntents.ref, c.req.param('ref'))).get();
  if (!i) throw notFound('Pago');
  return c.json({ intent: { ref: i.ref, kind: i.kind, amountClp: i.amountClp, description: i.description, returnUrl: i.returnUrl, status: i.status } });
});

/** Simula que la pasarela notifica el resultado: firma el payload y lo pasa por el mismo webhook. */
paymentRoutes.post('/mock/:ref/complete', async (c) => {
  if (c.env.PAYMENTS_MODE !== 'mock') throw notFound('Ruta');
  const { approve } = await body(c, z.object({ approve: z.boolean() }));
  const provider = getPaymentProvider(c.env);
  const ref = c.req.param('ref');
  const status = approve ? 'paid' : 'failed';
  const req = new Request('http://internal/webhook', { method: 'POST', body: JSON.stringify({ providerRef: ref, status, signature: await provider.sign(ref, status) }) });
  const verified = await provider.verifyWebhook(req);
  const r = await applyPaymentResult(c.get('db'), verified.providerRef, verified.status);
  return c.json({ ok: true, status: r.intent.status, returnUrl: r.intent.returnUrl });
});
