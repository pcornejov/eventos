import { Hono, type Context } from 'hono';
import { eq } from 'drizzle-orm';
import { setCookie, deleteCookie } from 'hono/cookie';
import type { AppEnv } from '../types';
import { users } from '../db/schema';
import { body, conflict, HttpError, unauthorized } from '../lib/http';
import { createSession, destroySession, hashPassword, SESSION_COOKIE, verifyPassword } from '../services/auth';
import { loginSchema, registerSchema } from '../../shared/schemas';
import { uid } from '../lib/ids';
import { claimInvites } from './members';

export function setSessionCookie(c: Context<AppEnv>, id: string, expiresAt: string) {
  setCookie(c, SESSION_COOKIE, id, {
    httpOnly: true,
    secure: new URL(c.req.url).protocol === 'https:',
    sameSite: 'Lax',
    path: '/',
    expires: new Date(expiresAt),
  });
}

export const authRoutes = new Hono<AppEnv>()
  .post('/register', async (c) => {
    const input = await body(c, registerSchema);
    const db = c.get('db');
    const exists = await db.select({ id: users.id }).from(users).where(eq(users.email, input.email)).get();
    if (exists) throw conflict('EMAIL_TAKEN', 'Ya existe una cuenta con ese email');
    const id = uid();
    await db.insert(users).values({ id, email: input.email, name: input.name, role: input.role, passwordHash: await hashPassword(input.password) });
    if (input.role === 'organizer') await claimInvites(db, id, input.email);
    const s = await createSession(db, id);
    setSessionCookie(c, s.id, s.expiresAt);
    return c.json({ user: { id, email: input.email, name: input.name, role: input.role } }, 201);
  })
  .post('/login', async (c) => {
    const input = await body(c, loginSchema);
    const db = c.get('db');
    const u = await db.select().from(users).where(eq(users.email, input.email)).get();
    if (!u || !(await verifyPassword(input.password, u.passwordHash))) {
      throw new HttpError(401, 'INVALID_CREDENTIALS', 'Email o contraseña incorrectos');
    }
    if (u.disabled) throw new HttpError(403, 'DISABLED', 'Tu cuenta está deshabilitada');
    if (u.role === 'organizer') await claimInvites(db, u.id, u.email);
    const s = await createSession(db, u.id);
    setSessionCookie(c, s.id, s.expiresAt);
    return c.json({ user: { id: u.id, email: u.email, name: u.name, role: u.role } });
  })
  .post('/logout', async (c) => {
    const sid = c.get('sessionId');
    if (sid) await destroySession(c.get('db'), sid);
    deleteCookie(c, SESSION_COOKIE, { path: '/' });
    return c.json({ ok: true });
  })
  .get('/me', (c) => {
    const user = c.get('user');
    if (!user) throw unauthorized();
    return c.json({ user });
  });
