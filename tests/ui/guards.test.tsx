import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '../../src/lib/auth';
import { RequireRole } from '../../src/app/guards';

function renderAt(path: string, me: unknown) {
  vi.stubGlobal('fetch', vi.fn(async () =>
    me ? new Response(JSON.stringify({ user: me }), { status: 200, headers: { 'content-type': 'application/json' } })
       : new Response(JSON.stringify({ error: 'UNAUTHORIZED' }), { status: 401, headers: { 'content-type': 'application/json' } })));
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[path]}>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<div>LOGIN</div>} />
            <Route path="/app" element={<div>APP HOME</div>} />
            <Route path="/admin" element={<RequireRole roles={['admin']}><div>ADMIN</div></RequireRole>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('RequireRole', () => {
  beforeEach(() => vi.unstubAllGlobals());
  it('redirige a /login sin sesión', async () => {
    renderAt('/admin', null);
    expect(await screen.findByText('LOGIN')).toBeInTheDocument();
  });
  it('redirige a su home si el rol no corresponde', async () => {
    renderAt('/admin', { id: '1', email: 'a@b.c', name: 'A', role: 'organizer' });
    expect(await screen.findByText('APP HOME')).toBeInTheDocument();
  });
  it('muestra el contenido con el rol correcto', async () => {
    renderAt('/admin', { id: '1', email: 'a@b.c', name: 'A', role: 'admin' });
    expect(await screen.findByText('ADMIN')).toBeInTheDocument();
  });
});
