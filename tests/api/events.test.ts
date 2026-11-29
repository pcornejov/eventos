import { describe, it, expect } from 'vitest';
import { env } from 'cloudflare:workers';
import { Client, loginAs, newEvent, registered } from './helpers';
import { SEED_IDS } from '../../seed/data';

describe('eventos', () => {
  it('CRUD de eventos', async () => {
    const c = await registered();
    const ev = await newEvent(c, { title: 'Matrimonio Ana & Luis', venueName: 'Casona' });
    const list = await c.json('GET', '/api/app/events');
    expect(list.body.events.map((e: any) => e.id)).toContain(ev.id);
    const got = await c.json('GET', `/api/app/events/${ev.id}`);
    expect(got.status).toBe(200);
    expect(got.body.entitlements.plan.code).toBe('free');
    expect(got.body.role).toBe('owner');
    const upd = await c.json('PATCH', `/api/app/events/${ev.id}`, { title: 'Matrimonio Ana y Luis' });
    expect(upd.body.event.title).toBe('Matrimonio Ana y Luis');
    const inv = await c.json('PUT', `/api/app/events/${ev.id}/invitation`, { headline: 'Ana & Luis', message: 'Te esperamos', primaryColor: '#123456' });
    expect(inv.status).toBe(200);
    const del = await c.json('DELETE', `/api/app/events/${ev.id}`);
    expect(del.status).toBe(200);
    expect((await c.json('GET', `/api/app/events/${ev.id}`)).status).toBe(404);
  });

  it('crear un evento genera su checklist desde la plantilla', async () => {
    const c = await registered();
    const ev = await newEvent(c, { type: 'birthday' });
    const r = await c.json('GET', `/api/app/events/${ev.id}/checklist`);
    expect(r.body.items.length).toBeGreaterThan(3);
  });

  it('un usuario no ve eventos ajenos (404)', async () => {
    const a = await registered();
    const b = await registered();
    const ev = await newEvent(a);
    expect((await b.json('GET', `/api/app/events/${ev.id}`)).status).toBe(404);
    expect((await b.json('POST', `/api/app/events/${ev.id}/guests`, { fullName: 'X' })).status).toBe(404);
  });

  it('valida datos de entrada', async () => {
    const c = await registered();
    const r = await c.json('POST', '/api/app/events', { type: 'fiesta', title: 'x', date: 'mañana' });
    expect(r.status).toBe(400);
  });
});

describe('invitados', () => {
  it('CRUD de grupos e invitados y edición masiva', async () => {
    const c = await registered();
    const ev = await newEvent(c);
    const base = `/api/app/events/${ev.id}`;
    const g = await c.json('POST', `${base}/groups`, { name: 'Familia Pérez', side: 'bride', maxSeats: 3 });
    expect(g.status).toBe(201);
    expect(g.body.group.token).toHaveLength(12);
    const a = await c.json('POST', `${base}/guests`, { fullName: 'Juan Pérez', groupId: g.body.group.id, diet: 'Vegana', tags: ['Familia'] });
    const b = await c.json('POST', `${base}/guests`, { fullName: 'Pía Pérez', groupId: g.body.group.id, isChild: true });
    expect(a.status).toBe(201);
    const p = await c.json('PATCH', `${base}/guests/${a.body.guest.id}`, { phone: '+56911112222', rsvpStatus: 'yes' });
    expect(p.body.guest.rsvpStatus).toBe('yes');
    const bulk = await c.json('POST', `${base}/guests/bulk`, { ids: [a.body.guest.id, b.body.guest.id], patch: { addTag: 'VIP' } });
    expect(bulk.status).toBe(200);
    const list = await c.json('GET', `${base}/guests`);
    expect(list.body.guests).toHaveLength(2);
    expect(list.body.guests.every((x: any) => x.tags.includes('VIP'))).toBe(true);
    const groups = await c.json('GET', `${base}/groups`);
    expect(groups.body.groups[0]).toMatchObject({ name: 'Familia Pérez', members: 2, confirmed: 1 });
    expect((await c.json('DELETE', `${base}/guests/${b.body.guest.id}`)).status).toBe(200);
    const del = await c.json('POST', `${base}/guests/bulk`, { ids: [a.body.guest.id], delete: true });
    expect(del.body.affected).toBe(1);
  });

  it('importa CSV de 50 filas (evento Pro) y exporta', async () => {
    const c = await registered();
    const ev = await newEvent(c);
    await env.DB.prepare('UPDATE events SET plan_id = ? WHERE id = ?').bind(SEED_IDS.plans.pro, ev.id).run();
    const header = 'nombre,grupo,lado,email,telefono,nino,dieta,etiquetas';
    const rows = Array.from({ length: 50 }, (_, i) => `"Invitado ${i + 1}, Jr",Familia ${Math.floor(i / 5)},${i % 2 ? 'novio' : 'novia'},i${i}@x.cl,+5691234${String(i).padStart(4, '0')},${i % 10 === 0 ? 'si' : ''},${i % 7 === 0 ? 'Vegana' : ''},Amigos|Colegio`);
    const csv = [header, ...rows].join('\n');
    const r = await c.json('POST', `/api/app/events/${ev.id}/guests/import`, { csv });
    expect(r.status).toBe(201);
    expect(r.body.imported).toBe(50);
    expect(r.body.groupsCreated).toBe(10);
    const list = await c.json('GET', `/api/app/events/${ev.id}/guests`);
    expect(list.body.guests).toHaveLength(50);
    expect(list.body.guests.find((g: any) => g.fullName === 'Invitado 1, Jr').tags).toEqual(['Amigos', 'Colegio']);
    const exp = await c.req('GET', `/api/app/events/${ev.id}/guests/export.csv`);
    expect(exp.headers.get('content-type')).toContain('text/csv');
    const text = await exp.text();
    expect(text.trim().split(/\r?\n/)).toHaveLength(51);
    expect(text).toContain('"Invitado 1, Jr"');
  });

  it('CSV en Free que excede el límite → 402 y no importa nada', async () => {
    const c = await registered();
    const ev = await newEvent(c);
    const csv = ['nombre', ...Array.from({ length: 21 }, (_, i) => `Persona ${i}`)].join('\n');
    const r = await c.json('POST', `/api/app/events/${ev.id}/guests/import`, { csv });
    expect(r.status).toBe(402);
    const list = await c.json('GET', `/api/app/events/${ev.id}/guests`);
    expect(list.body.guests).toHaveLength(0);
  });
});

describe('RSVP público', () => {
  async function setup() {
    const c = await registered();
    const ev = await newEvent(c, { title: 'Boda de Prueba' });
    const base = `/api/app/events/${ev.id}`;
    const g = (await c.json('POST', `${base}/groups`, { name: 'Familia Rojas', maxSeats: 3 })).body.group;
    const a = (await c.json('POST', `${base}/guests`, { fullName: 'Ana Rojas', groupId: g.id })).body.guest;
    const b = (await c.json('POST', `${base}/guests`, { fullName: 'Beto Rojas', groupId: g.id })).body.guest;
    const q = (await c.json('POST', `${base}/questions`, { label: '¿Alergias?', type: 'text' })).body.question;
    return { c, ev, g, a, b, q, base };
  }

  it('token válido: muestra el grupo y confirma', async () => {
    const { c, ev, g, a, b, q, base } = await setup();
    const pub = new Client();
    const inv = await pub.json('GET', `/api/public/invitations/${ev.slug}?g=${g.token}`);
    expect(inv.status).toBe(200);
    expect(inv.body.group.name).toBe('Familia Rojas');
    expect(inv.body.group.guests).toHaveLength(2);
    expect(inv.body.questions).toHaveLength(1);
    const r = await pub.json('POST', `/api/public/rsvp/${g.token}`, {
      attendees: [{ guestId: a.id, status: 'yes' }, { guestId: b.id, status: 'no' }],
      companions: [{ fullName: 'Carla (pareja de Beto)' }],
      answers: [{ questionId: q.id, answer: 'Maní' }],
    });
    expect(r.status).toBe(200);
    expect(r.body.confirmed).toBe(2);
    const list = (await c.json('GET', `${base}/guests`)).body.guests;
    expect(list.filter((x: any) => x.rsvpStatus === 'yes')).toHaveLength(2);
    expect(list).toHaveLength(3);
  });

  it('token inválido → 404', async () => {
    const { ev } = await setup();
    const pub = new Client();
    expect((await pub.json('POST', '/api/public/rsvp/token-falso', { attendees: [] })).status).toBe(404);
    const inv = await pub.json('GET', `/api/public/invitations/${ev.slug}?g=token-falso`);
    expect(inv.body.group).toBeNull();
    expect(inv.body.groupTokenInvalid).toBe(true);
  });

  it('no permite exceder los cupos del grupo (409)', async () => {
    const { g, a, b } = await setup();
    const pub = new Client();
    const r = await pub.json('POST', `/api/public/rsvp/${g.token}`, {
      attendees: [{ guestId: a.id, status: 'yes' }, { guestId: b.id, status: 'yes' }],
      companions: [{ fullName: 'Extra 1' }, { fullName: 'Extra 2' }],
    });
    expect(r.status).toBe(409);
    expect(r.body.code).toBe('SEATS_EXCEEDED');
  });

  it('no permite responder por invitados de otro grupo', async () => {
    const { g, base, c } = await setup();
    const other = (await c.json('POST', `${base}/guests`, { fullName: 'Sin grupo' })).body.guest;
    const r = await new Client().json('POST', `/api/public/rsvp/${g.token}`, { attendees: [{ guestId: other.id, status: 'yes' }] });
    expect(r.status).toBe(404);
  });
});

describe('/i/:slug', () => {
  it('responde HTML con og:title del evento', async () => {
    const res = await new Client().req('GET', `/i/${SEED_IDS.slugs.pro}`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/html');
    const html = await res.text();
    expect(html).toMatch(/<meta property="og:title" content="Camila &amp; Diego"/);
    expect(html).toContain('og:description');
    expect(html).toContain('__INVITE__');
  });

  it('con token muestra el grupo en la descripción', async () => {
    const html = await (await new Client().req('GET', `/i/${SEED_IDS.slugs.pro}?g=demo-familia-gonzalez`)).text();
    expect(html).toMatch(/Invitación para Familia González/);
  });

  it('slug inexistente → 404', async () => {
    expect((await new Client().req('GET', '/i/no-existe')).status).toBe(404);
  });
});

describe('links de WhatsApp', () => {
  it('genera wa.me por grupo y exige Pro para recordatorios', async () => {
    const free = await loginAs('free');
    const links = await free.json('GET', `/api/app/events/${SEED_IDS.events.free}/links`);
    expect(links.status).toBe(200);
    expect(links.body.links[0].whatsapp).toMatch(/^https:\/\/wa\.me\//);
    expect(links.body.links[0].url).toContain(`/i/${SEED_IDS.slugs.free}?g=`);
    expect((await free.json('GET', `/api/app/events/${SEED_IDS.events.free}/links?pending=1`)).status).toBe(402);
    const pro = await loginAs('pro');
    const rem = await pro.json('GET', `/api/app/events/${SEED_IDS.events.pro}/links?pending=1`);
    expect(rem.status).toBe(200);
    expect(rem.body.links.length).toBeGreaterThan(0);
    expect(rem.body.links.every((l: any) => l.pending > 0 || l.members === 0)).toBe(true);
  });
});
