// Pay periods: each payday starts a period that runs until the day before the
// next payday. Every bill belongs to the period its due date falls in, so a
// period shows exactly what that paycheck has to cover:
//
//   income − bills due − savings = money to spend  →  ÷ days = per day
//
// For the period you're in, what you've already spent comes off too, giving
// "safe to spend today". Pure functions (no app imports) so they're testable.

import { addDays, applyIncomeEdits, daysBetween, dueDates, paydays } from './schedule.ts';
import type { BillSchedule, IncomeEdit, ISODate, Occurrence, PaySchedule } from './schedule.ts';

const cents = (n: number) => Math.round(n * 100) / 100;

/** What you save from each paycheck: a % of it, or a flat amount. */
export interface SavingsRule {
  percent: number | null;
  flat: number | null;
}

/** A transaction, as far as periods care: money out is negative. */
export interface Activity {
  date: ISODate;
  amount: number;
  /** Set when the payment belongs to a bill. */
  bill_id: string | null;
  flow: 'spending' | 'refund' | string;
}

export interface PeriodDeposit {
  key: string;
  sourceId: string | null;
  name: string;
  amount: number;
  /** You entered this amount (e.g. commission). */
  edited: boolean;
  date: ISODate;
}

export interface PeriodBill {
  key: string;
  billId: string;
  name: string;
  /** Due date. */
  date: ISODate;
  amount: number;
  /** A payment for this bill showed up around its due date. */
  paid: boolean;
}

export interface DaySpend {
  date: ISODate;
  spent: number;
}

export interface PayPeriod {
  /** Payday that starts the period. */
  start: ISODate;
  /** Day before the next payday. */
  end: ISODate;
  days: number;
  deposits: PeriodDeposit[];
  income: number;
  bills: PeriodBill[];
  billsTotal: number;
  savings: number;
  /** income − bills − savings, before evening out. */
  ownLeft: number;
  /**
   * Evening out between paychecks: positive = money set aside on earlier
   * checks that this period uses; negative = set aside here for a later,
   * shorter period (big bills due then).
   */
  carry: number;
  /** What's planned to spend this period (ownLeft + carry). */
  toSpend: number;
  /** toSpend ÷ days */
  perDay: number;
  current: boolean;
  /** Only the current period: what's happened so far. */
  progress?: {
    spent: number;
    spentToday: number;
    daysLeft: number;
    left: number;
    /** left ÷ days left (incl. today): safe to spend each day from now on. */
    perDayLeft: number;
    daily: DaySpend[];
  };
}

/**
 * Upcoming pay periods, starting with the one that includes `today`.
 * Same-day deposits (base pay + commission, two jobs) are one payday; small
 * deposits (under a fifth of a typical check) count as income but don't
 * start a period of their own.
 */
export function buildPayPeriods(opts: {
  incomes: PaySchedule[];
  bills: BillSchedule[];
  edits?: IncomeEdit[];
  savings?: SavingsRule;
  today: ISODate;
  /** How many periods to return (current one included). */
  count?: number;
  /** Recent transactions, for the current period's progress and paid bills. */
  activity?: Activity[];
}): PayPeriod[] {
  const { today } = opts;
  const from = addDays(today, -45);
  const to = addDays(today, 120);
  const deposits: Occurrence[] = applyIncomeEdits(
    opts.incomes.flatMap((s) => paydays(s, from, to)),
    opts.edits ?? [],
    from,
    to,
  ).filter((d) => d.amount > 0);

  // Paydays: dates with real checks. Small deposits ride along.
  const byDate = new Map<ISODate, Occurrence[]>();
  for (const d of deposits) byDate.set(d.date, [...(byDate.get(d.date) ?? []), d]);
  const dayTotals = [...byDate.entries()].map(([date, ds]) => ({ date, total: ds.reduce((s, d) => s + d.amount, 0) }));
  const sorted = dayTotals.map((d) => d.total).sort((a, b) => a - b);
  const typical = sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0;
  // Paydays a day apart (e.g. one job pays Thursday, the other Friday, or a
  // check that came a day early for a holiday) are one payday: the earlier.
  const starts: ISODate[] = [];
  for (const date of dayTotals.filter((d) => d.total >= 0.2 * typical).map((d) => d.date).sort()) {
    const prev = starts[starts.length - 1];
    if (prev && daysBetween(prev, date) <= 1) continue;
    starts.push(date);
  }

  // The period you're in starts at the last payday on or before today.
  let first = 0;
  starts.forEach((d, i) => {
    if (d <= today) first = i;
  });
  const count = opts.count ?? 6;
  const activity = opts.activity ?? [];
  // A few periods before and after the ones shown, so money set aside on
  // earlier checks (and for later bills) is accounted for.
  const lo = Math.max(0, first - 3);
  const hi = Math.min(starts.length - 1, first + count + 3);
  const all: PayPeriod[] = [];

  for (let i = lo; i < hi; i++) {
    const start = starts[i];
    const end = addDays(starts[i + 1], -1);
    const days = daysBetween(start, end) + 1;
    const periodDeposits: PeriodDeposit[] = deposits
      .filter((d) => d.date >= start && d.date <= end)
      .sort((a, b) => a.date.localeCompare(b.date) || b.amount - a.amount)
      .map((d) => ({
        key: d.id,
        sourceId: d.refId.startsWith('extra:') ? null : d.refId,
        name: d.name,
        amount: d.amount,
        edited: !!d.edited,
        date: d.date,
      }));
    const income = cents(periodDeposits.reduce((s, d) => s + d.amount, 0));

    const bills: PeriodBill[] = opts.bills
      .flatMap((b) => dueDates(b, start, end))
      .filter((b) => b.amount > 0)
      .map((b) => ({
        key: b.id,
        billId: b.refId,
        name: b.name,
        date: b.date,
        amount: b.amount,
        // Paid: a payment for this bill from 12 days before it's due to 3 after.
        paid: activity.some(
          (a) =>
            a.bill_id === b.refId &&
            a.amount < 0 &&
            a.date <= today &&
            a.date >= addDays(b.date, -12) &&
            a.date <= addDays(b.date, 3),
        ),
      }))
      .sort((a, b) => a.date.localeCompare(b.date) || b.amount - a.amount);
    const billsTotal = cents(bills.reduce((s, b) => s + b.amount, 0));

    const rule = opts.savings;
    const savings = cents(
      rule?.percent != null ? (income * rule.percent) / 100 : rule?.flat != null ? Math.min(rule.flat, income) : 0,
    );
    const ownLeft = cents(income - billsTotal - savings);
    all.push({
      start,
      end,
      days,
      deposits: periodDeposits,
      income,
      bills,
      billsTotal,
      savings,
      ownLeft,
      carry: 0,
      toSpend: ownLeft,
      perDay: cents(ownLeft / days),
      current: start <= today && today <= end,
    });
  }

  evenOut(all);

  const out = all.slice(first - lo, first - lo + count);
  for (const period of out) {
    const { start, end, toSpend } = period;
    if (period.current) {
      // Everyday spending so far (bill payments are already counted above).
      const daily: DaySpend[] = [];
      for (let d = start; d <= end; d = addDays(d, 1)) {
        const spent = -activity
          .filter((a) => a.date === d && !a.bill_id && (a.flow === 'spending' || a.flow === 'refund'))
          .reduce((s, a) => s + a.amount, 0);
        daily.push({ date: d, spent: cents(spent) });
      }
      const spent = cents(daily.filter((d) => d.date <= today).reduce((s, d) => s + d.spent, 0));
      const spentToday = daily.find((d) => d.date === today)?.spent ?? 0;
      const daysLeft = daysBetween(today, end) + 1;
      // What's left for today and the rest of the period, not counting what
      // you've spent today, so the number doesn't drop as you spend today.
      const leftFromToday = cents(toSpend - (spent - spentToday));
      period.progress = {
        spent,
        spentToday,
        daysLeft,
        left: cents(toSpend - spent),
        perDayLeft: cents(leftFromToday / daysLeft),
        daily,
      };
    }
  }
  return out;
}

/**
 * Evens out spending money per day across paychecks, moving money only
 * forward in time (a check can set money aside for a later period, never
 * borrow from one that hasn't arrived). This is the closest-to-even plan:
 * per-day amounts never go down from one block of periods to the next.
 * (Weighted isotonic regression by pool-adjacent-violators.)
 */
function evenOut(periods: PayPeriod[]) {
  type Block = { from: number; to: number; sum: number; days: number };
  const blocks: Block[] = [];
  periods.forEach((p, i) => {
    blocks.push({ from: i, to: i, sum: p.ownLeft, days: p.days });
    // An earlier block with a higher daily rate gives money forward: merge.
    while (blocks.length > 1) {
      const b = blocks[blocks.length - 1];
      const a = blocks[blocks.length - 2];
      if (a.sum / a.days <= b.sum / b.days) break;
      blocks.splice(blocks.length - 2, 2, { from: a.from, to: b.to, sum: a.sum + b.sum, days: a.days + b.days });
    }
  });
  for (const b of blocks) {
    const rate = b.sum / b.days;
    let assigned = 0;
    for (let i = b.from; i <= b.to; i++) {
      const p = periods[i];
      // The block's last period takes the rounding remainder.
      const planned = i === b.to ? cents(b.sum - assigned) : cents(rate * p.days);
      assigned = cents(assigned + planned);
      p.carry = cents(planned - p.ownLeft);
      p.toSpend = planned;
      p.perDay = cents(planned / p.days);
    }
  }
}
