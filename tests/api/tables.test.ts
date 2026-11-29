import { describe, it, expect } from 'vitest';
import { env } from 'cloudflare:workers';
import { newEvent, registered } from './helpers';
import { SEED_IDS } from '../../seed/data';

async function setup() {
  const c = await registered();
  const ev = await newEvent(c);
  await env.DB.prepare('UPDATE events SET plan_id = ? WHERE id = ?').bind(SEED_IDS.plans.pro, ev.id).run();
  const base = `/api/app/events/${ev.id}`;
  const guest = async (name: string, rsvpStatus = 'yes') => (await c.json('POST', `${base}/guests`, { fullName: name, rsvpStatus })).body.guest;
  return { c, ev, base, guest };
}

describe('mesas', () => {
  it('Free → 402 en todo el módulo', async () => {
    const c = await registered();
    const ev = await newEvent(c);
    const r = await c.json('POST', `/api/app/events/${ev.id}/tables`, { name: 'Mesa 1', capacity: 8 });
    expect(r.status).toBe(402);
    expect(r.body).toMatchObject({ code: 'PLAN_LIMIT', key: 'feature_tables' });
    expect((await c.json('GET', `/api/app/events/${ev.id}/tables`)).status).toBe(402);
  });

  it('capacidad excedida → 409', async () => {
    const { c, base, guest } = await setup();
    const t = (await c.json('POST', `${base}/tables`, { name: 'Mesa chica', capacity: 2 })).body.table;
    const [a, b, d] = [await guest('A'), await guest('B'), await guest('D')];
    expect((await c.json('PUT', `${base}/tables/assign`, { guestId: a.id, tableId: t.id })).status).toBe(200);
    expect((await c.json('PUT', `${base}/tables/assign`, { guestId: b.id, tableId: t.id })).status).toBe(200);
    const r = await c.json('PUT', `${base}/tables/assign`, { guestId: d.id, tableId: t.id });
    expect(r.status).toBe(409);
    expect(r.body.code).toBe('TABLE_FULL');
    // Reducir capacidad por debajo de los sentados → 409
    expect((await c.json('PATCH', `${base}/tables/${t.id}`, { capacity: 1 })).status).toBe(409);
  });

  it('un invitado no puede quedar en dos mesas (asignar a otra lo mueve)', async () => {
    const { c, base, guest } = await setup();
    const t1 = (await c.json('POST', `${base}/tables`, { name: 'Mesa 1', capacity: 8 })).body.table;
    const t2 = (await c.json('POST', `${base}/tables`, { name: 'Mesa 2', capacity: 8 })).body.table;
    const a = await guest('Ana');
    await c.json('PUT', `${base}/tables/assign`, { guestId: a.id, tableId: t1.id });
    await c.json('PUT', `${base}/tables/assign`, { guestId: a.id, tableId: t2.id });
    const data = (await c.json('GET', `${base}/tables`)).body;
    const seatedIn = data.guests.filter((g: any) => g.id === a.id).map((g: any) => g.tableId);
    expect(seatedIn).toEqual([t2.id]);
    const r = await env.DB.prepare('SELECT COUNT(*) AS n FROM guests WHERE id = ? AND table_id IS NOT NULL').bind(a.id).first<{ n: number }>();
    expect(r?.n).toBe(1);
  });

  it('solo se sientan invitados confirmados', async () => {
    const { c, base, guest } = await setup();
    const t = (await c.json('POST', `${base}/tables`, { name: 'Mesa', capacity: 8 })).body.table;
    const p = await guest('Pendiente', 'pending');
    expect((await c.json('PUT', `${base}/tables/assign`, { guestId: p.id, tableId: t.id })).body.code).toBe('NOT_CONFIRMED');
  });

  it('reglas juntos/separados generan advertencias (no bloquean)', async () => {
    const { c, base, guest } = await setup();
    const t1 = (await c.json('POST', `${base}/tables`, { name: 'Mesa 1', capacity: 8 })).body.table;
    const t2 = (await c.json('POST', `${base}/tables`, { name: 'Mesa 2', capacity: 8 })).body.table;
    const [a, b, x, y] = [await guest('Ana'), await guest('Beto'), await guest('Xavi'), await guest('Yeni')];
    await c.json('POST', `${base}/tables/rules`, { guestAId: a.id, guestBId: b.id, rule: 'together' });
    await c.json('POST', `${base}/tables/rules`, { guestAId: x.id, guestBId: y.id, rule: 'apart' });
    for (const [g, t] of [[a, t1], [b, t2], [x, t1], [y, t1]] as const) {
      expect((await c.json('PUT', `${base}/tables/assign`, { guestId: g.id, tableId: t.id })).status).toBe(200);
    }
    const w = (await c.json('GET', `${base}/tables`)).body.warnings;
    expect(w.map((x: any) => x.rule).sort()).toEqual(['apart', 'together']);
  });

  it('mover, rotar y eliminar mesa libera a sus invitados', async () => {
    const { c, base, guest } = await setup();
    const t = (await c.json('POST', `${base}/tables`, { name: 'Mesa', capacity: 8, shape: 'rect' })).body.table;
    const moved = await c.json('PATCH', `${base}/tables/${t.id}`, { x: 300, y: 120, rotation: 45 });
    expect(moved.body.table).toMatchObject({ x: 300, y: 120, rotation: 45 });
    const a = await guest('Ana');
    await c.json('PUT', `${base}/tables/assign`, { guestId: a.id, tableId: t.id });
    await c.json('DELETE', `${base}/tables/${t.id}`);
    const g = await env.DB.prepare('SELECT table_id FROM guests WHERE id = ?').bind(a.id).first<{ table_id: string | null }>();
    expect(g?.table_id).toBeNull();
  });
});
