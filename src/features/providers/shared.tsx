import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { formatCLP, formatDate } from '../../lib/format';
import { ErrorText, Field, Modal } from '../../components/ui';

export interface Agreement { id: string; title: string; discountType: 'percent' | 'fixed'; discountValue: number; conditions: string | null; code: string | null; validTo: string }
export interface Provider { id: string; slug: string; name: string; category: string; region: string; commune: string | null; description: string | null; logoUrl: string | null; gallery: string[]; priceFromClp: number | null; agreement?: Agreement | null }

export const discountLabel = (a: Agreement) => (a.discountType === 'percent' ? `${a.discountValue}% dcto.` : `${formatCLP(a.discountValue)} dcto.`);

export function useDirectory(filters: { category?: string; region?: string; q?: string }) {
  const qs = new URLSearchParams(Object.entries(filters).filter(([, v]) => v) as [string, string][]).toString();
  return useQuery({ queryKey: ['directory', qs], queryFn: () => api.get<{ providers: Provider[]; facets: { categories: string[]; regions: string[] } }>(`/api/public/providers${qs ? `?${qs}` : ''}`) });
}

export function Filters({ value, onChange, facets }: { value: { category: string; region: string; q: string }; onChange: (v: { category: string; region: string; q: string }) => void; facets?: { categories: string[]; regions: string[] } }) {
  return (
    <div className="mb-4 flex flex-col gap-2 sm:flex-row">
      <input className="input sm:max-w-xs" placeholder="Buscar proveedor…" value={value.q} onChange={(e) => onChange({ ...value, q: e.target.value })} aria-label="Buscar proveedor" />
      <select className="input sm:w-52" value={value.category} onChange={(e) => onChange({ ...value, category: e.target.value })} aria-label="Categoría">
        <option value="">Todas las categorías</option>{facets?.categories.map((c) => <option key={c}>{c}</option>)}
      </select>
      <select className="input sm:w-52" value={value.region} onChange={(e) => onChange({ ...value, region: e.target.value })} aria-label="Región">
        <option value="">Todas las regiones</option>{facets?.regions.map((c) => <option key={c}>{c}</option>)}
      </select>
    </div>
  );
}

export function ProviderCard({ p, href, actions }: { p: Provider; href: string; actions?: React.ReactNode }) {
  return (
    <article className="card flex flex-col">
      <div className="flex items-start gap-3">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-lime font-display text-xl font-extrabold text-brand-700">
          {p.logoUrl ? <img src={p.logoUrl} alt="" className="h-full w-full object-cover" loading="lazy" /> : p.name[0]}
        </div>
        <div className="min-w-0">
          <Link to={href} className="font-semibold hover:underline">{p.name}</Link>
          <div className="text-xs text-muted">{p.category} · {p.commune ? `${p.commune}, ` : ''}{p.region}</div>
        </div>
      </div>
      {p.description && <p className="mt-2 line-clamp-2 text-sm text-muted">{p.description}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
        {p.priceFromClp ? <span className="text-muted">Desde {formatCLP(p.priceFromClp)}</span> : null}
        {p.agreement && <span className="badge bg-lime text-brand-700" title={p.agreement.title}>Convenio: {discountLabel(p.agreement)}</span>}
      </div>
      {actions && <div className="mt-auto flex flex-wrap gap-2 pt-4">{actions}</div>}
    </article>
  );
}

export function AgreementBox({ a }: { a: Agreement }) {
  return (
    <div className="rounded-3xl bg-brand-700 p-6 text-white">
      <div className="text-xs font-bold uppercase tracking-widest text-pink">Beneficio exclusivo Party Pass</div>
      <div className="font-display-tight mt-2 text-3xl text-lime">{a.title}</div>
      {a.conditions && <p className="mt-2 text-sm text-brand-100">{a.conditions}</p>}
      <div className="mt-2 flex flex-wrap gap-3 text-sm">
        {a.code && <span>Código: <code className="rounded-lg bg-lime px-2 py-0.5 font-bold text-brand-700">{a.code}</code></span>}
        <span className="text-brand-100">Vigente hasta {formatDate(a.validTo)}</span>
      </div>
    </div>
  );
}

export function QuoteModal({ provider, eventId, events, onClose, onSent }: { provider: Provider; eventId?: string; events?: { id: string; title: string }[]; onClose: () => void; onSent: () => void }) {
  const [ev, setEv] = useState(eventId ?? events?.[0]?.id ?? '');
  const [message, setMessage] = useState('Hola, me gustaría recibir una cotización para mi evento.');
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  return (
    <Modal open onClose={onClose} title={`Solicitar cotización · ${provider.name}`} footer={<><button className="btn-secondary" onClick={onClose}>Cancelar</button><button className="btn-primary" form="quote-form" disabled={busy || !ev}>Enviar solicitud</button></>}>
      <form id="quote-form" className="space-y-3" onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try { await api.post(`/api/app/events/${ev}/providers/${provider.id}/lead`, { message }); onSent(); } catch (er) { setErr(er); } finally { setBusy(false); }
      }}>
        {!eventId && (
          <Field label="Evento">
            <select className="input" value={ev} onChange={(e) => setEv(e.target.value)}>{events?.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}</select>
          </Field>
        )}
        {provider.agreement && <p className="rounded-2xl bg-lime p-3 text-sm text-brand-700">Tu solicitud incluirá el convenio: <strong>{provider.agreement.title}</strong></p>}
        <Field label="Mensaje"><textarea className="input" rows={4} required value={message} onChange={(e) => setMessage(e.target.value)} /></Field>
        <ErrorText error={err} />
      </form>
    </Modal>
  );
}
