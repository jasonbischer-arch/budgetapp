import { nextPayday, spendingPower } from "../src/lib/home.ts";

const assert = (c: unknown, m: string) => { if (!c) throw new Error("FAIL: " + m); console.log("ok -", m); };

const incomes = [
  { id: "b", name: "Bluelinx", amount: 2853, frequency: "biweekly" as const, anchor_date: "2026-11-13", day1: null, day2: null },
  { id: "c", name: "Conner Strong", amount: 1778, frequency: "semimonthly" as const, anchor_date: null, day1: 7, day2: 22, weekend_shift: "before" as const },
  { id: "sq", name: "Square", amount: 115, frequency: "monthly" as const, anchor_date: null, day1: 29, day2: null },
];
const M = (id: string, amount: number, due_day: number) => ({ id, name: id, amount, frequency: "monthly" as const, due_day, due_month: null });
const bills = [M("mortgage", 3186.18, 30), M("daycare", 1375, 1), M("phone", 90, 9)];

const n = nextPayday(incomes, "2026-12-28");
assert(n?.date === "2027-01-07" && n.payers[0] === "Conner Strong", "next payday after Dec 28: Thu Jan 7 (Square's small deposit on the 29th doesn't count)");

const spend = { id: "s", name: "Total Checking", balance: 1200, role: "spending" as const };
const billsAcct = { id: "b", name: "Secure Banking", balance: 4000, role: "bills" as const };
const p = spendingPower({ checking: [spend, billsAcct], incomes, bills, today: "2026-12-28" });
assert(p.days === 10, "Dec 28 through Jan 6: 10 days");
assert(p.available === 1200 && !p.billsFromSpending && p.toSpend === 1200 && p.perDay === 120, "with a bills account: spending balance / days = $120/day");
assert(p.billsTotal === 4561.18 && p.billsShort === 561.18, "bills due before payday (mortgage, daycare) and the bills account is $561 short");

const one = spendingPower({ checking: [{ ...spend, role: null }, { ...billsAcct, role: null }], incomes, bills, today: "2026-12-28" });
assert(one.available === 5200 && one.billsFromSpending && Math.abs(one.toSpend - (5200 - 4561.18)) < 0.01, "no roles set: all checking minus bills due");

const paid = spendingPower({ checking: [{ ...spend, role: null }], incomes, bills, today: "2026-12-28", paidBillIds: new Set(["mortgage"]) });
assert(paid.billsTotal === 1375, "a bill already paid isn't counted again");
