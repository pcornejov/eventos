import { useState, type ReactNode } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../lib/auth';
import { api } from '../../lib/api';

export interface NavItem { to: string; label: string; icon?: string; end?: boolean }

export function Shell({ nav, title, children, header }: { nav: NavItem[]; title: string; children: ReactNode; header?: ReactNode }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const links = (
    <nav className="flex flex-col gap-0.5 p-3" aria-label="Navegación principal">
      {nav.map((n) => (
        <NavLink
          key={n.to}
          to={n.to}
          end={n.end}
          onClick={() => setOpen(false)}
          className={({ isActive }) =>
            `flex items-center gap-2 rounded-lg px-3 py-2 text-sm ${isActive ? 'bg-brand-50 font-semibold text-brand-800' : 'text-stone-700 hover:bg-stone-100'}`
          }
        >
          {n.icon && <span aria-hidden className="w-5 text-center">{n.icon}</span>}
          {n.label}
        </NavLink>
      ))}
    </nav>
  );
  return (
    <div className="min-h-screen">
      {user?.impersonatorId && (
        <div className="flex items-center justify-center gap-3 bg-amber-500 px-4 py-1.5 text-center text-xs font-medium text-white">
          Estás viendo como {user.email} (solo lectura)
          <button className="rounded bg-white/20 px-2 py-0.5 hover:bg-white/30" onClick={async () => { await api.post('/api/auth/stop-impersonation'); qc.removeQueries(); await qc.invalidateQueries({ queryKey: ['me'] }); navigate('/admin/usuarios'); }}>Volver al admin</button>
        </div>
      )}
      <header className="no-print sticky top-0 z-30 flex h-14 items-center justify-between border-b border-stone-200 bg-white/90 px-4 backdrop-blur">
        <div className="flex items-center gap-3">
          <button className="btn-ghost btn-sm lg:hidden" onClick={() => setOpen((o) => !o)} aria-label="Abrir menú" aria-expanded={open}>☰</button>
          <Link to="/" className="font-display text-lg text-brand-700">eventos-pro</Link>
          <span className="hidden text-sm text-stone-400 sm:inline">/ {title}</span>
        </div>
        <div className="flex items-center gap-3">
          {header}
          <span className="hidden text-sm text-stone-600 sm:inline">{user?.name}</span>
          <button className="btn-secondary btn-sm" onClick={async () => { await logout(); navigate('/login'); }}>Salir</button>
        </div>
      </header>
      <div className="flex">
        <aside className="no-print sticky top-14 hidden h-[calc(100vh-3.5rem)] w-60 shrink-0 overflow-y-auto border-r border-stone-200 bg-white lg:block">{links}</aside>
        {open && (
          <div className="fixed inset-0 z-40 bg-black/30 lg:hidden" onClick={() => setOpen(false)}>
            <aside className="h-full w-64 overflow-y-auto bg-white shadow-xl" onClick={(e) => e.stopPropagation()}>{links}</aside>
          </div>
        )}
        <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
