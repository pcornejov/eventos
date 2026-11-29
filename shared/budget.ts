// Cálculos de presupuesto. Todo en CLP enteros: nunca se usan floats para montos.

export interface BudgetCategoryIn { id: string; name: string; estimatedClp: number }
export interface ExpenseIn { id: string; categoryId: string | null; totalClp: number; status: 'quote' | 'hired' | 'paid'; description?: string }
export interface PaymentIn { id: string; expenseId: string; amountClp: number; dueDate: string; paidAt: string | null }

export const isCommitted = (e: Pick<ExpenseIn, 'status'>) => e.status !== 'quote';

/** Porcentaje entero (redondeo half-up) usando aritmética entera. */
export function pct(part: number, whole: number): number {
  if (whole <= 0) return 0;
  return Math.floor((part * 100 * 2 + whole) / (whole * 2));
}

export function expenseBalance(e: ExpenseIn, payments: PaymentIn[]) {
  const mine = payments.filter((p) => p.expenseId === e.id);
  const paid = mine.filter((p) => p.paidAt).reduce((s, p) => s + p.amountClp, 0);
  const scheduled = mine.reduce((s, p) => s + p.amountClp, 0);
  return { paid, pending: Math.max(0, e.totalClp - paid), scheduled, unscheduled: Math.max(0, e.totalClp - scheduled) };
}

export function budgetSummary(categories: BudgetCategoryIn[], expenses: ExpenseIn[], payments: PaymentIn[]) {
  const byCat = categories.map((c) => {
    const exps = expenses.filter((e) => e.categoryId === c.id);
    const committed = exps.filter(isCommitted).reduce((s, e) => s + e.totalClp, 0);
    const quoted = exps.filter((e) => !isCommitted(e)).reduce((s, e) => s + e.totalClp, 0);
    const paid = exps.reduce((s, e) => s + expenseBalance(e, payments).paid, 0);
    return { id: c.id, name: c.name, estimated: c.estimatedClp, committed, quoted, paid, diff: c.estimatedClp - committed };
  });
  const uncategorized = expenses.filter((e) => !e.categoryId || !categories.some((c) => c.id === e.categoryId));
  const committedTotal = expenses.filter(isCommitted).reduce((s, e) => s + e.totalClp, 0);
  const paidTotal = expenses.reduce((s, e) => s + expenseBalance(e, payments).paid, 0);
  const estimatedTotal = categories.reduce((s, c) => s + c.estimatedClp, 0);
  return {
    categories: byCat,
    uncategorizedCommitted: uncategorized.filter(isCommitted).reduce((s, e) => s + e.totalClp, 0),
    totals: {
      estimated: estimatedTotal,
      committed: committedTotal,
      paid: paidTotal,
      pending: Math.max(0, committedTotal - paidTotal),
      available: estimatedTotal - committedTotal,
      usedPct: pct(committedTotal, estimatedTotal),
      paidPct: pct(paidTotal, committedTotal),
    },
  };
}

/** Abonos no pagados que vencen dentro de `days` días (incluye vencidos). */
export function upcomingPayments<T extends PaymentIn>(payments: T[], now: Date, days = 15) {
  const limit = now.getTime() + days * 86400_000;
  return payments
    .filter((p) => !p.paidAt && new Date(p.dueDate).getTime() <= limit)
    .map((p) => ({ ...p, overdue: new Date(p.dueDate).getTime() < now.getTime() }))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}
