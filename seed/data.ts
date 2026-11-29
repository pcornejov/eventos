/**
 * Seed de demo: genera sentencias SQL idempotentes (IDs deterministas +
 * ON CONFLICT DO NOTHING). Los usuarios demo se "upsertean" para que las
 * contraseñas coincidan siempre con seed/.demo-credentials.
 *
 * Funciona tanto en Node (seed/build.ts) como dentro de workerd (tests).
 */
import { hashPassword } from '../worker/services/auth';
import { CHECKLIST_TEMPLATES, dueDateFor } from '../shared/checklist';
import { LIMIT_KEYS, UNLIMITED, type LimitKey } from '../shared/plans';

export interface SeedOptions {
  passwords: { admin: string; free: string; pro: string; provider: string };
  /** Fecha de referencia (por defecto ahora). */
  now?: Date;
}

type Val = string | number | boolean | null | undefined;
const q = (v: Val): string => {
  if (v === null || v === undefined) return 'NULL';
  if (typeof v === 'boolean') return v ? '1' : '0';
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : 'NULL';
  return `'${v.replace(/'/g, "''")}'`;
};

function insert(table: string, row: Record<string, Val>, onConflict = 'ON CONFLICT DO NOTHING') {
  const cols = Object.keys(row);
  return `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map((c) => q(row[c])).join(', ')}) ${onConflict}`;
}

// PRNG determinista (mulberry32) para que el seed sea reproducible.
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FIRST = ['Camila', 'Diego', 'Valentina', 'Matías', 'Sofía', 'Benjamín', 'Javiera', 'Vicente', 'Isidora', 'Tomás', 'Antonia', 'Joaquín', 'Florencia', 'Martín', 'Catalina', 'Agustín', 'Fernanda', 'Lucas', 'Josefa', 'Cristóbal', 'Constanza', 'Felipe', 'Trinidad', 'Sebastián', 'Emilia', 'Nicolás', 'Amanda', 'Gabriel', 'Paula', 'Ignacio', 'Francisca', 'Maximiliano', 'Daniela', 'Rodrigo', 'Carolina', 'Andrés', 'María José', 'Pablo', 'Macarena', 'Gonzalo'];
const LAST = ['González', 'Muñoz', 'Rojas', 'Díaz', 'Pérez', 'Soto', 'Contreras', 'Silva', 'Martínez', 'Sepúlveda', 'Morales', 'Rodríguez', 'López', 'Fuentes', 'Hernández', 'Torres', 'Araya', 'Flores', 'Espinoza', 'Valenzuela', 'Castillo', 'Tapia', 'Reyes', 'Gutiérrez', 'Castro', 'Pizarro', 'Álvarez', 'Vásquez', 'Sánchez', 'Fernández'];
const DIETS = [null, null, null, null, null, null, 'Vegetariana', 'Vegana', 'Sin gluten', 'Sin lactosa'];
const TOKEN_ALPHA = 'abcdefghijkmnpqrstuvwxyz23456789';

export const SEED_IDS = {
  users: { admin: 'seed-user-admin', free: 'seed-user-free', pro: 'seed-user-pro', provider: 'seed-user-provider' },
  plans: { free: 'plan-free', pro: 'plan-pro', planner: 'plan-planner' },
  events: { free: 'seed-event-free', pro: 'seed-event-pro' },
  slugs: { free: 'cumple-sofia-30', pro: 'camila-y-diego' },
  providerBanqueteria: 'seed-prov-01',
};

export const DEMO_EMAILS = { admin: 'admin@demo.local', free: 'free@demo.local', pro: 'pro@demo.local', provider: 'proveedor@demo.local' };

const PLAN_LIMITS: Record<'free' | 'pro' | 'planner', Record<LimitKey, number>> = {
  free: {
    max_events: 1, max_guests: 20, feature_tables: 0, feature_gifts: 0, feature_budget_full: 0, feature_reminders: 0,
    feature_checkin: 0, feature_exports: 0, feature_collaborators: 0, feature_premium_templates: 0, feature_branding: 0,
  },
  pro: {
    max_events: 1, max_guests: UNLIMITED, feature_tables: 1, feature_gifts: 1, feature_budget_full: 1, feature_reminders: 1,
    feature_checkin: 1, feature_exports: 1, feature_collaborators: 1, feature_premium_templates: 1, feature_branding: 0,
  },
  planner: {
    max_events: 15, max_guests: UNLIMITED, feature_tables: 1, feature_gifts: 1, feature_budget_full: 1, feature_reminders: 1,
    feature_checkin: 1, feature_exports: 1, feature_collaborators: 1, feature_premium_templates: 1, feature_branding: 1,
  },
};

const TEMPLATES = [
  { id: 'tpl-clasica', name: 'Clásica', eventType: 'wedding', isPremium: false, config: { layout: 'classic', primaryColor: '#9f1239', accentColor: '#f5e6d3', font: 'serif', background: '#fffaf5' } },
  { id: 'tpl-minimal', name: 'Minimal', eventType: 'any', isPremium: false, config: { layout: 'minimal', primaryColor: '#1c1917', accentColor: '#e7e5e4', font: 'sans', background: '#ffffff' } },
  { id: 'tpl-fiesta', name: 'Fiesta', eventType: 'birthday', isPremium: false, config: { layout: 'party', primaryColor: '#7c3aed', accentColor: '#fde68a', font: 'sans', background: '#faf5ff' } },
  { id: 'tpl-jardin', name: 'Jardín', eventType: 'wedding', isPremium: true, config: { layout: 'garden', primaryColor: '#3f6212', accentColor: '#ecfccb', font: 'serif', background: '#f7fee7' } },
  { id: 'tpl-noche', name: 'Noche dorada', eventType: 'wedding', isPremium: true, config: { layout: 'night', primaryColor: '#b45309', accentColor: '#1e1b4b', font: 'serif', background: '#0f0d24' } },
  { id: 'tpl-corporativa', name: 'Corporativa', eventType: 'corporate', isPremium: true, config: { layout: 'corporate', primaryColor: '#0369a1', accentColor: '#e0f2fe', font: 'sans', background: '#f8fafc' } },
];

const PROVIDERS = [
  { name: 'Banquetería Los Aromos', category: 'Banquetería', region: 'Metropolitana', commune: 'Las Condes', price: 35000, desc: 'Cocina de autor para matrimonios y eventos. Menú por persona, degustación incluida.', discount: ['percent', 10], fee: ['percent', 5], user: true },
  { name: 'Sabores del Valle', category: 'Banquetería', region: 'Valparaíso', commune: 'Viña del Mar', price: 28000, desc: 'Banquetería costera con productos locales y barra de mariscos.', discount: ['percent', 8], fee: ['per_lead', 3000] },
  { name: 'Luz de Tarde Fotografía', category: 'Fotografía', region: 'Metropolitana', commune: 'Providencia', price: 650000, desc: 'Fotografía documental de matrimonios. Entrega de galería online en 30 días.', discount: ['fixed', 80000], fee: ['percent', 7] },
  { name: 'Cuadro a Cuadro Films', category: 'Fotografía', region: 'Biobío', commune: 'Concepción', price: 790000, desc: 'Video y foto con dron. Teaser en 7 días.', discount: ['percent', 12], fee: ['per_lead', 4000] },
  { name: 'DJ Andes Sound', category: 'Música', region: 'Metropolitana', commune: 'Ñuñoa', price: 450000, desc: 'DJ, iluminación y pista LED. Hasta 6 horas.', discount: ['percent', 15], fee: ['fixed', 25000] },
  { name: 'Cuerdas del Sur', category: 'Música', region: 'Los Lagos', commune: 'Puerto Varas', price: 380000, desc: 'Cuarteto de cuerdas para ceremonia y cóctel.', discount: ['fixed', 50000], fee: ['per_lead', 3500], expired: true },
  { name: 'Viña Santa Clara', category: 'Locaciones', region: "O'Higgins", commune: 'Santa Cruz', price: 3200000, desc: 'Viña con jardín para 250 personas, salón techado y alojamiento.', discount: ['percent', 7], fee: ['percent', 4] },
  { name: 'Casona El Parque', category: 'Locaciones', region: 'Metropolitana', commune: 'Pirque', price: 2500000, desc: 'Casona patrimonial rodeada de árboles centenarios.', discount: ['fixed', 300000], fee: ['per_lead', 5000] },
  { name: 'Flores de Temporada', category: 'Decoración', region: 'Metropolitana', commune: 'Vitacura', price: 400000, desc: 'Ambientación floral, arcos y centros de mesa con flores nacionales.', discount: ['percent', 10], fee: ['percent', 6] },
  { name: 'Detalle Rústico', category: 'Decoración', region: 'Valparaíso', commune: 'Casablanca', price: 300000, desc: 'Decoración rústica, iluminación cálida y mobiliario de madera.', discount: ['percent', 10], fee: ['per_lead', 2500] },
  { name: 'Atelier Blanca', category: 'Vestuario y belleza', region: 'Metropolitana', commune: 'Las Condes', price: 900000, desc: 'Vestidos de novia a medida y arriendo de colecciones.', discount: ['percent', 10], fee: ['percent', 5] },
  { name: 'Glow Maquillaje', category: 'Vestuario y belleza', region: 'Biobío', commune: 'Talcahuano', price: 120000, desc: 'Maquillaje y peinado a domicilio para novias y acompañantes.', discount: ['fixed', 20000], fee: ['per_lead', 2000] },
];

const slugify = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

export async function buildSeed(opts: SeedOptions): Promise<string[]> {
  const now = opts.now ?? new Date();
  const iso = (d: Date) => d.toISOString();
  const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 86400_000);
  const r = rng(20240214);
  const pick = <T,>(arr: T[]) => arr[Math.floor(r() * arr.length)];
  const tok = (n = 12) => Array.from({ length: n }, () => TOKEN_ALPHA[Math.floor(r() * TOKEN_ALPHA.length)]).join('');
  const out: string[] = [];
  const U = SEED_IDS.users;

  // ---------- Planes ----------
  out.push(insert('plans', { id: SEED_IDS.plans.free, code: 'free', name: 'Free', price_clp: 0, billing: 'free', active: true }));
  out.push(insert('plans', { id: SEED_IDS.plans.pro, code: 'pro', name: 'Pro', price_clp: 49990, billing: 'one_time', active: true }));
  out.push(insert('plans', { id: SEED_IDS.plans.planner, code: 'planner', name: 'Planner', price_clp: 29990, billing: 'monthly', active: true }));
  for (const code of ['free', 'pro', 'planner'] as const) {
    for (const key of LIMIT_KEYS) out.push(insert('plan_limits', { plan_id: SEED_IDS.plans[code], key, value: PLAN_LIMITS[code][key] }));
  }

  // ---------- Configuración global ----------
  const settings: Record<string, string> = {
    gift_fee_bps: '350',
    gift_min_contribution_clp: '5000',
    legal_terms: 'Demo: los pagos son simulados. eventos-pro no procesa dinero real en esta versión.',
    legal_privacy: 'Tus datos y los de tus invitados se usan solo para organizar tu evento.',
    support_whatsapp: '+56900000000',
  };
  for (const [key, value] of Object.entries(settings)) out.push(insert('settings', { key, value }));

  // ---------- Plantillas ----------
  for (const t of TEMPLATES) {
    out.push(insert('templates', { id: t.id, name: t.name, event_type: t.eventType, is_premium: t.isPremium, config_json: JSON.stringify(t.config), active: true }));
  }

  // ---------- Usuarios ----------
  const upsertUser = `ON CONFLICT(email) DO UPDATE SET password_hash = excluded.password_hash, name = excluded.name, role = excluded.role, disabled = 0`;
  const created = iso(addDays(now, -60));
  out.push(insert('users', { id: U.admin, email: DEMO_EMAILS.admin, password_hash: await hashPassword(opts.passwords.admin), name: 'Admin Demo', role: 'admin', disabled: false, created_at: created }, upsertUser));
  out.push(insert('users', { id: U.free, email: DEMO_EMAILS.free, password_hash: await hashPassword(opts.passwords.free), name: 'Sofía Free', role: 'organizer', disabled: false, created_at: created }, upsertUser));
  out.push(insert('users', { id: U.pro, email: DEMO_EMAILS.pro, password_hash: await hashPassword(opts.passwords.pro), name: 'Camila Pro', role: 'organizer', disabled: false, created_at: created }, upsertUser));
  out.push(insert('users', { id: U.provider, email: DEMO_EMAILS.provider, password_hash: await hashPassword(opts.passwords.provider), name: 'Los Aromos', role: 'provider', disabled: false, created_at: created }, upsertUser));

  // ---------- Proveedores y convenios ----------
  const providerIds: string[] = [];
  PROVIDERS.forEach((p, i) => {
    const id = `seed-prov-${String(i + 1).padStart(2, '0')}`;
    providerIds.push(id);
    out.push(insert('providers', {
      id, user_id: p.user ? U.provider : null, slug: slugify(p.name), name: p.name, category: p.category, region: p.region, commune: p.commune,
      description: p.desc, gallery_json: '[]', price_from_clp: p.price, active: true,
    }));
    const [dt, dv] = p.discount as ['percent' | 'fixed', number];
    const [ft, fv] = p.fee as ['percent' | 'fixed' | 'per_lead', number];
    out.push(insert('agreements', {
      id: `seed-agr-${String(i + 1).padStart(2, '0')}`,
      provider_id: id,
      title: dt === 'percent' ? `${dv}% de descuento exclusivo` : `$${dv.toLocaleString('es-CL')} de descuento exclusivo`,
      discount_type: dt,
      discount_value: dv,
      conditions: 'Válido para eventos contratados a través de eventos-pro. No acumulable.',
      code: `EVPRO-${slugify(p.name).slice(0, 6).toUpperCase()}`,
      valid_from: iso(addDays(now, p.expired ? -400 : -30)),
      valid_to: iso(addDays(now, p.expired ? -10 : 335)),
      fee_type: ft,
      fee_value: fv,
      provider_accepted: true,
      active: true,
    }));
  });

  // ---------- Evento Free: cumpleaños con 18 invitados ----------
  const freeDate = addDays(now, 40);
  out.push(insert('events', {
    id: SEED_IDS.events.free, owner_id: U.free, type: 'birthday', title: 'Cumpleaños 30 de Sofía', date: iso(freeDate),
    venue_name: 'Terraza Bellavista', venue_address: 'Constitución 40, Providencia, Santiago', lat: -33.4351, lng: -70.6367,
    slug: SEED_IDS.slugs.free, template_id: 'tpl-fiesta', plan_id: SEED_IDS.plans.free, status: 'active', created_at: created,
    invitation_json: JSON.stringify({ headline: '¡Sofía cumple 30!', hosts: 'Sofía', message: 'Ven a celebrar conmigo una noche de música y buena comida.', dressCode: 'Casual elegante', showMap: true, itinerary: [{ time: '20:00', title: 'Recepción' }, { time: '21:30', title: 'Torta' }] }),
  }));
  out.push(insert('event_members', { event_id: SEED_IDS.events.free, user_id: U.free, role: 'owner' }));
  const freeGroups = [4, 2, 2, 3, 1, 2, 2, 2]; // = 18
  let gi = 0;
  freeGroups.forEach((size, idx) => {
    const groupId = `seed-fg-${idx + 1}`;
    const last = LAST[idx];
    out.push(insert('guest_groups', { id: groupId, event_id: SEED_IDS.events.free, name: size === 1 ? `${FIRST[idx + 10]} ${last}` : `Familia ${last}`, side: 'other', token: `free${idx + 1}${tok(8)}`, max_seats: size }));
    for (let k = 0; k < size; k++) {
      gi++;
      const st = gi <= 9 ? 'yes' : gi <= 11 ? 'no' : 'pending';
      out.push(insert('guests', {
        id: `seed-fgu-${gi}`, event_id: SEED_IDS.events.free, group_id: groupId, full_name: `${FIRST[(idx * 3 + k) % FIRST.length]} ${last}`,
        is_child: false, diet: DIETS[gi % DIETS.length], tags_json: '[]', rsvp_status: st, rsvp_at: st === 'pending' ? null : iso(addDays(now, -5)),
      }));
    }
  });
  // Checklist y presupuesto simple (Free).
  CHECKLIST_TEMPLATES.birthday.forEach((it, i) => {
    out.push(insert('checklist_items', { id: `seed-fcl-${i}`, event_id: SEED_IDS.events.free, title: it.title, due_date: dueDateFor(iso(freeDate), it.days), done_at: i < 2 ? iso(addDays(now, -10)) : null, category: it.category, sort: i }));
  });
  out.push(insert('budget_categories', { id: 'seed-fbc-1', event_id: SEED_IDS.events.free, name: 'Comida y bebidas', estimated_clp: 400000, sort: 0 }));
  out.push(insert('budget_categories', { id: 'seed-fbc-2', event_id: SEED_IDS.events.free, name: 'Lugar', estimated_clp: 250000, sort: 1 }));
  out.push(insert('expenses', { id: 'seed-fex-1', event_id: SEED_IDS.events.free, category_id: 'seed-fbc-2', description: 'Arriendo terraza', total_clp: 220000, status: 'hired' }));

  // ---------- Evento Pro: matrimonio con 120 invitados ----------
  const proDate = addDays(now, 120);
  const PE = SEED_IDS.events.pro;
  out.push(insert('events', {
    id: PE, owner_id: U.pro, type: 'wedding', title: 'Matrimonio Camila & Diego', date: iso(new Date(Date.UTC(proDate.getUTCFullYear(), proDate.getUTCMonth(), proDate.getUTCDate(), 20, 30))),
    venue_name: 'Viña Santa Clara', venue_address: 'Camino a Lolol km 4, Santa Cruz', lat: -34.6386, lng: -71.3655,
    slug: SEED_IDS.slugs.pro, template_id: 'tpl-jardin', plan_id: SEED_IDS.plans.pro, status: 'active', created_at: created,
    invitation_json: JSON.stringify({
      headline: 'Camila & Diego', hosts: 'Con la bendición de nuestras familias', message: 'Queremos compartir contigo el día más importante de nuestras vidas. ¡Te esperamos!',
      dressCode: 'Formal de jardín', showMap: true, musicUrl: '', itinerary: [{ time: '17:30', title: 'Ceremonia' }, { time: '18:30', title: 'Cóctel' }, { time: '20:30', title: 'Cena' }, { time: '22:30', title: 'Fiesta' }],
    }),
  }));
  out.push(insert('event_members', { event_id: PE, user_id: U.pro, role: 'owner' }));
  out.push(insert('purchases', { id: 'seed-purchase-pro', event_id: PE, plan_id: SEED_IDS.plans.pro, amount_clp: 49990, status: 'paid', provider_ref: 'mock_seed_pro', created_at: iso(addDays(now, -50)) }));
  out.push(insert('rsvp_questions', { id: 'seed-q-1', event_id: PE, label: '¿Tienes alguna alergia alimentaria?', type: 'text', options_json: '[]' }));
  out.push(insert('rsvp_questions', { id: 'seed-q-2', event_id: PE, label: '¿Necesitas transporte desde Santiago?', type: 'bool', options_json: '[]' }));

  // 10 mesas redondas de 10 + mesa de novios.
  const tableIds: string[] = [];
  out.push(insert('tables', { id: 'seed-t-0', event_id: PE, name: 'Mesa de novios', shape: 'rect', capacity: 8, x: 380, y: 40, rotation: 0 }));
  tableIds.push('seed-t-0');
  for (let t = 1; t <= 10; t++) {
    const id = `seed-t-${t}`;
    tableIds.push(id);
    out.push(insert('tables', { id, event_id: PE, name: `Mesa ${t}`, shape: 'round', capacity: 10, x: 60 + ((t - 1) % 5) * 170, y: 200 + Math.floor((t - 1) / 5) * 190, rotation: 0 }));
  }

  // Grupos e invitados: exactamente 120 personas.
  const sizes: number[] = [];
  let total = 0;
  while (total < 120) {
    const s = Math.min(pick([1, 2, 2, 2, 3, 4]), 120 - total);
    sizes.push(s);
    total += s;
  }
  const seatCount = new Map<string, number>();
  let g = 0;
  const proGuestIds: string[] = [];
  sizes.forEach((size, idx) => {
    const groupId = `seed-pg-${idx + 1}`;
    const last = LAST[idx % LAST.length];
    const side = idx % 2 === 0 ? 'bride' : 'groom';
    out.push(insert('guest_groups', { id: groupId, event_id: PE, name: size === 1 ? `${FIRST[(idx * 7) % FIRST.length]} ${last}` : `Familia ${last} ${idx > 29 ? 'II' : ''}`.trim(), side, token: idx === 0 ? 'demo-familia-gonzalez' : tok(12), max_seats: size }));
    const roll = r();
    const groupStatus = roll < 0.6 ? 'yes' : roll < 0.72 ? 'no' : roll < 0.77 ? 'maybe' : 'pending';
    // Los grupos confirmados se sientan juntos en la primera mesa con espacio.
    let groupTable: string | null = null;
    if (groupStatus === 'yes') {
      groupTable = tableIds.slice(1).find((t) => (seatCount.get(t) ?? 0) + size <= 10) ?? null;
      if (groupTable) seatCount.set(groupTable, (seatCount.get(groupTable) ?? 0) + size);
    }
    for (let k = 0; k < size; k++) {
      g++;
      const id = `seed-pgu-${g}`;
      proGuestIds.push(id);
      const tableId = groupTable;
      const isChild = k >= 2 && r() < 0.5;
      out.push(insert('guests', {
        id, event_id: PE, group_id: groupId, full_name: `${FIRST[(idx * 5 + k * 3) % FIRST.length]} ${last}`,
        email: k === 0 ? `${slugify(FIRST[(idx * 5) % FIRST.length])}.${slugify(last)}${idx}@ejemplo.cl` : null,
        phone: k === 0 ? `+569${String(10000000 + Math.floor(r() * 89999999))}` : null,
        is_child: isChild, diet: pick(DIETS), tags_json: JSON.stringify(idx % 5 === 0 ? ['Trabajo'] : idx % 3 === 0 ? ['Universidad'] : ['Familia']),
        rsvp_status: groupStatus, rsvp_at: groupStatus === 'pending' ? null : iso(addDays(now, -Math.floor(r() * 30))), table_id: tableId,
      }));
    }
  });
  out.push(insert('seating_rules', { id: 'seed-rule-1', event_id: PE, guest_a_id: proGuestIds[0], guest_b_id: proGuestIds[1], rule: 'together' }));
  out.push(insert('seating_rules', { id: 'seed-rule-2', event_id: PE, guest_a_id: proGuestIds[4], guest_b_id: proGuestIds[9], rule: 'apart' }));

  // Presupuesto
  const cats = [
    ['Banquetería', 6000000], ['Locación', 3500000], ['Fotografía y video', 1200000], ['Música', 900000], ['Vestuario', 1500000], ['Decoración', 1000000], ['Otros', 500000],
  ] as const;
  cats.forEach(([name, est], i) => out.push(insert('budget_categories', { id: `seed-bc-${i}`, event_id: PE, name, estimated_clp: est, sort: i })));
  const exps: { id: string; cat: number; prov: number | null; desc: string; total: number; status: 'quote' | 'hired' | 'paid'; pays: [number, number, boolean][] }[] = [
    { id: 'seed-ex-1', cat: 0, prov: 0, desc: 'Banquetería 120 personas', total: 5880000, status: 'hired', pays: [[1764000, -60, true], [2058000, 10, false], [2058000, 100, false]] },
    { id: 'seed-ex-2', cat: 1, prov: 6, desc: 'Arriendo Viña Santa Clara', total: 3200000, status: 'hired', pays: [[1600000, -45, true], [1600000, 7, false]] },
    { id: 'seed-ex-3', cat: 2, prov: 2, desc: 'Fotografía jornada completa', total: 650000, status: 'paid', pays: [[325000, -40, true], [325000, -5, true]] },
    { id: 'seed-ex-4', cat: 3, prov: 4, desc: 'DJ + iluminación', total: 450000, status: 'hired', pays: [[150000, -20, true], [300000, 30, false]] },
    { id: 'seed-ex-5', cat: 4, prov: 10, desc: 'Vestido de novia', total: 980000, status: 'hired', pays: [[490000, -30, true], [490000, 13, false]] },
    { id: 'seed-ex-6', cat: 5, prov: null, desc: 'Cotización flores', total: 420000, status: 'quote', pays: [] },
  ];
  exps.forEach((e) => {
    out.push(insert('expenses', { id: e.id, event_id: PE, category_id: `seed-bc-${e.cat}`, provider_id: e.prov === null ? null : providerIds[e.prov], description: e.desc, total_clp: e.total, status: e.status }));
    e.pays.forEach(([amt, days, paid], j) => out.push(insert('payments_out', {
      id: `${e.id}-p${j}`, expense_id: e.id, amount_clp: amt, due_date: iso(addDays(now, days)), paid_at: paid ? iso(addDays(now, Math.min(days, 0))) : null, method: paid ? 'Transferencia' : null,
    })));
  });

  // Regalos
  const gifts = [
    { id: 'seed-gift-1', title: 'Luna de miel en Japón', type: 'fund', target: 3000000, min: 10000, desc: 'Ayúdanos a cumplir el sueño de conocer Kioto.' },
    { id: 'seed-gift-2', title: 'Cafetera espresso', type: 'item', target: 250000, min: null, desc: 'Para empezar cada mañana juntos.' },
    { id: 'seed-gift-3', title: 'Juego de sábanas de algodón', type: 'item', target: 120000, min: null, desc: null },
    { id: 'seed-gift-4', title: 'Clase de cocina para dos', type: 'item', target: 180000, min: null, desc: 'Cocina peruana en Barrio Italia.' },
    { id: 'seed-gift-5', title: 'Fondo para nuestra casa', type: 'fund', target: 2000000, min: 5000, desc: null },
  ];
  gifts.forEach((gf) => out.push(insert('gift_items', { id: gf.id, event_id: PE, title: gf.title, description: gf.desc, type: gf.type, target_clp: gf.target, min_contribution_clp: gf.min })));
  const contribs: [string, string, number, string | null][] = [
    ['seed-gift-1', 'Tía Carmen', 100000, '¡Que lo disfruten mucho!'], ['seed-gift-1', 'Primos Rojas', 150000, null], ['seed-gift-1', 'Javiera y Tomás', 50000, 'Fotos de Kioto por favor'],
    ['seed-gift-2', 'Equipo de la oficina', 250000, 'Con cariño del equipo'], ['seed-gift-4', 'Abuela Rosa', 180000, null], ['seed-gift-5', 'Padrinos', 300000, 'Para su hogar'],
  ];
  contribs.forEach(([giftId, name, amount, msg], i) => {
    const fee = Math.round((amount * 350) / 10000);
    out.push(insert('gift_contributions', { id: `seed-gc-${i}`, gift_item_id: giftId, contributor_name: name, message: msg, amount_clp: amount, fee_clp: fee, net_clp: amount - fee, status: 'paid', payment_ref: `mock_seed_gc_${i}`, created_at: iso(addDays(now, -20 + i)) }));
  });

  // Checklist del matrimonio
  CHECKLIST_TEMPLATES.wedding.forEach((it, i) => {
    const due = dueDateFor(iso(proDate), it.days);
    out.push(insert('checklist_items', { id: `seed-pcl-${i}`, event_id: PE, title: it.title, due_date: due, done_at: due < iso(now) ? iso(addDays(new Date(due), 1)) : null, category: it.category, sort: i }));
  });

  // Leads para el proveedor demo (Banquetería Los Aromos)
  out.push(insert('leads', { id: 'seed-lead-1', provider_id: SEED_IDS.providerBanqueteria, event_id: PE, agreement_id: 'seed-agr-01', message: 'Hola, queremos cotizar menú para 120 personas con opción vegetariana.', status: 'won', created_at: iso(addDays(now, -70)) }));
  out.push(insert('leads', { id: 'seed-lead-2', provider_id: SEED_IDS.providerBanqueteria, event_id: SEED_IDS.events.free, agreement_id: 'seed-agr-01', message: 'Cotización de cóctel para 20 personas.', status: 'new', created_at: iso(addDays(now, -2)) }));
  out.push(insert('leads', { id: 'seed-lead-3', provider_id: SEED_IDS.providerBanqueteria, event_id: PE, agreement_id: 'seed-agr-01', message: '¿Tienen barra de postres adicional?', status: 'contacted', created_at: iso(addDays(now, -8)) }));
  out.push(insert('leads', { id: 'seed-lead-4', provider_id: providerIds[2], event_id: PE, agreement_id: 'seed-agr-03', message: 'Cotización fotografía jornada completa', status: 'won', created_at: iso(addDays(now, -55)) }));

  return out;
}
