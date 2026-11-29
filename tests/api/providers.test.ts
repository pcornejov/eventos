import { describe, it, expect } from 'vitest';
import { env } from 'cloudflare:workers';
import { Client, loginAs, newEvent, registered } from './helpers';
import { SEED_IDS } from '../../seed/data';

describe('directorio público', () => {
  it('lista proveedores activos con filtros por categoría y región', async () => {
    const pub = new Client();
    const all = (await pub.json('GET', '/api/public/providers')).body;
    expect(all.providers.length).toBeGreaterThanOrEqual(12);
    expect(all.facets.categories).toContain('Banquetería');
    const cat = (await pub.json('GET', '/api/public/providers?category=Fotograf%C3%ADa')).body.providers;
    expect(cat.length).toBe(2);
    expect(cat.every((p: any) => p.category === 'Fotografía')).toBe(true);
    const reg = (await pub.json('GET', '/api/public/providers?region=Biob%C3%ADo')).body.providers;
    expect(reg.every((p: any) => p.region === 'Biobío')).toBe(true);
  });

  it('un convenio vencido no se muestra', async () => {
    const pub = new Client();
    const list = (await pub.json('GET', '/api/public/providers')).body.providers;
    const cuerdas = list.find((p: any) => p.slug === 'cuerdas-del-sur');
    expect(cuerdas.agreement).toBeNull();
    const aromos = list.find((p: any) => p.slug === 'banqueteria-los-aromos');
    expect(aromos.agreement.title).toContain('10%');
    const profile = (await pub.json('GET', '/api/public/providers/cuerdas-del-sur')).body;
    expect(profile.agreements).toHaveLength(0);
    // Al vencer un convenio vigente, deja de mostrarse.
    await env.DB.prepare("UPDATE agreements SET valid_to = '2001-01-01T00:00:00.000Z' WHERE id = 'seed-agr-05'").run();
    try {
      expect((await pub.json('GET', '/api/public/providers/dj-andes-sound')).body.agreements).toHaveLength(0);
    } finally {
      await env.DB.prepare('UPDATE agreements SET valid_to = ? WHERE id = ?').bind(new Date(Date.now() + 300 * 86400_000).toISOString(), 'seed-agr-05').run();
    }
  });

  it('un convenio no aceptado por el proveedor no se muestra', async () => {
    await env.DB.prepare("UPDATE agreements SET provider_accepted = 0 WHERE id = 'seed-agr-07'").run();
    try {
      expect((await new Client().json('GET', '/api/public/providers/vina-santa-clara')).body.agreements).toHaveLength(0);
    } finally {
      await env.DB.prepare("UPDATE agreements SET provider_accepted = 1 WHERE id = 'seed-agr-07'").run();
    }
  });
});

describe('leads', () => {
  it('lead asociado a evento y convenio; el proveedor lo ve en su bandeja', async () => {
    const org = await registered();
    const ev = await newEvent(org);
    const r = await org.json('POST', `/api/app/events/${ev.id}/providers/${SEED_IDS.providerBanqueteria}/lead`, { message: 'Hola, ¿tienen fecha para marzo 2027?' });
    expect(r.status).toBe(201);
    expect(r.body.lead).toMatchObject({ eventId: ev.id, providerId: SEED_IDS.providerBanqueteria, agreementId: 'seed-agr-01', status: 'new' });
    const prov = await loginAs('provider');
    const inbox = (await prov.json('GET', '/api/provider/leads')).body;
    expect(inbox.leads.find((l: any) => l.id === r.body.lead.id)).toMatchObject({ eventTitle: 'Evento de prueba' });
    const upd = await prov.json('PATCH', `/api/provider/leads/${r.body.lead.id}`, { status: 'contacted' });
    expect(upd.body.lead.status).toBe('contacted');
  });

  it('el proveedor solo ve sus leads: ajenos → 403', async () => {
    const org = await registered();
    const ev = await newEvent(org);
    const other = (await org.json('POST', `/api/app/events/${ev.id}/providers/seed-prov-03/lead`, { message: 'Cotización de fotografía' })).body.lead;
    const prov = await loginAs('provider');
    const inbox = (await prov.json('GET', '/api/provider/leads')).body.leads;
    expect(inbox.some((l: any) => l.id === other.id)).toBe(false);
    expect((await prov.json('GET', `/api/provider/leads/${other.id}`)).status).toBe(403);
    expect((await prov.json('PATCH', `/api/provider/leads/${other.id}`, { status: 'won' })).status).toBe(403);
    expect((await prov.json('POST', '/api/provider/agreements/seed-agr-03/accept')).status).toBe(403);
    // Un organizador no puede entrar al panel de proveedor.
    expect((await org.json('GET', '/api/provider/leads')).status).toBe(403);
  });

  it('no se puede asociar un convenio vencido o de otro proveedor', async () => {
    const org = await registered();
    const ev = await newEvent(org);
    expect((await org.json('POST', `/api/app/events/${ev.id}/providers/seed-prov-06/lead`, { message: 'Hola cuarteto', agreementId: 'seed-agr-06' })).status).toBe(404);
    expect((await org.json('POST', `/api/app/events/${ev.id}/providers/seed-prov-01/lead`, { message: 'Hola banquetería', agreementId: 'seed-agr-02' })).status).toBe(404);
  });

  it('"Marcar contratado" crea un gasto vinculado al proveedor', async () => {
    const org = await registered();
    const ev = await newEvent(org);
    await org.json('POST', `/api/app/events/${ev.id}/providers/seed-prov-05/lead`, { message: 'DJ para 6 horas' });
    const h = await org.json('POST', `/api/app/events/${ev.id}/providers/seed-prov-05/hire`, { totalClp: 450_000 });
    expect(h.status).toBe(201);
    expect(h.body.expense).toMatchObject({ providerId: 'seed-prov-05', totalClp: 450_000, status: 'hired' });
    const b = (await org.json('GET', `/api/app/events/${ev.id}/budget`)).body;
    expect(b.expenses[0].providerName).toBe('DJ Andes Sound');
    expect(b.categories.map((c: any) => c.name)).toContain('Música');
    const pl = (await org.json('GET', `/api/app/events/${ev.id}/providers`)).body;
    expect(pl.leads[0].status).toBe('won');
    expect((await org.json('POST', `/api/app/events/${ev.id}/providers/seed-prov-05/hire`, { totalClp: 1 })).status).toBe(409);
  });
});

describe('panel del proveedor', () => {
  it('perfil propio, convenios y métricas', async () => {
    const prov = await loginAs('provider');
    const me = (await prov.json('GET', '/api/provider/me')).body.provider;
    expect(me.name).toBe('Banquetería Los Aromos');
    const upd = await prov.json('PUT', '/api/provider/me', { name: me.name, category: me.category, region: me.region, commune: 'Vitacura', description: 'Nueva descripción', priceFromClp: 36000 });
    expect(upd.body.provider.commune).toBe('Vitacura');
    const ags = (await prov.json('GET', '/api/provider/agreements')).body.agreements;
    expect(ags[0].providerId).toBe(me.id);
    const stats = (await prov.json('GET', '/api/provider/leads')).body.stats;
    expect(stats.total).toBeGreaterThanOrEqual(3);
  });

  it('un proveedor nuevo crea su perfil (queda pendiente de aprobación)', async () => {
    const p = await registered('provider');
    expect((await p.json('GET', '/api/provider/me')).body.provider).toBeNull();
    const r = await p.json('POST', '/api/provider/me', { name: 'Dulces Momentos', category: 'Banquetería', region: 'Maule' });
    expect(r.status).toBe(201);
    expect(r.body.provider.active).toBe(false);
    const list = (await new Client().json('GET', '/api/public/providers?q=Dulces')).body.providers;
    expect(list).toHaveLength(0);
  });
});
