import { describe, it, expect } from 'vitest';
import { env } from 'cloudflare:workers';
import { Client, loginAs, newEvent, registered, uniqueEmail } from './helpers';
import { SEED_IDS } from '../../seed/data';
import { handleScheduled } from '../../worker/cron';

async function proEvent() {
  const c = await registered();
  const ev = await newEvent(c);
  await env.DB.prepare('UPDATE events SET plan_id = ? WHERE id = ?').bind(SEED_IDS.plans.pro, ev.id).run();
  return { c, ev, base: `/api/app/events/${ev.id}` };
}

describe('colaboradores', () => {
  it('Free → 402 al invitar', async () => {
    const c = await registered();
    const ev = await newEvent(c);
    expect((await c.json('POST', `/api/app/events/${ev.id}/members`, { email: uniqueEmail() })).status).toBe(402);
  });

  it('agrega usuario existente con rol; viewer no puede escribir', async () => {
    const { c, ev, base } = await proEvent();
    const pareja = await registered();
    const r = await c.json('POST', `${base}/members`, { email: pareja.email, role: 'viewer' });
    expect(r.body.status).toBe('added');
    expect((await pareja.json('GET', base)).body.role).toBe('viewer');
    expect((await pareja.json('POST', `${base}/guests`, { fullName: 'X' })).status).toBe(403);
    await c.json('PATCH', `${base}/members/${pareja.userId}`, { role: 'collaborator' });
    expect((await pareja.json('POST', `${base}/guests`, { fullName: 'X' })).status).toBe(201);
    // El colaborador ve el evento en su lista, pero no puede invitar ni borrar el evento.
    expect((await pareja.json('GET', '/api/app/events')).body.events.some((e: any) => e.id === ev.id)).toBe(true);
    expect((await pareja.json('POST', `${base}/members`, { email: uniqueEmail() })).status).toBe(403);
    expect((await pareja.json('DELETE', base)).status).toBe(403);
  });

  it('invita un email sin cuenta: se reclama al registrarse', async () => {
    const { c, ev, base } = await proEvent();
    const email = uniqueEmail('planner');
    expect((await c.json('POST', `${base}/members`, { email })).body.status).toBe('invited');
    const nuevo = new Client();
    await nuevo.json('POST', '/api/auth/register', { email, password: 'secreto123', name: 'Planner Nueva' });
    expect((await nuevo.json('GET', base)).body.role).toBe('collaborator');
    const m = (await c.json('GET', `${base}/members`)).body;
    expect(m.invites).toHaveLength(0);
    expect(m.members.map((x: any) => x.email)).toContain(email);
    void ev;
  });
});

describe('check-in con QR', () => {
  it('lookup por token o URL del QR, marca llegada y cuenta', async () => {
    const pro = await loginAs('pro');
    const base = `/api/app/events/${SEED_IDS.events.pro}/checkin`;
    const before = (await pro.json('GET', base)).body.stats.arrived;
    const byUrl = await pro.json('POST', `${base}/lookup`, { code: `https://x.test/i/${SEED_IDS.slugs.pro}?g=demo-familia-gonzalez` });
    expect(byUrl.status).toBe(200);
    expect(byUrl.body.group.name).toContain('González');
    const ids = byUrl.body.guests.map((g: any) => g.id);
    await pro.json('POST', `${base}/mark`, { guestIds: ids, arrived: true });
    const after = (await pro.json('GET', base)).body;
    expect(after.stats.arrived).toBe(before + ids.length);
    expect(after.recent[0].groupName).toContain('González');
    await pro.json('POST', `${base}/mark`, { guestIds: ids, arrived: false });
    expect((await pro.json('POST', `${base}/lookup`, { code: 'token-falso' })).status).toBe(404);
    expect((await pro.json('GET', `${base}/search?q=Gonz`)).body.guests.length).toBeGreaterThan(0);
  });

  it('Free → 402', async () => {
    const free = await loginAs('free');
    expect((await free.json('GET', `/api/app/events/${SEED_IDS.events.free}/checkin`)).status).toBe(402);
  });
});

describe('cron de recordatorios', () => {
  it('encola grupos con pendientes de eventos Pro y no duplica', async () => {
    const { c, base } = await proEvent();
    const g = (await c.json('POST', `${base}/groups`, { name: 'Familia Pendiente', maxSeats: 2 })).body.group;
    await c.json('POST', `${base}/guests`, { fullName: 'Pepa', groupId: g.id, phone: '+56912345678' });
    const r1 = await handleScheduled(null, env);
    expect(r1.queued).toBeGreaterThan(0);
    const q = (await c.json('GET', `${base}/reminders`)).body.queue;
    expect(q).toHaveLength(1);
    expect(q[0].whatsapp).toMatch(/^https:\/\/wa\.me\/56912345678\?text=/);
    await handleScheduled(null, env);
    expect((await c.json('GET', `${base}/reminders`)).body.queue).toHaveLength(1);
    await c.json('POST', `${base}/reminders/${q[0].id}/sent`);
    expect((await c.json('GET', `${base}/reminders`)).body.queue).toHaveLength(0);
    // El evento Free no genera cola.
    const free = await loginAs('free');
    expect((await free.json('GET', `/api/app/events/${SEED_IDS.events.free}/reminders`)).status).toBe(402);
  });

  it('limpia sesiones vencidas', async () => {
    const c = await registered();
    const sid = c.cookie.split('=')[1];
    await env.DB.prepare('UPDATE sessions SET expires_at = ? WHERE id = ?').bind('2000-01-01T00:00:00.000Z', sid).run();
    await handleScheduled(null, env);
    expect(await env.DB.prepare('SELECT id FROM sessions WHERE id = ?').bind(sid).first()).toBeNull();
  });
});
