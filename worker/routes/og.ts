import type { Context } from 'hono';
import type { AppEnv } from '../types';
import { publicInvitation } from './public';
import { EVENT_TYPE_LABELS } from '../../shared/schemas';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const FALLBACK_SHELL = `<!doctype html><html lang="es-CL"><head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /><title>eventos-pro</title></head><body><div id="root"></div></body></html>`;

function formatDate(iso: string) {
  return new Intl.DateTimeFormat('es-CL', { timeZone: 'America/Santiago', dateStyle: 'full', timeStyle: 'short' }).format(new Date(iso));
}

/**
 * /i/:slug — sirve el index.html de la SPA con meta OG del evento inyectados
 * (para que el link se vea bien en WhatsApp) y los datos iniciales embebidos
 * para hidratar sin un segundo request.
 */
export async function invitationPage(c: Context<AppEnv>) {
  const slug = c.req.param('slug') ?? '';
  const token = c.req.query('g') ?? null;
  const data = await publicInvitation(c.get('db'), slug, token);

  let shell: Response | null = null;
  try {
    const assetUrl = new URL('/index.html', c.req.url);
    const r = await c.env.ASSETS.fetch(new Request(assetUrl.toString(), { headers: { accept: 'text/html' } }));
    if (r.ok && (r.headers.get('content-type') ?? '').includes('text/html')) shell = r;
  } catch {}
  const base = shell ?? new Response(FALLBACK_SHELL, { headers: { 'content-type': 'text/html; charset=utf-8' } });

  if (!data) {
    const res = new HTMLRewriter().on('title', { element: (el) => { el.setInnerContent('Invitación no encontrada · eventos-pro'); } }).transform(base);
    return new Response(res.body, { status: 404, headers: { 'content-type': 'text/html; charset=utf-8' } });
  }

  const origin = new URL(c.req.url).origin;
  const ev = data.event;
  const title = (data.invitation.headline as string) || ev.title;
  const when = formatDate(ev.date);
  const description = `${EVENT_TYPE_LABELS[ev.type as keyof typeof EVENT_TYPE_LABELS] ?? 'Evento'} · ${when}${ev.venueName ? ` · ${ev.venueName}` : ''}${data.group ? ` · Invitación para ${data.group.name}` : ''}`;
  const image = ev.coverUrl ? new URL(ev.coverUrl, origin).toString() : null;
  const url = `${origin}/i/${ev.slug}`;
  const tags = [
    `<meta property="og:title" content="${esc(title)}" />`,
    `<meta property="og:description" content="${esc(description)}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:url" content="${esc(url)}" />`,
    `<meta property="og:locale" content="es_CL" />`,
    image ? `<meta property="og:image" content="${esc(image)}" />` : '',
    `<meta name="twitter:card" content="${image ? 'summary_large_image' : 'summary'}" />`,
    `<meta name="robots" content="noindex" />`,
    `<script id="__INVITE__" type="application/json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`,
  ].join('');

  const res = new HTMLRewriter()
    .on('title', { element: (el) => { el.setInnerContent(`${title} · ${when}`); } })
    .on('meta[property^="og:"]', { element: (el) => { el.remove(); } })
    .on('meta[name="description"]', { element: (el) => { el.setAttribute('content', description); } })
    .on('head', { element: (el) => { el.append(tags, { html: true }); } })
    .transform(base);
  return new Response(res.body, {
    status: 200,
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'private, no-cache' },
  });
}
