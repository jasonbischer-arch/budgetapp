import { monthBudget } from "../src/lib/month-budget.ts";

const assert = (c: unknown, m: string) => { if (!c) throw new Error("FAIL: " + m); console.log("ok -", m); };
const near = (a: number, b: number) => Math.abs(a - b) < 0.01;
const M = "2026-12-01";
const cats = [
  { id: "groc", kind: "expense", expense_type: "variable" as const, monthly_budget: 1000 },
  { id: "dine", kind: "expense", expense_type: "variable" as const, monthly_budget: 300 },
  { id: "dc", kind: "expense", expense_type: "fixed" as const, monthly_budget: null },
  { id: "pay", kind: "income", expense_type: "variable" as const, monthly_budget: null },
];
const rows = [
  { month: M, flow: "spending" as const, category_id: "groc", total: -600 },
  { month: M, flow: "spending" as const, category_id: "dine", total: -400 },
  { month: M, flow: "refund" as const, category_id: "dine", total: 50 },
  { month: M, flow: "spending" as const, category_id: "dc", total: -1375 },
  { month: M, flow: "spending" as const, category_id: "groc", bill_id: "b1", total: -80 },
  { month: M, flow: "spending" as const, category_id: null, total: -20 },
  { month: "2026-11-01", flow: "spending" as const, category_id: "groc", total: -999 },
  { month: M, flow: "income" as const, category_id: "pay", total: 5000 },
];
const r = monthBudget({ rows, categories: cats, fixedPlanned: 2000, today: new Date(2026, 11, 16, 12) });
assert(near(r.fixed.paid, 1455), "fixed = fixed categories + bill payments");
assert(near(r.everyday.spent, 970), "everyday = the rest of this month's spending, refunds netted");
assert(near(r.everyday.budget, 1300), "budget = everyday category budgets");
assert(near(r.everyday.pace, 1300 * (15.5 / 31)), "pace spreads the budget over the month");
assert(r.over.length === 1 && r.over[0].categoryId === "dine", "dining is over budget");
assert(r.categories[0].categoryId === "dine", "over-budget categories come first");
assert(r.categories.some((l) => l.categoryId === null), "uncategorized spending is listed");
assert(near(r.everyday.perDay, 330 / 16), "left per day = what's left ÷ days left (today included)");
assert(near(r.total.planned, 3300) && near(r.total.spent, 2425), "totals add both parts");
const early = monthBudget({ rows, categories: cats, fixedPlanned: 2000, today: new Date(2026, 11, 2, 12) });
assert(early.everyday.projected === null, "no projection in the first few days");
