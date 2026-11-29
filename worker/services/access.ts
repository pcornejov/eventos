import { and, eq } from 'drizzle-orm';
import type { DB } from '../db/client';
import { eventMembers, events, type Event } from '../db/schema';
import { forbidden, notFound } from '../lib/http';
import type { SessionUser } from '../../shared/schemas';

export type MemberRole = 'owner' | 'collaborator' | 'viewer';
const RANK: Record<MemberRole, number> = { viewer: 1, collaborator: 2, owner: 3 };

/**
 * Carga un evento verificando que el usuario tenga al menos `min` como rol.
 * Los admin tienen acceso de lectura/escritura a todo (backoffice).
 */
export async function loadEvent(db: DB, user: SessionUser, eventId: string, min: MemberRole = 'viewer'): Promise<{ event: Event; role: MemberRole }> {
  const event = await db.select().from(events).where(eq(events.id, eventId)).get();
  if (!event) throw notFound('Evento');
  if (user.role === 'admin') return { event, role: 'owner' };
  let role: MemberRole | null = event.ownerId === user.id ? 'owner' : null;
  if (!role) {
    const m = await db.select().from(eventMembers).where(and(eq(eventMembers.eventId, eventId), eq(eventMembers.userId, user.id))).get();
    role = m?.role ?? null;
  }
  if (!role) throw notFound('Evento');
  if (RANK[role] < RANK[min]) throw forbidden();
  return { event, role };
}
