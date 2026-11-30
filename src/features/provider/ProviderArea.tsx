import { useEffect, useState } from 'react';
import { Route, Routes } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Shell } from '../../app/layouts/Shell';
import { api } from '../../lib/api';
import { Badge, EmptyState, ErrorText, Field, PageHeader, PageLoader, SkeletonRows, Stat } from '../../components/ui';
import { formatCLP, formatDate } from '../../lib/format';
import { EVENT_TYPE_LABELS, LEAD_STATUS_LABELS, PROVIDER_CATEGORIES, REGIONS, type EventType } from '@shared/schemas';
import { MoneyInput } from '../organizer/sections/Budget';

interface Me { id: string; slug: string; name: string; category: string; region: string; commune: string | null; description: string | null; priceFromClp: number | null; active: boolean; logoUrl: string | null; gallery: { key: string; url: string }[] }
interface Lead { id: string; status: keyof typeof LEAD_STATUS_LABELS; message: string; createdAt: string; eventTitle: string; eventDate: string; eventType: EventType; organizerName: string; organizerEmail: string; agreementTitle: string | null }
interface Agreement { id: string; title: string; discountType: string; discountValue: number; conditions: string | null; code: string | null; validFrom: string; validTo: string; feeType: string; feeValue: number; providerAccepted: boolean; active: boolean }

const useMe = () => useQuery({ queryKey: ['provider-me'], queryFn: () => api.get<{ provider: Me | null }>('/api/provider/me') });

export default function ProviderArea() {
  const nav = [
    { to: '/proveedor', label: 'Leads', icon: 'inbox', end: true },
    { to: '/proveedor/perfil', label: 'Perfil y galería', icon: 'store' },
    { to: '/proveedor/convenios', label: 'Convenios', icon: 'handshake' },
  ];
  return (
    <Shell title="Proveedor" nav={nav}>
      <Routes>
        <Route index element={<Leads />} />
        <Route path="perfil" element={<Profile />} />
        <Route path="convenios" element={<Agreements />} />
      </Routes>
    </Shell>
  );
}

function NeedsProfile() {
  return <EmptyState icon="store" title="Completa tu perfil" description="Crea tu perfil de proveedor para aparecer en la red (requiere aprobación del equipo)." action={<a href="/proveedor/perfil" className="btn-primary">Crear perfil</a>} />;
}

function Leads() {
  const me = useMe();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['provider-leads'], queryFn: () => api.get<{ leads: Lead[]; stats: { total: number; new: number; contacted: number; won: number; lost: number; conversionPct: number } }>('/api/provider/leads'), enabled: !!me.data?.provider });
  const upd = useMutation({ mutationFn: ({ id, status }: { id: string; status: string }) => api.patch(`/api/provider/leads/${id}`, { status }), onSuccess: () => qc.invalidateQueries({ queryKey: ['provider-leads'] }) });
  const [filter, setFilter] = useState('');
  if (me.isLoading) return <PageLoader />;
  if (!me.data?.provider) return <NeedsProfile />;
  const s = q.data?.stats;
  const leads = (q.data?.leads ?? []).filter((l) => !filter || l.status === filter);
  return (
    <div>
      <PageHeader title="Bandeja de leads" subtitle={me.data.provider.active ? <>Tu perfil está publicado · <a className="text-brand-700 underline" href={`/proveedores/${me.data.provider.slug}`} target="_blank" rel="noreferrer">ver</a></> : 'Tu perfil está pendiente de aprobación'} />
      {s && (
        <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-5">
          <Stat label="Total" value={s.total} />
          <Stat label="Nuevos" value={<span data-testid="leads-new">{s.new}</span>} tone="lime" />
          <Stat label="Contactados" value={s.contacted} />
          <Stat label="Ganados" value={s.won} tone="pink" />
          <Stat label="Conversión" value={`${s.conversionPct}%`} tone="brand" />
        </div>
      )}
      <select className="input mb-3 w-auto" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filtrar por estado">
        <option value="">Todos los estados</option>{Object.entries(LEAD_STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select>
      {q.isLoading ? <SkeletonRows /> : leads.length === 0 ? <EmptyState icon="inbox" title="Sin leads" description="Cuando un organizador te pida cotización aparecerá aquí." /> : (
        <ul className="space-y-3">
          {leads.map((l) => (
            <li key={l.id} className="card" data-testid="lead-card">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <div className="font-semibold">{l.eventTitle} <span className="text-sm font-normal text-muted">· {EVENT_TYPE_LABELS[l.eventType]} · {formatDate(l.eventDate)}</span></div>
                  <div className="text-sm text-muted">{l.organizerName} · <a className="text-brand-700 underline" href={`mailto:${l.organizerEmail}`}>{l.organizerEmail}</a></div>
                  {l.agreementTitle && <div className="mt-1"><Badge tone="brand">Convenio: {l.agreementTitle}</Badge></div>}
                  <p className="mt-2 text-sm">“{l.message}”</p>
                  <div className="mt-1 text-xs text-brand-700/50">Recibido {formatDate(l.createdAt, { dateStyle: 'medium', timeStyle: 'short' })}</div>
                </div>
                <select className="input w-40 shrink-0" value={l.status} onChange={(e) => upd.mutate({ id: l.id, status: e.target.value })} aria-label={`Estado del lead de ${l.eventTitle}`}>
                  {Object.entries(LEAD_STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Profile() {
  const me = useMe();
  const qc = useQueryClient();
  const p = me.data?.provider;
  const [f, setF] = useState({ name: '', category: PROVIDER_CATEGORIES[0] as string, region: 'Metropolitana', commune: '', description: '', priceFromClp: 0 });
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    if (p) setF({ name: p.name, category: p.category, region: p.region, commune: p.commune ?? '', description: p.description ?? '', priceFromClp: p.priceFromClp ?? 0 });
  }, [p]);
  const save = useMutation({
    mutationFn: () => (p ? api.put('/api/provider/me', { ...f, priceFromClp: f.priceFromClp || null }) : api.post('/api/provider/me', { ...f, priceFromClp: f.priceFromClp || null })),
    onSuccess: () => { setSaved(true); setTimeout(() => setSaved(false), 2000); qc.invalidateQueries({ queryKey: ['provider-me'] }); },
  });
  const upload = useMutation({
    mutationFn: ({ file, kind }: { file: File; kind: 'logo' | 'gallery' }) => { const fd = new FormData(); fd.append('file', file); return api.post(`/api/provider/me/media?kind=${kind}`, fd); },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['provider-me'] }),
  });
  const delImg = useMutation({ mutationFn: (key: string) => api.req('DELETE', '/api/provider/me/gallery', { key }), onSuccess: () => qc.invalidateQueries({ queryKey: ['provider-me'] }) });
  if (me.isLoading) return <PageLoader />;
  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader title="Perfil del proveedor" subtitle={p ? (p.active ? 'Publicado en la red' : 'Pendiente de aprobación') : 'Crea tu perfil'} />
      <form className="card space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <Field label="Nombre comercial"><input className="input" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Categoría"><select className="input" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{PROVIDER_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></Field>
          <Field label="Región (cobertura)"><select className="input" value={f.region} onChange={(e) => setF({ ...f, region: e.target.value })}>{REGIONS.map((c) => <option key={c}>{c}</option>)}</select></Field>
          <Field label="Comuna"><input className="input" value={f.commune} onChange={(e) => setF({ ...f, commune: e.target.value })} /></Field>
        </div>
        <Field label="Descripción"><textarea className="input" rows={5} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
        <Field label="Precios desde (CLP)"><MoneyInput value={f.priceFromClp} onChange={(n) => setF({ ...f, priceFromClp: n })} aria-label="Precios desde (CLP)" /></Field>
        <ErrorText error={save.error} />
        <div className="flex justify-end"><button className="btn-primary" disabled={save.isPending}>{saved ? 'Guardado ✓' : p ? 'Guardar' : 'Crear perfil'}</button></div>
      </form>
      {p && (
        <div className="card space-y-4">
          <div>
            <h2 className="font-display text-xl font-extrabold text-brand-700">Logo</h2>
            <div className="mt-2 flex items-center gap-3">
              {p.logoUrl && <img src={p.logoUrl} alt="Logo" className="h-16 w-16 rounded-xl object-cover" />}
              <input type="file" accept="image/jpeg,image/png,image/webp" className="text-sm" onChange={(e) => { const file = e.target.files?.[0]; if (file) upload.mutate({ file, kind: 'logo' }); }} aria-label="Subir logo" />
            </div>
          </div>
          <div>
            <h2 className="font-display text-xl font-extrabold text-brand-700">Galería ({p.gallery.length}/12)</h2>
            <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-4">
              {p.gallery.map((g) => (
                <div key={g.key} className="relative">
                  <img src={g.url} alt="" className="aspect-square w-full rounded-lg object-cover" />
                  <button className="absolute right-1 top-1 rounded bg-white/90 px-1.5 text-xs" onClick={() => delImg.mutate(g.key)} aria-label="Eliminar foto">✕</button>
                </div>
              ))}
            </div>
            <input type="file" accept="image/jpeg,image/png,image/webp" className="mt-2 text-sm" onChange={(e) => { const file = e.target.files?.[0]; if (file) upload.mutate({ file, kind: 'gallery' }); }} aria-label="Agregar foto a la galería" />
            <ErrorText error={upload.error} />
          </div>
        </div>
      )}
    </div>
  );
}

function Agreements() {
  const me = useMe();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['provider-agreements'], queryFn: () => api.get<{ agreements: Agreement[] }>('/api/provider/agreements'), enabled: !!me.data?.provider });
  const accept = useMutation({ mutationFn: (id: string) => api.post(`/api/provider/agreements/${id}/accept`), onSuccess: () => qc.invalidateQueries({ queryKey: ['provider-agreements'] }) });
  if (me.isLoading) return <PageLoader />;
  if (!me.data?.provider) return <NeedsProfile />;
  const now = new Date().toISOString();
  return (
    <div className="max-w-3xl">
      <PageHeader title="Convenios" subtitle="Los convenios los propone el equipo de Party Pass; revísalos y acéptalos para publicarlos." />
      {q.isLoading ? <SkeletonRows /> : q.data?.agreements.length === 0 ? <EmptyState icon="handshake" title="Sin convenios" description="El equipo te propondrá un convenio pronto." /> : (
        <ul className="space-y-3">
          {q.data?.agreements.map((a) => {
            const expired = a.validTo < now;
            return (
              <li key={a.id} className="card">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <div className="font-semibold">{a.title} {expired ? <Badge tone="red">Vencido</Badge> : a.providerAccepted ? <Badge tone="green">Aceptado</Badge> : <Badge tone="amber">Por aceptar</Badge>}</div>
                    <div className="text-sm text-muted">Descuento: {a.discountType === 'percent' ? `${a.discountValue}%` : formatCLP(a.discountValue)} · Código {a.code ?? '—'}</div>
                    <div className="text-sm text-muted">Vigencia: {formatDate(a.validFrom)} – {formatDate(a.validTo)}</div>
                    <div className="text-sm text-muted">Fee para la plataforma: {a.feeType === 'percent' ? `${a.feeValue}% por contratación` : a.feeType === 'fixed' ? `${formatCLP(a.feeValue)} por contratación` : `${formatCLP(a.feeValue)} por lead`}</div>
                    {a.conditions && <p className="mt-1 text-sm text-muted">{a.conditions}</p>}
                  </div>
                  {!a.providerAccepted && !expired && <button className="btn-primary shrink-0" onClick={() => accept.mutate(a.id)}>Aceptar convenio</button>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
