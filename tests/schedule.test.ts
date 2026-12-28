import { buildPaycheckPlan, paydays, dueDates } from "../src/lib/schedule.ts";

const assert = (c: unknown, m: string) => { if (!c) throw new Error("FAIL: " + m); console.log("ok -", m); };

const me = { id: "me", name: "Jason", amount: 2000, frequency: "biweekly" as const, anchor_date: "2026-11-13", day1: null, day2: null };
const wife = { id: "w", name: "Wife", amount: 1600, frequency: "semimonthly" as const, anchor_date: null, day1: 7, day2: 22 };

// The user's example: on the 23rd, only one check is left (his on the 27th).
const rest = [...paydays(me, "2026-11-23", "2026-11-30"), ...paydays(wife, "2026-11-23", "2026-11-30")];
assert(rest.length === 1 && rest[0].date === "2026-11-27" && rest[0].name === "Jason", "on Nov 23 only the Nov 27 check remains");

const dec = [...paydays(me, "2026-12-01", "2026-12-31"), ...paydays(wife, "2026-12-01", "2026-12-31")].map(p => p.date).sort();
assert(JSON.stringify(dec) === JSON.stringify(["2026-12-07","2026-12-11","2026-12-22","2026-12-25"]), "December paydays: " + dec.join(", "));
assert(paydays(wife, "2027-02-01", "2027-02-28").length === 2, "semimonthly in February");
const m31 = { id: "x", name: "x", amount: 1, frequency: "monthly" as const, anchor_date: null, day1: 31, day2: null };
assert(paydays(m31, "2027-02-01", "2027-02-28")[0].date === "2027-02-28", "day 31 clamps to Feb 28");

const yearly = { id: "ins", name: "Car insurance", amount: 900, frequency: "yearly" as const, due_day: 15, due_month: 3 };
assert(dueDates(yearly, "2027-01-01", "2027-12-31").length === 1, "yearly bill once a year");
const q = { id: "q", name: "Water", amount: 120, frequency: "quarterly" as const, due_day: 10, due_month: 2 };
assert(dueDates(q, "2027-01-01", "2027-12-31").map(o => o.date.slice(5,7)).join(",") === "02,05,08,11", "quarterly from Feb");

const bills = [
  { id: "rent", name: "Rent", amount: 1800, frequency: "monthly" as const, due_day: 1, due_month: null },
  { id: "car", name: "Car", amount: 400, frequency: "monthly" as const, due_day: 15, due_month: null },
  { id: "util", name: "Utilities", amount: 220, frequency: "monthly" as const, due_day: 20, due_month: null },
  { id: "phone", name: "Phone", amount: 90, frequency: "monthly" as const, due_day: 10, due_month: null },
  { id: "card", name: "Credit card", amount: 600, frequency: "monthly" as const, due_day: 25, due_month: null },
  { id: "net", name: "Internet", amount: 80, frequency: "monthly" as const, due_day: 5, due_month: null },
];
const plan = buildPaycheckPlan([me, wife], bills, "2026-11-23", "2027-01-31");
for (const c of plan.checks) console.log(`  ${c.date} ${c.name.padEnd(6)} $${c.amount}  bills $${c.billsTotal.toFixed(0).padStart(5)}  left $${c.leftover.toFixed(0).padStart(5)}  [${c.bills.map(b => b.name + (b.split ? " $" + b.amount : "") + " " + b.date.slice(5)).join(", ")}]`);
console.log("  from cash:", plan.fromCash.map(b => b.name + " " + b.date).join(", ") || "none", " target ~", plan.target.toFixed(0));

for (const c of plan.checks) for (const b of c.bills) {
  assert(c.date <= b.date, `${b.name} ${b.date} paid on/before due from ${c.date}`);
}
const lefts = plan.checks.map(c => c.leftover);
console.log("  leftover spread $" + (Math.max(...lefts) - Math.min(...lefts)).toFixed(0));
assert(plan.checks.every(c => c.leftover > 0), "no check goes negative");

// Weekend paydays: Nov 7, 2026 is a Saturday -> paid Friday Nov 6.
const wifeShift = { ...wife, weekend_shift: "before" as const };
const nov = paydays(wifeShift, "2026-11-01", "2026-11-30").map(p => p.date);
assert(JSON.stringify(nov) === JSON.stringify(["2026-11-06", "2026-11-20"]), "weekend paydays move to Friday: " + nov.join(", "));
const after = paydays({ ...wife, weekend_shift: "after" as const }, "2026-11-01", "2026-11-30").map(p => p.date);
assert(after[0] === "2026-11-09", "or to Monday after");
// A payday shifted from the 1st into the previous month still appears.
const firsts = { id: "f", name: "f", amount: 1, frequency: "monthly" as const, anchor_date: null, day1: 1, day2: null, weekend_shift: "before" as const };
assert(paydays(firsts, "2026-07-25", "2026-07-31").map(p => p.date)[0] === "2026-07-31", "Aug 1 (Sat) payday lands Fri Jul 31");

// --- Commission edits flow into the paycheck plan ---------------------------
{
  const { buildPaycheckPlan: build, applyIncomeEdits: apply } = await import("../src/lib/schedule.ts");
  const job = { id: "job", name: "Jason", amount: 2000, frequency: "biweekly" as const, anchor_date: "2026-11-27", day1: null, day2: null };
  const edits = [
    { id: "e1", sourceId: "job", date: "2026-12-11", name: "Jason", amount: 6500 },
    { id: "e2", sourceId: null, date: "2026-12-15", name: "Q4 bonus", amount: 1200 },
    { id: "e3", sourceId: null, date: "2027-02-01", name: "out of range", amount: 99 },
  ];
  const plan = build([job], [], "2026-11-24", "2026-12-31", edits);
  const amounts = plan.checks.map((c) => `${c.date}:${c.amount}`);
  if (!amounts.includes("2026-12-11:6500")) throw new Error("FAIL: commission replaces that payday: " + amounts);
  if (!amounts.includes("2026-11-27:2000")) throw new Error("FAIL: other paydays keep the usual amount");
  if (!amounts.includes("2026-12-15:1200")) throw new Error("FAIL: extra income added on its date");
  if (amounts.some((a) => a.endsWith(":99"))) throw new Error("FAIL: income outside the window is left out");
  console.log("ok - commission edits replace paydays and extra income is added in the paycheck plan");
  const plain = apply([{ id: "job:2026-11-27", refId: "job", name: "Jason", date: "2026-11-27", amount: 2000 }], [], "2026-11-24", "2026-11-30");
  if (plain[0].edited) throw new Error("FAIL: unedited check isn't marked");
  console.log("ok - unedited checks aren't marked as yours");
}

// --- Exactly even across your paychecks (bills split as needed) -------------
{
  const { buildPaycheckPlan: build } = await import("../src/lib/schedule.ts");
  const a = { id: "a", name: "Jason", amount: 3059, frequency: "biweekly" as const, anchor_date: "2026-12-04", day1: null, day2: null };
  const b = { id: "b", name: "Wife", amount: 1779, frequency: "semimonthly" as const, anchor_date: null, day1: 7, day2: 22 };
  const side = { id: "sq", name: "Square", amount: 116, frequency: "monthly" as const, anchor_date: null, day1: 10, day2: null };
  const M = (id: string, amount: number) => ({ id, name: id, amount, frequency: "monthly" as const, due_day: 28, due_month: null });
  const fixed = [M("mortgage", 3186.18), M("childcare", 1375), M("tower", 677.69), M("ally", 425.67), M("gokadar", 348.75),
    M("progressive", 276.78), M("aidvantage", 157.3), M("firstmark", 151.51), M("sunstrong", 128.56), M("netflix", 21.31)];
  const total = fixed.reduce((s2, f) => s2 + f.amount, 0);
  const p = build([a, b, side], fixed, "2026-12-01", "2026-12-27");
  assert(p.checks.length === 4 && p.smallIncome.length === 1, "4 paychecks; the $116 side deposit isn't one");
  const lefts = p.checks.map((c) => c.leftover);
  console.log("  leftovers:", lefts.map((x) => x.toFixed(2)).join(" / "));
  assert(Math.max(...lefts) - Math.min(...lefts) <= 0.02, "every check keeps exactly the same amount");
  const expected = (p.checks.reduce((s2, c) => s2 + c.amount, 0) - total) / 4;
  assert(Math.abs(lefts[0] - expected) <= 0.02, "each keeps (income - bills) / 4 = " + expected.toFixed(2));
  for (const f of fixed) {
    const paid = p.checks.flatMap((c) => c.bills).filter((x) => x.refId === f.id).reduce((s2, x) => s2 + x.amount, 0);
    assert(Math.abs(paid - f.amount) < 0.011, `${f.id} paid in full across its checks`);
  }

  // Your own plan: mortgage from Jason's check, child care $500 from the wife's and the rest from Jason's.
  const rules = [
    { billId: "mortgage", sourceId: "a", amount: null },
    { billId: "childcare", sourceId: "b", amount: 500 },
    { billId: "childcare", sourceId: "a", amount: null },
  ];
  const mine = build([a, b], fixed, "2026-12-01", "2026-12-27", [], rules);
  const mort = mine.checks.flatMap((c) => c.bills.filter((x) => x.refId === "mortgage").map((x) => ({ who: c.refId, amt: x.amount, custom: x.custom })));
  assert(mort.length === 1 && mort[0].who === "a" && Math.abs(mort[0].amt - 3186.18) < 0.01 && mort[0].custom, "mortgage on the paycheck you chose, in full");
  const cc = mine.checks.flatMap((c) => c.bills.filter((x) => x.refId === "childcare").map((x) => ({ who: c.refId, amt: x.amount })));
  assert(cc.some((x) => x.who === "b" && x.amt === 500) && cc.some((x) => x.who === "a" && Math.abs(x.amt - 875) < 0.01), "child care split the way you set it: $500 + the rest");
  const lastA = mine.checks.filter((c) => c.refId === "a").at(-1)!;
  assert(mine.checks.flatMap((c) => c.bills).filter((x) => x.refId === "mortgage").length === 1 && lastA.bills.some((x) => x.refId === "mortgage"), "your rule uses the latest check from that paycheck before the due date");
}

{
  // Two deposits on the same Friday (base pay + commission) are one pay.
  const { buildPaycheckPlan: build } = await import("../src/lib/schedule.ts");
  const base = { id: "base", name: "Bluelinx", amount: 2843.37, frequency: "biweekly" as const, anchor_date: "2026-11-13", day1: null, day2: null };
  const comm = { id: "comm", name: "Bluelinx bonus", amount: 900, frequency: "biweekly" as const, anchor_date: "2026-11-13", day1: null, day2: null };
  const rent = [{ id: "rent", name: "Rent", amount: 1000, frequency: "monthly" as const, due_day: 28, due_month: null }];
  const p = build([base, comm], rent, "2026-12-01", "2026-12-31", [], [{ billId: "rent", sourceId: "comm", amount: null }]);
  assert(p.checks.length === 2, "same-day checks combine: 2 Fridays in December, not 4");
  assert(p.checks.every((c) => new Date(c.date + "T12:00:00Z").getUTCDay() === 5), "every check is on a Friday");
  assert(Math.abs(p.checks[0].amount - 3743.37) < 0.01 && p.checks[0].name === "Bluelinx + Bluelinx bonus", "combined amount and name");
  assert(p.checks.some((c) => c.bills.some((b) => b.refId === "rent" && b.custom)), "a rule for either source lands on the combined check");
}

{
  // My plan: a bill you add to a check stays on that check (its 2nd check of the month).
  const { buildPaycheckPlan: build } = await import("../src/lib/schedule.ts");
  const pay = { id: "p", name: "Pay", amount: 3000, frequency: "biweekly" as const, anchor_date: "2026-11-13", day1: null, day2: null };
  const M = (id: string, amount: number, due_day: number) => ({ id, name: id, amount, frequency: "monthly" as const, due_day, due_month: null });
  const fixed = [M("rent", 1500, 28), M("phone", 90, 30), M("gym", 40, 15)];
  const p = build([pay], fixed, "2026-11-25", "2027-01-31", [], [{ billId: "rent", sourceId: "p", amount: null, slot: 1 }], { onlyRules: true });
  const rentChecks = p.checks.filter((c) => c.bills.some((b) => b.refId === "rent")).map((c) => c.date);
  console.log("  rent from:", rentChecks.join(", "));
  assert(rentChecks.join(",") === "2026-12-11,2027-01-08", "rent always from the 1st check of the month (Dec 11, Jan 8)");
  assert(p.unplanned.map((u) => u.refId).sort().join(",") === "gym,phone", "bills you haven't added are listed, not placed");
  assert(p.checks.every((c) => c.bills.every((b) => b.refId === "rent")), "nothing else is placed automatically");
}

{
  // My plan: 1/4 of daycare from each of 4 checks (his every other Friday, hers on the 7th and 22nd).
  const { buildPaycheckPlan: build } = await import("../src/lib/schedule.ts");
  const his = { id: "his", name: "His", amount: 2853, frequency: "biweekly" as const, anchor_date: "2026-11-13", day1: null, day2: null };
  const hers = { id: "hers", name: "Hers", amount: 1778.64, frequency: "semimonthly" as const, anchor_date: null, day1: 7, day2: 22, weekend_shift: "before" as const };
  const daycare = { id: "dc", name: "Daycare", amount: 1375, frequency: "monthly" as const, due_day: 28, due_month: null };
  const q = (sourceId: string, slot: number, id: string) => ({ id, billId: "dc", sourceId, amount: null, slot, fraction: 0.25 });
  const rules = [q("his", 1, "r1"), q("his", 2, "r2"), q("hers", 1, "r3"), q("hers", 2, "r4")];
  const p = build([his, hers], [daycare], "2026-11-25", "2027-01-31", [], rules, { onlyRules: true });
  const dec = p.checks.filter((c) => c.date.startsWith("2026-12"));
  const pieces = dec.map((c) => c.bills.find((b) => b.refId === "dc")?.amount ?? 0);
  console.log("  December daycare per check:", dec.map((c, i) => c.date + " " + pieces[i]).join(", "));
  assert(dec.length === 4 && pieces.every((x) => Math.abs(x - 343.75) < 0.01), "December: 1/4 of daycare ($343.75) on each of the 4 checks");
  const total = p.checks.flatMap((c) => c.bills).filter((b) => b.refId === "dc" && b.date === "2026-12-28").reduce((s2, b) => s2 + b.amount, 0);
  assert(Math.abs(total - 1375) < 0.01, "the 4 quarters add up to the whole bill");
  const nov = p.checks.find((c) => c.date === "2026-11-27")!;
  assert(Math.abs((nov.bills.find((b) => b.refId === "dc")?.amount ?? 0) - 343.75) < 0.01 && !p.unplanned.length, "Nov: the quarters already paid before today aren't asked for again");
  assert(dec.every((c) => (c.bills.find((b) => b.refId === "dc")?.ruleIds ?? []).length === 1), "each quarter knows its rule (swipe removes just that one)");
  const half = build([his, hers], [daycare], "2026-11-25", "2027-01-31", [], [q("his", 1, "r1"), { ...q("his", 2, "r2"), fraction: 0.25 }], { onlyRules: true });
  assert(half.unplanned.length === 1 && Math.abs(half.unplanned[0].amount - 687.5) < 0.01, "only half placed: the other half waits in 'Not on a check yet'");
}

{
  // My plan: savings from a check, a flat amount or a % of the check.
  const { buildPaycheckPlan: build } = await import("../src/lib/schedule.ts");
  const pay = { id: "p", name: "Pay", amount: 3000, frequency: "biweekly" as const, anchor_date: "2026-11-13", day1: null, day2: null };
  const rent = [{ id: "rent", name: "Rent", amount: 1000, frequency: "monthly" as const, due_day: 28, due_month: null }];
  const p = build([pay], rent, "2026-12-01", "2026-12-31", [], [{ billId: "rent", sourceId: "p", amount: null, slot: 2 }], {
    onlyRules: true,
    savings: [
      { id: "s1", sourceId: "p", slot: 1, amount: 250, percent: null },
      { id: "s2", sourceId: "p", slot: 2, amount: null, percent: 10 },
    ],
  });
  const [first, second] = p.checks;
  assert(first.savingsTotal === 250 && first.leftover === 2750, "flat $250 saved from the 1st check: 3000 - 250 = 2750");
  assert(second.savingsTotal === 300 && second.leftover === 1700, "10% saved from the 2nd check after rent: 3000 - 1000 - 300 = 1700");
}

{
  // A bill paid twice a month: half on the 1st, half on the 16th.
  const { dueDates: dd, monthlyAmount: ma } = await import("../src/lib/schedule.ts");
  const daycare = { id: "dc", name: "Daycare", amount: 687.5, frequency: "semimonthly" as const, due_day: 1, due_day2: 16, due_month: null };
  const jan = dd(daycare, "2027-01-01", "2027-01-31");
  assert(jan.map((o) => o.date).join(",") === "2027-01-01,2027-01-16" && jan.every((o) => o.amount === 687.5), "twice-a-month bill: $687.50 on the 1st and the 16th");
  assert(ma("semimonthly", 687.5) === 1375, "counts as $1,375 a month");
}
