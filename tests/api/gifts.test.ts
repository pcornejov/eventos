import { describe, it, expect } from 'vitest';
import { env } from 'cloudflare:workers';
import { Client, newEvent, registered } from './helpers';
import { giftFee } from '../../shared/gifts';
import { MockPaymentProvider } from '../../worker/services/payments';
import { SEED_IDS } from '../../seed/data';

describe('comisión de regalos (CLP)', () => {
  it('redondeo half-up a peso entero', () => {
    expect(giftFee(10000, 350)).toEqual({ fee: 350, net: 9650 });
    expect(giftFee(12345, 350)).toEqual({ fee: 432, net: 11913 }); // 432,075 → 432
    expect(giftFee(10, 350)).toEqual({ fee: 0, net: 10 }); // 0,35 → 0
    expect(giftFee(15, 350)).toEqual({ fee: 1, net: 14 }); // 0,525 → 1
    expect(giftFee(100000, 0)).toEqual({ fee: 0, net: 100000 });
    expect(giftFee(33333, 333)).toEqual({ fee: 1110, net: 32223 }); // 1109,99 → 1110
    expect(() => giftFee(10.5, 350)).toThrow();
  });
});

async function proEventWithGift() {
  const c = await registered();
  const ev = await newEvent(c, { title: 'Boda con regalos' });
  await env.DB.prepare('UPDATE events SET plan_id = ? WHERE id = ?').bind(SEED_IDS.plans.pro, ev.id).run();
  const fund = (await c.json('POST', `/api/app/events/${ev.id}/gifts`, { title: 'Luna de miel', type: 'fund', targetClp: 1_000_000, minContributionClp: 10_000 })).body.item;
  const item = (await c.json('POST', `/api/app/events/${ev.id}/gifts`, { title: 'Tostadora', type: 'item', targetClp: 40_000 })).body.item;
  return { c, ev, fund, item };
}

async function webhook(ref: string, status: 'paid' | 'failed', signature?: string) {
  const p = new MockPaymentProvider('dev-mock-secret');
  return new Client().json('POST', '/api/payments/webhook', { providerRef: ref, status, signature: signature ?? (await p.sign(ref, status)) });
}

describe('lista de regalos y pagos mock', () => {
  it('Free no puede crear regalos (402) y su lista pública no existe', async () => {
    const c = await registered();
    const ev = await newEvent(c);
    expect((await c.json('POST', `/api/app/events/${ev.id}/gifts`, { title: 'X', type: 'fund', targetClp: 1000 })).status).toBe(402);
    expect((await new Client().json('GET', `/api/public/registry/${ev.slug}`)).status).toBe(404);
  });

  it('aporte completo: checkout → webhook → pagado con fee y neto según configuración', async () => {
    const { c, ev, fund } = await proEventWithGift();
    await env.DB.prepare("UPDATE settings SET value = '500' WHERE key = 'gift_fee_bps'").run();
    try {
      const pub = new Client();
      const reg = await pub.json('GET', `/api/public/registry/${ev.slug}`);
      expect(reg.body.items).toHaveLength(2);
      const r = await pub.json('POST', `/api/public/registry/${ev.slug}/contribute`, { giftItemId: fund.id, contributorName: 'Tía Rosa', message: '¡Felicidades!', amountClp: 50_001 });
      expect(r.status).toBe(201);
      expect(r.body.checkoutUrl).toBe(`/checkout/${r.body.ref}`);
      expect(r.body).toMatchObject({ fee: 2500, net: 47501 }); // 2500,05 → 2500
      const before = (await c.json('GET', `/api/app/events/${ev.id}/gifts`)).body;
      expect(before.totals.raised).toBe(0);
      const w = await webhook(r.body.ref, 'paid');
      expect(w.body).toMatchObject({ applied: true, status: 'paid' });
      const after = (await c.json('GET', `/api/app/events/${ev.id}/gifts`)).body;
      expect(after.totals).toEqual({ raised: 50_001, fees: 2500, net: 47_501 });
      expect(after.items.find((i: any) => i.id === fund.id).raised).toBe(50_001);
    } finally {
      await env.DB.prepare("UPDATE settings SET value = '350' WHERE key = 'gift_fee_bps'").run();
    }
  });

  it('webhook idempotente: el mismo payment_ref dos veces = un aporte', async () => {
    const { c, ev, fund } = await proEventWithGift();
    const r = await new Client().json('POST', `/api/public/registry/${ev.slug}/contribute`, { giftItemId: fund.id, contributorName: 'Primo', amountClp: 20_000 });
    const w1 = await webhook(r.body.ref, 'paid');
    const w2 = await webhook(r.body.ref, 'paid');
    expect(w1.body.applied).toBe(true);
    expect(w2.body.applied).toBe(false);
    const g = (await c.json('GET', `/api/app/events/${ev.id}/gifts`)).body;
    expect(g.contributions.filter((x: any) => x.status === 'paid')).toHaveLength(1);
    expect(g.totals.raised).toBe(20_000);
    const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM gift_contributions WHERE payment_ref = ?').bind(r.body.ref).first<{ n: number }>();
    expect(n?.n).toBe(1);
  });

  it('firma inválida → 401; rechazo → aporte fallido', async () => {
    const { c, ev, fund } = await proEventWithGift();
    const r = await new Client().json('POST', `/api/public/registry/${ev.slug}/contribute`, { giftItemId: fund.id, contributorName: 'Amigo', amountClp: 15_000 });
    expect((await webhook(r.body.ref, 'paid', 'firma-falsa')).status).toBe(401);
    const done = await new Client().json('POST', `/api/payments/mock/${r.body.ref}/complete`, { approve: false });
    expect(done.body.status).toBe('failed');
    expect((await c.json('GET', `/api/app/events/${ev.id}/gifts`)).body.totals.raised).toBe(0);
  });

  it('respeta aporte mínimo (global y del regalo) y el saldo de un ítem', async () => {
    const { ev, fund, item } = await proEventWithGift();
    const pub = new Client();
    expect((await pub.json('POST', `/api/public/registry/${ev.slug}/contribute`, { giftItemId: fund.id, contributorName: 'Ana', amountClp: 9_999 })).status).toBe(400);
    expect((await pub.json('POST', `/api/public/registry/${ev.slug}/contribute`, { giftItemId: item.id, contributorName: 'Ana', amountClp: 4_999 })).status).toBe(400);
    expect((await pub.json('POST', `/api/public/registry/${ev.slug}/contribute`, { giftItemId: item.id, contributorName: 'Ana', amountClp: 40_001 })).status).toBe(400);
    const ok = await pub.json('POST', `/api/public/registry/${ev.slug}/contribute`, { giftItemId: item.id, contributorName: 'Ana', amountClp: 40_000 });
    await webhook(ok.body.ref, 'paid');
    expect((await pub.json('POST', `/api/public/registry/${ev.slug}/contribute`, { giftItemId: item.id, contributorName: 'Beto', amountClp: 5_000 })).status).toBe(409);
  });
});

describe('compra de Pro con el mock', () => {
  it('upgrade Free → Pro libera el límite de 20 al instante', async () => {
    const c = await registered();
    const ev = await newEvent(c);
    for (let i = 0; i < 20; i++) await c.json('POST', `/api/app/events/${ev.id}/guests`, { fullName: `G${i}` });
    expect((await c.json('POST', `/api/app/events/${ev.id}/guests`, { fullName: 'G21' })).status).toBe(402);
    const co = await c.json('POST', `/api/app/events/${ev.id}/billing/checkout`, { plan: 'pro' });
    expect(co.status).toBe(201);
    const done = await new Client().json('POST', `/api/payments/mock/${co.body.ref}/complete`, { approve: true });
    expect(done.body.status).toBe('paid');
    const detail = await c.json('GET', `/api/app/events/${ev.id}`);
    expect(detail.body.entitlements.plan.code).toBe('pro');
    expect((await c.json('POST', `/api/app/events/${ev.id}/guests`, { fullName: 'G21' })).status).toBe(201);
    // No se puede volver a comprar.
    expect((await c.json('POST', `/api/app/events/${ev.id}/billing/checkout`, { plan: 'pro' })).status).toBe(409);
    // Repetir la notificación no duplica nada.
    const again = await new Client().json('POST', `/api/payments/mock/${co.body.ref}/complete`, { approve: true });
    expect(again.body.status).toBe('paid');
    const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM purchases WHERE event_id = ? AND status = 'paid'").bind(ev.id).first<{ n: number }>();
    expect(n?.n).toBe(1);
  });

  it('suscripción Planner activa varios eventos', async () => {
    const c = await registered();
    await newEvent(c);
    const co = await c.json('POST', '/api/app/subscription/checkout');
    await new Client().json('POST', `/api/payments/mock/${co.body.ref}/complete`, { approve: true });
    const ev2 = await c.json('POST', '/api/app/events', { type: 'birthday', title: 'Segundo evento', date: '2027-02-02' });
    expect(ev2.status).toBe(201);
  });
});
