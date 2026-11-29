import { exports } from 'cloudflare:workers';

export const BASE = 'http://localhost';

export class Client {
  cookie = '';
  async req(method: string, path: string, data?: unknown, headers: Record<string, string> = {}) {
    const res = await exports.default.fetch(
      new Request(BASE + path, {
        method,
        headers: {
          ...(data !== undefined ? { 'content-type': 'application/json' } : {}),
          ...(this.cookie ? { cookie: this.cookie } : {}),
          ...headers,
        },
        body: data !== undefined ? (typeof data === 'string' ? data : JSON.stringify(data)) : undefined,
        redirect: 'manual',
      }),
    );
    const sidCookie = res.headers.getSetCookie().find((h) => h.startsWith('sid='));
    if (sidCookie) {
      const v = /^sid=([^;]*)/.exec(sidCookie)?.[1] ?? '';
      this.cookie = v ? `sid=${v}` : '';
    }
    return res;
  }
  get(p: string) { return this.req('GET', p); }
  post(p: string, d?: unknown) { return this.req('POST', p, d ?? {}); }
  put(p: string, d?: unknown) { return this.req('PUT', p, d ?? {}); }
  patch(p: string, d?: unknown) { return this.req('PATCH', p, d ?? {}); }
  del(p: string) { return this.req('DELETE', p); }
  async json<T = any>(method: string, p: string, d?: unknown): Promise<{ status: number; body: T }> {
    const r = await this.req(method, p, d);
    const text = await r.text();
    return { status: r.status, body: (text ? JSON.parse(text) : null) as T };
  }
}

let n = 0;
export const uniqueEmail = (prefix = 'u') => `${prefix}${Date.now()}${n++}${Math.floor(Math.random() * 1e6)}@test.local`;

export async function registered(role: 'organizer' | 'provider' = 'organizer') {
  const c = new Client();
  const email = uniqueEmail(role);
  const r = await c.json('POST', '/api/auth/register', { email, password: 'secreto123', name: 'Test User', role });
  if (r.status !== 201) throw new Error('register failed ' + JSON.stringify(r.body));
  return Object.assign(c, { email, userId: r.body.user.id as string });
}

import { TEST_PASSWORD } from './seed-runner';
import { DEMO_EMAILS } from '../../seed/data';

export async function loginAs(who: keyof typeof DEMO_EMAILS) {
  const c = new Client();
  const r = await c.json('POST', '/api/auth/login', { email: DEMO_EMAILS[who], password: TEST_PASSWORD });
  if (r.status !== 200) throw new Error('login failed ' + JSON.stringify(r.body));
  return c;
}

export async function newEvent(c: Client, overrides: Record<string, unknown> = {}) {
  const r = await c.json('POST', '/api/app/events', { type: 'wedding', title: 'Evento de prueba', date: '2027-03-20T20:00:00.000Z', ...overrides });
  if (r.status !== 201) throw new Error('event failed ' + JSON.stringify(r.body));
  return r.body.event as { id: string; slug: string };
}
