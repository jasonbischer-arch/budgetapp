// This month vs the budget, for the Home screen: bills & fixed costs
// (paid so far vs what's due this month) and everyday spending (spent vs
// the category budgets), with where you "should" be by today.
import type { FlowRowLike } from './insights.ts';

export interface BudgetCat {
  id: string;
  kind: string;
  expense_type: 'fixed' | 'variable';
  monthly_budget: number | null;
}

export interface CatLine {
  categoryId: string | null;
  spent: number;
  budget: number | null;
}

export interface MonthBudget {
  day: number;
  daysInMonth: number;
  daysLeft: number;
  /** Share of the month gone by (today counts as half a day). */
  elapsed: number;
  fixed: { paid: number; planned: number };
  everyday: {
    spent: number;
    budget: number;
    /** What the budget allows by today, spread evenly. */
    pace: number;
    /** Where this month ends up at the current rate (null early in the month). */
    projected: number | null;
    /** What's left to spend per day for the rest of the month. */
    perDay: number;
  };
  total: { spent: number; planned: number };
  /** Everyday categories: over-budget ones first, then by amount. */
  categories: CatLine[];
  over: CatLine[];
}

export function monthBudget(opts: {
  rows: FlowRowLike[];
  categories: BudgetCat[];
  /** Recurring bills due this month in total. */
  fixedPlanned: number;
  today: Date;
}): MonthBudget {
  const { rows, categories, today } = opts;
  const month = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-01`;
  const daysInMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
  const day = today.getDate();
  const elapsed = Math.min(1, (day - 0.5) / daysInMonth);
  const daysLeft = daysInMonth - day + 1;
  const cat = new Map(categories.map((k) => [k.id, k]));
  const isFixed = (r: FlowRowLike) =>
    !!r.bill_id || (r.category_id != null && cat.get(r.category_id)?.expense_type === 'fixed');

  let fixedPaid = 0;
  const byCat = new Map<string | null, number>();
  for (const r of rows) {
    if (r.month !== month || (r.flow !== 'spending' && r.flow !== 'refund')) continue;
    if (isFixed(r)) fixedPaid -= r.total;
    else byCat.set(r.category_id, (byCat.get(r.category_id) ?? 0) - r.total);
  }
  const variable = categories.filter((k) => k.kind === 'expense' && k.expense_type === 'variable');
  const budget = variable.reduce((s, k) => s + (k.monthly_budget ?? 0), 0);
  const spent = [...byCat.values()].reduce((s, v) => s + v, 0);
  const lines: CatLine[] = [];
  for (const k of variable) {
    const s = byCat.get(k.id) ?? 0;
    if (s > 0.5 || (k.monthly_budget ?? 0) > 0)
      lines.push({ categoryId: k.id, spent: Math.max(0, s), budget: k.monthly_budget });
  }
  for (const [id, s] of byCat) {
    if (s > 0.5 && !lines.some((l) => l.categoryId === id)) lines.push({ categoryId: id, spent: s, budget: null });
  }
  const isOver = (l: CatLine) => l.budget != null && l.budget > 0 && l.spent > l.budget;
  lines.sort((a, b) => Number(isOver(b)) - Number(isOver(a)) || b.spent - a.spent);
  const fixedPlanned = Math.max(opts.fixedPlanned, fixedPaid);
  return {
    day,
    daysInMonth,
    daysLeft,
    elapsed,
    fixed: { paid: fixedPaid, planned: fixedPlanned },
    everyday: {
      spent,
      budget,
      pace: budget * elapsed,
      projected: day >= 5 ? spent / elapsed : null,
      perDay: Math.max(0, budget - spent) / daysLeft,
    },
    total: { spent: fixedPaid + spent, planned: fixedPlanned + budget },
    categories: lines.filter((l) => l.spent > 0.5 || (l.budget ?? 0) > 0),
    over: lines.filter(isOver),
  };
}
