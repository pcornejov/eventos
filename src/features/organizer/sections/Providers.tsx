import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../../lib/api';
import { Badge, EmptyState, ErrorText, Field, Modal, PageHeader, SkeletonRows } from '../../../components/ui';
import { formatCLP, formatDate } from '../../../lib/format';
import { useEventId, usePlan } from '../EventContext';
import { Filters, ProviderCard, QuoteModal, useDirectory, type Provider } from '../../providers/shared';
import { MoneyInput } from './Budget';
import { LEAD_STATUS_LABELS } from '@shared/schemas';

interface LeadRow { id: string; status: keyof typeof LEAD_STATUS_LABELS; message: string; createdAt: string; providerId: string; providerName: string; providerSlug: string; category: string; agreementTitle: string | null; agreementCode: string | null }
interface Hired { expenseId: string; providerId: string; totalClp: number; status: string; description: string }

export default function Providers() {
  const eventId = useEventId();
  const qc = useQueryClient();
  const { canWrite } = usePlan();
  const [f, setF] = useState({ category: '', region: '', q: '' });
  const dir = useDirectory(f);
  const mine = useQuery({ queryKey: ['event-providers', eventId], queryFn: () => api.get<{ leads: LeadRow[]; hired: Hired[] }>(`/api/app/events/${eventId}/providers`) });
  const [quote, setQuote] = useState<Provider | null>(null);
  const [hire, setHire] = useState<{ id: string; name: string; priceFromClp?: number | null } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const hiredIds = new Set(mine.data?.hired.map((h) => h.providerId));
  const leadIds = new Set(mine.data?.leads.map((l) => l.providerId));
  const refresh = () => { qc.invalidateQueries({ queryKey: ['event-providers', eventId] }); qc.invalidateQueries({ queryKey: ['budget', eventId] }); qc.invalidateQueries({ queryKey: ['summary', eventId] }); };
  return (
    <div className="space-y-8">
      <PageHeader title="Proveedores" subtitle="Red curada con convenios y descuentos exclusivos." />
      {notice && <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800" role="status">{notice}</p>}
      <section>
        <h2 className="mb-3 font-display text-2xl font-extrabold text-brand-700">Mis cotizaciones</h2>
        {mine.isLoading ? <SkeletonRows rows={2} /> : mine.data?.leads.length === 0 ? <EmptyState icon="handshake" title="Aún no pides cotizaciones" description="Explora la red y solicita cotizaciones: el proveedor recibe tu mensaje con el convenio aplicado." /> : (
          <ul className="space-y-2">
            {mine.data?.leads.map((l) => (
              <li key={l.id} className="card flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <Link className="font-medium hover:underline" to={`/proveedores/${l.providerSlug}`}>{l.providerName}</Link> <Badge tone={l.status === 'won' ? 'green' : l.status === 'lost' ? 'red' : l.status === 'contacted' ? 'blue' : 'amber'}>{LEAD_STATUS_LABELS[l.status]}</Badge>
                  <div className="text-xs text-muted">{l.category} · {formatDate(l.createdAt)}{l.agreementTitle ? ` · Convenio: ${l.agreementTitle}${l.agreementCode ? ` (${l.agreementCode})` : ''}` : ''}</div>
                  <p className="mt-1 text-sm text-muted">“{l.message}”</p>
                </div>
                {canWrite && (hiredIds.has(l.providerId) ? <Badge tone="green">Contratado ✓</Badge> : <button className="btn-primary btn-sm shrink-0" onClick={() => setHire({ id: l.providerId, name: l.providerName })}>Marcar contratado</button>)}
              </li>
            ))}
          </ul>
        )}
      </section>
      <section>
        <h2 className="mb-3 font-display text-2xl font-extrabold text-brand-700">Explorar la red</h2>
        <Filters value={f} onChange={setF} facets={dir.data?.facets} />
        {dir.isLoading ? <SkeletonRows /> : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {dir.data?.providers.map((p) => (
              <ProviderCard key={p.id} p={p} href={`/proveedores/${p.slug}`} actions={canWrite && <>
                <button className="btn-secondary btn-sm" onClick={() => setQuote(p)}>{leadIds.has(p.id) ? 'Cotizar de nuevo' : 'Solicitar cotización'}</button>
                {hiredIds.has(p.id) ? <Badge tone="green">Contratado ✓</Badge> : <button className="btn-ghost btn-sm" onClick={() => setHire(p)}>Marcar contratado</button>}
              </>} />
            ))}
          </div>
        )}
      </section>
      {quote && <QuoteModal provider={quote} eventId={eventId} onClose={() => setQuote(null)} onSent={() => { setQuote(null); setNotice(`Solicitud enviada a ${quote.name}.`); refresh(); }} />}
      {hire && <HireModal provider={hire} onClose={() => setHire(null)} onDone={() => { setNotice(`${hire.name} quedó como gasto contratado en tu presupuesto.`); setHire(null); refresh(); }} />}
    </div>
  );
}

function HireModal({ provider, onClose, onDone }: { provider: { id: string; name: string; priceFromClp?: number | null }; onClose: () => void; onDone: () => void }) {
  const eventId = useEventId();
  const [total, setTotal] = useState(provider.priceFromClp ?? 0);
  const [desc, setDesc] = useState(provider.name);
  const m = useMutation({ mutationFn: () => api.post(`/api/app/events/${eventId}/providers/${provider.id}/hire`, { totalClp: total, description: desc }), onSuccess: onDone });
  return (
    <Modal open onClose={onClose} title={`Contratar ${provider.name}`} footer={<><button className="btn-secondary" onClick={onClose}>Cancelar</button><button className="btn-primary" form="hire-form" disabled={m.isPending}>Crear gasto</button></>}>
      <form id="hire-form" className="space-y-3" onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
        <p className="text-sm text-muted">Se creará un gasto “Contratado” vinculado a este proveedor. Luego puedes agregar abonos en Presupuesto.</p>
        <Field label="Descripción"><input className="input" value={desc} onChange={(e) => setDesc(e.target.value)} /></Field>
        <Field label="Monto total acordado (CLP)"><MoneyInput required value={total} onChange={setTotal} aria-label="Monto total acordado (CLP)" /></Field>
        {provider.priceFromClp ? <p className="text-xs text-muted">Precio referencial desde {formatCLP(provider.priceFromClp)}</p> : null}
        <ErrorText error={m.error} />
      </form>
    </Modal>
  );
}
