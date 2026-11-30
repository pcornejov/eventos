import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api } from '../../../lib/api';
import { Badge, EmptyState, ErrorText, Field, Modal, PageHeader, SkeletonRows, Stat } from '../../../components/ui';
import { formatCLP, formatDate } from '../../../lib/format';
import { useEventId, usePlan } from '../EventContext';
import { EXPENSE_STATUS_LABELS } from '@shared/schemas';

interface Payment { id: string; expenseId: string; amountClp: number; dueDate: string; paidAt: string | null; method: string | null }
interface Expense { id: string; categoryId: string | null; providerId: string | null; providerName: string | null; description: string; totalClp: number; status: 'quote' | 'hired' | 'paid'; payments: Payment[]; paid: number; pending: number; unscheduled: number }
interface Category { id: string; name: string; estimatedClp: number }
interface BudgetData {
  categories: Category[];
  expenses: Expense[];
  summary: { categories: { id: string; name: string; estimated: number; committed: number; paid: number; diff: number }[]; totals: { estimated: number; committed: number; paid: number; pending: number; available: number; usedPct: number } };
  upcoming: (Payment & { description: string; overdue: boolean })[];
}

/** Input de montos CLP: solo dígitos, muestra separador de miles. */
export function MoneyInput({ value, onChange, ...rest }: { value: number; onChange: (n: number) => void } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm text-brand-700/50">$</span>
      <input {...rest} className="input pl-6" inputMode="numeric" value={value ? value.toLocaleString('es-CL') : ''} onChange={(e) => onChange(Number(e.target.value.replace(/\D/g, '') || 0))} />
    </div>
  );
}

export default function Budget() {
  const eventId = useEventId();
  const qc = useQueryClient();
  const { has, canWrite } = usePlan();
  const base = `/api/app/events/${eventId}/budget`;
  const q = useQuery({ queryKey: ['budget', eventId], queryFn: () => api.get<BudgetData>(base) });
  const [expenseModal, setExpenseModal] = useState<Partial<Expense> | null>(null);
  const [payModal, setPayModal] = useState<Expense | null>(null);
  const [catModal, setCatModal] = useState<Partial<Category> | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const refresh = () => { qc.invalidateQueries({ queryKey: ['budget', eventId] }); qc.invalidateQueries({ queryKey: ['summary', eventId] }); };
  const togglePaid = useMutation({
    mutationFn: (p: Payment) => api.patch(`${base}/payments/${p.id}`, { paidAt: p.paidAt ? null : new Date().toISOString() }),
    onSuccess: refresh,
    onError: setErr,
  });
  const delPay = useMutation({ mutationFn: (id: string) => api.del(`${base}/payments/${id}`), onSuccess: refresh, onError: setErr });

  if (q.isLoading) return <SkeletonRows rows={6} />;
  if (!q.data) return <ErrorText error={q.error} />;
  const { summary, categories, expenses, upcoming } = q.data;
  const t = summary.totals;
  const catName = (id: string | null) => categories.find((c) => c.id === id)?.name ?? 'Sin categoría';

  return (
    <div className="space-y-6">
      <PageHeader title="Presupuesto y gastos" actions={canWrite && <>
        <button className="btn-secondary" onClick={() => setCatModal({ estimatedClp: 0 })}>Nueva categoría</button>
        <button className="btn-primary" onClick={() => setExpenseModal({ status: 'hired', totalClp: 0 })}>Agregar gasto</button>
      </>} />
      <ErrorText error={err} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Estimado" value={formatCLP(t.estimated)} />
        <Stat label="Real (contratado)" value={<span data-testid="budget-committed">{formatCLP(t.committed)}</span>} hint={`${t.usedPct}% del estimado`} tone={t.usedPct > 100 ? 'red' : 'brand'} />
        <Stat label="Pagado" value={<span data-testid="budget-paid">{formatCLP(t.paid)}</span>} tone="lime" />
        <Stat label="Saldo por pagar" value={<span data-testid="budget-pending">{formatCLP(t.pending)}</span>} tone="pink" hint={t.available >= 0 ? `Disponible ${formatCLP(t.available)}` : `Excedido ${formatCLP(-t.available)}`} />
      </div>

      {upcoming.length > 0 && (
        <div className="rounded-3xl bg-ink p-6 text-white" role="status">
          <h2 className="mb-3 font-display text-xl font-extrabold text-lime">Pagos en los próximos 15 días</h2>
          <ul className="space-y-2 text-sm">
            {upcoming.map((u) => <li key={u.id} className="flex justify-between"><span>{u.description} · {formatDate(u.dueDate)} {u.overdue && <Badge tone="red">Vencido</Badge>}</span><strong>{formatCLP(u.amountClp)}</strong></li>)}
          </ul>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card overflow-x-auto p-0">
          <table className="table-base">
            <thead><tr><th>Categoría</th><th className="text-right">Estimado</th><th className="text-right">Real</th><th className="text-right">Diferencia</th></tr></thead>
            <tbody>
              {summary.categories.map((c) => (
                <tr key={c.id} className={canWrite ? 'cursor-pointer hover:bg-brand-50' : ''} onClick={() => canWrite && setCatModal(categories.find((x) => x.id === c.id)!)}>
                  <td className="font-medium">{c.name}</td>
                  <td className="text-right">{formatCLP(c.estimated)}</td>
                  <td className="text-right">{formatCLP(c.committed)}</td>
                  <td className={`text-right ${c.diff < 0 ? 'text-red-700' : 'text-emerald-700'}`}>{formatCLP(c.diff)}</td>
                </tr>
              ))}
              {summary.categories.length === 0 && <tr><td colSpan={4} className="text-center text-muted">Crea categorías para comparar estimado vs. real.</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="card">
          <h2 className="mb-3 font-display text-xl font-extrabold text-brand-700">Por categoría</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={summary.categories} layout="vertical" margin={{ left: 20 }}>
                <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                <XAxis type="number" tickFormatter={(v) => `${Math.round(v / 100_000) / 10}M`} tick={{ fontSize: 11 }} />
                <YAxis type="category" dataKey="name" width={100} tick={{ fontSize: 11 }} />
                <Tooltip formatter={(v) => formatCLP(Number(v))} />
                <Legend />
                <Bar dataKey="estimated" name="Estimado" fill="#f1b8ec" radius={[0, 6, 6, 0]} />
                <Bar dataKey="committed" name="Real" fill="#3b0d55" radius={[0, 6, 6, 0]} />
                <Bar dataKey="paid" name="Pagado" fill="#cfe015" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <section>
        <h2 className="mb-3 font-display text-2xl font-extrabold text-brand-700">Gastos</h2>
        {expenses.length === 0 ? <EmptyState icon="money" title="Sin gastos aún" description="Registra cotizaciones y contrataciones. Al marcar un proveedor como contratado se crea un gasto automáticamente." /> : (
          <div className="space-y-3">
            {expenses.map((e) => (
              <div key={e.id} className="card" data-testid="expense-card">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <div className="font-medium">{e.description} <Badge tone={e.status === 'paid' ? 'green' : e.status === 'hired' ? 'blue' : 'stone'}>{EXPENSE_STATUS_LABELS[e.status]}</Badge></div>
                    <div className="text-xs text-muted">{catName(e.categoryId)}{e.providerName ? ` · ${e.providerName}` : ''}</div>
                  </div>
                  <div className="text-right text-sm">
                    <div className="text-lg font-semibold">{formatCLP(e.totalClp)}</div>
                    <div className="text-muted">Pagado {formatCLP(e.paid)} · Saldo <span className="font-medium text-ink">{formatCLP(e.pending)}</span></div>
                  </div>
                </div>
                {e.payments.length > 0 && (
                  <ul className="mt-3 divide-y divide-brand-700/5 rounded-lg bg-cream px-3 text-sm">
                    {e.payments.map((p) => (
                      <li key={p.id} className="flex items-center justify-between gap-2 py-2">
                        <span>{formatDate(p.dueDate)} · {formatCLP(p.amountClp)} {p.paidAt ? <Badge tone="green">Pagado</Badge> : <Badge tone="amber">Pendiente</Badge>}</span>
                        {canWrite && <span className="flex gap-1">
                          <button className="btn-ghost btn-sm" onClick={() => togglePaid.mutate(p)}>{p.paidAt ? 'Desmarcar' : 'Marcar pagado'}</button>
                          <button className="btn-ghost btn-sm" onClick={() => delPay.mutate(p.id)} aria-label="Eliminar abono">✕</button>
                        </span>}
                      </li>
                    ))}
                  </ul>
                )}
                {canWrite && (
                  <div className="mt-3 flex gap-2">
                    <button className="btn-secondary btn-sm" onClick={() => setPayModal(e)} disabled={!has('feature_budget_full')} title={has('feature_budget_full') ? '' : 'Abonos con vencimiento: Pro'}>+ Abono {has('feature_budget_full') ? '' : '(Pro)'}</button>
                    <button className="btn-ghost btn-sm" onClick={() => setExpenseModal(e)}>Editar</button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
      {expenseModal && <ExpenseModal expense={expenseModal} categories={categories} onClose={() => setExpenseModal(null)} onSaved={() => { setExpenseModal(null); refresh(); }} />}
      {payModal && <PaymentModal expense={payModal} onClose={() => setPayModal(null)} onSaved={() => { setPayModal(null); refresh(); }} />}
      {catModal && <CategoryModal category={catModal} onClose={() => setCatModal(null)} onSaved={() => { setCatModal(null); refresh(); }} />}
    </div>
  );
}

function ExpenseModal({ expense, categories, onClose, onSaved }: { expense: Partial<Expense>; categories: Category[]; onClose: () => void; onSaved: () => void }) {
  const eventId = useEventId();
  const base = `/api/app/events/${eventId}/budget`;
  const [f, setF] = useState({ description: expense.description ?? '', categoryId: expense.categoryId ?? '', totalClp: expense.totalClp ?? 0, status: expense.status ?? 'hired' });
  const [err, setErr] = useState<unknown>(null);
  const save = useMutation({
    mutationFn: () => {
      const payload = { ...f, categoryId: f.categoryId || null };
      return expense.id ? api.patch(`${base}/expenses/${expense.id}`, payload) : api.post(`${base}/expenses`, payload);
    },
    onSuccess: onSaved,
    onError: setErr,
  });
  const del = useMutation({ mutationFn: () => api.del(`${base}/expenses/${expense.id}`), onSuccess: onSaved, onError: setErr });
  return (
    <Modal open onClose={onClose} title={expense.id ? 'Editar gasto' : 'Nuevo gasto'} footer={<>
      {expense.id && <button className="btn-danger mr-auto" onClick={() => confirm('¿Eliminar gasto y sus abonos?') && del.mutate()}>Eliminar</button>}
      <button className="btn-secondary" onClick={onClose}>Cancelar</button>
      <button className="btn-primary" form="exp-form" disabled={save.isPending}>Guardar</button>
    </>}>
      <form id="exp-form" className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <Field label="Descripción"><input className="input" required value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} autoFocus /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Categoría">
            <select className="input" value={f.categoryId} onChange={(e) => setF({ ...f, categoryId: e.target.value })}>
              <option value="">Sin categoría</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
          <Field label="Estado">
            <select className="input" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value as Expense['status'] })}>
              {Object.entries(EXPENSE_STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Field>
        </div>
        <Field label="Total (CLP)"><MoneyInput required value={f.totalClp} onChange={(n) => setF({ ...f, totalClp: n })} aria-label="Total (CLP)" /></Field>
        <ErrorText error={err} />
      </form>
    </Modal>
  );
}

function PaymentModal({ expense, onClose, onSaved }: { expense: Expense; onClose: () => void; onSaved: () => void }) {
  const eventId = useEventId();
  const [f, setF] = useState({ amountClp: expense.unscheduled, dueDate: '', paid: false, method: 'Transferencia' });
  const [err, setErr] = useState<unknown>(null);
  const save = useMutation({
    mutationFn: () => api.post(`/api/app/events/${eventId}/budget/expenses/${expense.id}/payments`, {
      amountClp: f.amountClp, dueDate: new Date(f.dueDate + 'T12:00:00').toISOString(), paidAt: f.paid ? new Date().toISOString() : null, method: f.method || null,
    }),
    onSuccess: onSaved,
    onError: setErr,
  });
  return (
    <Modal open onClose={onClose} title={`Abono · ${expense.description}`} footer={<><button className="btn-secondary" onClick={onClose}>Cancelar</button><button className="btn-primary" form="pay-form" disabled={save.isPending}>Guardar abono</button></>}>
      <form id="pay-form" className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <p className="text-sm text-muted">Sin programar: {formatCLP(expense.unscheduled)}</p>
        <Field label="Monto (CLP)"><MoneyInput required value={f.amountClp} onChange={(n) => setF({ ...f, amountClp: n })} aria-label="Monto (CLP)" /></Field>
        <Field label="Vencimiento"><input className="input" type="date" required value={f.dueDate} onChange={(e) => setF({ ...f, dueDate: e.target.value })} /></Field>
        <Field label="Medio de pago"><input className="input" value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })} /></Field>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.paid} onChange={(e) => setF({ ...f, paid: e.target.checked })} /> Ya está pagado</label>
        <ErrorText error={err} />
      </form>
    </Modal>
  );
}

function CategoryModal({ category, onClose, onSaved }: { category: Partial<Category>; onClose: () => void; onSaved: () => void }) {
  const eventId = useEventId();
  const base = `/api/app/events/${eventId}/budget/categories`;
  const [f, setF] = useState({ name: category.name ?? '', estimatedClp: category.estimatedClp ?? 0 });
  const [err, setErr] = useState<unknown>(null);
  const save = useMutation({ mutationFn: () => (category.id ? api.patch(`${base}/${category.id}`, f) : api.post(base, f)), onSuccess: onSaved, onError: setErr });
  const del = useMutation({ mutationFn: () => api.del(`${base}/${category.id}`), onSuccess: onSaved, onError: setErr });
  return (
    <Modal open onClose={onClose} title={category.id ? 'Editar categoría' : 'Nueva categoría'} footer={<>
      {category.id && <button className="btn-danger mr-auto" onClick={() => del.mutate()}>Eliminar</button>}
      <button className="btn-secondary" onClick={onClose}>Cancelar</button>
      <button className="btn-primary" form="cat-form">Guardar</button>
    </>}>
      <form id="cat-form" className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <Field label="Nombre"><input className="input" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoFocus /></Field>
        <Field label="Monto estimado (CLP)"><MoneyInput value={f.estimatedClp} onChange={(n) => setF({ ...f, estimatedClp: n })} aria-label="Monto estimado (CLP)" /></Field>
        <ErrorText error={err} />
      </form>
    </Modal>
  );
}
