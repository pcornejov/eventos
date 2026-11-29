/** CSV mínimo (RFC 4180): comillas dobles, separador coma o punto y coma. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, '');
  const firstLine = src.split(/\r?\n/, 1)[0] ?? '';
  const sep = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') { field += '"'; i++; } else quoted = false;
      } else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some((f) => f.trim() !== '')) rows.push(row);
      row = [];
    } else field += ch;
  }
  row.push(field);
  if (row.some((f) => f.trim() !== '')) rows.push(row);
  return rows;
}

export function toCsv(rows: (string | number | null | undefined)[][]): string {
  const esc = (v: string | number | null | undefined) => {
    const s = v === null || v === undefined ? '' : String(v);
    return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '﻿' + rows.map((r) => r.map(esc).join(',')).join('\r\n') + '\r\n';
}

export const GUEST_CSV_HEADERS = ['nombre', 'grupo', 'lado', 'cupos', 'email', 'telefono', 'nino', 'dieta', 'etiquetas'] as const;

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();
const truthy = (s: string) => ['si', 'sí', 'x', '1', 'true', 'yes'].includes(norm(s));
const SIDE_MAP: Record<string, 'bride' | 'groom' | 'both' | 'other'> = {
  novia: 'bride', bride: 'bride', novio: 'groom', groom: 'groom', ambos: 'both', both: 'both', otro: 'other', other: 'other',
};

export interface GuestCsvRow {
  fullName: string;
  groupName: string | null;
  side: 'bride' | 'groom' | 'both' | 'other';
  seats: number | null;
  email: string | null;
  phone: string | null;
  isChild: boolean;
  diet: string | null;
  tags: string[];
}

export function parseGuestCsv(text: string): { rows: GuestCsvRow[]; errors: string[] } {
  const all = parseCsv(text);
  if (all.length === 0) return { rows: [], errors: ['El archivo está vacío'] };
  const header = all[0].map(norm);
  const idx = (k: string, alts: string[] = []) => [k, ...alts].map((x) => header.indexOf(x)).find((i) => i >= 0) ?? -1;
  const iName = idx('nombre', ['nombre completo', 'name', 'full_name']);
  if (iName < 0) return { rows: [], errors: ['Falta la columna "nombre"'] };
  const cols = {
    group: idx('grupo', ['familia', 'group']),
    side: idx('lado', ['side']),
    seats: idx('cupos', ['seats', 'max_seats']),
    email: idx('email', ['correo']),
    phone: idx('telefono', ['phone', 'celular']),
    child: idx('nino', ['nina', 'niño', 'child', 'is_child']),
    diet: idx('dieta', ['diet']),
    tags: idx('etiquetas', ['tags']),
  };
  const get = (r: string[], i: number) => (i >= 0 ? (r[i] ?? '').trim() : '');
  const rows: GuestCsvRow[] = [];
  const errors: string[] = [];
  all.slice(1).forEach((r, n) => {
    const fullName = get(r, iName);
    if (!fullName) { errors.push(`Fila ${n + 2}: falta el nombre`); return; }
    const seatsRaw = get(r, cols.seats);
    const seats = seatsRaw ? Number.parseInt(seatsRaw, 10) : null;
    rows.push({
      fullName: fullName.slice(0, 120),
      groupName: get(r, cols.group) || null,
      side: SIDE_MAP[norm(get(r, cols.side))] ?? 'both',
      seats: seats && seats > 0 && seats <= 50 ? seats : null,
      email: get(r, cols.email) || null,
      phone: get(r, cols.phone) || null,
      isChild: truthy(get(r, cols.child)),
      diet: get(r, cols.diet) || null,
      tags: get(r, cols.tags).split(/[|/]/).map((t) => t.trim()).filter(Boolean).slice(0, 10),
    });
  });
  return { rows, errors };
}
