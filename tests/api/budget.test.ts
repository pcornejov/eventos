import { describe, it, expect } from 'vitest';
import { env } from 'cloudflare:workers';
import { loginAs, newEvent, registered } from './helpers';
import { SEED_IDS } from '../../seed/data';

async function proEvent() {
  const c = await registered();
  const ev = await newEvent(c);
  await env.DB.prepare('UPDATE events SET plan_id = ? WHERE id = ?').bind(SEED_IDS.plans.pro, ev.id).run();
  return { c, ev, base: `/api/app/events/${ev.id}/budget` };
}

describe('presupuesto API', () => {
  it('gasto con 2 abonos actualiza el resumen y el KPI', async () => {
    const { c, ev, base } = await proEvent();
    const cat = (await c.json('POST', `${base}/categories`, { name: 'Banquetería', estimatedClp: 2_000_000 })).body.category;
    const exp = (await c.json('POST', `${base}/expenses`, { description: 'Menú 100 pax', categoryId: cat.id, totalClp: 1_500_000, status: 'hired' })).body.expense;
    const tomorrow = new Date(Date.now() + 86400_000).toISOString();
    const later = new Date(Date.now() + 60 * 86400_000).toISOString();
    expect((await c.json('POST', `${base}/expenses/${exp.id}/payments`, { amountClp: 500_000, dueDate: tomorrow, paidAt: tomorrow })).status).toBe(201);
    const p2 = await c.json('POST', `${base}/expenses/${exp.id}/payments`, { amountClp: 1_000_000, dueDate: later });
    expect(p2.status).toBe(201);
    const b = (await c.json('GET', base)).body;
    expect(b.summary.totals).toMatchObject({ estimated: 2_000_000, committed: 1_500_000, paid: 500_000, pending: 1_000_000, usedPct: 75 });
    expect(b.expenses[0]).toMatchObject({ paid: 500_000, pending: 1_000_000 });
    const s = (await c.json('GET', `/api/app/events/${ev.id}/summary`)).body;
    expect(s.budget.totals.usedPct).toBe(75);
    // Pagar el segundo abono → gasto pasa a "pagado".
    await c.json('PATCH', `${base}/payments/${p2.body.payment.id}`, { paidAt: new Date().toISOString() });
    const b2 = (await c.json('GET', base)).body;
    expect(b2.expenses[0].status).toBe('paid');
    expect(b2.summary.totals.pending).toBe(0);
  });

  it('los abonos no pueden superar el total (409)', async () => {
    const { c, base } = await proEvent();
    const exp = (await c.json('POST', `${base}/expenses`, { description: 'DJ', totalClp: 300_000 })).body.expense;
    await c.json('POST', `${base}/expenses/${exp.id}/payments`, { amountClp: 200_000, dueDate: '2027-01-01' });
    const r = await c.json('POST', `${base}/expenses/${exp.id}/payments`, { amountClp: 100_001, dueDate: '2027-02-01' });
    expect(r.status).toBe(409);
  });

  it('rechaza montos con decimales o negativos', async () => {
    const { c, base } = await proEvent();
    expect((await c.json('POST', `${base}/expenses`, { description: 'X', totalClp: 1000.5 })).status).toBe(400);
    expect((await c.json('POST', `${base}/expenses`, { description: 'X', totalClp: -1 })).status).toBe(400);
    expect((await c.json('POST', `${base}/categories`, { name: 'X', estimatedClp: 0.1 })).status).toBe(400);
  });

  it('Free: presupuesto simple sí, abonos → 402', async () => {
    const c = await registered();
    const ev = await newEvent(c);
    const base = `/api/app/events/${ev.id}/budget`;
    const exp = await c.json('POST', `${base}/expenses`, { description: 'Torta', totalClp: 80_000 });
    expect(exp.status).toBe(201);
    const r = await c.json('POST', `${base}/expenses/${exp.body.expense.id}/payments`, { amountClp: 10_000, dueDate: '2027-01-01' });
    expect(r.status).toBe(402);
  });

  it('el seed Pro tiene vencimientos próximos', async () => {
    const c = await loginAs('pro');
    const s = (await c.json('GET', `/api/app/events/${SEED_IDS.events.pro}/summary`)).body;
    expect(s.upcoming.length).toBeGreaterThan(0);
    expect(s.rsvp.total).toBe(120);
    expect(s.gifts.raised).toBeGreaterThan(0);
  });
});

describe('checklist API', () => {
  it('CRUD y marcar como hecha', async () => {
    const c = await registered();
    const ev = await newEvent(c);
    const base = `/api/app/events/${ev.id}/checklist`;
    const item = (await c.json('POST', base, { title: 'Comprar argollas', dueDate: '2027-01-15', category: 'Detalles' })).body.item;
    const done = await c.json('PATCH', `${base}/${item.id}`, { done: true });
    expect(done.body.item.doneAt).toBeTruthy();
    const undone = await c.json('PATCH', `${base}/${item.id}`, { done: false });
    expect(undone.body.item.doneAt).toBeNull();
    expect((await c.json('DELETE', `${base}/${item.id}`)).status).toBe(200);
  });

  it('las fechas de la plantilla son relativas al día del evento', async () => {
    const c = await registered();
    const ev = await newEvent(c, { type: 'wedding', date: '2027-03-20T20:00:00.000Z' });
    const items = (await c.json('GET', `/api/app/events/${ev.id}/checklist`)).body.items;
    const invit = items.find((i: any) => i.title === 'Enviar invitaciones');
    expect(invit.dueDate).toBe('2026-12-20T20:00:00.000Z'); // 90 días antes
  });
});
