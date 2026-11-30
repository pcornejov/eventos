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

const RSVP_COLORS = { yes: '#3b0d55', maybe: '#ff6b9a', pending: '#f1b8ec', no: '#c09ad9' };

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
      <div className="relative overflow-hidden rounded-[32px] bg-brand-700 p-7 text-white sm:p-9" style={{ backgroundImage: 'radial-gradient(circle at 92% 18%, #e4f72a 0 8%, transparent 8.5%), radial-gradient(circle at 80% 88%, #ff6b9a 0 6%, transparent 6.5%)' }}>
        <div className="text-sm font-semibold text-brand-100">{d > 0 ? 'Faltan' : 'Cuenta regresiva'}</div>
        <div className="font-display-tight mt-1 text-7xl text-lime sm:text-8xl" data-testid="countdown">{d > 0 ? `${d} días` : d === 0 ? '¡Es hoy!' : 'Realizado'}</div>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-brand-100">
          <span>{s.checklist.done} de {s.checklist.total} tareas listas</span>
          {maxGuests !== UNLIMITED && <span>Plan {s.plan.name}: {s.seats}/{maxGuests} personas · <Link className="font-semibold text-lime underline" to={`${base}/plan`}>Mejorar plan</Link></span>}
        </div>
      </div>
      <section aria-label="Confirmaciones" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Confirmados" value={<span data-testid="kpi-confirmed">{s.rsvp.yes}</span>} tone="lime" hint={`${s.rsvp.children} niños en total`} />
        <Stat label="Pendientes" value={<span data-testid="kpi-pending">{s.rsvp.pending}</span>} tone="pink" hint={`${s.rsvp.maybe} tal vez`} />
        <Stat label="No asisten" value={<span data-testid="kpi-declined">{s.rsvp.no}</span>} />
        <Stat label="Invitados" value={s.rsvp.total} hint={`${s.rsvp.seated} con mesa asignada`} />
      </section>
      <section aria-label="Presupuesto" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Presupuesto usado" value={<span data-testid="kpi-budget-pct">{s.budget.totals.usedPct}%</span>} tone={s.budget.totals.usedPct > 100 ? 'red' : 'dark'} hint={`${formatCLP(s.budget.totals.committed)} de ${formatCLP(s.budget.totals.estimated)}`} />
        <Stat label="Pagado" value={<span data-testid="kpi-paid">{formatCLP(s.budget.totals.paid)}</span>} hint={`Saldo ${formatCLP(s.budget.totals.pending)}`} />
        <Stat label="Próximos vencimientos" value={s.upcoming.length} tone={s.upcoming.some((u) => u.overdue) ? 'red' : 'stone'} hint="próximos 15 días" />
        <Stat label="Regalos recaudados" value={formatCLP(s.gifts.raised)} tone="brand" hint={`${s.gifts.contributions} aportes · neto ${formatCLP(s.gifts.net)}`} />
      </section>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card">
          <h2 className="mb-3 font-display text-xl font-extrabold text-brand-700">Estado de confirmaciones</h2>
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
          <h2 className="mb-3 font-display text-xl font-extrabold text-brand-700">Presupuesto por categoría</h2>
          {s.budget.categories.length === 0 ? <p className="text-sm text-stone-500">Crea categorías en <Link className="text-brand-700 underline" to={`${base}/presupuesto`}>Presupuesto</Link>.</p> : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={s.budget.categories} margin={{ left: 10 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} interval={0} angle={-20} textAnchor="end" height={50} />
                  <YAxis tickFormatter={(v) => `${Math.round(v / 1_000_000 * 10) / 10}M`} tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(v) => formatCLP(Number(v))} />
                  <Legend />
                  <Bar dataKey="estimated" name="Estimado" fill="#f1b8ec" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="committed" name="Real" fill="#3b0d55" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card">
          <div className="mb-2 flex items-center justify-between"><h2 className="font-display text-xl font-extrabold text-brand-700">Pagos próximos</h2><Link className="text-sm text-brand-700" to={`${base}/presupuesto`}>Ver todo</Link></div>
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
          <div className="mb-2 flex items-center justify-between"><h2 className="font-display text-xl font-extrabold text-brand-700">Checklist ({s.checklist.done}/{s.checklist.total})</h2><Link className="text-sm text-brand-700" to={`${base}/checklist`}>Ver todo</Link></div>
          <div className="mb-3 h-2.5 overflow-hidden rounded-full bg-brand-700/10"><div className="h-full bg-lime" style={{ width: `${s.checklist.total ? Math.round((s.checklist.done / s.checklist.total) * 100) : 0}%` }} /></div>
          {s.checklist.overdue > 0 && <p className="mb-2 text-sm text-red-700">{s.checklist.overdue} tareas atrasadas</p>}
          <ul className="space-y-1 text-sm">
            {s.checklist.next.map((t) => <li key={t.id} className="flex justify-between"><span>{t.title}</span><span className="text-stone-500">{formatDate(t.dueDate, { dateStyle: 'medium' })}</span></li>)}
          </ul>
        </div>
      </div>
    </div>
  );
}
