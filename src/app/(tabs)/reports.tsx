// Reports: cash flow, spending and income over a time range, for all
// accounts or just one. Transfers between your accounts and anything you
// marked "don't count" are left out.
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { Columns, Legend, StackedColumns } from '@/components/charts';
import {
  Card,
  Chip,
  ErrorText,
  IconBubble,
  MeterRow,
  Row,
  Screen,
  SectionHeader,
  Segmented,
  Split,
  T,
} from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { fetchAccounts, fetchCategories, fetchFlowTxns, fetchIncomeSources, FlowTxn, useQuery } from '@/lib/data';
import { money, moneyWhole, monthShort, shortDate } from '@/lib/format';
import { monthInReview, monthStart, payeeKey } from '@/lib/insights';
import { MonthReviewCard } from '@/components/month-review';
import { SankeyChart } from '@/components/sankey-chart';
import type { SankeyLink, SankeyNode } from '@/lib/sankey';
import { addDays, today } from '@/lib/schedule';
import { categoryEmoji } from '@/lib/visuals';

type View_ = 'cashflow' | 'flow' | 'spending' | 'income';
type Range = '1' | '3' | '6' | '12';
const RANGES: { value: Range; label: string }[] = [
  { value: '1', label: 'This month' },
  { value: '3', label: '3 months' },
  { value: '6', label: '6 months' },
  { value: '12', label: '12 months' },
];

/** The bank's "Loans" category, split by what the loan is for. */
const LOANS: Record<string, { label: string; color: string }> = {
  MORTGAGE_PAYMENT: { label: '🏠 Home (mortgage)', color: '#0284C7' },
  CAR_PAYMENT: { label: '🚗 Auto loan', color: '#F59E0B' },
  STUDENT_LOAN_PAYMENT: { label: '🎓 Student loans', color: '#8B5CF6' },
  BNPL: { label: '🛋️ Pay later (Klarna…)', color: '#EC4899' },
  CREDIT_CARD_PAYMENT: { label: '💳 Credit card', color: '#64748B' },
};
function loanKind(t: FlowTxn, k: { provider_categories: string[] } | undefined) {
  const d = t.category_detailed ?? '';
  // Only while it's still in the bank's Loans category (not one you picked).
  if (!d.startsWith('LOAN_PAYMENTS_') || !k?.provider_categories?.includes('LOAN_PAYMENTS')) return null;
  const key = d.slice('LOAN_PAYMENTS_'.length);
  return { key, ...(LOANS[key] ?? { label: '🏦 Other loans', color: '#475569' }) };
}

const OWN_LOAN: Record<string, RegExp> = {
  MORTGAGE_PAYMENT: /mortgage/i,
  CAR_PAYMENT: /\b(auto|car)\b/i,
  STUDENT_LOAN_PAYMENT: /student/i,
};
function ownLoanCategory<K extends { name: string; kind: string; counted: boolean }>(key: string, cats: K[]) {
  const re = OWN_LOAN[key];
  return (re && cats.find((x) => x.kind === 'expense' && x.counted !== false && re.test(x.name))) || null;
}

/** Who paid / where it went, without bank filler. */
const place = (t: FlowTxn) => (t.merchant?.trim() || t.description).replace(/\s+/g, ' ').slice(0, 40);

export default function Reports() {
  const c = useTheme();
  const [view, setView] = useState<View_>('cashflow');
  const [range, setRange] = useState<Range>('3');
  const [account, setAccount] = useState<string | null>(null);
  const [category, setCategory] = useState<string | null | undefined>(undefined);
  const [selMonth, setSelMonth] = useState<string | null>(null);

  const from = monthStart(new Date(), -11);
  const { data, loading, error, reload } = useQuery(
    async () => {
      const [txns, accounts, categories, incomes] = await Promise.all([
        fetchFlowTxns(from),
        fetchAccounts(),
        fetchCategories(),
        fetchIncomeSources().catch(() => []),
      ]);
      return { txns, accounts, categories, incomes };
    },
    {
      txns: [] as FlowTxn[],
      incomes: [] as Awaited<ReturnType<typeof fetchIncomeSources>>,
      accounts: [] as Awaited<ReturnType<typeof fetchAccounts>>,
      categories: [] as Awaited<ReturnType<typeof fetchCategories>>,
    },
    from,
    `reports:${from}`,
  );
  const catById = useMemo(() => new Map(data.categories.map((x) => [x.id, x])), [data.categories]);
  const accounts = data.accounts.filter((a) => !a.hidden && (a.type === 'depository' || a.type === 'credit'));

  const months = useMemo(
    () => Array.from({ length: Number(range) }, (_, i) => monthStart(new Date(), -(Number(range) - 1 - i))),
    [range],
  );
  const rows = data.txns.filter(
    (t) =>
      months.includes(t.month) &&
      (!account || t.account_id === account) &&
      (category === undefined || t.category_id === category),
  );
  const income = rows.filter((t) => t.flow === 'income');
  const spending = rows.filter((t) => t.flow === 'spending' || t.flow === 'refund');
  const saved = rows.filter((t) => t.flow === 'saved');
  const sum = (xs: FlowTxn[]) => xs.reduce((s, t) => s + t.amount, 0);
  const totalIn = sum(income);
  const totalOut = -sum(spending);
  const totalSaved = -sum(saved);
  const net = totalIn - totalOut;

  const perMonth = months.map((m) => {
    const inM = rows.filter((t) => t.month === m);
    return {
      month: m,
      income: sum(inM.filter((t) => t.flow === 'income')),
      spent: -sum(inM.filter((t) => t.flow === 'spending' || t.flow === 'refund')),
    };
  });
  const mLabel = (m: string) => monthShort(Number(m.slice(5, 7)));

  // Grouped lists.
  const byCategory = groupBy(spending, (t) => t.category_id ?? 'none').map(([k, xs]) => ({
    k,
    amount: -sum(xs),
    n: xs.length,
  }));
  // Trends: the same categories in the period just before this one.
  const prevMonths = months.map((m) => monthStart(new Date(m + 'T12:00:00'), -Number(range)));
  const hasPrev = Number(range) <= 6 && data.txns.some((t) => prevMonths.includes(t.month));
  const prevByCat = new Map(
    groupBy(
      data.txns.filter(
        (t) =>
          prevMonths.includes(t.month) &&
          (t.flow === 'spending' || t.flow === 'refund') &&
          (!account || t.account_id === account),
      ),
      (t) => t.category_id ?? 'none',
    ).map(([k, xs]) => [k, -sum(xs)]),
  );
  const trend = (k: string, amount: number) => {
    if (!hasPrev) return '';
    const d = amount - (prevByCat.get(k) ?? 0);
    if (Math.abs(d) < 1) return ' · same as before';
    const span = Number(range) === 1 ? 'last month' : `the previous ${range} months`;
    return ` · ${d > 0 ? '▲' : '▼'} ${money(Math.abs(d))} vs ${span}`;
  };

  // Month in review (respects the account filter).
  const [reviewWhich, setReviewWhich] = useState<'last' | 'this'>(new Date().getDate() <= 10 ? 'last' : 'this');
  const reviewMonth = monthStart(new Date(), reviewWhich === 'last' ? -1 : 0);
  const review = monthInReview(
    data.txns
      .filter((t) => !account || t.account_id === account)
      .map((t) => ({
        month: t.month,
        flow: t.flow as 'income',
        category_id: t.category_id,
        bill_id: t.bill_id,
        total: t.amount,
      })),
    data.categories,
    reviewMonth,
  );

  // Money flow (Sankey): where it came from -> income -> left over / bills /
  // everyday -> each category.
  const flow = useMemo(() => {
    const nodes: SankeyNode[] = [];
    const links: SankeyLink[] = [];
    // The transactions behind each box, for tapping into it.
    const members = new Map<string, FlowTxn[]>();
    // Paychecks (one per employer) and everything else as "Other income".
    const payers = new Map<string, string>();
    // Real paychecks only: a small side deposit (e.g. Square) is "Other income".
    const biggest = Math.max(0, ...data.incomes.map((x) => x.amount));
    for (const src of data.incomes.filter((x) => x.amount >= 0.2 * biggest)) {
      const key = (src.detection_key ?? '').replace(/#\d+$/, '');
      if (key && !payers.has(key)) payers.set(key, src.name.replace(/\s*\(~\$[^)]*\)/, '').trim());
    }
    const paycheckOf = (t: FlowTxn) => payers.get(payeeKey(t.merchant, t.description)) ?? null;
    const inBy = groupBy(
      income.filter((t) => paycheckOf(t)),
      (t) => paycheckOf(t)!,
    )
      .map(([k, xs]) => ({ k, v: sum(xs) }))
      .filter((x) => x.v > 0)
      .sort((a, b) => b.v - a.v);
    const otherIn = sum(income.filter((t) => !paycheckOf(t)));
    const srcColors = ['#0EA5E9', '#06B6D4', '#3B82F6', '#14B8A6'];
    inBy.forEach((x, i) => {
      nodes.push({ id: `in:${x.k}`, label: `💼 ${x.k}`, column: 0, color: srcColors[i % srcColors.length] });
      links.push({ source: `in:${x.k}`, target: 'income', value: x.v });
      members.set(
        `in:${x.k}`,
        income.filter((t) => paycheckOf(t) === x.k),
      );
    });
    members.set(
      'in:other',
      income.filter((t) => !paycheckOf(t)),
    );
    if (otherIn > 0) {
      nodes.push({ id: 'in:other', label: '💵 Other income', column: 0, color: '#94A3B8' });
      links.push({ source: 'in:other', target: 'income', value: otherIn });
    }
    // Spent more than came in: the rest came from what you had.
    if (totalOut > totalIn) {
      nodes.push({ id: 'in:cash', label: 'From savings / cash', column: 0, color: c.warning });
      links.push({ source: 'in:cash', target: 'income', value: totalOut - totalIn });
    }
    nodes.push({ id: 'income', label: totalOut > totalIn ? 'Money used' : 'Income', column: 1, color: c.accent });
    if (totalIn > totalOut) {
      nodes.push({ id: 'left', label: 'Left over', column: 2, color: c.saveColor });
      links.push({ source: 'income', target: 'left', value: totalIn - totalOut });
    }
    nodes.push({ id: 'fixed', label: 'Bills & fixed', column: 2, color: c.billColor });
    nodes.push({ id: 'everyday', label: 'Everyday spending', column: 2, color: c.spend });
    members.set('income', income);
    // Each spending transaction goes in one box. The bank's "Loans" category is
    // split by what the loan is for (home, auto, school...).
    const buckets = new Map<string, { label: string; color: string; group: 'fixed' | 'everyday'; txns: FlowTxn[] }>();
    for (const t of spending) {
      const k = t.category_id ? catById.get(t.category_id) : undefined;
      let loan = loanKind(t, k);
      // You made your own category for this kind of loan (e.g. "Auto Loan"): use it.
      const own = loan && ownLoanCategory(loan.key, data.categories);
      if (own) loan = null;
      const kk = own ?? k;
      const id = loan ? `loan:${loan.key}` : `cat:${own ? own.id : (t.category_id ?? 'none')}`;
      let b = buckets.get(id);
      if (!b) {
        b = loan
          ? { label: loan.label, color: loan.color, group: 'fixed', txns: [] }
          : {
              label: `${categoryEmoji(kk)} ${kk?.name ?? 'Uncategorized'}`,
              color: kk?.color ?? '#94A3B8',
              group: kk?.expense_type === 'fixed' ? 'fixed' : 'everyday',
              txns: [],
            };
        buckets.set(id, b);
      }
      b.txns.push(t);
    }
    const all = [...buckets.entries()]
      .map(([id, b]) => ({ id, ...b, amount: -sum(b.txns) }))
      .filter((x) => x.amount > 0)
      .sort((a, b) => b.amount - a.amount);
    for (const g of ['fixed', 'everyday'] as const) {
      const mine = all.filter((x) => x.group === g);
      // Show every category (only a very long tail is grouped).
      const top = mine.slice(0, 15);
      const restList = mine.slice(15);
      const rest = restList.reduce((s2, x) => s2 + x.amount, 0);
      const gTotal = mine.reduce((s2, x) => s2 + x.amount, 0);
      if (gTotal > 0) links.push({ source: 'income', target: g, value: gTotal });
      members.set(
        g,
        mine.flatMap((x) => x.txns),
      );
      for (const x of top) {
        nodes.push({ id: x.id, label: x.label, column: 3, color: x.color });
        links.push({ source: g, target: x.id, value: x.amount });
        members.set(x.id, x.txns);
      }
      if (rest > 0) {
        nodes.push({ id: `cat:other-${g}`, label: 'Everything else', column: 3, color: '#94A3B8' });
        links.push({ source: g, target: `cat:other-${g}`, value: rest });
        members.set(
          `cat:other-${g}`,
          restList.flatMap((x) => x.txns),
        );
      }
    }
    return { nodes, links, members, total: Math.max(totalIn, totalOut) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows.length, totalIn, totalOut, account, category, range, c, data.incomes, data.txns, data.categories]);

  const [flowSel, setFlowSel] = useState<string | null>(null);
  const [flowAll, setFlowAll] = useState(false);
  // (The data reloads by itself when you come back from editing a transaction.)
  const selNode = flow.nodes.find((n) => n.id === flowSel);
  const selTxns = (flowSel && flow.members.get(flowSel)) || [];

  const byPlace = (xs: FlowTxn[], sign: 1 | -1) =>
    groupBy(xs, place)
      .map(([k, ys]) => ({ k, amount: sign * sum(ys), n: ys.length }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 10);

  // One month: spending per day.
  const daily = useMemo(() => {
    if (range !== '1') return [];
    const start = months[0];
    const end = today();
    const out: { date: string; spent: number }[] = [];
    for (let d = start; d <= end; d = addDays(d, 1)) {
      out.push({ date: d, spent: -sum(spending.filter((t) => t.date === d)) });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range, rows.length, account, category]);

  return (
    <Screen refreshing={loading} onRefresh={reload} wide>
      <T variant="title" style={{ marginTop: Spacing.sm }}>
        Reports
      </T>
      <Split max={2}>
        <Segmented
          options={[
            { value: 'cashflow', label: 'Cash flow' },
            { value: 'spending', label: 'Spending' },
            { value: 'income', label: 'Income' },
            { value: 'flow', label: 'Flow' },
          ]}
          value={view}
          onChange={setView}
        />
        <Segmented options={RANGES} value={range} onChange={setRange} />
      </Split>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.sm }}>
        <Chip label="All accounts" selected={!account} onPress={() => setAccount(null)} />
        {accounts.map((a) => (
          <Chip
            key={a.id}
            label={a.nickname || `${a.name}${a.last_four ? ` ••${a.last_four}` : ''}`}
            selected={account === a.id}
            onPress={() => setAccount(account === a.id ? null : a.id)}
          />
        ))}
      </ScrollView>
      {category !== undefined && (
        <Row style={{ gap: Spacing.sm }}>
          <Chip
            label={`✕ ${category ? (catById.get(category)?.name ?? 'Category') : 'Uncategorized'}`}
            selected
            onPress={() => setCategory(undefined)}
          />
        </Row>
      )}
      <ErrorText message={error} />

      <View style={{ gap: Spacing.sm }}>
        <Segmented
          options={[
            { value: 'last', label: 'Last month in review' },
            { value: 'this', label: 'This month so far' },
          ]}
          value={reviewWhich}
          onChange={setReviewWhich}
        />
        <MonthReviewCard
          review={review}
          categories={data.categories}
          title={reviewWhich === 'this' ? 'This month so far' : undefined}
        />
      </View>

      <Row style={{ gap: Spacing.md, alignItems: 'stretch' }}>
        {[
          { k: '💰 In', v: totalIn, color: c.positive },
          { k: '💸 Out', v: totalOut, color: undefined },
          { k: net >= 0 ? '📈 Net' : '📉 Net', v: net, color: net >= 0 ? c.positive : c.negative },
        ].map((x) => (
          <Card key={x.k} style={{ flex: 1, gap: 2, padding: Spacing.md }}>
            <T variant="small">{x.k}</T>
            <T
              variant="money"
              color={x.color}
              style={{ fontSize: 18, fontWeight: '700' }}
              numberOfLines={1}
              adjustsFontSizeToFit>
              {moneyWhole(x.v)}
            </T>
            {Number(range) > 1 && <T variant="small">{moneyWhole(x.v / Number(range))}/mo</T>}
          </Card>
        ))}
      </Row>

      {view === 'cashflow' && (
        <Split max={2}>
          <Card>
            <T variant="heading">Money in vs out</T>
            {range === '1' ? (
              <MoneyInOut income={totalIn} spent={totalOut} />
            ) : (
              <StackedColumns
                height={140}
                data={perMonth.flatMap((m) => [
                  {
                    key: m.month + 'i',
                    label: mLabel(m.month),
                    top: moneyWhole(m.income - m.spent),
                    parts: [{ key: 'in', value: m.income, color: c.saveColor }],
                    a11y: `${mLabel(m.month)}: ${money(m.income)} in`,
                  },
                  {
                    key: m.month + 'o',
                    label: '',
                    parts: [{ key: 'out', value: m.spent, color: c.spend }],
                    a11y: `${mLabel(m.month)}: ${money(m.spent)} out`,
                  },
                ])}
              />
            )}
            <Legend
              items={[
                { label: 'Money in', color: c.saveColor },
                { label: 'Spending', color: c.spend },
              ]}
            />
            <T variant="small">
              The number on top is what was left that month. Transfers between your accounts aren&apos;t counted.
              {totalSaved > 0 ? ` ${money(totalSaved)} moved to savings and investments.` : ''}
            </T>
          </Card>
          <Card>
            <T variant="heading">Net by month</T>
            <Columns
              height={100}
              data={perMonth.map((m) => ({
                key: m.month,
                label: mLabel(m.month),
                value: Math.abs(m.income - m.spent),
                color: m.income - m.spent >= 0 ? c.positive : c.negative,
                a11y: `${mLabel(m.month)}: ${money(m.income - m.spent)}`,
              }))}
              selected={selMonth}
              onSelect={(k) => setSelMonth(k === selMonth ? null : k)}
            />
            <Legend
              items={[
                { label: 'Left over', color: c.positive },
                { label: 'Overspent', color: c.negative },
              ]}
            />
            {selMonth && (
              <T variant="small">
                {mLabel(selMonth)}: {money(perMonth.find((m) => m.month === selMonth)!.income)} in −{' '}
                {money(perMonth.find((m) => m.month === selMonth)!.spent)} out
              </T>
            )}
          </Card>
        </Split>
      )}

      {view === 'spending' && (
        <Split>
          <Card>
            <T variant="heading">{range === '1' ? 'Spending each day' : 'Spending by month'}</T>
            {range === '1' ? (
              <Columns
                height={110}
                data={daily.map((d) => ({
                  key: d.date,
                  label: Number(d.date.slice(8)) % 5 === 1 ? String(Number(d.date.slice(8))) : '',
                  value: Math.max(0, d.spent),
                  color: c.spend,
                  a11y: `${shortDate(d.date)}: ${money(d.spent)}`,
                }))}
                target={daily.length ? daily.reduce((s, d) => s + d.spent, 0) / daily.length : undefined}
              />
            ) : (
              <Columns
                height={110}
                data={perMonth.map((m) => ({
                  key: m.month,
                  label: mLabel(m.month),
                  value: Math.max(0, m.spent),
                  color: c.spend,
                }))}
                target={totalOut / Number(range)}
              />
            )}
            <Legend items={[{ label: 'Average', color: c.text, dashed: true }]} />
          </Card>
          <>
            <SectionHeader title="By category" />
            <Card>
              {byCategory.length === 0 && <T variant="muted">No spending.</T>}
              {byCategory
                .sort((a, b) => b.amount - a.amount)
                .map(({ k, amount, n }) => {
                  const cat = k === 'none' ? undefined : catById.get(k);
                  return (
                    <MeterRow
                      key={k}
                      label={cat?.name ?? 'Uncategorized'}
                      icon={categoryEmoji(cat)}
                      color={cat?.color}
                      value={amount}
                      max={byCategory[0] ? Math.max(...byCategory.map((x) => x.amount)) : 1}
                      figure={money(amount)}
                      detail={`${n} transaction${n === 1 ? '' : 's'} · ${totalOut > 0 ? Math.round((amount / totalOut) * 100) : 0}%${Number(range) > 1 ? ` · ${money(amount / Number(range))}/mo` : ''}${trend(k, amount)}`}
                      onPress={() => setCategory(k === 'none' ? null : k)}
                    />
                  );
                })}
            </Card>
          </>
          <>
            <SectionHeader title="Top places" />
            <PlaceList items={byPlace(spending, -1)} />
          </>
        </Split>
      )}

      {view === 'flow' && (
        <Card>
          <Row style={{ justifyContent: 'space-between' }}>
            <View style={{ flexShrink: 1 }}>
              <T variant="small" style={{ fontWeight: '700', letterSpacing: 0.6 }}>
                MONEY FLOW
              </T>
              <T variant="heading">
                {RANGES.find((r) => r.value === range)?.label}
                {account ? ` · ${accounts.find((a) => a.id === account)?.name ?? ''}` : ''}
              </T>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <T variant="small">Savings rate</T>
              <T variant="money" color={net >= 0 ? c.positive : c.negative} style={{ fontSize: 18, fontWeight: '800' }}>
                {totalIn > 0 ? `${((net / totalIn) * 100).toFixed(1)}%` : '—'}
              </T>
            </View>
          </Row>
          {totalIn + totalOut > 0 ? (
            <SankeyChart
              selected={flowSel}
              hub="income"
              nodes={flow.nodes}
              links={flow.links}
              total={flow.total}
              onSelect={(id) => {
                setFlowSel(id);
                setFlowAll(false);
              }}
            />
          ) : (
            <T variant="muted">Nothing in or out for these filters.</T>
          )}
          <T variant="small">
            Left to right: where your money came from, then what was left over and what went to bills and everyday
            spending, then each category. Transfers between your accounts aren&apos;t counted.
          </T>
        </Card>
      )}

      {view === 'flow' && selNode && selTxns.length > 0 && (
        <Card>
          <Row style={{ justifyContent: 'space-between' }}>
            <T variant="heading" style={{ flexShrink: 1 }}>
              {selNode.label}
            </T>
            <T variant="money" style={{ fontWeight: '800' }}>
              {money(Math.abs(sum(selTxns)))}
            </T>
          </Row>
          {selNode.column <= 1 && (
            <>
              <T variant="small" style={{ fontWeight: '700' }}>
                WHERE IT CAME FROM
              </T>
              {byPlace(selTxns, 1).map((x) => (
                <Row key={x.k} style={{ justifyContent: 'space-between' }}>
                  <T numberOfLines={1} style={{ flexShrink: 1 }}>
                    {x.k}
                    <T variant="small"> · {x.n}×</T>
                  </T>
                  <T variant="money">{money(x.amount)}</T>
                </Row>
              ))}
            </>
          )}
          <T variant="small" style={{ fontWeight: '700' }}>
            TRANSACTIONS · TAP ONE TO CHANGE ITS CATEGORY OR HOW IT COUNTS
          </T>
          {[...selTxns]
            .sort((a, b) => b.date.localeCompare(a.date))
            .slice(0, flowAll ? undefined : 25)
            .map((t) => {
              const k = t.category_id ? catById.get(t.category_id) : undefined;
              return (
                <Pressable
                  key={t.id}
                  accessibilityRole="button"
                  accessibilityLabel={`Edit ${place(t)}`}
                  onPress={() => {
                    router.push({ pathname: '/transaction/[id]', params: { id: t.id } });
                  }}
                  style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1, paddingVertical: 4 })}>
                  <Row style={{ justifyContent: 'space-between', gap: Spacing.sm }}>
                    <Row style={{ gap: Spacing.sm, flexShrink: 1 }}>
                      <IconBubble emoji={categoryEmoji(k)} color={k?.color ?? '#94A3B8'} size={30} />
                      <View style={{ flexShrink: 1 }}>
                        <T numberOfLines={1}>{place(t)}</T>
                        <T variant="small" numberOfLines={1}>
                          {shortDate(t.date)} · {k?.name ?? 'Uncategorized'}
                        </T>
                      </View>
                    </Row>
                    <T variant="money" color={t.amount > 0 ? c.positive : c.text}>
                      {t.amount > 0 ? '+' : ''}
                      {money(Math.abs(t.amount))} ›
                    </T>
                  </Row>
                </Pressable>
              );
            })}
          {selTxns.length > 25 && !flowAll && (
            <Pressable onPress={() => setFlowAll(true)} accessibilityRole="button">
              <T color={c.primary} style={{ fontWeight: '700' }}>
                Show all {selTxns.length}
              </T>
            </Pressable>
          )}
        </Card>
      )}

      {view === 'income' && (
        <Split max={2}>
          <Card>
            <T variant="heading">Income by month</T>
            <Columns
              height={110}
              data={perMonth.map((m) => ({
                key: m.month,
                label: mLabel(m.month),
                value: Math.max(0, m.income),
                color: c.saveColor,
              }))}
              target={totalIn / Number(range)}
            />
            <Legend items={[{ label: 'Average', color: c.text, dashed: true }]} />
          </Card>
          <>
            <SectionHeader title="Where it came from" />
            <PlaceList items={byPlace(income, 1)} positive />
            <T variant="small">
              Deposit that isn&apos;t really income (a refund, money from family)? Open it in Transactions and choose
              &quot;Don&apos;t count it&quot;.
            </T>
          </>
        </Split>
      )}
    </Screen>
  );
}

function groupBy<T>(xs: T[], key: (x: T) => string): [string, T[]][] {
  const m = new Map<string, T[]>();
  for (const x of xs) m.set(key(x), [...(m.get(key(x)) ?? []), x]);
  return [...m.entries()];
}

function MoneyInOut({ income, spent }: { income: number; spent: number }) {
  const c = useTheme();
  const max = Math.max(income, spent, 1);
  return (
    <View style={{ gap: Spacing.sm }}>
      {[
        { k: 'Money in', v: income, color: c.saveColor },
        { k: 'Spending', v: spent, color: c.spend },
      ].map((x) => (
        <View key={x.k} style={{ gap: 4 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T>{x.k}</T>
            <T variant="money">{money(x.v)}</T>
          </Row>
          <View style={{ height: 14, borderRadius: 7, backgroundColor: c.track, overflow: 'hidden' }}>
            <View style={{ width: `${(x.v / max) * 100}%`, height: '100%', backgroundColor: x.color }} />
          </View>
        </View>
      ))}
    </View>
  );
}

function PlaceList({ items, positive }: { items: { k: string; amount: number; n: number }[]; positive?: boolean }) {
  const c = useTheme();
  if (!items.length) {
    return (
      <Card>
        <T variant="muted">Nothing here for these filters.</T>
      </Card>
    );
  }
  return (
    <Card style={{ gap: Spacing.sm }}>
      {items.map((x) => (
        <Pressable
          key={x.k}
          onPress={() => router.push({ pathname: '/transactions', params: { q: x.k } })}
          accessibilityRole="button"
          style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
          <Row style={{ justifyContent: 'space-between', gap: Spacing.sm }}>
            <Row style={{ gap: Spacing.sm, flexShrink: 1 }}>
              <IconBubble emoji={positive ? '💵' : '🏪'} color={positive ? c.saveColor : c.spend} size={30} />
              <View style={{ flexShrink: 1 }}>
                <T numberOfLines={1}>{x.k}</T>
                <T variant="small">
                  {x.n} time{x.n === 1 ? '' : 's'}
                </T>
              </View>
            </Row>
            <T variant="money" color={positive ? c.positive : undefined}>
              {money(x.amount)}
            </T>
          </Row>
        </Pressable>
      ))}
    </Card>
  );
}
