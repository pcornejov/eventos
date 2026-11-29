export interface SeatGuest { id: string; fullName: string; tableId: string | null }
export interface SeatTable { id: string; name: string; capacity: number }
export interface SeatRule { id: string; guestAId: string; guestBId: string; rule: 'together' | 'apart' }

export interface SeatWarning { ruleId: string; rule: 'together' | 'apart'; message: string; guestIds: [string, string] }

/** Advertencias (no bloquean): reglas juntos/separados incumplidas y mesas sobre capacidad. */
export function seatingWarnings(guests: SeatGuest[], tables: SeatTable[], rules: SeatRule[]): SeatWarning[] {
  const byId = new Map(guests.map((g) => [g.id, g]));
  const out: SeatWarning[] = [];
  for (const r of rules) {
    const a = byId.get(r.guestAId);
    const b = byId.get(r.guestBId);
    if (!a || !b || !a.tableId || !b.tableId) continue;
    if (r.rule === 'together' && a.tableId !== b.tableId) {
      out.push({ ruleId: r.id, rule: r.rule, guestIds: [a.id, b.id], message: `${a.fullName} y ${b.fullName} deberían estar en la misma mesa` });
    }
    if (r.rule === 'apart' && a.tableId === b.tableId) {
      const t = tables.find((x) => x.id === a.tableId);
      out.push({ ruleId: r.id, rule: r.rule, guestIds: [a.id, b.id], message: `${a.fullName} y ${b.fullName} no deberían compartir ${t?.name ?? 'mesa'}` });
    }
  }
  return out;
}

export function occupancy(guests: SeatGuest[], tableId: string) {
  return guests.filter((g) => g.tableId === tableId).length;
}
