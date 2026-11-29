import { Hono } from 'hono';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { AppEnv } from '../types';
import type { DB } from '../db/client';
import { eventInvites, eventMembers, users } from '../db/schema';
import { body, conflict, forbidden, notFound } from '../lib/http';
import { uid } from '../lib/ids';
import { requireEntitlement } from '../middleware/entitlement';
import { audit } from '../services/audit';

export const memberRoutes = new Hono<AppEnv>();
const memberRole = z.enum(['collaborator', 'viewer']);

memberRoutes.get('/', async (c) => {
  const db = c.get('db');
  const event = c.get('event');
  const members = await db.select({ userId: users.id, email: users.email, name: users.name, role: eventMembers.role }).from(eventMembers).innerJoin(users, eq(users.id, eventMembers.userId)).where(eq(eventMembers.eventId, event.id)).all();
  const invites = await db.select().from(eventInvites).where(eq(eventInvites.eventId, event.id)).all();
  return c.json({ members, invites, myRole: c.get('memberRole') });
});

// Invitar requiere ser owner y tener la feature de colaboradores (Pro / Planner).
memberRoutes.post('/', requireEntitlement('feature_collaborators'), async (c) => {
  if (c.get('memberRole') !== 'owner') throw forbidden();
  const db = c.get('db');
  const event = c.get('event');
  const input = await body(c, z.object({ email: z.string().trim().toLowerCase().email('Email inválido'), role: memberRole.default('collaborator') }));
  const u = await db.select().from(users).where(eq(users.email, input.email)).get();
  if (u) {
    if (u.role === 'provider') throw conflict('INVALID_USER', 'Las cuentas de proveedor no pueden colaborar en eventos');
    const exists = await db.select().from(eventMembers).where(and(eq(eventMembers.eventId, event.id), eq(eventMembers.userId, u.id))).get();
    if (exists) throw conflict('ALREADY_MEMBER', 'Esa persona ya tiene acceso');
    await db.insert(eventMembers).values({ eventId: event.id, userId: u.id, role: input.role });
    await audit(db, c.get('user')!.id, 'member.add', 'event', event.id, input);
    return c.json({ status: 'added', member: { userId: u.id, email: u.email, name: u.name, role: input.role } }, 201);
  }
  await db.insert(eventInvites).values({ id: uid(), eventId: event.id, email: input.email, role: input.role, invitedBy: c.get('user')!.id }).onConflictDoUpdate({ target: [eventInvites.eventId, eventInvites.email], set: { role: input.role } });
  await audit(db, c.get('user')!.id, 'member.invite', 'event', event.id, input);
  return c.json({ status: 'invited', email: input.email }, 201);
});

memberRoutes.patch('/:userId', async (c) => {
  if (c.get('memberRole') !== 'owner') throw forbidden();
  const db = c.get('db');
  const { role } = await body(c, z.object({ role: memberRole }));
  const r = await db.update(eventMembers).set({ role }).where(and(eq(eventMembers.eventId, c.get('event').id), eq(eventMembers.userId, c.req.param('userId')))).returning();
  if (!r.length || r[0].userId === c.get('event').ownerId) throw notFound('Colaborador');
  return c.json({ ok: true });
});

memberRoutes.delete('/:userId', async (c) => {
  const db = c.get('db');
  const event = c.get('event');
  const target = c.req.param('userId');
  const me = c.get('user')!.id;
  // El owner quita a cualquiera; un colaborador solo puede salir él mismo.
  if (c.get('memberRole') !== 'owner' && target !== me) throw forbidden();
  if (target === event.ownerId) throw conflict('OWNER', 'No se puede quitar al dueño del evento');
  await db.delete(eventMembers).where(and(eq(eventMembers.eventId, event.id), eq(eventMembers.userId, target)));
  return c.json({ ok: true });
});

memberRoutes.delete('/invites/:inviteId', async (c) => {
  if (c.get('memberRole') !== 'owner') throw forbidden();
  await c.get('db').delete(eventInvites).where(and(eq(eventInvites.id, c.req.param('inviteId')), eq(eventInvites.eventId, c.get('event').id)));
  return c.json({ ok: true });
});

/** Convierte invitaciones pendientes del email en membresías (al registrarse o iniciar sesión). */
export async function claimInvites(db: DB, userId: string, email: string) {
  const invites = await db.select().from(eventInvites).where(eq(eventInvites.email, email)).all();
  for (const i of invites) {
    await db.insert(eventMembers).values({ eventId: i.eventId, userId, role: i.role }).onConflictDoNothing();
    await db.delete(eventInvites).where(eq(eventInvites.id, i.id));
  }
  return invites.length;
}
