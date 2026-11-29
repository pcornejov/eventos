import { and, eq } from 'drizzle-orm';
import type { DB } from '../db/client';
import { events, giftContributions, paymentIntents, plans, purchases, subscriptions } from '../db/schema';
import { badRequest, HttpError, notFound } from '../lib/http';
import { token, uid } from '../lib/ids';
import { audit } from './audit';

/** Interfaz única para pasarelas (Flow / Mercado Pago en el futuro). */
export interface PaymentProvider {
  createCheckout(input: { ref: string; amountClp: number; description: string; returnUrl: string }): Promise<{ checkoutUrl: string; providerRef: string }>;
  /** Valida la autenticidad de una notificación del proveedor y la normaliza. */
  verifyWebhook(req: Request): Promise<{ providerRef: string; status: 'paid' | 'failed' }>;
  refund(providerRef: string, amountClp: number): Promise<{ ok: boolean }>;
}

const enc = new TextEncoder();
async function hmac(secret: string, msg: string) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(msg));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Proveedor simulado: el "checkout" es una página propia (/checkout/:ref) con
 * botones aprobar/rechazar, y la notificación es un POST firmado con HMAC.
 */
export class MockPaymentProvider implements PaymentProvider {
  constructor(private secret: string) {}
  async createCheckout(input: { ref: string }) {
    return { checkoutUrl: `/checkout/${input.ref}`, providerRef: input.ref };
  }
  async sign(providerRef: string, status: 'paid' | 'failed') {
    return hmac(this.secret, `${providerRef}:${status}`);
  }
  async verifyWebhook(req: Request) {
    const data = (await req.json().catch(() => null)) as { providerRef?: string; status?: string; signature?: string } | null;
    if (!data?.providerRef || (data.status !== 'paid' && data.status !== 'failed') || !data.signature) throw badRequest('Webhook inválido');
    const expected = await this.sign(data.providerRef, data.status);
    if (expected !== data.signature) throw new HttpError(401, 'BAD_SIGNATURE', 'Firma inválida');
    return { providerRef: data.providerRef, status: data.status as 'paid' | 'failed' };
  }
  async refund(_providerRef: string, _amountClp: number) {
    return { ok: true };
  }
}

export function getPaymentProvider(env: Env): MockPaymentProvider {
  // Solo existe el modo mock en la demo; aquí se elegiría Flow/Mercado Pago según PAYMENTS_MODE.
  return new MockPaymentProvider((env as unknown as { MOCK_PAYMENT_SECRET?: string }).MOCK_PAYMENT_SECRET ?? 'dev-mock-secret');
}

export async function createIntent(db: DB, provider: PaymentProvider, input: { kind: 'gift' | 'pro' | 'planner'; targetId: string; userId: string | null; amountClp: number; description: string; returnUrl: string }) {
  const ref = `mock_${token(20)}`;
  const { checkoutUrl } = await provider.createCheckout({ ref, amountClp: input.amountClp, description: input.description, returnUrl: input.returnUrl });
  await db.insert(paymentIntents).values({ ref, ...input, status: 'pending' });
  return { ref, checkoutUrl };
}

/**
 * Aplica el resultado de un pago. Idempotente: si el intent ya no está
 * pendiente, no hace nada (el mismo payment_ref dos veces = un solo efecto).
 */
export async function applyPaymentResult(db: DB, providerRef: string, status: 'paid' | 'failed') {
  const intent = await db.select().from(paymentIntents).where(eq(paymentIntents.ref, providerRef)).get();
  if (!intent) throw notFound('Pago');
  if (intent.status !== 'pending') return { intent, applied: false };
  // Marca el intent primero con una condición: solo un webhook concurrente "gana".
  const won = await db
    .update(paymentIntents)
    .set({ status, completedAt: new Date().toISOString() })
    .where(and(eq(paymentIntents.ref, providerRef), eq(paymentIntents.status, 'pending')))
    .returning({ ref: paymentIntents.ref });
  if (won.length === 0) return { intent, applied: false };

  if (intent.kind === 'gift') {
    await db.update(giftContributions).set({ status }).where(eq(giftContributions.paymentRef, providerRef));
  } else if (intent.kind === 'pro') {
    await db.update(purchases).set({ status }).where(eq(purchases.providerRef, providerRef));
    if (status === 'paid') {
      const p = await db.select().from(purchases).where(eq(purchases.providerRef, providerRef)).get();
      if (p) {
        await db.update(events).set({ planId: p.planId }).where(eq(events.id, p.eventId));
        await audit(db, intent.userId, 'event.upgrade', 'event', p.eventId, { planId: p.planId, ref: providerRef });
      }
    }
  } else if (intent.kind === 'planner' && status === 'paid' && intent.userId) {
    const end = new Date(Date.now() + 30 * 86400_000).toISOString();
    const existing = await db.select().from(subscriptions).where(eq(subscriptions.userId, intent.userId)).get();
    if (existing) await db.update(subscriptions).set({ status: 'active', planId: intent.targetId, currentPeriodEnd: end }).where(eq(subscriptions.id, existing.id));
    else await db.insert(subscriptions).values({ id: uid(), userId: intent.userId, planId: intent.targetId, status: 'active', currentPeriodEnd: end });
    await audit(db, intent.userId, 'subscription.activate', 'subscription', intent.userId, { planId: intent.targetId });
  }
  return { intent: { ...intent, status }, applied: true };
}

export async function planByCode(db: DB, code: string) {
  const p = await db.select().from(plans).where(and(eq(plans.code, code), eq(plans.active, true))).get();
  if (!p) throw notFound('Plan');
  return p;
}
