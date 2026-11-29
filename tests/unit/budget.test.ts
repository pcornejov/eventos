import { describe, it, expect } from 'vitest';
import { budgetSummary, expenseBalance, pct, upcomingPayments } from '../../shared/budget';
import { dueDateFor } from '../../shared/checklist';

const cats = [{ id: 'c1', name: 'Banquetería', estimatedClp: 1_000_000 }, { id: 'c2', name: 'Música', estimatedClp: 333_333 }];
const exps = [
  { id: 'e1', categoryId: 'c1', totalClp: 1_200_000, status: 'hired' as const },
  { id: 'e2', categoryId: 'c2', totalClp: 100_001, status: 'paid' as const },
  { id: 'e3', categoryId: 'c2', totalClp: 50_000, status: 'quote' as const },
];
const pays = [
  { id: 'p1', expenseId: 'e1', amountClp: 400_000, dueDate: '2026-01-01T00:00:00.000Z', paidAt: '2026-01-01T00:00:00.000Z' },
  { id: 'p2', expenseId: 'e1', amountClp: 400_000, dueDate: '2026-02-01T00:00:00.000Z', paidAt: null },
  { id: 'p3', expenseId: 'e2', amountClp: 100_001, dueDate: '2026-01-10T00:00:00.000Z', paidAt: '2026-01-10T00:00:00.000Z' },
];

describe('presupuesto (CLP enteros)', () => {
  it('estimado vs real por categoría; las cotizaciones no cuentan como real', () => {
    const s = budgetSummary(cats, exps, pays);
    expect(s.categories[0]).toMatchObject({ estimated: 1_000_000, committed: 1_200_000, diff: -200_000, paid: 400_000 });
    expect(s.categories[1]).toMatchObject({ estimated: 333_333, committed: 100_001, quoted: 50_000, paid: 100_001 });
    expect(s.totals).toMatchObject({ estimated: 1_333_333, committed: 1_300_001, paid: 500_001, pending: 800_000, available: 33_332 });
  });

  it('saldo pendiente por gasto', () => {
    expect(expenseBalance(exps[0], pays)).toEqual({ paid: 400_000, pending: 800_000, scheduled: 800_000, unscheduled: 400_000 });
    expect(expenseBalance(exps[1], pays).pending).toBe(0);
  });

  it('todos los montos y porcentajes son enteros', () => {
    const s = budgetSummary(cats, exps, pays);
    const nums = [...Object.values(s.totals), ...s.categories.flatMap((c) => [c.estimated, c.committed, c.paid, c.quoted, c.diff])];
    for (const n of nums) expect(Number.isInteger(n)).toBe(true);
    expect(s.totals.usedPct).toBe(98); // 1.300.001 / 1.333.333 = 97,5 % → 98 (half-up)
  });

  it('pct redondea half-up con enteros', () => {
    expect(pct(1, 3)).toBe(33);
    expect(pct(2, 3)).toBe(67);
    expect(pct(1, 8)).toBe(13); // 12,5 → 13
    expect(pct(5, 0)).toBe(0);
    expect(pct(150, 100)).toBe(150);
  });

  it('abonos que vencen en los próximos 15 días (incluye vencidos, excluye pagados)', () => {
    const now = new Date('2026-01-25T00:00:00.000Z');
    const list = [
      { id: 'a', expenseId: 'e', amountClp: 1, dueDate: '2026-01-20T00:00:00.000Z', paidAt: null },
      { id: 'b', expenseId: 'e', amountClp: 1, dueDate: '2026-02-08T00:00:00.000Z', paidAt: null },
      { id: 'c', expenseId: 'e', amountClp: 1, dueDate: '2026-02-11T00:00:00.000Z', paidAt: null },
      { id: 'd', expenseId: 'e', amountClp: 1, dueDate: '2026-01-30T00:00:00.000Z', paidAt: '2026-01-24T00:00:00.000Z' },
    ];
    const up = upcomingPayments(list, now, 15);
    expect(up.map((p) => p.id)).toEqual(['a', 'b']);
    expect(up[0].overdue).toBe(true);
  });

  it('fechas relativas del checklist', () => {
    expect(dueDateFor('2027-03-20T20:00:00.000Z', 30)).toBe('2027-02-18T20:00:00.000Z');
    expect(dueDateFor('2027-03-20T20:00:00.000Z', -14)).toBe('2027-04-03T20:00:00.000Z');
  });
});
