import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../../lib/api';
import { Badge, EmptyState, ErrorText, Field, Modal, PageHeader, SkeletonRows, Stat } from '../../../components/ui';
import { formatCLP, formatDateTime } from '../../../lib/format';
import { useEventDetail, useEventId, usePlan } from '../EventContext';
import { FeatureGate } from '../FeatureGate';
import { MoneyInput } from './Budget';
import { bpsToPercentLabel } from '@shared/gifts';

interface Item { id: string; title: string; description: string | null; type: 'item' | 'fund'; targetClp: number; minContributionClp: number | null; raised: number; net: number; contributions: number; remaining: number; completed: boolean; imageUrl: string | null }
interface Contribution { id: string; giftTitle: string; contributorName: string; message: string | null; amountClp: number; feeClp: number; netClp: number; status: string; createdAt: string }
interface Data { items: Item[]; contributions: Contribution[]; totals: { raised: number; fees: number; net: number }; feeBps: number; minContributionClp: number }

export default function Gifts() {
  return (
    <FeatureGate feature="feature_gifts" description="Crea tu lista de regalos y fondos (luna de miel, casa…) con aportes en línea.">
      <GiftsInner />
    </FeatureGate>
  );
}

function GiftsInner() {
  const eventId = useEventId();
  const qc = useQueryClient();
  const { data: ev } = useEventDetail();
  const { canWrite } = usePlan();
  const q = useQuery({ queryKey: ['gifts', eventId], queryFn: () => api.get<Data>(`/api/app/events/${eventId}/gifts`) });
  const [edit, setEdit] = useState<Partial<Item> | null>(null);
  const refresh = () => { qc.invalidateQueries({ queryKey: ['gifts', eventId] }); qc.invalidateQueries({ queryKey: ['summary', eventId] }); };
  if (q.isLoading) return <SkeletonRows />;
  if (!q.data) return <ErrorText error={q.error} />;
  const d = q.data;
  const url = ev ? `${location.origin}/r/${ev.event.slug}` : '';
  return (
    <div className="space-y-6">
      <PageHeader title="Lista de regalos" subtitle={<>Comisión de la plataforma: {bpsToPercentLabel(d.feeBps)} por aporte · aporte mínimo {formatCLP(d.minContributionClp)}</>} actions={<>
        <a className="btn-secondary" href={url} target="_blank" rel="noreferrer">Ver página pública ↗</a>
        {canWrite && <button className="btn-primary" onClick={() => setEdit({ type: 'fund', targetClp: 0 })}>Agregar regalo</button>}
      </>} />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Stat label="Recaudado (bruto)" value={<span data-testid="gifts-raised">{formatCLP(d.totals.raised)}</span>} tone="lime" />
        <Stat label="Comisiones" value={formatCLP(d.totals.fees)} />
        <Stat label="Neto para ustedes" value={<span data-testid="gifts-net">{formatCLP(d.totals.net)}</span>} tone="brand" />
      </div>
      {d.items.length === 0 ? <EmptyState icon="gift" title="Tu lista está vacía" description="Agrega ítems con un valor fijo o fondos abiertos para recibir aportes." /> : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {d.items.map((i) => (
            <div key={i.id} className="card flex flex-col">
              {i.imageUrl && <img src={i.imageUrl} alt="" className="mb-3 h-32 w-full rounded-lg object-cover" loading="lazy" />}
              <div className="flex items-start justify-between gap-2">
                <h3 className="font-semibold">{i.title}</h3>
                <Badge tone={i.type === 'fund' ? 'blue' : 'stone'}>{i.type === 'fund' ? 'Fondo' : 'Ítem'}</Badge>
              </div>
              {i.description && <p className="mt-1 text-sm text-muted">{i.description}</p>}
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-brand-700/5"><div className="h-full bg-lime" style={{ width: `${Math.min(100, (i.raised / i.targetClp) * 100)}%` }} /></div>
              <div className="mt-1 flex justify-between text-sm"><span>{formatCLP(i.raised)} de {formatCLP(i.targetClp)}</span><span className="text-muted">{i.contributions} aportes</span></div>
              {i.completed && <Badge tone="green">¡Completado!</Badge>}
              {canWrite && <button className="btn-ghost btn-sm mt-auto self-start pt-3" onClick={() => setEdit(i)}>Editar</button>}
            </div>
          ))}
        </div>
      )}
      <section>
        <h2 className="mb-3 font-display text-2xl font-extrabold text-brand-700">Aportes</h2>
        <div className="card overflow-x-auto p-0">
          <table className="table-base min-w-[640px]">
            <thead><tr><th>Fecha</th><th>De</th><th>Regalo</th><th className="text-right">Monto</th><th className="text-right">Comisión</th><th className="text-right">Neto</th><th>Estado</th></tr></thead>
            <tbody>
              {d.contributions.map((c) => (
                <tr key={c.id}>
                  <td className="whitespace-nowrap text-muted">{formatDateTime(c.createdAt)}</td>
                  <td><div className="font-medium">{c.contributorName}</div>{c.message && <div className="text-xs text-muted">“{c.message}”</div>}</td>
                  <td>{c.giftTitle}</td>
                  <td className="text-right">{formatCLP(c.amountClp)}</td>
                  <td className="text-right text-muted">{formatCLP(c.feeClp)}</td>
                  <td className="text-right font-medium">{formatCLP(c.netClp)}</td>
                  <td><Badge tone={c.status === 'paid' ? 'green' : c.status === 'pending' ? 'amber' : 'red'}>{c.status === 'paid' ? 'Pagado' : c.status === 'pending' ? 'Pendiente' : c.status === 'refunded' ? 'Reembolsado' : 'Fallido'}</Badge></td>
                </tr>
              ))}
              {d.contributions.length === 0 && <tr><td colSpan={7} className="text-center text-muted">Aún no hay aportes. Comparte el link de tu lista.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
      {edit && <GiftModal item={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); refresh(); }} />}
    </div>
  );
}

function GiftModal({ item, onClose, onSaved }: { item: Partial<Item>; onClose: () => void; onSaved: () => void }) {
  const eventId = useEventId();
  const base = `/api/app/events/${eventId}/gifts`;
  const [f, setF] = useState({ title: item.title ?? '', description: item.description ?? '', type: item.type ?? 'fund', targetClp: item.targetClp ?? 0, minContributionClp: item.minContributionClp ?? 0 });
  const [file, setFile] = useState<File | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const save = useMutation({
    mutationFn: async () => {
      const payload = { ...f, description: f.description || null, minContributionClp: f.minContributionClp || null };
      const r = item.id ? await api.patch<{ item: { id: string } }>(`${base}/${item.id}`, payload) : await api.post<{ item: { id: string } }>(base, payload);
      if (file) { const fd = new FormData(); fd.append('file', file); await api.post(`${base}/${r.item.id}/image`, fd); }
    },
    onSuccess: onSaved,
    onError: setErr,
  });
  const del = useMutation({ mutationFn: () => api.del(`${base}/${item.id}`), onSuccess: onSaved, onError: setErr });
  return (
    <Modal open onClose={onClose} title={item.id ? 'Editar regalo' : 'Nuevo regalo'} footer={<>
      {item.id && <button className="btn-danger mr-auto" onClick={() => del.mutate()}>Eliminar</button>}
      <button className="btn-secondary" onClick={onClose}>Cancelar</button>
      <button className="btn-primary" form="gift-form" disabled={save.isPending}>Guardar</button>
    </>}>
      <form id="gift-form" className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <Field label="Tipo">
          <select className="input" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value as 'item' | 'fund' })}>
            <option value="fund">Fondo (aportes libres hasta la meta o más)</option>
            <option value="item">Ítem (se completa al llegar a su valor)</option>
          </select>
        </Field>
        <Field label="Título"><input className="input" required value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
        <Field label="Descripción"><textarea className="input" rows={2} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={f.type === 'item' ? 'Valor (CLP)' : 'Meta (CLP)'}><MoneyInput required value={f.targetClp} onChange={(n) => setF({ ...f, targetClp: n })} aria-label="Meta (CLP)" /></Field>
          <Field label="Aporte mínimo (opcional)"><MoneyInput value={f.minContributionClp} onChange={(n) => setF({ ...f, minContributionClp: n })} aria-label="Aporte mínimo" /></Field>
        </div>
        <Field label="Imagen (opcional)"><input type="file" accept="image/jpeg,image/png,image/webp" className="text-sm" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></Field>
        <ErrorText error={err} />
      </form>
    </Modal>
  );
}
