import { useState, type ReactNode } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../lib/auth';
import { api } from '../../lib/api';
import { Logo } from '../../components/brand/Logo';
import { Icon } from '../../components/brand/Icon';

export interface NavItem { to: string; label: string; icon?: string; end?: boolean }

export function Shell({ nav, title, children, header }: { nav: NavItem[]; title: string; children: ReactNode; header?: ReactNode }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const initials = (user?.name ?? '?').split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase();
  const links = (
    <nav className="flex flex-col gap-1" aria-label="Navegación principal">
      {nav.map((n) => (
        <NavLink
          key={n.to}
          to={n.to}
          end={n.end}
          onClick={() => setOpen(false)}
          className={({ isActive }) =>
            `flex items-center gap-3 rounded-2xl px-3.5 py-2.5 text-sm transition ${isActive ? 'bg-lime font-bold text-brand-700' : 'font-medium text-white/85 hover:bg-white/10 hover:text-white'}`
          }
        >
          {n.icon && <Icon name={n.icon} />}
          {n.label}
        </NavLink>
      ))}
    </nav>
  );
  const sidebar = (
    <div className="flex h-full flex-col gap-6 bg-brand-700 p-4">
      <div className="px-2 pt-2"><Logo tone="light" /></div>
      {links}
      <div className="mt-auto flex items-center gap-3 rounded-2xl bg-white/10 p-3 text-white">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-pink text-xs font-bold text-brand-700">{initials}</span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold">{user?.name}</div>
          <div className="truncate text-xs text-white/60">{user?.email}</div>
        </div>
      </div>
    </div>
  );
  return (
    <div className="min-h-screen bg-cream">
      {user?.impersonatorId && (
        <div className="flex items-center justify-center gap-3 bg-lime px-4 py-1.5 text-center text-xs font-semibold text-brand-700">
          Estás viendo como {user.email} (solo lectura)
          <button className="rounded-full bg-brand-700 px-3 py-0.5 text-lime" onClick={async () => { await api.post('/api/auth/stop-impersonation'); qc.removeQueries(); await qc.invalidateQueries({ queryKey: ['me'] }); navigate('/admin/usuarios'); }}>Volver al admin</button>
        </div>
      )}
      <div className="flex">
        <aside className="no-print sticky top-0 hidden h-screen w-64 shrink-0 overflow-y-auto lg:block">{sidebar}</aside>
        {open && (
          <div className="fixed inset-0 z-40 bg-brand-900/50 lg:hidden" onClick={() => setOpen(false)}>
            <aside className="h-full w-72 overflow-y-auto shadow-2xl" onClick={(e) => e.stopPropagation()}>{sidebar}</aside>
          </div>
        )}
        <div className="min-w-0 flex-1">
          <header className="no-print sticky top-0 z-30 flex h-16 items-center justify-between gap-3 bg-cream/85 px-4 backdrop-blur sm:px-6 lg:px-10">
            <div className="flex min-w-0 items-center gap-3">
              <button className="btn-ghost btn-sm lg:hidden" onClick={() => setOpen((o) => !o)} aria-label="Abrir menú" aria-expanded={open}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
              </button>
              <span className="lg:hidden"><Logo /></span>
              <span className="hidden truncate text-sm font-semibold text-muted lg:inline">{title}</span>
            </div>
            <div className="flex items-center gap-2">
              {header}
              <button className="btn-secondary btn-sm" onClick={async () => { await logout(); navigate('/login'); }}>Salir</button>
            </div>
          </header>
          <main className="px-4 pb-12 pt-2 sm:px-6 lg:px-10">{children}</main>
        </div>
      </div>
    </div>
  );
}
