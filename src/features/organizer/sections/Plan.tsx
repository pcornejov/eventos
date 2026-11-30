import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../../lib/api';
import { Badge, ErrorText, PageHeader, PageLoader } from '../../../components/ui';
import { formatCLP, formatDateTime } from '../../../lib/format';
import { useEventId } from '../EventContext';
import { LIMIT_KEYS, LIMIT_LABELS, UNLIMITED } from '@shared/plans';
import type { Entitlements } from '@shared/plans';

interface PlanRow { id: string; code: string; name: string; priceClp: number; billing: string; limits: Record<string, number> }
interface Data { current: Entitlements; plans: PlanRow[]; purchases: { id: string; amountClp: number; status: string; createdAt: string }[] }

const fmtLimit = (k: string, v: number | undefined) => {
  if (v === undefined) return '—';
  if (k.startsWith('feature_')) return v ? '✓' : '—';
  return v === UNLIMITED ? 'Ilimitado' : String(v);
};

export default function Plan() {
  const eventId = useEventId();
  const qc = useQueryClient();
  const [sp] = useSearchParams();
  const q = useQuery({ queryKey: ['billing', eventId], queryFn: () => api.get<Data>(`/api/app/events/${eventId}/billing`) });
  const checkout = useMutation({
    mutationFn: () => api.post<{ checkoutUrl: string }>(`/api/app/events/${eventId}/billing/checkout`, { plan: 'pro' }),
    onSuccess: (r) => { location.href = r.checkoutUrl; },
  });
  const planner = useMutation({
    mutationFn: () => api.post<{ checkoutUrl: string }>('/api/app/subscription/checkout'),
    onSuccess: (r) => { location.href = r.checkoutUrl; },
  });
  const ok = sp.get('ok');
  useEffect(() => {
    // Al volver del checkout, refrescar el plan en todo el panel.
    if (ok) { qc.invalidateQueries({ queryKey: ['event', eventId] }); qc.invalidateQueries({ queryKey: ['summary', eventId] }); }
  }, [ok, qc, eventId]);
  if (q.isLoading || !q.data) return <PageLoader />;
  const cur = q.data.current.plan.code;
  const ordered = ['free', 'pro', 'planner'].map((c) => q.data.plans.find((p) => p.code === c)).filter(Boolean) as PlanRow[];
  return (
    <div className="space-y-6">
      <PageHeader title="Plan del evento" subtitle={<>Plan actual: <strong>{q.data.current.plan.name}</strong>{q.data.current.source === 'subscription' ? ' (por tu suscripción Planner)' : ''}</>} />
      {sp.get('ok') && cur !== 'free' && <p className="rounded-3xl bg-lime p-5 font-display text-xl font-extrabold text-brand-700" role="status">¡Listo! Tu evento ya es {q.data.current.plan.name}.</p>}
      <ErrorText error={checkout.error ?? planner.error} />
      <div className="grid gap-4 lg:grid-cols-3">
        {ordered.map((p) => (
          <div key={p.id} className={`flex flex-col rounded-[28px] p-7 ${p.code === cur ? 'bg-brand-700 text-white' : p.code === 'pro' ? 'bg-lime text-brand-700' : 'bg-white text-brand-700'}`}>
            <div className="flex items-center justify-between"><h2 className="font-display-tight text-4xl">{p.name}</h2>{p.code === cur && <span className="badge bg-lime text-brand-700">Actual</span>}</div>
            <div className="mt-2 font-display text-3xl font-extrabold">{p.priceClp ? formatCLP(p.priceClp) : 'Gratis'}<span className="text-sm font-normal opacity-70">{p.billing === 'monthly' ? ' / mes' : p.billing === 'one_time' ? ' por evento' : ''}</span></div>
            <ul className="mt-5 text-sm">
              {LIMIT_KEYS.map((k) => <li key={k} className="flex justify-between border-b border-current/10 py-1"><span className="opacity-75">{LIMIT_LABELS[k]}</span><span className="font-medium">{fmtLimit(k, p.limits[k])}</span></li>)}
            </ul>
            <div className="mt-auto pt-5">
              {p.code === 'pro' && cur === 'free' && <button className="btn-primary w-full py-3" onClick={() => checkout.mutate()} disabled={checkout.isPending}>Mejorar este evento a Pro</button>}
              {p.code === 'planner' && cur !== 'planner' && <button className="btn-primary w-full py-3" onClick={() => planner.mutate()} disabled={planner.isPending}>Suscribirme a Planner</button>}
            </div>
          </div>
        ))}
      </div>
      {q.data.purchases.length > 0 && (
        <div className="card">
          <h2 className="mb-3 font-display text-xl font-extrabold text-brand-700">Compras</h2>
          <ul className="text-sm">{q.data.purchases.map((p) => <li key={p.id} className="flex justify-between py-1"><span>{formatDateTime(p.createdAt)}</span><span>{formatCLP(p.amountClp)} · <Badge tone={p.status === 'paid' ? 'green' : 'amber'}>{p.status === 'paid' ? 'Pagado' : p.status === 'pending' ? 'Pendiente' : 'Fallido'}</Badge></span></li>)}</ul>
        </div>
      )}
      <p className="text-xs text-muted">Demo: los pagos son simulados; no se cobra dinero real.</p>
    </div>
  );
}
