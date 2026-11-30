import { useEffect, useState } from 'react';
import { Route, Routes, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Shell } from '../../app/layouts/Shell';
import { api } from '../../lib/api';
import { Badge, ErrorText, Field, Modal, PageHeader, PageLoader, SkeletonRows, Stat } from '../../components/ui';
import { formatCLP, formatDate, formatDateTime } from '../../lib/format';
import { LIMIT_LABELS, type LimitKey } from '@shared/plans';
import { EVENT_TYPE_LABELS, PROVIDER_CATEGORIES, REGIONS, type EventType } from '@shared/schemas';
import { bpsToPercentLabel } from '@shared/gifts';

const NAV = [
  { to: '/admin', label: 'Resumen', icon: 'chart', end: true },
  { to: '/admin/planes', label: 'Planes y límites', icon: 'star' },
  { to: '/admin/plantillas', label: 'Plantillas', icon: 'palette' },
  { to: '/admin/proveedores', label: 'Proveedores', icon: 'store' },
  { to: '/admin/convenios', label: 'Convenios', icon: 'handshake' },
  { to: '/admin/usuarios', label: 'Usuarios', icon: 'user' },
  { to: '/admin/eventos', label: 'Eventos', icon: 'calendar' },
  { to: '/admin/finanzas', label: 'Finanzas', icon: 'dollar' },
  { to: '/admin/configuracion', label: 'Configuración', icon: 'settings' },
  { to: '/admin/auditoria', label: 'Auditoría', icon: 'scroll' },
];

export default function AdminArea() {
  return (
    <Shell title="Backoffice" nav={NAV}>
      <Routes>
        <Route index element={<Overview />} />
        <Route path="planes" element={<Plans />} />
        <Route path="plantillas" element={<Templates />} />
        <Route path="proveedores" element={<Providers />} />
        <Route path="convenios" element={<Agreements />} />
        <Route path="usuarios" element={<Users />} />
        <Route path="eventos" element={<Events />} />
        <Route path="finanzas" element={<Finance />} />
        <Route path="configuracion" element={<SettingsPage />} />
        <Route path="auditoria" element={<Audit />} />
      </Routes>
    </Shell>
  );
}

function useAdmin<T>(key: string, path: string) {
  return useQuery({ queryKey: ['admin', key, path], queryFn: () => api.get<T>(path) });
}
function useInvalidateAdmin() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: ['admin'] });
}

function Overview() {
  const q = useAdmin<Record<string, number>>('overview', '/api/admin/overview');
  if (!q.data) return <PageLoader />;
  return (
    <div>
      <PageHeader title="Resumen" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Stat label="Usuarios" value={q.data.users} tone="brand" />
        <Stat label="Eventos" value={q.data.events} tone="lime" />
        <Stat label="Invitados" value={q.data.guests} tone="pink" />
        <Stat label="Proveedores" value={q.data.providers} hint={`${q.data.pendingProviders} pendientes de aprobación`} tone={q.data.pendingProviders ? 'amber' : 'dark'} />
        <Stat label="Leads" value={q.data.leads} />
      </div>
    </div>
  );
}

// ---------- Planes ----------
interface PlanRow { id: string; code: string; name: string; priceClp: number; billing: string; active: boolean; limits: Record<string, number> }

function Plans() {
  const q = useAdmin<{ plans: PlanRow[]; limitKeys: LimitKey[] }>('plans', '/api/admin/plans');
  const inv = useInvalidateAdmin();
  const [edit, setEdit] = useState<PlanRow | null>(null);
  const [creating, setCreating] = useState(false);
  if (!q.data) return <PageLoader />;
  return (
    <div>
      <PageHeader title="Planes y límites" subtitle="Los cambios aplican de inmediato, sin deploy. -1 = ilimitado; en features 1 = incluido, 0 = bloqueado." actions={<button className="btn-primary" onClick={() => setCreating(true)}>Nuevo plan</button>} />
      <div className="card overflow-x-auto p-0">
        <table className="table-base min-w-[720px]">
          <thead><tr><th>Límite</th>{q.data.plans.map((p) => <th key={p.id} className="text-center">{p.name} <span className="font-normal normal-case">({p.code})</span></th>)}</tr></thead>
          <tbody>
            <tr><td className="font-medium">Precio</td>{q.data.plans.map((p) => <td key={p.id} className="text-center">{formatCLP(p.priceClp)} <span className="text-xs text-muted">{p.billing === 'monthly' ? '/mes' : p.billing === 'one_time' ? 'único' : ''}</span></td>)}</tr>
            {q.data.limitKeys.map((k) => (
              <tr key={k}><td>{LIMIT_LABELS[k]} <code className="text-xs text-brand-700/50">{k}</code></td>{q.data.plans.map((p) => <td key={p.id} className="text-center" data-testid={`limit-${p.code}-${k}`}>{p.limits[k] ?? '—'}</td>)}</tr>
            ))}
            <tr><td></td>{q.data.plans.map((p) => <td key={p.id} className="text-center"><button className="btn-secondary btn-sm" onClick={() => setEdit(p)}>Editar {p.name}</button></td>)}</tr>
          </tbody>
        </table>
      </div>
      {edit && <PlanModal plan={edit} limitKeys={q.data.limitKeys} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); inv(); }} />}
      {creating && <NewPlanModal onClose={() => setCreating(false)} onSaved={() => { setCreating(false); inv(); }} />}
    </div>
  );
}

function PlanModal({ plan, limitKeys, onClose, onSaved }: { plan: PlanRow; limitKeys: LimitKey[]; onClose: () => void; onSaved: () => void }) {
  const [meta, setMeta] = useState({ name: plan.name, priceClp: plan.priceClp, active: plan.active });
  const [limits, setLimits] = useState<Record<string, number>>(() => Object.fromEntries(limitKeys.map((k) => [k, plan.limits[k] ?? 0])));
  const save = useMutation({
    mutationFn: async () => {
      await api.patch(`/api/admin/plans/${plan.id}`, meta);
      await api.put(`/api/admin/plans/${plan.id}/limits`, limits);
    },
    onSuccess: onSaved,
  });
  return (
    <Modal open onClose={onClose} title={`Editar plan ${plan.name}`} wide footer={<><button className="btn-secondary" onClick={onClose}>Cancelar</button><button className="btn-primary" form="plan-form" disabled={save.isPending}>Guardar</button></>}>
      <form id="plan-form" className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Nombre"><input className="input" value={meta.name} onChange={(e) => setMeta({ ...meta, name: e.target.value })} /></Field>
          <Field label="Precio (CLP)"><input className="input" type="number" min={0} value={meta.priceClp} onChange={(e) => setMeta({ ...meta, priceClp: Number(e.target.value) })} /></Field>
          <label className="mt-6 flex items-center gap-2 text-sm"><input type="checkbox" checked={meta.active} onChange={(e) => setMeta({ ...meta, active: e.target.checked })} /> Activo</label>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {limitKeys.map((k) => k.startsWith('feature_') ? (
            <label key={k} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={limits[k] !== 0} onChange={(e) => setLimits({ ...limits, [k]: e.target.checked ? 1 : 0 })} /> {LIMIT_LABELS[k]}</label>
          ) : (
            <Field key={k} label={`${LIMIT_LABELS[k]} (${k})`} hint="-1 = ilimitado"><input className="input" type="number" min={-1} value={limits[k]} onChange={(e) => setLimits({ ...limits, [k]: Number(e.target.value) })} aria-label={k} /></Field>
          ))}
        </div>
        <ErrorText error={save.error} />
      </form>
    </Modal>
  );
}

function NewPlanModal({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ code: '', name: '', priceClp: 0, billing: 'one_time' });
  const save = useMutation({ mutationFn: () => api.post('/api/admin/plans', f), onSuccess: onSaved });
  return (
    <Modal open onClose={onClose} title="Nuevo plan" footer={<><button className="btn-secondary" onClick={onClose}>Cancelar</button><button className="btn-primary" form="np">Crear</button></>}>
      <form id="np" className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <Field label="Código" hint="minúsculas, sin espacios"><input className="input" required value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} /></Field>
        <Field label="Nombre"><input className="input" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Precio (CLP)"><input className="input" type="number" min={0} value={f.priceClp} onChange={(e) => setF({ ...f, priceClp: Number(e.target.value) })} /></Field>
        <Field label="Cobro"><select className="input" value={f.billing} onChange={(e) => setF({ ...f, billing: e.target.value })}><option value="free">Gratis</option><option value="one_time">Pago único</option><option value="monthly">Mensual</option></select></Field>
        <ErrorText error={save.error} />
      </form>
    </Modal>
  );
}

// ---------- Plantillas ----------
function Templates() {
  const q = useAdmin<{ templates: { id: string; name: string; eventType: string; isPremium: boolean; active: boolean; config: Record<string, string> }[] }>('templates', '/api/admin/templates');
  const inv = useInvalidateAdmin();
  const upd = useMutation({ mutationFn: ({ id, ...p }: { id: string; isPremium?: boolean; active?: boolean }) => api.patch(`/api/admin/templates/${id}`, p), onSuccess: inv });
  if (!q.data) return <PageLoader />;
  return (
    <div>
      <PageHeader title="Plantillas" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {q.data.templates.map((t) => (
          <div key={t.id} className="card">
            <div className="mb-3 h-20 rounded-lg" style={{ background: `linear-gradient(135deg, ${t.config.background}, ${t.config.accentColor})`, border: `3px solid ${t.config.primaryColor}` }} />
            <div className="font-semibold">{t.name} <span className="text-xs text-muted">({t.eventType})</span></div>
            <div className="mt-3 flex flex-col gap-1 text-sm">
              <label className="flex items-center gap-2"><input type="checkbox" checked={t.active} onChange={(e) => upd.mutate({ id: t.id, active: e.target.checked })} /> Activa</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={t.isPremium} onChange={(e) => upd.mutate({ id: t.id, isPremium: e.target.checked })} /> Premium (solo Pro)</label>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ---------- Proveedores ----------
interface ProvRow { id: string; slug: string; name: string; category: string; region: string; commune: string | null; description: string | null; priceFromClp: number | null; active: boolean; ownerEmail: string | null; leads: number }

function Providers() {
  const q = useAdmin<{ providers: ProvRow[] }>('providers', '/api/admin/providers');
  const inv = useInvalidateAdmin();
  const [edit, setEdit] = useState<Partial<ProvRow> | null>(null);
  const toggle = useMutation({ mutationFn: (p: ProvRow) => api.patch(`/api/admin/providers/${p.id}`, { active: !p.active }), onSuccess: inv });
  if (!q.data) return <PageLoader />;
  return (
    <div>
      <PageHeader title="Proveedores" actions={<button className="btn-primary" onClick={() => setEdit({ category: PROVIDER_CATEGORIES[0], region: 'Metropolitana' })}>Nuevo proveedor</button>} />
      <div className="card overflow-x-auto p-0">
        <table className="table-base min-w-[720px]">
          <thead><tr><th>Nombre</th><th>Categoría</th><th>Región</th><th>Cuenta</th><th>Leads</th><th>Estado</th><th></th></tr></thead>
          <tbody>
            {q.data.providers.map((p) => (
              <tr key={p.id}>
                <td className="font-medium">{p.name}</td><td>{p.category}</td><td>{p.region}</td><td className="text-xs">{p.ownerEmail ?? '—'}</td><td>{p.leads}</td>
                <td>{p.active ? <Badge tone="green">Activo</Badge> : <Badge tone="amber">Pendiente</Badge>}</td>
                <td className="whitespace-nowrap text-right">
                  <button className="btn-ghost btn-sm" onClick={() => toggle.mutate(p)}>{p.active ? 'Desactivar' : 'Aprobar'}</button>
                  <button className="btn-ghost btn-sm" onClick={() => setEdit(p)}>Editar</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {edit && <ProviderModal p={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); inv(); }} />}
    </div>
  );
}

function ProviderModal({ p, onClose, onSaved }: { p: Partial<ProvRow>; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ name: p.name ?? '', category: p.category ?? '', region: p.region ?? '', commune: p.commune ?? '', description: p.description ?? '', priceFromClp: p.priceFromClp ?? 0, ownerEmail: p.ownerEmail ?? '' });
  const save = useMutation({
    mutationFn: () => { const payload = { ...f, ownerEmail: f.ownerEmail || null, priceFromClp: f.priceFromClp || null }; return p.id ? api.patch(`/api/admin/providers/${p.id}`, payload) : api.post('/api/admin/providers', payload); },
    onSuccess: onSaved,
  });
  return (
    <Modal open onClose={onClose} title={p.id ? `Editar ${p.name}` : 'Nuevo proveedor'} footer={<><button className="btn-secondary" onClick={onClose}>Cancelar</button><button className="btn-primary" form="pf">Guardar</button></>}>
      <form id="pf" className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <Field label="Nombre"><input className="input" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Categoría"><select className="input" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{PROVIDER_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></Field>
          <Field label="Región"><select className="input" value={f.region} onChange={(e) => setF({ ...f, region: e.target.value })}>{REGIONS.map((c) => <option key={c}>{c}</option>)}</select></Field>
        </div>
        <Field label="Comuna"><input className="input" value={f.commune} onChange={(e) => setF({ ...f, commune: e.target.value })} /></Field>
        <Field label="Descripción"><textarea className="input" rows={3} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
        <Field label="Precio desde (CLP)"><input className="input" type="number" min={0} value={f.priceFromClp} onChange={(e) => setF({ ...f, priceFromClp: Number(e.target.value) })} /></Field>
        <Field label="Email de la cuenta proveedor" hint="Vincula el perfil a un usuario con rol proveedor"><input className="input" type="email" value={f.ownerEmail} onChange={(e) => setF({ ...f, ownerEmail: e.target.value })} /></Field>
        <ErrorText error={save.error} />
      </form>
    </Modal>
  );
}

// ---------- Convenios ----------
interface AgRow { id: string; providerId: string; providerName: string; title: string; discountType: 'percent' | 'fixed'; discountValue: number; conditions: string | null; code: string | null; validFrom: string; validTo: string; feeType: 'percent' | 'fixed' | 'per_lead'; feeValue: number; providerAccepted: boolean; active: boolean }

function Agreements() {
  const q = useAdmin<{ agreements: AgRow[] }>('agreements', '/api/admin/agreements');
  const provs = useAdmin<{ providers: ProvRow[] }>('providers', '/api/admin/providers');
  const inv = useInvalidateAdmin();
  const [edit, setEdit] = useState<Partial<AgRow> | null>(null);
  const del = useMutation({ mutationFn: (id: string) => api.del(`/api/admin/agreements/${id}`), onSuccess: inv });
  if (!q.data) return <PageLoader />;
  const now = new Date().toISOString();
  return (
    <div>
      <PageHeader title="Convenios" subtitle="Descuentos para usuarios y fee para la plataforma. El proveedor debe aceptarlos para publicarse." actions={<button className="btn-primary" onClick={() => setEdit({ discountType: 'percent', feeType: 'per_lead', active: true })}>Nuevo convenio</button>} />
      <div className="card overflow-x-auto p-0">
        <table className="table-base min-w-[860px]">
          <thead><tr><th>Proveedor</th><th>Convenio</th><th>Descuento</th><th>Fee</th><th>Vigencia</th><th>Estado</th><th></th></tr></thead>
          <tbody>
            {q.data.agreements.map((a) => (
              <tr key={a.id}>
                <td className="font-medium">{a.providerName}</td>
                <td>{a.title}<div className="text-xs text-muted">{a.code}</div></td>
                <td>{a.discountType === 'percent' ? `${a.discountValue}%` : formatCLP(a.discountValue)}</td>
                <td>{a.feeType === 'percent' ? `${a.feeValue}%` : a.feeType === 'fixed' ? formatCLP(a.feeValue) : `${formatCLP(a.feeValue)}/lead`}</td>
                <td className="whitespace-nowrap text-xs">{formatDate(a.validFrom, { dateStyle: 'short' })} – {formatDate(a.validTo, { dateStyle: 'short' })}</td>
                <td>{a.validTo < now ? <Badge tone="red">Vencido</Badge> : !a.active ? <Badge>Inactivo</Badge> : a.providerAccepted ? <Badge tone="green">Vigente</Badge> : <Badge tone="amber">Por aceptar</Badge>}</td>
                <td className="whitespace-nowrap text-right"><button className="btn-ghost btn-sm" onClick={() => setEdit(a)}>Editar</button><button className="btn-ghost btn-sm" onClick={() => confirm('¿Eliminar convenio?') && del.mutate(a.id)}>✕</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {edit && <AgreementModal a={edit} providers={provs.data?.providers ?? []} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); inv(); }} />}
    </div>
  );
}

function AgreementModal({ a, providers, onClose, onSaved }: { a: Partial<AgRow>; providers: ProvRow[]; onClose: () => void; onSaved: () => void }) {
  const today = new Date().toISOString().slice(0, 10);
  const [f, setF] = useState({
    providerId: a.providerId ?? providers[0]?.id ?? '', title: a.title ?? '', discountType: a.discountType ?? 'percent', discountValue: a.discountValue ?? 10, conditions: a.conditions ?? '', code: a.code ?? '',
    validFrom: a.validFrom?.slice(0, 10) ?? today, validTo: a.validTo?.slice(0, 10) ?? `${Number(today.slice(0, 4)) + 1}${today.slice(4)}`, feeType: a.feeType ?? 'per_lead', feeValue: a.feeValue ?? 3000, active: a.active ?? true,
  });
  const save = useMutation({
    mutationFn: () => { const { providerId, ...rest } = f; const payload = { ...rest, conditions: f.conditions || null, code: f.code || null }; return a.id ? api.patch(`/api/admin/agreements/${a.id}`, payload) : api.post('/api/admin/agreements', { providerId, ...payload }); },
    onSuccess: onSaved,
  });
  return (
    <Modal open onClose={onClose} title={a.id ? 'Editar convenio' : 'Nuevo convenio'} footer={<><button className="btn-secondary" onClick={onClose}>Cancelar</button><button className="btn-primary" form="af">Guardar</button></>}>
      <form id="af" className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        {!a.id && <Field label="Proveedor"><select className="input" value={f.providerId} onChange={(e) => setF({ ...f, providerId: e.target.value })}>{providers.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>}
        <Field label="Título"><input className="input" required value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Tipo de descuento"><select className="input" value={f.discountType} onChange={(e) => setF({ ...f, discountType: e.target.value as 'percent' | 'fixed' })}><option value="percent">Porcentaje</option><option value="fixed">Monto fijo</option></select></Field>
          <Field label="Valor"><input className="input" type="number" min={1} value={f.discountValue} onChange={(e) => setF({ ...f, discountValue: Number(e.target.value) })} /></Field>
          <Field label="Tipo de fee"><select className="input" value={f.feeType} onChange={(e) => setF({ ...f, feeType: e.target.value as AgRow['feeType'] })}><option value="per_lead">Por lead</option><option value="percent">% por contratación</option><option value="fixed">Fijo por contratación</option></select></Field>
          <Field label="Valor del fee"><input className="input" type="number" min={0} value={f.feeValue} onChange={(e) => setF({ ...f, feeValue: Number(e.target.value) })} /></Field>
          <Field label="Desde"><input className="input" type="date" value={f.validFrom} onChange={(e) => setF({ ...f, validFrom: e.target.value })} /></Field>
          <Field label="Hasta"><input className="input" type="date" value={f.validTo} onChange={(e) => setF({ ...f, validTo: e.target.value })} /></Field>
        </div>
        <Field label="Código"><input className="input" value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} /></Field>
        <Field label="Condiciones"><textarea className="input" rows={2} value={f.conditions} onChange={(e) => setF({ ...f, conditions: e.target.value })} /></Field>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> Activo</label>
        <ErrorText error={save.error} />
      </form>
    </Modal>
  );
}

// ---------- Usuarios ----------
interface UserRow { id: string; email: string; name: string; role: 'organizer' | 'provider' | 'admin'; disabled: boolean; createdAt: string; events: number }

function Users() {
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  useEffect(() => { const t = setTimeout(() => setDebounced(q), 250); return () => clearTimeout(t); }, [q]);
  const list = useAdmin<{ users: UserRow[] }>('users', `/api/admin/users${debounced ? `?q=${encodeURIComponent(debounced)}` : ''}`);
  const inv = useInvalidateAdmin();
  const qc = useQueryClient();
  const nav = useNavigate();
  const upd = useMutation({ mutationFn: ({ id, ...p }: { id: string; role?: string; disabled?: boolean }) => api.patch(`/api/admin/users/${id}`, p), onSuccess: inv });
  const imp = useMutation({
    mutationFn: (u: UserRow) => api.post<{ user: { role: string } }>(`/api/admin/users/${u.id}/impersonate`),
    onSuccess: async (r) => { qc.removeQueries(); await qc.invalidateQueries({ queryKey: ['me'] }); nav(r.user.role === 'provider' ? '/proveedor' : '/app'); },
  });
  return (
    <div>
      <PageHeader title="Usuarios" />
      <input className="input mb-3 max-w-sm" placeholder="Buscar por email o nombre…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar usuario" />
      <ErrorText error={upd.error ?? imp.error} />
      {list.isLoading ? <SkeletonRows /> : (
        <div className="card overflow-x-auto p-0">
          <table className="table-base min-w-[760px]">
            <thead><tr><th>Usuario</th><th>Rol</th><th>Eventos</th><th>Alta</th><th>Estado</th><th></th></tr></thead>
            <tbody>
              {list.data?.users.map((u) => (
                <tr key={u.id}>
                  <td><div className="font-medium">{u.name}</div><div className="text-xs text-muted">{u.email}</div></td>
                  <td><select className="input w-36 py-1" value={u.role} onChange={(e) => upd.mutate({ id: u.id, role: e.target.value })} aria-label={`Rol de ${u.email}`}><option value="organizer">Organizador</option><option value="provider">Proveedor</option><option value="admin">Admin</option></select></td>
                  <td>{u.events}</td>
                  <td className="text-xs">{formatDate(u.createdAt, { dateStyle: 'medium' })}</td>
                  <td>{u.disabled ? <Badge tone="red">Deshabilitado</Badge> : <Badge tone="green">Activo</Badge>}</td>
                  <td className="whitespace-nowrap text-right">
                    <button className="btn-ghost btn-sm" onClick={() => upd.mutate({ id: u.id, disabled: !u.disabled })}>{u.disabled ? 'Habilitar' : 'Deshabilitar'}</button>
                    {u.role !== 'admin' && <button className="btn-ghost btn-sm" onClick={() => imp.mutate(u)}>Ver como (solo lectura)</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ---------- Eventos ----------
function Events() {
  const [q, setQ] = useState('');
  const list = useAdmin<{ events: { id: string; title: string; slug: string; type: EventType; date: string; status: string; planId: string | null; planCode: string | null; ownerEmail: string; guests: number }[] }>('events', `/api/admin/events${q ? `?q=${encodeURIComponent(q)}` : ''}`);
  const plans = useAdmin<{ plans: PlanRow[] }>('plans', '/api/admin/plans');
  const inv = useInvalidateAdmin();
  const setPlan = useMutation({ mutationFn: ({ id, planId }: { id: string; planId: string }) => api.patch(`/api/admin/events/${id}/plan`, { planId }), onSuccess: inv });
  return (
    <div>
      <PageHeader title="Eventos" />
      <input className="input mb-3 max-w-sm" placeholder="Buscar por título, slug o email…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar evento" />
      {list.isLoading ? <SkeletonRows /> : (
        <div className="card overflow-x-auto p-0">
          <table className="table-base min-w-[760px]">
            <thead><tr><th>Evento</th><th>Owner</th><th>Fecha</th><th>Invitados</th><th>Plan (cambio manual)</th></tr></thead>
            <tbody>
              {list.data?.events.map((e) => (
                <tr key={e.id}>
                  <td><a className="font-medium hover:underline" href={`/i/${e.slug}`} target="_blank" rel="noreferrer">{e.title}</a><div className="text-xs text-muted">{EVENT_TYPE_LABELS[e.type]} · {e.status}</div></td>
                  <td className="text-xs">{e.ownerEmail}</td>
                  <td className="text-xs">{formatDate(e.date, { dateStyle: 'medium' })}</td>
                  <td>{e.guests}</td>
                  <td><select className="input w-36 py-1" value={e.planId ?? ''} onChange={(ev) => setPlan.mutate({ id: e.id, planId: ev.target.value })} aria-label={`Plan de ${e.title}`}>{plans.data?.plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ---------- Finanzas ----------
interface FinanceData {
  totals: { purchasesClp: number; activeSubscriptions: number; giftsGrossClp: number; giftsFeesClp: number; giftsNetClp: number; leadFeesClp: number };
  purchases: { id: string; eventTitle: string; planName: string; amountClp: number; status: string; createdAt: string }[];
  subscriptions: { id: string; email: string; planName: string; status: string; currentPeriodEnd: string }[];
  contributions: { id: string; eventTitle: string; giftTitle: string; contributorName: string; amountClp: number; feeClp: number; netClp: number; status: string; createdAt: string }[];
  leadsByProvider: { providerId: string; providerName: string; leads: number; won: number; perLeadFeesClp: number }[];
}

function Finance() {
  const q = useAdmin<FinanceData>('finance', '/api/admin/finance');
  const inv = useInvalidateAdmin();
  const refund = useMutation({ mutationFn: (id: string) => api.post(`/api/admin/contributions/${id}/refund`), onSuccess: inv });
  if (!q.data) return <PageLoader />;
  const t = q.data.totals;
  return (
    <div className="space-y-6">
      <PageHeader title="Finanzas (demo)" subtitle="Montos simulados: no hay dinero real." />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Stat label="Compras Pro" value={formatCLP(t.purchasesClp)} tone="brand" />
        <Stat label="Suscripciones activas" value={t.activeSubscriptions} tone="pink" />
        <Stat label="Comisiones de regalos" value={formatCLP(t.giftsFeesClp)} tone="lime" hint={`Bruto ${formatCLP(t.giftsGrossClp)} · neto a novios ${formatCLP(t.giftsNetClp)}`} />
        <Stat label="Fees por lead (devengados)" value={formatCLP(t.leadFeesClp)} tone="dark" />
      </div>
      <section className="card overflow-x-auto p-0">
        <h2 className="px-4 pt-4 font-semibold">Leads por proveedor</h2>
        <table className="table-base"><thead><tr><th>Proveedor</th><th>Leads</th><th>Ganados</th><th className="text-right">Fees por lead</th></tr></thead>
          <tbody>{q.data.leadsByProvider.map((p) => <tr key={p.providerId}><td>{p.providerName}</td><td>{p.leads}</td><td>{p.won}</td><td className="text-right">{formatCLP(p.perLeadFeesClp)}</td></tr>)}</tbody></table>
      </section>
      <section className="card overflow-x-auto p-0">
        <h2 className="px-4 pt-4 font-semibold">Compras</h2>
        <table className="table-base"><thead><tr><th>Fecha</th><th>Evento</th><th>Plan</th><th className="text-right">Monto</th><th>Estado</th></tr></thead>
          <tbody>{q.data.purchases.map((p) => <tr key={p.id}><td className="text-xs">{formatDateTime(p.createdAt)}</td><td>{p.eventTitle}</td><td>{p.planName}</td><td className="text-right">{formatCLP(p.amountClp)}</td><td><Badge tone={p.status === 'paid' ? 'green' : 'amber'}>{p.status}</Badge></td></tr>)}</tbody></table>
      </section>
      {q.data.subscriptions.length > 0 && (
        <section className="card overflow-x-auto p-0">
          <h2 className="px-4 pt-4 font-semibold">Suscripciones</h2>
          <table className="table-base"><thead><tr><th>Usuario</th><th>Plan</th><th>Estado</th><th>Vence</th></tr></thead>
            <tbody>{q.data.subscriptions.map((s) => <tr key={s.id}><td>{s.email}</td><td>{s.planName}</td><td>{s.status}</td><td className="text-xs">{formatDate(s.currentPeriodEnd)}</td></tr>)}</tbody></table>
        </section>
      )}
      <section className="card overflow-x-auto p-0">
        <h2 className="px-4 pt-4 font-semibold">Aportes</h2>
        <table className="table-base min-w-[760px]"><thead><tr><th>Fecha</th><th>Evento</th><th>Regalo</th><th>De</th><th className="text-right">Monto</th><th className="text-right">Comisión</th><th>Estado</th><th></th></tr></thead>
          <tbody>{q.data.contributions.map((x) => (
            <tr key={x.id}><td className="text-xs">{formatDateTime(x.createdAt)}</td><td>{x.eventTitle}</td><td>{x.giftTitle}</td><td>{x.contributorName}</td><td className="text-right">{formatCLP(x.amountClp)}</td><td className="text-right">{formatCLP(x.feeClp)}</td>
              <td><Badge tone={x.status === 'paid' ? 'green' : x.status === 'refunded' ? 'blue' : 'amber'}>{x.status}</Badge></td>
              <td>{x.status === 'paid' && <button className="btn-ghost btn-sm" onClick={() => confirm('¿Reembolsar este aporte (simulado)?') && refund.mutate(x.id)}>Reembolsar</button>}</td></tr>
          ))}</tbody></table>
      </section>
    </div>
  );
}

// ---------- Configuración ----------
function SettingsPage() {
  const q = useAdmin<{ settings: Record<string, string> }>('settings', '/api/admin/settings');
  const inv = useInvalidateAdmin();
  const [f, setF] = useState<Record<string, string> | null>(null);
  const [saved, setSaved] = useState(false);
  useEffect(() => { if (q.data) setF(q.data.settings); }, [q.data]);
  const save = useMutation({ mutationFn: () => api.put('/api/admin/settings', f), onSuccess: () => { inv(); setSaved(true); setTimeout(() => setSaved(false), 2000); } });
  if (!f) return <PageLoader />;
  return (
    <div className="max-w-2xl">
      <PageHeader title="Configuración global" />
      <form className="card space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Comisión de regalos (basis points)" hint={`${bpsToPercentLabel(Number(f.gift_fee_bps) || 0)} · 100 bps = 1%`}><input className="input" inputMode="numeric" value={f.gift_fee_bps} onChange={(e) => setF({ ...f, gift_fee_bps: e.target.value })} /></Field>
          <Field label="Aporte mínimo (CLP)"><input className="input" inputMode="numeric" value={f.gift_min_contribution_clp} onChange={(e) => setF({ ...f, gift_min_contribution_clp: e.target.value })} /></Field>
        </div>
        <Field label="Términos y condiciones"><textarea className="input" rows={4} value={f.legal_terms} onChange={(e) => setF({ ...f, legal_terms: e.target.value })} /></Field>
        <Field label="Política de privacidad"><textarea className="input" rows={4} value={f.legal_privacy} onChange={(e) => setF({ ...f, legal_privacy: e.target.value })} /></Field>
        <Field label="WhatsApp de soporte"><input className="input" value={f.support_whatsapp} onChange={(e) => setF({ ...f, support_whatsapp: e.target.value })} /></Field>
        <ErrorText error={save.error} />
        <div className="flex justify-end"><button className="btn-primary" disabled={save.isPending}>{saved ? 'Guardado ✓' : 'Guardar'}</button></div>
      </form>
    </div>
  );
}

// ---------- Auditoría ----------
function Audit() {
  const [entity, setEntity] = useState('');
  const q = useAdmin<{ entries: { id: string; action: string; entity: string; entityId: string | null; actorEmail: string | null; payload: unknown; createdAt: string }[] }>('audit', `/api/admin/audit?limit=200${entity ? `&entity=${entity}` : ''}`);
  return (
    <div>
      <PageHeader title="Auditoría" subtitle="Registro de todos los cambios administrativos." />
      <select className="input mb-3 w-auto" value={entity} onChange={(e) => setEntity(e.target.value)} aria-label="Filtrar entidad">
        <option value="">Todas las entidades</option>{['plan', 'template', 'provider', 'agreement', 'user', 'event', 'settings', 'lead', 'gift_contribution', 'expense', 'subscription'].map((x) => <option key={x}>{x}</option>)}
      </select>
      {q.isLoading ? <SkeletonRows /> : (
        <div className="card overflow-x-auto p-0">
          <table className="table-base min-w-[760px]">
            <thead><tr><th>Fecha</th><th>Actor</th><th>Acción</th><th>Entidad</th><th>Detalle</th></tr></thead>
            <tbody>{q.data?.entries.map((e) => (
              <tr key={e.id}><td className="whitespace-nowrap text-xs">{formatDateTime(e.createdAt)}</td><td className="text-xs">{e.actorEmail ?? 'sistema'}</td><td><code className="text-xs">{e.action}</code></td><td className="text-xs">{e.entity}</td>
                <td><pre className="max-w-md overflow-x-auto whitespace-pre-wrap text-[11px] text-muted">{JSON.stringify(e.payload)}</pre></td></tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}
