// Monthly report math. Pure: takes data in, returns data out. No I/O, no clock.

import type { Category, Expense, MonthlyReport, Partner } from './types.ts';

export interface ReportInput {
  yearMonth: string; // YYYY-MM
  expenses: Expense[];
  categories: Category[];
  partners: Partner[];
  budgetCents: number;
}

const RECENT_LIMIT = 10;

function pct(part: number, whole: number): number {
  return whole > 0 ? Math.round((part / whole) * 100) : 0;
}

function newestFirst(a: Expense, b: Expense): number {
  if (a.date !== b.date) return a.date < b.date ? 1 : -1;
  const at = a.time ?? '';
  const bt = b.time ?? '';
  if (at !== bt) return at < bt ? 1 : -1;
  return b.createdAt - a.createdAt;
}

export function buildMonthlyReport(input: ReportInput): MonthlyReport {
  const { yearMonth, expenses, categories, partners, budgetCents } = input;

  const inMonth = expenses.filter((e) => e.deletedAt === null && e.date.startsWith(yearMonth + '-'));

  const totalCents = inMonth.reduce((sum, e) => sum + e.amountCents, 0);
  const budgetRemainingCents = Math.max(0, budgetCents - totalCents);
  const budgetUsedPercent = budgetCents > 0 ? Math.round((totalCents / budgetCents) * 100) : 0;

  const catTotals = new Map<string, { total: number; count: number }>();
  for (const e of inMonth) {
    const t = catTotals.get(e.categoryId) ?? { total: 0, count: 0 };
    t.total += e.amountCents;
    t.count += 1;
    catTotals.set(e.categoryId, t);
  }
  const categoryRows = categories
    .map((c) => {
      const t = catTotals.get(c.id) ?? { total: 0, count: 0 };
      return {
        id: c.id,
        name: c.name,
        nameFa: c.nameFa,
        icon: c.icon,
        color: c.color,
        totalCents: t.total,
        percentage: pct(t.total, totalCents),
        count: t.count,
      };
    })
    .filter((r) => r.totalCents > 0)
    .sort((a, b) => b.totalCents - a.totalCents);

  const partnerTotals = new Map<string, { total: number; count: number }>();
  for (const e of inMonth) {
    const t = partnerTotals.get(e.paidBy) ?? { total: 0, count: 0 };
    t.total += e.amountCents;
    t.count += 1;
    partnerTotals.set(e.paidBy, t);
  }
  const nameOf = new Map(partners.map((p) => [p.id, p.name]));
  const partnerRows = [...partnerTotals.entries()]
    .map(([partnerId, t]) => ({
      partnerId,
      name: nameOf.get(partnerId) ?? 'Unknown',
      totalCents: t.total,
      percentage: pct(t.total, totalCents),
      count: t.count,
    }))
    .sort((a, b) => b.totalCents - a.totalCents);

  return {
    yearMonth,
    totalCents,
    budgetCents,
    budgetRemainingCents,
    budgetUsedPercent,
    expenseCount: inMonth.length,
    categories: categoryRows,
    partners: partnerRows,
    recent: [...inMonth].sort(newestFirst).slice(0, RECENT_LIMIT),
  };
}
