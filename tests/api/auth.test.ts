import { describe, it, expect } from 'vitest';
import { env } from 'cloudflare:workers';
import { Client, registered, uniqueEmail } from './helpers';
import { hashPassword, verifyPassword } from '../../worker/services/auth';

describe('auth', () => {
  it('hashea y verifica contraseñas con PBKDF2', async () => {
    const h = await hashPassword('hola12345');
    expect(h.startsWith('pbkdf2$100000$')).toBe(true);
    expect(await verifyPassword('hola12345', h)).toBe(true);
    expect(await verifyPassword('otra', h)).toBe(false);
  });

  it('registra, devuelve cookie HttpOnly y /me responde', async () => {
    const c = new Client();
    const email = uniqueEmail();
    const res = await c.req('POST', '/api/auth/register', { email, password: 'secreto123', name: 'Ana' });
    expect(res.status).toBe(201);
    expect(res.headers.get('set-cookie')).toMatch(/HttpOnly/i);
    const me = await c.json('GET', '/api/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe(email);
    expect(me.body.user.role).toBe('organizer');
  });

  it('rechaza email duplicado y datos inválidos', async () => {
    const c = await registered();
    const dup = await new Client().json('POST', '/api/auth/register', { email: c.email, password: 'secreto123', name: 'X' + 'y' });
    expect(dup.status).toBe(409);
    const bad = await new Client().json('POST', '/api/auth/register', { email: 'no-es-email', password: '1', name: '' });
    expect(bad.status).toBe(400);
  });

  it('no permite auto-registrarse como admin', async () => {
    const r = await new Client().json('POST', '/api/auth/register', { email: uniqueEmail(), password: 'secreto123', name: 'Hacker', role: 'admin' });
    expect(r.status).toBe(400);
  });

  it('login correcto e incorrecto', async () => {
    const c = await registered();
    const ok = await new Client().json('POST', '/api/auth/login', { email: c.email, password: 'secreto123' });
    expect(ok.status).toBe(200);
    const bad = await new Client().json('POST', '/api/auth/login', { email: c.email, password: 'mala' });
    expect(bad.status).toBe(401);
  });

  it('sesión inválida → 401', async () => {
    const c = new Client();
    c.cookie = 'sid=no-existe';
    expect((await c.get('/api/auth/me')).status).toBe(401);
    expect((await c.get('/api/app/ping')).status).toBe(401);
    expect((await new Client().get('/api/admin/ping')).status).toBe(401);
  });

  it('sesión expirada → 401', async () => {
    const c = await registered();
    const sid = c.cookie.split('=')[1];
    await env.DB.prepare('UPDATE sessions SET expires_at = ? WHERE id = ?').bind('2000-01-01T00:00:00.000Z', sid).run();
    expect((await c.get('/api/auth/me')).status).toBe(401);
  });

  it('logout invalida la sesión', async () => {
    const c = await registered();
    const old = c.cookie;
    await c.post('/api/auth/logout');
    const again = new Client();
    again.cookie = old;
    expect((await again.get('/api/auth/me')).status).toBe(401);
  });

  it('rol incorrecto → 403', async () => {
    const org = await registered('organizer');
    expect((await org.get('/api/app/ping')).status).toBe(200);
    expect((await org.get('/api/admin/ping')).status).toBe(403);
    expect((await org.get('/api/provider/ping')).status).toBe(403);
    const prov = await registered('provider');
    expect((await prov.get('/api/provider/ping')).status).toBe(200);
    expect((await prov.get('/api/app/ping')).status).toBe(403);
  });

  it('health', async () => {
    const r = await new Client().json('GET', '/api/health');
    expect(r.status).toBe(200);
    expect(r.body.ok).toBe(true);
  });
});
