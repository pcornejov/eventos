import { createMiddleware } from 'hono/factory';
import type { AppEnv } from '../types';
import { loadEvent, type MemberRole } from '../services/access';
import { badRequest, unauthorized } from '../lib/http';
import type { Event } from '../db/schema';

declare module 'hono' {
  interface ContextVariableMap {
    event: Event;
    memberRole: MemberRole;
  }
}

/** Exige acceso al evento `:eventId`. GET → viewer; escrituras → `writeRole`. */
export const eventAccess = (writeRole: MemberRole = 'collaborator') =>
  createMiddleware<AppEnv>(async (c, next) => {
    const user = c.get('user');
    if (!user) throw unauthorized();
    const eventId = c.req.param('eventId');
    if (!eventId) throw badRequest('Falta eventId');
    const min: MemberRole = c.req.method === 'GET' ? 'viewer' : writeRole;
    const { event, role } = await loadEvent(c.get('db'), user, eventId, min);
    c.set('event', event);
    c.set('memberRole', role);
    await next();
  });
