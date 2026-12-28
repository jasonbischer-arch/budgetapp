// Debt pay-down math. Matches the database's amortized_balance() and
// payments_since(), so the app and net worth always agree.

const pad = (n: number) => String(n).padStart(2, '0');
const lastDay = (y: number, m0: number) => new Date(y, m0 + 1, 0).getDate();

/** Due dates (day `dueDay`, clamped to month length) passed after `from`, up to `to`. */
export function paymentsSince(from: string, dueDay: number, to: string): number {
  const [fy, fm, fd] = from.split('-').map(Number);
  const [ty, tm, td] = to.split('-').map(Number);
  const months = (ty - fy) * 12 + (tm - fm);
  const toPast = td >= Math.min(dueDay, lastDay(ty, tm - 1)) ? 1 : 0;
  const fromPast = fd >= Math.min(dueDay, lastDay(fy, fm - 1)) ? 1 : 0;
  return Math.max(0, months + toPast - fromPast);
}

/** Balance after `n` monthly payments: interest added each month, payment subtracted. */
export function amortizedBalance(balance: number, apr: number, payment: number, n: number): number {
  if (payment <= 0 || n <= 0) return balance;
  if (!apr) return Math.max(0, balance - payment * n);
  const r = apr / 1200;
  const g = Math.pow(1 + r, n);
  return Math.max(0, Math.round((balance * g - (payment * (g - 1)) / r) * 100) / 100);
}

export interface Payoff {
  /** Months until the balance reaches zero; null if the payment never covers the interest. */
  months: number | null;
  /** Total interest still to pay. */
  interest: number;
  /** First interest charge vs principal for the next payment. */
  nextInterest: number;
  nextPrincipal: number;
  payoffDate: string | null; // YYYY-MM
}

/** How long a debt takes to pay off at this payment, and the interest it costs. */
export function payoff(balance: number, apr: number, payment: number, today: string): Payoff {
  const r = (apr || 0) / 1200;
  const nextInterest = Math.round(balance * r * 100) / 100;
  if (balance <= 0) return { months: 0, interest: 0, nextInterest: 0, nextPrincipal: 0, payoffDate: today.slice(0, 7) };
  if (payment <= nextInterest) {
    return { months: null, interest: Infinity, nextInterest, nextPrincipal: 0, payoffDate: null };
  }
  const months = r === 0 ? Math.ceil(balance / payment) : Math.ceil(-Math.log(1 - (r * balance) / payment) / Math.log(1 + r));
  // Sum each month's interest (the last payment is just a partial one).
  let b = balance;
  let interest = 0;
  for (let i = 0; i < months; i++) {
    const int = b * r;
    interest += int;
    b = b + int - payment;
  }
  const [y, m] = today.split('-').map(Number);
  const end = new Date(y, m - 1 + months, 1);
  return {
    months,
    interest: Math.round(interest * 100) / 100,
    nextInterest,
    nextPrincipal: Math.round((payment - nextInterest) * 100) / 100,
    payoffDate: `${end.getFullYear()}-${pad(end.getMonth() + 1)}`,
  };
}

/** A manual debt's balance today, from the balance entered on `balanceDate`. */
export function currentBalance(opts: {
  balance: number | null;
  apr: number | null;
  payment: number | null;
  balanceDate: string | null;
  dueDay: number;
  today: string;
}): number | null {
  if (opts.balance == null) return null;
  const n = paymentsSince(opts.balanceDate ?? opts.today, opts.dueDay, opts.today);
  return amortizedBalance(opts.balance, opts.apr ?? 0, opts.payment ?? 0, n);
}

export interface PlanDebt {
  id: string;
  name: string;
  balance: number;
  apr: number;
  /** The usual (minimum) monthly payment. */
  payment: number;
}

export interface DebtPlanResult {
  /** Per debt: months until paid off (null = never at these payments) and payoff month. */
  debts: { id: string; months: number | null; payoffDate: string | null; interest: number }[];
  /** Months until every debt is paid off (null if one never is). */
  months: number | null;
  interest: number;
  /** Total owed at the end of each month (for a chart), starting with today. */
  timeline: number[];
}

/**
 * Pays every debt its usual payment each month, plus `extra` toward one
 * debt: the highest rate first ("avalanche", least interest) or the smallest
 * balance first ("snowball", quickest wins). A paid-off debt's payment rolls
 * into the next one. Runs up to 50 years.
 */
export function debtPlan(
  input: PlanDebt[],
  extra: number,
  order: 'avalanche' | 'snowball',
  today: string,
): DebtPlanResult {
  const debts = input
    .filter((d) => d.balance > 0)
    .map((d) => ({ ...d, left: d.balance, interest: 0, months: null as number | null }));
  const timeline = [Math.round(debts.reduce((s, d) => s + d.left, 0))];
  const budget = debts.reduce((s, d) => s + d.payment, 0) + Math.max(0, extra);
  let month = 0;
  while (debts.some((d) => d.left > 0.005) && month < 600) {
    month++;
    // Interest first.
    for (const d of debts) {
      if (d.left <= 0.005) continue;
      const int = d.left * (d.apr / 1200);
      d.interest += int;
      d.left += int;
    }
    // Usual payments, then everything left over to the focus debt.
    let money = budget;
    for (const d of debts) {
      if (d.left <= 0.005) continue;
      const pay = Math.min(d.payment, d.left);
      d.left -= pay;
      money -= pay;
    }
    const open = debts.filter((d) => d.left > 0.005);
    open.sort((a, b) => (order === 'avalanche' ? b.apr - a.apr || a.left - b.left : a.left - b.left || b.apr - a.apr));
    for (const d of open) {
      if (money <= 0.005) break;
      const pay = Math.min(money, d.left);
      d.left -= pay;
      money -= pay;
    }
    for (const d of debts) if (d.months == null && d.left <= 0.005) d.months = month;
    timeline.push(Math.round(debts.reduce((s, d) => s + Math.max(0, d.left), 0)));
    // Payments that don't cover the interest: stop, it never ends.
    if (month > 1 && timeline[month] >= timeline[month - 1] && timeline[month] > 0) break;
  }
  const [y, m] = today.split('-').map(Number);
  const ym = (n: number) => {
    const d = new Date(y, m - 1 + n, 1);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
  };
  const all = debts.every((d) => d.months != null);
  return {
    debts: debts.map((d) => ({
      id: d.id,
      months: d.months,
      payoffDate: d.months != null ? ym(d.months) : null,
      interest: Math.round(d.interest * 100) / 100,
    })),
    months: all ? Math.max(0, ...debts.map((d) => d.months ?? 0)) : null,
    interest: Math.round(debts.reduce((s, d) => s + d.interest, 0) * 100) / 100,
    timeline,
  };
}
