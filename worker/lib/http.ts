import type { Context } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import { ZodError, type ZodType } from 'zod';

export class HttpError extends Error {
  constructor(public status: ContentfulStatusCode, public code: string, message?: string, public extra: Record<string, unknown> = {}) {
    super(message ?? code);
  }
}

export const badRequest = (message: string) => new HttpError(400, 'BAD_REQUEST', message);
export const unauthorized = () => new HttpError(401, 'UNAUTHORIZED', 'Debes iniciar sesión');
export const forbidden = () => new HttpError(403, 'FORBIDDEN', 'No tienes permiso para esta acción');
export const notFound = (what = 'Recurso') => new HttpError(404, 'NOT_FOUND', `${what} no encontrado`);
export const conflict = (code: string, message: string, extra: Record<string, unknown> = {}) => new HttpError(409, code, message, extra);

export async function body<T>(c: Context, schema: ZodType<T>): Promise<T> {
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    throw badRequest('JSON inválido');
  }
  return schema.parse(raw);
}

export function onError(err: Error, c: Context) {
  if (err instanceof HttpError) {
    return c.json({ error: err.code, code: err.code, message: err.message, ...err.extra }, err.status);
  }
  if (err instanceof ZodError) {
    return c.json({ error: 'VALIDATION', code: 'VALIDATION', message: err.issues[0]?.message ?? 'Datos inválidos', issues: err.issues }, 400);
  }
  console.error(err);
  return c.json({ error: 'INTERNAL', code: 'INTERNAL', message: 'Error interno' }, 500);
}
