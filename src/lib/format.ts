const TZ = 'America/Santiago';

export const formatCLP = (n: number | null | undefined) =>
  new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 }).format(n ?? 0);

export const formatDate = (iso: string | null | undefined, opts: Intl.DateTimeFormatOptions = { dateStyle: 'long' }) =>
  iso ? new Intl.DateTimeFormat('es-CL', { timeZone: TZ, ...opts }).format(new Date(iso)) : '—';

export const formatDateTime = (iso: string | null | undefined) =>
  formatDate(iso, { dateStyle: 'medium', timeStyle: 'short' });

export function daysUntil(iso: string): number {
  return Math.ceil((new Date(iso).getTime() - Date.now()) / 86400_000);
}

/** Convierte "YYYY-MM-DDTHH:mm" (hora local de input) a ISO UTC. */
export const localInputToIso = (v: string) => (v ? new Date(v).toISOString() : '');
export function isoToLocalInput(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (x: number) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
