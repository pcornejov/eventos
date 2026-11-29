import { createContext, useContext, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { SessionUser, LoginInput, RegisterInput } from '@shared/schemas';
import { api, ApiError } from './api';

interface AuthCtx {
  user: SessionUser | null;
  loading: boolean;
  login: (i: LoginInput) => Promise<SessionUser>;
  register: (i: RegisterInput) => Promise<SessionUser>;
  logout: () => Promise<void>;
}

const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const me = useQuery({
    queryKey: ['me'],
    queryFn: async () => {
      try {
        return (await api.get<{ user: SessionUser }>('/api/auth/me')).user;
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) return null;
        throw e;
      }
    },
    staleTime: 60_000,
  });
  const value: AuthCtx = {
    user: me.data ?? null,
    loading: me.isLoading,
    async login(i) {
      const { user } = await api.post<{ user: SessionUser }>('/api/auth/login', i);
      qc.clear();
      qc.setQueryData(['me'], user);
      return user;
    },
    async register(i) {
      const { user } = await api.post<{ user: SessionUser }>('/api/auth/register', i);
      qc.clear();
      qc.setQueryData(['me'], user);
      return user;
    },
    async logout() {
      await api.post('/api/auth/logout');
      qc.clear();
      qc.setQueryData(['me'], null);
    },
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth fuera de AuthProvider');
  return c;
}

export const homeForRole = (role: SessionUser['role']) =>
  role === 'admin' ? '/admin' : role === 'provider' ? '/proveedor' : '/app';
