import { eq, lt } from 'drizzle-orm';
import type { DB } from '../db/client';
import { sessions, users } from '../db/schema';
import { uid } from '../lib/ids';
import type { SessionUser } from '../../shared/schemas';

// Workers limita PBKDF2 a 100k iteraciones.
const ITERATIONS = 100_000;
const SESSION_DAYS = 14;
export const SESSION_COOKIE = 'sid';

const enc = new TextEncoder();
const toB64 = (buf: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const fromB64 = (s: string) => Uint8Array.from(atob(s), (ch) => ch.charCodeAt(0));

async function derive(password: string, salt: Uint8Array, iterations: number): Promise<ArrayBuffer> {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations }, key, 256);
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const bits = await derive(password, salt, ITERATIONS);
  return `pbkdf2$${ITERATIONS}$${toB64(salt)}$${toB64(bits)}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [algo, iter, saltB64, hashB64] = stored.split('$');
  if (algo !== 'pbkdf2' || !iter || !saltB64 || !hashB64) return false;
  const bits = new Uint8Array(await derive(password, fromB64(saltB64), Number(iter)));
  const expected = fromB64(hashB64);
  if (bits.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < bits.length; i++) diff |= bits[i] ^ expected[i];
  return diff === 0;
}

export async function createSession(db: DB, userId: string, impersonatorId: string | null = null) {
  const id = uid() + uid().replace(/-/g, '');
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86400_000).toISOString();
  await db.insert(sessions).values({ id, userId, expiresAt, impersonatorId });
  return { id, expiresAt };
}

export async function getSessionUser(db: DB, sessionId: string): Promise<SessionUser | null> {
  const row = await db
    .select({
      id: users.id,
      email: users.email,
      name: users.name,
      role: users.role,
      disabled: users.disabled,
      expiresAt: sessions.expiresAt,
      impersonatorId: sessions.impersonatorId,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(eq(sessions.id, sessionId))
    .get();
  if (!row || row.disabled) return null;
  if (row.expiresAt < new Date().toISOString()) {
    await destroySession(db, sessionId);
    return null;
  }
  return { id: row.id, email: row.email, name: row.name, role: row.role, impersonatorId: row.impersonatorId };
}

export async function destroySession(db: DB, sessionId: string) {
  await db.delete(sessions).where(eq(sessions.id, sessionId));
}

export async function purgeExpiredSessions(db: DB) {
  await db.delete(sessions).where(lt(sessions.expiresAt, new Date().toISOString()));
}
