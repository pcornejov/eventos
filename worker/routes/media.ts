import { Hono } from 'hono';
import type { AppEnv } from '../types';
import { badRequest, HttpError, notFound } from '../lib/http';

export const mediaRoutes = new Hono<AppEnv>();

mediaRoutes.get('/*', async (c) => {
  const key = decodeURIComponent(c.req.path.replace(/^\/api\/media\//, ''));
  if (!key || key.includes('..')) throw notFound('Archivo');
  if (!c.env.MEDIA) throw notFound('Archivo');
  const obj = await c.env.MEDIA.get(key);
  if (!obj) throw notFound('Archivo');
  const headers = new Headers();
  obj.writeHttpMetadata(headers);
  headers.set('etag', obj.httpEtag);
  headers.set('cache-control', 'public, max-age=31536000, immutable');
  return new Response(obj.body, { headers });
});

const ALLOWED = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
export const MAX_UPLOAD = 5 * 1024 * 1024;

/** El binding R2 es opcional: sin él (R2 no habilitado en la cuenta) la app funciona pero no acepta fotos. */
export async function putImage(bucket: R2Bucket | undefined, prefix: string, file: File) {
  if (!bucket) throw new HttpError(503, 'MEDIA_DISABLED', 'La subida de imágenes no está disponible en este entorno');
  if (!ALLOWED.has(file.type)) throw badRequest('Formato no permitido (usa JPG, PNG, WEBP o GIF)');
  if (file.size > MAX_UPLOAD) throw badRequest('La imagen supera 5 MB');
  const ext = file.type.split('/')[1].replace('jpeg', 'jpg');
  const key = `${prefix}/${crypto.randomUUID()}.${ext}`;
  await bucket.put(key, await file.arrayBuffer(), { httpMetadata: { contentType: file.type } });
  return key;
}
