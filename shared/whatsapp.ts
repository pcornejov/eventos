/** Normaliza un teléfono chileno a formato wa.me (solo dígitos, con 56). */
export function normalizePhone(phone: string | null | undefined): string | null {
  if (!phone) return null;
  let d = phone.replace(/\D/g, '');
  if (d.length === 9 && d.startsWith('9')) d = '56' + d;
  if (d.length === 8) d = '569' + d;
  return d.length >= 10 ? d : null;
}

export function waLink(phone: string | null | undefined, text: string): string {
  const p = normalizePhone(phone);
  return `https://wa.me/${p ?? ''}?text=${encodeURIComponent(text)}`;
}

export function inviteMessage(opts: { eventTitle: string; groupName: string; url: string; reminder?: boolean }) {
  return opts.reminder
    ? `Hola ${opts.groupName} 👋 Te recordamos confirmar tu asistencia a "${opts.eventTitle}". Puedes hacerlo aquí: ${opts.url}`
    : `Hola ${opts.groupName} 💌 ¡Estás invitado/a a "${opts.eventTitle}"! Revisa la invitación y confirma tu asistencia aquí: ${opts.url}`;
}

export const inviteUrl = (origin: string, slug: string, token?: string) => `${origin}/i/${slug}${token ? `?g=${token}` : ''}`;
