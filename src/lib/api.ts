import type { ApiErrorBody } from '@shared/schemas';

export class ApiError extends Error {
  constructor(public status: number, public body: ApiErrorBody) {
    super(body.message ?? body.error ?? `Error ${status}`);
  }
  get code() { return this.body.code ?? this.body.error; }
}

type Listener = (e: ApiError) => void;
const planLimitListeners = new Set<Listener>();
/** El modal de upgrade se suscribe aquí: cualquier 402 PLAN_LIMIT lo abre. */
export function onPlanLimit(fn: Listener) {
  planLimitListeners.add(fn);
  return () => { planLimitListeners.delete(fn); };
}

export async function request<T>(method: string, path: string, data?: unknown): Promise<T> {
  const isForm = typeof FormData !== 'undefined' && data instanceof FormData;
  const res = await fetch(path, {
    method,
    credentials: 'same-origin',
    headers: data !== undefined && !isForm ? { 'content-type': 'application/json' } : undefined,
    body: data === undefined ? undefined : isForm ? (data as FormData) : JSON.stringify(data),
  });
  const ct = res.headers.get('content-type') ?? '';
  const payload = ct.includes('application/json') ? await res.json() : await res.text();
  if (!res.ok) {
    const err = new ApiError(res.status, typeof payload === 'string' ? { error: 'HTTP', message: payload } : payload);
    if (res.status === 402) planLimitListeners.forEach((l) => l(err));
    throw err;
  }
  return payload as T;
}

export const api = {
  get: <T>(p: string) => request<T>('GET', p),
  post: <T>(p: string, d?: unknown) => request<T>('POST', p, d ?? {}),
  put: <T>(p: string, d?: unknown) => request<T>('PUT', p, d ?? {}),
  patch: <T>(p: string, d?: unknown) => request<T>('PATCH', p, d ?? {}),
  del: <T>(p: string) => request<T>('DELETE', p),
  req: <T>(method: string, p: string, d?: unknown) => request<T>(method, p, d),
};
