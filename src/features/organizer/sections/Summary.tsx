import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api } from '../../../lib/api';
import { ErrorText, PageHeader, PageLoader, Stat, Badge } from '../../../components/ui';
import { daysUntil, formatCLP, formatDate } from '../../../lib/format';
import { useEventId } from '../EventContext';
import { UNLIMITED } from '@shared/plans';

export interface SummaryData {
  event: { id: string; title: string; date: string; slug: string };
  plan: { code: string; name: string };
  limits: Record<string, number>;
  seats: number;
  rsvp: { total: number; yes: number; no: number; maybe: number; pending: number; children: number; seated: number; checkedIn: number };
  rsvpByDay: { date: string; count: number }[];
  budget: {
    categories: { id: string; name: string; estimated: number; committed: number; paid: number; quoted: number; diff: number }[];
    totals: { estimated: number; committed: number; paid: number; pending: number; available: number; usedPct: number; paidPct: number };
  };
  upcoming: { id: string; amountClp: number; dueDate: string; overdue: boolean; description: string; providerName: string | null }[];
  gifts: { items: number; contributions: number; raised: number; net: number; target: number };
  checklist: { total: number; done: number; overdue: number; next: { id: string; title: string; dueDate: string | null }[] };
}

const RSVP_COLORS = { yes: '#059669', maybe: '#d97706', pending: '#a8a29e', no: '#dc2626' };

export function useSummary(eventId: string) {
  return useQuery({ queryKey: ['summary', eventId], queryFn: () => api.get<SummaryData>(`/api/app/events/${eventId}/summary`) });
}

export default function Summary() {
  const eventId = useEventId();
  const q = useSummary(eventId);
  if (q.isLoading) return <PageLoader />;
  if (q.error || !q.data) return <ErrorText error={q.error} />;
  const s = q.data;
  const d = daysUntil(s.event.date);
  const maxGuests = s.limits.max_guests ?? 0;
  const base = `/app/e/${eventId}`;
  const pie = [
    { name: 'Confirmados', value: s.rsvp.yes, color: RSVP_COLORS.yes },
    { name: 'Tal vez', value: s.rsvp.maybe, color: RSVP_COLORS.maybe },
    { name: 'Pendientes', value: s.rsvp.pending, color: RSVP_COLORS.pending },
    { name: 'No asisten', value: s.rsvp.no, color: RSVP_COLORS.no },
  ].filter((x) => x.value > 0);
  return (
    <div className="space-y-6">
      <PageHeader
        title={s.event.title}
        subtitle={formatDate(s.event.date, { dateStyle: 'full', timeStyle: 'short' })}
        actions={<a className="btn-secondary" href={`/i/${s.event.slug}`} target="_blank" rel="noreferrer">Ver invitación ↗</a>}
      />
      <div className="rounded-2xl bg-gradient-to-r from-brand-700 to-brand-500 p-5 text-white sm:p-6">
        <div className="text-sm opacity-80">Cuenta regresiva</div>
        <div className="font-display text-4xl" data-testid="countdown">{d > 0 ? `${d} días` : d === 0 ? '¡Es hoy!' : 'Evento realizado'}</div>
        {maxGuests !== UNLIMITED && (
          <div className="mt-2 text-sm opacity-90">Plan {s.plan.name}: {s.seats}/{maxGuests} personas · <Link className="underline" to={`${base}/plan`}>Mejorar plan</Link></div>
        )}
      </div>
      <section aria-label="Confirmaciones" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Confirmados" value={<span data-testid="kpi-confirmed">{s.rsvp.yes}</span>} tone="green" hint={`${s.rsvp.children} niños en total`} />
        <Stat label="Pendientes" value={<span data-testid="kpi-pending">{s.rsvp.pending}</span>} tone="amber" hint={`${s.rsvp.maybe} tal vez`} />
        <Stat label="No asisten" value={<span data-testid="kpi-declined">{s.rsvp.no}</span>} tone="red" />
        <Stat label="Invitados" value={s.rsvp.total} hint={`${s.rsvp.seated} con mesa asignada`} />
      </section>
      <section aria-label="Presupuesto" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Presupuesto usado" value={<span data-testid="kpi-budget-pct">{s.budget.totals.usedPct}%</span>} tone={s.budget.totals.usedPct > 100 ? 'red' : 'brand'} hint={`${formatCLP(s.budget.totals.committed)} de ${formatCLP(s.budget.totals.estimated)}`} />
        <Stat label="Pagado" value={<span data-testid="kpi-paid">{formatCLP(s.budget.totals.paid)}</span>} hint={`Saldo ${formatCLP(s.budget.totals.pending)}`} />
        <Stat label="Próximos vencimientos" value={s.upcoming.length} tone={s.upcoming.some((u) => u.overdue) ? 'red' : 'stone'} hint="próximos 15 días" />
        <Stat label="Regalos recaudados" value={formatCLP(s.gifts.raised)} tone="green" hint={`${s.gifts.contributions} aportes · neto ${formatCLP(s.gifts.net)}`} />
      </section>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card">
          <h2 className="mb-2 font-semibold">Estado de confirmaciones</h2>
          {pie.length === 0 ? <p className="text-sm text-stone-500">Aún no hay invitados.</p> : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={pie} dataKey="value" nameKey="name" innerRadius={55} outerRadius={90} paddingAngle={2}>
                    {pie.map((p) => <Cell key={p.name} fill={p.color} />)}
                  </Pie>
                  <Tooltip />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
        <div className="card">
          <h2 className="mb-2 font-semibold">Presupuesto por categoría</h2>
          {s.budget.categories.length === 0 ? <p className="text-sm text-stone-500">Crea categorías en <Link className="text-brand-700 underline" to={`${base}/presupuesto`}>Presupuesto</Link>.</p> : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={s.budget.categories} margin={{ left: 10 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} interval={0} angle={-20} textAnchor="end" height={50} />
                  <YAxis tickFormatter={(v) => `${Math.round(v / 1_000_000 * 10) / 10}M`} tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(v) => formatCLP(Number(v))} />
                  <Legend />
                  <Bar dataKey="estimated" name="Estimado" fill="#d6d3d1" />
                  <Bar dataKey="committed" name="Real" fill="#be123c" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card">
          <div className="mb-2 flex items-center justify-between"><h2 className="font-semibold">Pagos próximos</h2><Link className="text-sm text-brand-700" to={`${base}/presupuesto`}>Ver todo</Link></div>
          {s.upcoming.length === 0 ? <p className="text-sm text-stone-500">No tienes abonos por vencer en los próximos 15 días. 🎉</p> : (
            <ul className="divide-y divide-stone-100">
              {s.upcoming.map((u) => (
                <li key={u.id} className="flex items-center justify-between py-2 text-sm">
                  <div><div className="font-medium">{u.description}</div><div className="text-xs text-stone-500">{u.providerName ?? 'Sin proveedor'} · {formatDate(u.dueDate)}</div></div>
                  <div className="text-right"><div className="font-semibold">{formatCLP(u.amountClp)}</div>{u.overdue && <Badge tone="red">Vencido</Badge>}</div>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="card">
          <div className="mb-2 flex items-center justify-between"><h2 className="font-semibold">Checklist ({s.checklist.done}/{s.checklist.total})</h2><Link className="text-sm text-brand-700" to={`${base}/checklist`}>Ver todo</Link></div>
          <div className="mb-3 h-2 overflow-hidden rounded-full bg-stone-100"><div className="h-full bg-emerald-500" style={{ width: `${s.checklist.total ? Math.round((s.checklist.done / s.checklist.total) * 100) : 0}%` }} /></div>
          {s.checklist.overdue > 0 && <p className="mb-2 text-sm text-red-700">{s.checklist.overdue} tareas atrasadas</p>}
          <ul className="space-y-1 text-sm">
            {s.checklist.next.map((t) => <li key={t.id} className="flex justify-between"><span>{t.title}</span><span className="text-stone-500">{formatDate(t.dueDate, { dateStyle: 'medium' })}</span></li>)}
          </ul>
        </div>
      </div>
    </div>
  );
}
