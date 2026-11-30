import { useEffect, type ReactNode } from 'react';
import { Icon, hasIcon } from '../brand/Icon';

export function Spinner({ className = '' }: { className?: string }) {
  return <span role="status" aria-label="Cargando" className={`inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent ${className}`} />;
}

export function PageLoader() {
  return (
    <div className="space-y-3 p-4" aria-busy="true">
      <div className="skeleton h-8 w-1/3" />
      <div className="skeleton h-24 w-full" />
      <div className="skeleton h-24 w-full" />
    </div>
  );
}

export function SkeletonRows({ rows = 5 }: { rows?: number }) {
  return (
    <div className="space-y-2" aria-busy="true">
      {Array.from({ length: rows }).map((_, i) => <div key={i} className="skeleton h-10 w-full" />)}
    </div>
  );
}

export function EmptyState({ title, description, action, icon = 'sparkles' }: { title: string; description?: string; action?: ReactNode; icon?: string }) {
  return (
    <div className="flex flex-col items-center rounded-3xl bg-white px-6 py-12 text-center">
      <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-lime text-brand-700" aria-hidden>{hasIcon(icon) ? <Icon name={icon} size={30} /> : icon}</div>
      <h3 className="font-display text-2xl font-extrabold tracking-tight text-brand-700">{title}</h3>
      {description && <p className="mt-2 max-w-md text-sm text-muted">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="font-display-tight text-4xl text-brand-700 sm:text-5xl">{title}</h1>
        {subtitle && <p className="mt-2 text-sm font-medium text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Modal({ open, onClose, title, children, footer, wide, top }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; wide?: boolean; top?: boolean }) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className={`fixed inset-0 ${top ? 'z-[70]' : 'z-50'} flex items-end justify-center bg-brand-900/50 p-0 backdrop-blur-sm sm:items-center sm:p-4`} onMouseDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`max-h-[92vh] w-full overflow-y-auto rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl ${wide ? 'sm:max-w-3xl' : 'sm:max-w-lg'}`}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-brand-700/10 px-6 py-4">
          <h2 className="font-display text-xl font-extrabold tracking-tight text-brand-700">{title}</h2>
          <button className="btn-ghost btn-sm" onClick={onClose} aria-label="Cerrar"><Icon name="x" size={18} /></button>
        </div>
        <div className="px-6 py-5">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-brand-700/10 px-6 py-4">{footer}</div>}
      </div>
    </div>
  );
}

export function Field({ label, children, hint, error }: { label: string; children: ReactNode; hint?: string; error?: string }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      {children}
      {hint && !error && <span className="mt-1 block text-xs text-muted">{hint}</span>}
      {error && <span className="mt-1 block text-xs text-red-600">{error}</span>}
    </label>
  );
}

export type StatTone = 'stone' | 'green' | 'amber' | 'red' | 'brand' | 'lime' | 'pink' | 'dark';

/** Tarjeta de KPI. Los tonos "brand", "lime", "pink" y "dark" son bloques de color completos. */
export function Stat({ label, value, hint, tone = 'stone' }: { label: string; value: ReactNode; hint?: ReactNode; tone?: StatTone }) {
  const bg: Record<StatTone, string> = {
    stone: 'bg-white text-brand-700',
    green: 'bg-white text-emerald-700',
    amber: 'bg-white text-amber-700',
    red: 'bg-white text-red-700',
    brand: 'bg-brand-700 text-lime',
    lime: 'bg-lime text-brand-700',
    pink: 'bg-pink text-brand-700',
    dark: 'bg-ink text-lime',
  };
  const sub = tone === 'brand' || tone === 'dark' ? 'text-brand-100' : 'text-muted';
  return (
    <div className={`flex min-w-0 flex-col justify-between rounded-3xl p-4 sm:p-5 ${bg[tone]}`}>
      <div className={`text-sm font-semibold ${sub}`}>{label}</div>
      <div className="mt-2 font-display text-2xl font-extrabold tracking-tight [overflow-wrap:anywhere] sm:text-3xl xl:text-4xl">{value}</div>
      {hint && <div className={`mt-1 text-xs ${sub}`}>{hint}</div>}
    </div>
  );
}

export function ErrorText({ error }: { error: unknown }) {
  if (!error) return null;
  const msg = error instanceof Error ? error.message : String(error);
  return <p role="alert" className="rounded-2xl bg-red-50 px-4 py-2.5 text-sm font-medium text-red-700">{msg}</p>;
}

export function Badge({ children, tone = 'stone' }: { children: ReactNode; tone?: 'stone' | 'green' | 'amber' | 'red' | 'brand' | 'blue' }) {
  const tones = {
    stone: 'bg-brand-700/5 text-brand-700',
    green: 'bg-emerald-100 text-emerald-800',
    amber: 'bg-amber-100 text-amber-900',
    red: 'bg-red-100 text-red-800',
    brand: 'bg-lime text-brand-700',
    blue: 'bg-pink text-brand-700',
  };
  return <span className={`badge ${tones[tone]}`}>{children}</span>;
}
