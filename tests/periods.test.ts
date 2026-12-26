import { buildPayPeriods } from "../src/lib/periods.ts";

const assert = (c: unknown, m: string) => { if (!c) throw new Error("FAIL: " + m); console.log("ok -", m); };

// His pay every other Friday + a car allowance every 4th Friday; hers on the 7th and 22nd.
const incomes = [
  { id: "b", name: "Bluelinx", amount: 2853, frequency: "biweekly" as const, anchor_date: "2026-11-13", day1: null, day2: null },
  { id: "car", name: "Car allowance", amount: 1179.17, frequency: "fourweekly" as const, anchor_date: "2026-10-30", day1: null, day2: null },
  { id: "c", name: "Conner", amount: 1778.64, frequency: "semimonthly" as const, anchor_date: null, day1: 7, day2: 22, weekend_shift: "before" as const },
  { id: "sq", name: "Square", amount: 115.74, frequency: "monthly" as const, anchor_date: null, day1: 10, day2: null },
];
const M = (id: string, amount: number, due_day: number) => ({ id, name: id, amount, frequency: "monthly" as const, due_day, due_month: null });
const bills = [M("daycare", 1375, 1), M("mortgage", 3186.18, 29), M("phone", 90, 9), M("car", 677.69, 14)];

const p = buildPayPeriods({
  incomes, bills, today: "2026-12-02", count: 5, savings: { percent: 20, flat: null },
  activity: [
    { date: "2026-11-30", amount: -1375, bill_id: "daycare", flow: "spending" },
    { date: "2026-11-28", amount: -60, bill_id: null, flow: "spending" },
    { date: "2026-12-01", amount: -40, bill_id: null, flow: "spending" },
    { date: "2026-12-02", amount: -25, bill_id: null, flow: "spending" },
    { date: "2026-12-02", amount: 5, bill_id: null, flow: "refund" },
  ],
});
console.log("  periods:", p.map((x) => `${x.start}..${x.end} in ${x.income} bills ${x.billsTotal} save ${x.savings} spend ${x.toSpend} (${x.perDay}/day)`).join("\n   "));

const cur = p[0];
assert(cur.current && cur.start === "2026-11-27" && cur.end === "2026-12-06" && cur.days === 10, "current period: payday Fri Nov 27 through the day before the next payday (Mon Dec 7)");
assert(cur.deposits.length === 2 && Math.abs(cur.income - 4032.17) < 0.01, "same-day base pay + car allowance are one payday");
assert(cur.bills.map((b) => b.billId).join(",") === "mortgage,daycare", "bills due in the period: mortgage (29th) and daycare (1st)");
assert(cur.bills.find((b) => b.billId === "daycare")!.paid && !cur.bills.find((b) => b.billId === "mortgage")!.paid, "daycare paid (payment found), mortgage not");
assert(Math.abs(cur.savings - 806.43) < 0.01, "savings = 20% of the paycheck");
assert(Math.abs(cur.ownLeft - (4032.17 - 4561.18 - 806.43)) < 0.01, "own left = income - bills - savings");
assert(cur.carry > 0 && Math.abs(cur.toSpend - (cur.ownLeft + cur.carry)) < 0.01, "a short period uses money set aside on earlier checks");
const pr = cur.progress!;
assert(pr.spent === 120 && pr.spentToday === 20 && pr.daysLeft === 5, "spent so far (refunds count back), today, days left");
assert(Math.abs(pr.perDayLeft - (cur.toSpend - 100) / 5) < 0.01, "per day left = (to spend - spent before today) / days left");
assert(pr.daily.length === 10 && pr.daily[1].spent === 60, "daily spending for the pace chart");

const dec7 = p[1];
assert(dec7.start === "2026-12-07" && dec7.end === "2026-12-10" && dec7.bills.map((b) => b.billId).join(",") === "phone", "Dec 7 paycheck covers the phone bill due the 9th");
const dec11 = p[2];
assert(dec7.deposits.some((d) => d.name === "Square"), "a small deposit (Square on the 10th) rides along in the Dec 7 period");
assert(dec11.start === "2026-12-11" && dec11.carry < 0, "Dec 11 sets money aside for the big bills at month end");
const rates = p.map((x) => x.perDay);
assert(rates.every((r, i) => i === 0 || r >= rates[i - 1] - 0.02), "per-day spending never drops from one paycheck to the next: " + rates.join(", "));
assert(p.every((x) => x.toSpend >= 0), "no period is planned below zero");
assert(p.every((x) => !x.current || x === cur), "only one current period");
assert(!p.some((x) => x.start === "2026-12-10"), "Square's $116 on Dec 10 doesn't start a period");

const flat = buildPayPeriods({ incomes, bills, today: "2026-12-02", count: 1, savings: { percent: null, flat: 300 } });
assert(flat[0].savings === 300, "flat savings per paycheck");

{
  // Paydays a day apart are one payday (Thu + Fri), so no 1-day periods.
  const inc = [
    { id: "b", name: "Bluelinx", amount: 2853, frequency: "biweekly" as const, anchor_date: "2026-11-13", day1: null, day2: null },
    { id: "c", name: "Conner", amount: 1778, frequency: "semimonthly" as const, anchor_date: null, day1: 7, day2: 22, weekend_shift: "before" as const },
  ];
  const q = buildPayPeriods({ incomes: inc, bills: [], today: "2027-01-07", count: 2 });
  assert(q[0].start === "2027-01-07" && q[0].deposits.length === 2 && q[0].days > 1, "Thu Jan 7 + Fri Jan 8 paychecks are one period: " + q[0].start + ".." + q[0].end);
}
