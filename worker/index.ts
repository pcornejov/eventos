import { Hono } from 'hono';
import type { AppEnv } from './types';
import { onError } from './lib/http';
import { readOnlyImpersonation, requireRole, session } from './middleware/session';
import { authRoutes } from './routes/auth';
import { eventRoutes } from './routes/events';
import { handleScheduled } from './cron';

const app = new Hono<AppEnv>();

app.onError(onError);
app.use('*', session);
app.use('/api/*', readOnlyImpersonation);

app.get('/api/health', (c) => c.json({ ok: true, env: c.env.APP_ENV, time: new Date().toISOString() }));
app.route('/api/auth', authRoutes);

// Áreas protegidas por rol (las rutas concretas se montan en sus módulos).
app.use('/api/admin/*', requireRole('admin'));
app.use('/api/provider/*', requireRole('provider'));
app.use('/api/app/*', requireRole('organizer', 'admin'));

app.get('/api/admin/ping', (c) => c.json({ ok: true, area: 'admin' }));
app.get('/api/provider/ping', (c) => c.json({ ok: true, area: 'provider' }));
app.route('/api/app/events', eventRoutes);
app.get('/api/app/ping', (c) => c.json({ ok: true, area: 'app' }));

app.all('/api/*', (c) => c.json({ error: 'NOT_FOUND', code: 'NOT_FOUND', message: 'Ruta no encontrada' }, 404));

// Cualquier otra ruta: assets estáticos / SPA.
app.all('*', (c) => c.env.ASSETS.fetch(c.req.raw));

export default {
  fetch: app.fetch,
  scheduled: (controller, env, ctx) => {
    ctx.waitUntil(handleScheduled(controller, env));
  },
} satisfies ExportedHandler<Env>;

export { app };
