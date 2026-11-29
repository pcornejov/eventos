/**
 * Entrada alternativa para desplegar SIN Workers Static Assets: los archivos de
 * la SPA van embebidos en el bundle y se exponen como un binding ASSETS falso
 * con el mismo comportamiento (fallback SPA a index.html).
 * Se usa cuando la subida de assets no está disponible (ver scripts/deploy.sh).
 */
// @ts-expect-error módulo generado por scripts/embed-assets.mjs
import files from '../.wrangler/embedded/assets.js';
import worker from './index';

type Embedded = Record<string, { type: string; b64: string }>;
const cache = new Map<string, Uint8Array>();
const bytes = (path: string) => {
  let b = cache.get(path);
  if (!b) {
    b = Uint8Array.from(atob((files as Embedded)[path].b64), (c) => c.charCodeAt(0));
    cache.set(path, b);
  }
  return b;
};

const ASSETS = {
  async fetch(input: RequestInfo | URL): Promise<Response> {
    const url = new URL(input instanceof Request ? input.url : input.toString());
    let path = decodeURIComponent(url.pathname);
    if (path.endsWith('/')) path += 'index.html';
    const f = (files as Embedded)[path];
    if (!f) {
      // Igual que not_found_handling: "single-page-application".
      if (path.startsWith('/assets/')) return new Response('Not found', { status: 404 });
      return new Response(bytes('/index.html'), { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' } });
    }
    const immutable = path.startsWith('/assets/');
    return new Response(bytes(path), { headers: { 'content-type': f.type, 'cache-control': immutable ? 'public, max-age=31536000, immutable' : 'public, max-age=300' } });
  },
} as unknown as Fetcher;

export default {
  fetch: (req, env, ctx) => worker.fetch(req, { ...env, ASSETS }, ctx),
  scheduled: (controller, env, ctx) => worker.scheduled(controller, { ...env, ASSETS }, ctx),
} satisfies ExportedHandler<Env>;
