// What you can spend per day until the next paycheck.
//
// If you marked a checking account for spending, that's the money to spend:
// its balance ÷ the days until payday. Bills are paid from your bills account,
// so they don't come out of it. Without a bills account, the bills due before
// payday come off first. Pure functions so they're testable.

import { addDays, daysBetween, dueDates, paydays } from './schedule.ts';
import type { BillSchedule, ISODate, PaySchedule } from './schedule.ts';

export interface CheckingAccount {
  id: string;
  name: string;
  balance: number;
  role: 'spending' | 'bills' | null;
}

export interface SpendingPower {
  nextPayday: ISODate | null;
  /** Who pays on that day (names). */
  payers: string[];
  /** Days to spend through, today included (payday itself not). */
  days: number;
  /** The account the money comes from (null = all checking). */
  spendingAccount: CheckingAccount | null;
  /** Money available to spend before bills come out. */
  available: number;
  /** Bills due from today until payday. */
  billsDue: { name: string; date: ISODate; amount: number }[];
  billsTotal: number;
  /** Whether bills come out of the spending money (no separate bills account). */
  billsFromSpending: boolean;
  /** available − bills that come out of it. */
  toSpend: number;
  perDay: number;
  /** The bills account and whether it covers the bills due before payday. */
  billsAccount: CheckingAccount | null;
  billsShort: number;
}

const cents = (n: number) => Math.round(n * 100) / 100;

/** The next payday after today (a real check, not a small side deposit). */
export function nextPayday(incomes: PaySchedule[], today: ISODate): { date: ISODate; payers: string[] } | null {
  const occ = incomes.flatMap((s) => paydays(s, addDays(today, 1), addDays(today, 70)));
  if (!occ.length) return null;
  const byDate = new Map<ISODate, { total: number; names: string[] }>();
  for (const o of occ) {
    const d = byDate.get(o.date) ?? { total: 0, names: [] };
    d.total += o.amount;
    if (!d.names.includes(o.name)) d.names.push(o.name);
    byDate.set(o.date, d);
  }
  const totals = [...byDate.values()].map((d) => d.total).sort((a, b) => a - b);
  const typical = totals[Math.floor(totals.length / 2)];
  const date = [...byDate.keys()].sort().find((d) => byDate.get(d)!.total >= 0.2 * typical);
  return date ? { date, payers: byDate.get(date)!.names } : null;
}

export function spendingPower(opts: {
  checking: CheckingAccount[];
  incomes: PaySchedule[];
  bills: BillSchedule[];
  /** Bills already paid this cycle (by bill id) aren't due again. */
  paidBillIds?: Set<string>;
  today: ISODate;
}): SpendingPower {
  const { today } = opts;
  const next = nextPayday(opts.incomes, today);
  const until = next ? addDays(next.date, -1) : addDays(today, 13);
  const days = Math.max(1, daysBetween(today, until) + 1);
  const spendingAccount = opts.checking.find((a) => a.role === 'spending') ?? null;
  const billsAccount = opts.checking.find((a) => a.role === 'bills') ?? null;
  const available = cents(
    spendingAccount ? spendingAccount.balance : opts.checking.reduce((s, a) => s + a.balance, 0),
  );
  const billsDue = opts.bills
    .flatMap((b) => dueDates(b, today, until))
    .filter((b) => b.amount > 0 && !opts.paidBillIds?.has(b.refId))
    .map((b) => ({ name: b.name, date: b.date, amount: b.amount }))
    .sort((a, b) => a.date.localeCompare(b.date));
  const billsTotal = cents(billsDue.reduce((s, b) => s + b.amount, 0));
  const billsFromSpending = !billsAccount;
  const toSpend = cents(available - (billsFromSpending ? billsTotal : 0));
  return {
    nextPayday: next?.date ?? null,
    payers: next?.payers ?? [],
    days,
    spendingAccount,
    available,
    billsDue,
    billsTotal,
    billsFromSpending,
    toSpend,
    perDay: cents(Math.max(0, toSpend) / days),
    billsAccount,
    billsShort: billsAccount ? cents(Math.max(0, billsTotal - billsAccount.balance)) : 0,
  };
}
