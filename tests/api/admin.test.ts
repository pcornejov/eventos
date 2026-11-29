import { describe, it, expect } from 'vitest';
import { env } from 'cloudflare:workers';
import { Client, loginAs, newEvent, registered } from './helpers';
import { SEED_IDS } from '../../seed/data';

const auditCount = async () => (await env.DB.prepare('SELECT COUNT(*) AS n FROM audit_log').first<{ n: number }>())?.n ?? 0;

describe('admin: autorización', () => {
  it('solo admin: organizador y proveedor → 403, sin sesión → 401', async () => {
    const org = await registered();
    const prov = await loginAs('provider');
    for (const path of ['/api/admin/plans', '/api/admin/users', '/api/admin/finance', '/api/admin/audit', '/api/admin/settings']) {
      expect((await org.json('GET', path)).status).toBe(403);
      expect((await prov.json('GET', path)).status).toBe(403);
      expect((await new Client().json('GET', path)).status).toBe(401);
    }
    expect((await org.json('PUT', `/api/admin/plans/${SEED_IDS.plans.free}/limits`, { max_guests: 999 })).status).toBe(403);
  });
});

describe('admin: cada cambio genera audit', () => {
  it('planes y límites', async () => {
    const admin = await loginAs('admin');
    const n0 = await auditCount();
    const plans = (await admin.json('GET', '/api/admin/plans')).body.plans;
    expect(plans.find((p: any) => p.code === 'free').limits.max_guests).toBe(20);
    expect((await admin.json('PUT', `/api/admin/plans/${SEED_IDS.plans.free}/limits`, { max_guests: 25 })).status).toBe(200);
    expect((await admin.json('PATCH', `/api/admin/plans/${SEED_IDS.plans.pro}`, { priceClp: 59990 })).status).toBe(200);
    const created = await admin.json('POST', '/api/admin/plans', { code: 'empresa', name: 'Empresa', priceClp: 99990, billing: 'monthly' });
    expect(created.status).toBe(201);
    expect(await auditCount()).toBe(n0 + 3);
    const log = (await admin.json('GET', '/api/admin/audit?entity=plan&limit=5')).body.entries;
    expect(log[0].actorEmail).toBe('admin@demo.local');
    const lim = log.find((e: any) => e.action === 'plan.limits');
    expect(lim.payload).toMatchObject({ before: { max_guests: 20 }, after: { max_guests: 25 } });
    await admin.json('PUT', `/api/admin/plans/${SEED_IDS.plans.free}/limits`, { max_guests: 20 });
    await admin.json('PATCH', `/api/admin/plans/${SEED_IDS.plans.pro}`, { priceClp: 49990 });
  });

  it('plantillas, proveedores, convenios, usuarios, eventos y configuración', async () => {
    const admin = await loginAs('admin');
    let n = await auditCount();
    const step = async (method: string, path: string, data?: unknown, expected = 200) => {
      const r = await admin.json(method, path, data);
      expect(r.status, `${method} ${path} → ${JSON.stringify(r.body)}`).toBe(expected);
      expect(await auditCount()).toBe(n + 1);
      n++;
      return r.body;
    };
    await step('PATCH', '/api/admin/templates/tpl-minimal', { isPremium: true });
    await step('PATCH', '/api/admin/templates/tpl-minimal', { isPremium: false });
    const prov = await step('POST', '/api/admin/providers', { name: 'Proveedor Admin', category: 'Otros', region: 'Maule' }, 201);
    await step('PATCH', `/api/admin/providers/${prov.provider.id}`, { active: false });
    const ag = await step('POST', '/api/admin/agreements', { providerId: prov.provider.id, title: '5% de descuento', discountType: 'percent', discountValue: 5, validFrom: '2026-01-01', validTo: '2027-12-31', feeType: 'per_lead', feeValue: 2000 }, 201);
    await step('PATCH', `/api/admin/agreements/${ag.agreement.id}`, { feeValue: 2500 });
    await step('DELETE', `/api/admin/agreements/${ag.agreement.id}`);
    const org = await registered();
    await step('PATCH', `/api/admin/users/${org.userId}`, { disabled: true });
    expect((await org.json('GET', '/api/auth/me')).status).toBe(401);
    await step('PATCH', `/api/admin/users/${org.userId}`, { disabled: false });
    await step('PATCH', `/api/admin/events/${SEED_IDS.events.free}/plan`, { planId: SEED_IDS.plans.pro });
    await step('PATCH', `/api/admin/events/${SEED_IDS.events.free}/plan`, { planId: SEED_IDS.plans.free });
    await step('PUT', '/api/admin/settings', { gift_fee_bps: '400', legal_terms: 'Términos v2' });
    await step('PUT', '/api/admin/settings', { gift_fee_bps: '350' });
    expect((await admin.json('PUT', '/api/admin/settings', { gift_fee_bps: '3.5' })).status).toBe(400);
  });

  it('cambio manual de plan de un evento aplica al instante', async () => {
    const admin = await loginAs('admin');
    const c = await registered();
    const ev = await newEvent(c);
    expect((await c.json('POST', `/api/app/events/${ev.id}/tables`, { name: 'M1', capacity: 8 })).status).toBe(402);
    await admin.json('PATCH', `/api/admin/events/${ev.id}/plan`, { planId: SEED_IDS.plans.pro });
    expect((await c.json('POST', `/api/app/events/${ev.id}/tables`, { name: 'M1', capacity: 8 })).status).toBe(201);
  });

  it('el admin no puede quitarse el rol', async () => {
    const admin = await loginAs('admin');
    expect((await admin.json('PATCH', `/api/admin/users/${SEED_IDS.users.admin}`, { role: 'organizer' })).status).toBe(409);
  });
});

describe('admin: impersonar en solo lectura', () => {
  it('ve como el usuario pero no puede escribir; luego vuelve a su sesión', async () => {
    const admin = await loginAs('admin');
    const adminCookie = admin.cookie;
    const r = await admin.req('POST', `/api/admin/users/${SEED_IDS.users.pro}/impersonate`, {});
    expect(r.status).toBe(200);
    const adminSid = /admin_sid=([^;]+)/.exec(r.headers.getSetCookie().join(';'))?.[1];
    expect(adminSid).toBeTruthy();
    const me = (await admin.json('GET', '/api/auth/me')).body.user;
    expect(me.email).toBe('pro@demo.local');
    expect(me.impersonatorId).toBe(SEED_IDS.users.admin);
    expect((await admin.json('GET', `/api/app/events/${SEED_IDS.events.pro}`)).status).toBe(200);
    const w = await admin.json('POST', `/api/app/events/${SEED_IDS.events.pro}/guests`, { fullName: 'No debería' });
    expect(w.status).toBe(403);
    expect(w.body.code).toBe('READ_ONLY');
    // Volver
    const back = await admin.req('POST', '/api/auth/stop-impersonation', {}, { cookie: `${admin.cookie}; admin_sid=${adminSid}` });
    expect(back.status).toBe(200);
    expect(admin.cookie).toBe(adminCookie);
    expect((await admin.json('GET', '/api/auth/me')).body.user.email).toBe('admin@demo.local');
  });
});

describe('admin: finanzas', () => {
  it('resume compras, aportes, comisiones y leads por proveedor', async () => {
    const admin = await loginAs('admin');
    const f = (await admin.json('GET', '/api/admin/finance')).body;
    expect(f.totals.purchasesClp).toBeGreaterThanOrEqual(49990);
    expect(f.totals.giftsGrossClp).toBeGreaterThan(0);
    expect(f.totals.giftsFeesClp + f.totals.giftsNetClp).toBe(f.totals.giftsGrossClp);
    expect(f.leadsByProvider.find((p: any) => p.providerId === SEED_IDS.providerBanqueteria).leads).toBeGreaterThanOrEqual(3);
  });
});
