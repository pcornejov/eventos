import { createMiddleware } from 'hono/factory';
import { getCookie } from 'hono/cookie';
import type { AppEnv } from '../types';
import { getDb } from '../db/client';
import { getSessionUser, SESSION_COOKIE } from '../services/auth';
import { forbidden, HttpError, unauthorized } from '../lib/http';
import type { Role } from '../../shared/schemas';

export const session = createMiddleware<AppEnv>(async (c, next) => {
  const db = getDb(c.env.DB);
  c.set('db', db);
  const sid = getCookie(c, SESSION_COOKIE) ?? null;
  c.set('sessionId', sid);
  c.set('user', sid ? await getSessionUser(db, sid) : null);
  await next();
});

export const requireAuth = createMiddleware<AppEnv>(async (c, next) => {
  if (!c.get('user')) throw unauthorized();
  await next();
});

export const requireRole = (...roles: Role[]) =>
  createMiddleware<AppEnv>(async (c, next) => {
    const user = c.get('user');
    if (!user) throw unauthorized();
    if (!roles.includes(user.role)) throw forbidden();
    await next();
  });

/** Durante una impersonación (admin → usuario) la sesión es de solo lectura. */
export const readOnlyImpersonation = createMiddleware<AppEnv>(async (c, next) => {
  const user = c.get('user');
  if (user?.impersonatorId && c.req.method !== 'GET' && !c.req.path.startsWith('/api/auth/')) {
    throw new HttpError(403, 'READ_ONLY', 'Modo impersonación: solo lectura');
  }
  await next();
});

export { forbidden };
