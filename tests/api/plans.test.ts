import { describe, it, expect } from 'vitest';
import { env } from 'cloudflare:workers';
import { loginAs, newEvent, registered } from './helpers';
import { runSeed } from './seed-runner';
import { getDb } from '../../worker/db/client';
import { getEntitlements, countGuestSeats } from '../../worker/services/plans';
import { SEED_IDS } from '../../seed/data';

async function addGuests(c: Awaited<ReturnType<typeof registered>>, eventId: string, n: number) {
  for (let i = 0; i < n; i++) {
    const r = await c.json('POST', `/api/app/events/${eventId}/guests`, { fullName: `Invitado ${i + 1}` });
    if (r.status !== 201) throw new Error(`guest ${i} → ${r.status} ${JSON.stringify(r.body)}`);
  }
}

describe('planes y entitlements', () => {
  it('Free: el invitado 21 → 402 PLAN_LIMIT', async () => {
    const c = await registered();
    const ev = await newEvent(c);
    await addGuests(c, ev.id, 20);
    const r = await c.json('POST', `/api/app/events/${ev.id}/guests`, { fullName: 'El número 21' });
    expect(r.status).toBe(402);
    expect(r.body).toMatchObject({ code: 'PLAN_LIMIT', limit: 20, current: 20 });
  });

  it('los cupos de acompañantes cuentan para el límite', async () => {
    const c = await registered();
    const ev = await newEvent(c);
    const g = await c.json('POST', `/api/app/events/${ev.id}/groups`, { name: 'Familia Soto', maxSeats: 18 });
    expect(g.status).toBe(201);
    // Ocupar cupos ya reservados no consume nuevos.
    await c.json('POST', `/api/app/events/${ev.id}/guests`, { fullName: 'Ana Soto', groupId: g.body.group.id });
    await addGuests(c, ev.id, 2);
    expect(await countGuestSeats(getDb(env.DB), ev.id)).toBe(20);
    const r = await c.json('POST', `/api/app/events/${ev.id}/guests`, { fullName: 'Uno más' });
    expect(r.status).toBe(402);
    const big = await c.json('POST', `/api/app/events/${ev.id}/groups`, { name: 'Otra familia', maxSeats: 2 });
    expect(big.status).toBe(402);
  });

  it('cambiar max_guests en BD cambia el límite sin tocar código', async () => {
    const c = await registered();
    const ev = await newEvent(c);
    await addGuests(c, ev.id, 20);
    await env.DB.prepare("UPDATE plan_limits SET value = 22 WHERE plan_id = ? AND key = 'max_guests'").bind(SEED_IDS.plans.free).run();
    try {
      expect((await c.json('POST', `/api/app/events/${ev.id}/guests`, { fullName: '21' })).status).toBe(201);
      expect((await c.json('POST', `/api/app/events/${ev.id}/guests`, { fullName: '22' })).status).toBe(201);
      const r = await c.json('POST', `/api/app/events/${ev.id}/guests`, { fullName: '23' });
      expect(r.status).toBe(402);
      expect(r.body.limit).toBe(22);
    } finally {
      await env.DB.prepare("UPDATE plan_limits SET value = 20 WHERE plan_id = ? AND key = 'max_guests'").bind(SEED_IDS.plans.free).run();
    }
  });

  it('un evento Pro no tiene límite de invitados', async () => {
    const c = await registered();
    const ev = await newEvent(c);
    await env.DB.prepare('UPDATE events SET plan_id = ? WHERE id = ?').bind(SEED_IDS.plans.pro, ev.id).run();
    const ent = await getEntitlements(getDb(env.DB), ev.id);
    expect(ent.plan.code).toBe('pro');
    expect(ent.limits.max_guests).toBe(-1);
    await addGuests(c, ev.id, 25);
    const r = await c.json('POST', `/api/app/events/${ev.id}/groups`, { name: 'Gran familia', maxSeats: 40 });
    expect(r.status).toBe(201);
  });

  it('suscripción Planner vigente aplica a los eventos del owner', async () => {
    const c = await registered();
    const ev = await newEvent(c);
    await env.DB.prepare("INSERT INTO subscriptions (id, user_id, plan_id, status, current_period_end) VALUES (?, ?, ?, 'active', ?)")
      .bind(crypto.randomUUID(), c.userId, SEED_IDS.plans.planner, new Date(Date.now() + 86400_000 * 30).toISOString()).run();
    const ent = await getEntitlements(getDb(env.DB), ev.id);
    expect(ent.plan.code).toBe('planner');
    expect(ent.source).toBe('subscription');
    // Planner permite varios eventos.
    await newEvent(c, { title: 'Segundo evento' });
  });

  it('Free permite 1 evento activo', async () => {
    const c = await registered();
    await newEvent(c);
    const r = await c.json('POST', '/api/app/events', { type: 'birthday', title: 'Otro evento', date: '2027-01-01' });
    expect(r.status).toBe(402);
    expect(r.body.key).toBe('max_events');
  });

  it('features bloqueadas en Free: plantilla premium → 402', async () => {
    const c = await registered();
    const r = await c.json('POST', '/api/app/events', { type: 'wedding', title: 'Con plantilla premium', date: '2027-01-01', templateId: 'tpl-jardin' });
    expect(r.status).toBe(402);
  });

  it('el seed es idempotente', async () => {
    const tables = ['users', 'plans', 'plan_limits', 'templates', 'providers', 'agreements', 'events', 'guest_groups', 'guests', 'tables', 'expenses', 'payments_out', 'gift_items', 'gift_contributions', 'checklist_items', 'leads', 'settings'];
    const snapshot = async () => {
      const out: Record<string, number> = {};
      for (const t of tables) out[t] = ((await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${t}`).first<{ n: number }>())?.n) ?? 0;
      return out;
    };
    await runSeed();
    const a = await snapshot();
    await runSeed();
    const b = await snapshot();
    expect(b).toEqual(a);
    expect(a.templates).toBe(6);
    expect(a.providers).toBe(12);
    const pro = await env.DB.prepare('SELECT COUNT(*) AS n FROM guests WHERE event_id = ?').bind(SEED_IDS.events.pro).first<{ n: number }>();
    expect(pro?.n).toBe(120);
    const free = await env.DB.prepare('SELECT COUNT(*) AS n FROM guests WHERE event_id = ?').bind(SEED_IDS.events.free).first<{ n: number }>();
    expect(free?.n).toBe(18);
  });

  it('las cuentas demo pueden iniciar sesión', async () => {
    for (const who of ['admin', 'free', 'pro', 'provider'] as const) await loginAs(who);
  });
});
