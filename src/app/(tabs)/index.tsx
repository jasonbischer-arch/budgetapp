// Home: balances, what you can spend per day until payday, recent
// transactions, this month's spending vs budget, upcoming bills and goals.
import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet, View } from 'react-native';

import { MoneyBar } from '@/components/charts';
import {
  Badge,
  Button,
  Card,
  Divider,
  ErrorText,
  GradientCard,
  IconBubble,
  MeterRow,
  ProgressBar,
  Row,
  Screen,
  SectionHeader,
  Split,
  T,
} from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useAuth } from '@/lib/auth';
import { useThemeMode } from '@/lib/theme-mode';
import {
  Account,
  fetchGoals,
  fetchToReview,
  fetchTransactions,
  Goal,
  setAccountRole,
  Transaction,
  useQuery,
} from '@/lib/data';
import { MonthReviewCard } from '@/components/month-review';
import { ReviewQueue } from '@/components/review-queue';
import { money, moneyWhole, shortDate, weekday } from '@/lib/format';
import { spendingPower } from '@/lib/home';
import { expenseBills, HouseholdData, isRecurringBill, toBillSchedule, useHouseholdData } from '@/lib/household-data';
import { monthInReview, monthStart, spendingByCategory, totalsFor } from '@/lib/insights';
import { addDays, daysBetween, dueDates, monthlyAmount, today } from '@/lib/schedule';
import { billEmoji, categoryEmoji, tint } from '@/lib/visuals';

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

const isSavings = (a: Account) => ['savings', 'money market', 'cd'].includes(a.subtype ?? '');
/** What you can use now: available balance (pending charges taken out) when the bank gives it. */
const usable = (a: Account) => a.balance_available ?? a.balance_ledger ?? 0;
const label = (a: Account) => a.nickname || `${a.name}${a.last_four ? ` ••${a.last_four}` : ''}`;

export default function Home() {
  const { household } = useAuth();
  const { data, loading, error, reload } = useHouseholdData();
  const extra = useQuery(
    async () => {
      const [goals, recent, toReview] = await Promise.all([
        fetchGoals(),
        fetchTransactions({ limit: 8 }),
        fetchToReview().catch(() => []),
      ]);
      return { goals, recent, toReview };
    },
    { goals: [] as Goal[], recent: [] as Awaited<ReturnType<typeof fetchTransactions>>, toReview: [] as Transaction[] },
    '',
    'home',
  );
  // Banks sync every hour: while Home is open, pick up new balances and
  // transactions every 15 minutes, and whenever you come back to the app.
  const reloadAll = useRef(() => {});
  reloadAll.current = () => {
    reload();
    extra.reload();
  };
  useEffect(() => {
    const timer = setInterval(() => reloadAll.current(), 15 * 60_000);
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') reloadAll.current();
    });
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, []);
  return (
    <HomeView
      data={data}
      goals={extra.data.goals}
      recent={extra.data.recent}
      toReview={extra.data.toReview}
      householdName={household?.name ?? null}
      loading={loading || extra.loading}
      error={error ?? extra.error}
      reload={() => {
        reload();
        extra.reload();
      }}
    />
  );
}

export function HomeView({
  data,
  goals,
  recent,
  toReview = [],
  householdName,
  loading,
  error,
  reload,
}: {
  data: HouseholdData;
  goals: Goal[];
  recent: Awaited<ReturnType<typeof fetchTransactions>>;
  /** New transactions waiting for a quick look. */
  toReview?: Transaction[];
  householdName: string | null;
  loading: boolean;
  error: string | null;
  reload: () => void;
}) {
  const c = useTheme();
  const theme = useThemeMode();
  const t = today();

  const visible = data.accounts.filter((a) => !a.hidden);
  const checking = visible.filter((a) => a.type === 'depository' && !isSavings(a));
  const savings = visible.filter((a) => a.type === 'depository' && isSavings(a));
  const cards = visible.filter((a) => a.type === 'credit');
  const checkingTotal = checking.reduce((s, a) => s + usable(a), 0);
  const savingsTotal = savings.reduce((s, a) => s + (a.balance_ledger ?? a.balance_available ?? 0), 0);
  const cardsOwed = cards.reduce((s, a) => s + Math.max(0, a.balance_ledger ?? 0), 0);
  const leftOver = checkingTotal + savingsTotal - cardsOwed;

  // Bills (not card payments: card purchases already count as spending).
  const billSchedules = useMemo(() => {
    const ids = new Set(expenseBills(data.bills, data.accounts, data.liabilities).map((b) => b.id));
    return data.bills
      .filter((b) => ids.has(b.id) && isRecurringBill(b))
      .map((b) => toBillSchedule(b, data.liabilities));
  }, [data.bills, data.accounts, data.liabilities]);
  // A bill is paid for this cycle if a payment for it came in the 10 days before it's due.
  const paidFor = (billId: string, due: string) =>
    data.recent.some((r) => r.bill_id === billId && r.amount < 0 && r.date >= addDays(due, -10) && r.date <= t);

  const power = useMemo(() => {
    const until = addDays(t, 70);
    const paid = new Set(
      billSchedules
        .filter((b) => {
          const due = dueDates(b, t, until)[0]?.date;
          return due && paidFor(b.id, due);
        })
        .map((b) => b.id),
    );
    return spendingPower({
      checking: checking.map((a) => ({ id: a.id, name: label(a), balance: usable(a), role: a.role })),
      incomes: data.incomes,
      bills: billSchedules,
      paidBillIds: paid,
      today: t,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, billSchedules]);

  // This month: spent vs budget.
  const month = new Set([monthStart(new Date())]);
  const totals = totalsFor(data.flows, month);
  const byCat = spendingByCategory(data.flows, month);
  const catById = new Map(data.categories.map((x) => [x.id, x]));
  const fixedMonthly = billSchedules.reduce((s, b) => s + monthlyAmount(b.frequency, b.amount ?? 0), 0);
  const budgets = data.categories
    .filter((k) => k.kind === 'expense' && k.monthly_budget != null)
    .reduce((s, k) => s + (k.monthly_budget ?? 0), 0);
  const plannedMonth = fixedMonthly + budgets;

  // Upcoming bills (next 30 days).
  const upcoming = billSchedules
    .flatMap((b) => dueDates(b, t, addDays(t, 30)))
    .filter((b) => b.amount > 0)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 6);

  const noAccounts = !loading && data.accounts.length === 0;

  return (
    <Screen refreshing={loading} onRefresh={reload} wide>
      <Row style={{ justifyContent: 'space-between', marginTop: Spacing.sm }}>
        <View style={{ gap: 2, flexShrink: 1 }}>
          <T variant="muted">{greeting()}</T>
          <T variant="title" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
            {householdName ?? 'Home'}
          </T>
        </View>
        <Row style={{ gap: Spacing.sm }}>
          <Pressable
            onPress={() => theme.setMode(theme.scheme === 'dark' ? 'light' : 'dark')}
            accessibilityRole="button"
            accessibilityLabel={theme.scheme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            hitSlop={8}
            style={({ pressed }) => [
              styles.round,
              { backgroundColor: c.card, borderColor: c.border, opacity: pressed ? 0.6 : 1 },
            ]}>
            <T style={{ fontSize: 17 }}>{theme.scheme === 'dark' ? '☀️' : '🌙'}</T>
          </Pressable>
          <Pressable
            onPress={() => router.push('/accounts')}
            accessibilityRole="button"
            accessibilityLabel="Banks and settings"
            hitSlop={8}
            style={({ pressed }) => [
              styles.pill,
              { backgroundColor: c.card, borderColor: c.border, opacity: pressed ? 0.6 : 1 },
            ]}>
            <T style={{ fontWeight: '700' }}>🏦 Banks</T>
          </Pressable>
        </Row>
      </Row>
      <ErrorText message={error} />

      {noAccounts ? (
        <Card>
          <T variant="heading">Connect your first bank</T>
          <T variant="muted">Link checking, savings and credit cards to start tracking.</T>
          <Button title="Connect a bank" onPress={() => router.push('/accounts')} />
        </Card>
      ) : (
        <Split>
          <>
            {/* Balances */}
            <GradientCard colors={c.gradMoney}>
              <T color={c.heroMuted} style={styles.heroLabel}>
                LEFT OVER AFTER CARDS
              </T>
              <T color={c.heroText} style={styles.heroValue} numberOfLines={1} adjustsFontSizeToFit>
                {moneyWhole(leftOver)}
              </T>
              <View style={[styles.heroDivider, { backgroundColor: c.heroMuted }]} />
              <Row style={{ justifyContent: 'space-between' }}>
                {[
                  { k: 'Checking', v: checkingTotal },
                  { k: 'Savings', v: savingsTotal },
                  { k: 'Cards owed', v: -cardsOwed },
                ].map((x) => (
                  <View key={x.k}>
                    <T color={c.heroMuted} style={{ fontSize: 12 }}>
                      {x.k}
                    </T>
                    <T color={c.heroText} style={styles.heroSub}>
                      {x.v < 0 ? '−' : ''}
                      {moneyWhole(Math.abs(x.v))}
                    </T>
                  </View>
                ))}
              </Row>
            </GradientCard>

            <CheckingRoles checking={checking} all={data.accounts} onChange={reload} />

            {/* Spend per day */}
            <Card style={{ borderColor: c.primary, borderWidth: 1.5 }}>
              <T variant="small" style={{ fontWeight: '700', letterSpacing: 0.6 }}>
                YOU CAN SPEND
              </T>
              <Row style={{ alignItems: 'flex-end', gap: Spacing.sm }}>
                <T variant="money" color={c.primary} style={{ fontSize: 40, fontWeight: '800' }}>
                  {moneyWhole(power.perDay)}
                </T>
                <T variant="muted" style={{ marginBottom: 8 }}>
                  a day for {power.days} day{power.days === 1 ? '' : 's'}
                </T>
              </Row>
              <T>
                {power.nextPayday
                  ? `Next paycheck ${weekday(power.nextPayday)}, ${shortDate(power.nextPayday)} (${power.payers.join(' + ')}) · in ${daysBetween(t, power.nextPayday)} day${daysBetween(t, power.nextPayday) === 1 ? '' : 's'}`
                  : 'Add your paychecks to count the days to payday.'}
              </T>
              <MoneyBar
                segments={[
                  ...(power.billsFromSpending
                    ? [{ key: 'bills', label: 'Bills due before payday', value: power.billsTotal, color: c.billColor }]
                    : []),
                  {
                    key: 'spend',
                    label: 'To spend',
                    value: Math.max(0, power.toSpend),
                    color: c.primary,
                    note: `${money(power.perDay)}/day`,
                  },
                ]}
                total={
                  power.billsFromSpending
                    ? Math.max(power.available, power.billsTotal)
                    : Math.max(power.available, 0.01)
                }
              />
              <T variant="small">
                From {power.spendingAccount ? power.spendingAccount.name : 'all your checking'} (
                {money(power.available)}
                {power.billsFromSpending && power.billsTotal > 0
                  ? `, minus ${money(power.billsTotal)} in bills due first`
                  : ''}
                ) ÷ {power.days} days.
                {power.toSpend < 0 ? ` That's ${money(-power.toSpend)} short before payday.` : ''}
              </T>
              {power.billsAccount && (
                <View
                  style={[
                    styles.note,
                    { backgroundColor: power.billsShort > 0 ? c.warningSoft : tint(c.positive, 0.12) },
                  ]}>
                  <T
                    variant="small"
                    color={power.billsShort > 0 ? c.warning : c.positive}
                    style={{ fontWeight: '700' }}>
                    {power.billsShort > 0
                      ? `⚠️ ${power.billsAccount.name} is ${money(power.billsShort)} short for the ${money(power.billsTotal)} in bills due before payday`
                      : `✓ ${power.billsAccount.name} covers the ${money(power.billsTotal)} in bills due before payday`}
                  </T>
                </View>
              )}
              <Pressable onPress={() => router.push('/income')} accessibilityRole="button" hitSlop={6}>
                <T variant="small" color={c.primary} style={{ fontWeight: '600' }}>
                  Paychecks & commission ›
                </T>
              </Pressable>
            </Card>
          </>
          <>
            <ReviewQueue items={toReview} categories={data.categories} onChanged={reload} />
            {/* The first week of a month: how last month went. */}
            {new Date().getDate() <= 7 && data.flows.some((f) => f.month === monthStart(new Date(), -1)) && (
              <MonthReviewCard
                review={monthInReview(data.flows, data.categories, monthStart(new Date(), -1))}
                categories={data.categories}
              />
            )}
            {/* Recent transactions */}
            <SectionHeader title="Recent transactions" action="All" onAction={() => router.push('/transactions')} />
            <Card style={{ paddingVertical: 4 }}>
              {recent.length === 0 && (
                <T variant="muted" style={{ paddingVertical: 12 }}>
                  {loading ? 'Loading…' : 'No transactions yet.'}
                </T>
              )}
              {recent.map((tx, i) => {
                const cat = tx.category_id ? catById.get(tx.category_id) : undefined;
                return (
                  <View key={tx.id}>
                    {i > 0 && <Divider />}
                    <Pressable
                      onPress={() => router.push({ pathname: '/transaction/[id]', params: { id: tx.id } })}
                      style={({ pressed }) => [{ paddingVertical: 10 }, pressed && { opacity: 0.6 }]}>
                      <Row style={{ justifyContent: 'space-between' }}>
                        <Row style={{ gap: Spacing.sm, flexShrink: 1 }}>
                          <IconBubble emoji={categoryEmoji(cat)} color={cat?.color ?? c.textMuted} size={32} />
                          <View style={{ flexShrink: 1 }}>
                            <T numberOfLines={1} style={tx.excluded ? { opacity: 0.5 } : undefined}>
                              {tx.merchant || tx.description}
                            </T>
                            <T variant="small" numberOfLines={1}>
                              {cat?.name ?? 'Uncategorized'} · {shortDate(tx.date)}
                              {tx.excluded ? ' · not counted' : ''}
                            </T>
                          </View>
                        </Row>
                        <T variant="money" color={tx.amount > 0 ? c.positive : undefined}>
                          {tx.amount > 0 ? '+' : ''}
                          {money(tx.amount)}
                        </T>
                      </Row>
                    </Pressable>
                  </View>
                );
              })}
            </Card>

            {/* This month */}
            <SectionHeader title="Spending this month" action="Reports" onAction={() => router.push('/reports')} />
            <Card>
              <Row style={{ justifyContent: 'space-between' }}>
                <T variant="heading">{money(totals.spent)} spent</T>
                <T variant="small">{money(totals.income)} came in</T>
              </Row>
              {plannedMonth > 0 && (
                <>
                  <ProgressBar
                    value={totals.spent / plannedMonth}
                    color={totals.spent > plannedMonth ? c.negative : c.spend}
                  />
                  <T variant="small">
                    {totals.spent <= plannedMonth
                      ? `${money(plannedMonth - totals.spent)} left of your ${money(plannedMonth)} monthly budget (bills + categories)`
                      : `${money(totals.spent - plannedMonth)} over your ${money(plannedMonth)} monthly budget`}
                  </T>
                </>
              )}
              {byCat.slice(0, 4).map(({ categoryId, amount }) => {
                const cat = categoryId ? catById.get(categoryId) : undefined;
                return (
                  <MeterRow
                    key={categoryId ?? 'none'}
                    label={cat?.name ?? 'Uncategorized'}
                    icon={categoryEmoji(cat)}
                    color={cat?.color}
                    value={amount}
                    max={byCat[0].amount}
                    limit={cat?.monthly_budget ?? null}
                    figure={money(amount)}
                    onPress={() =>
                      router.push({ pathname: '/category/[id]', params: { id: categoryId ?? 'none', months: '1' } })
                    }
                  />
                );
              })}
              <Button title="Budget" kind="secondary" onPress={() => router.push('/budget')} />
            </Card>
          </>
          <>
            {/* Recurring bills */}
            <SectionHeader title="Upcoming bills" action="Bills & debt" onAction={() => router.push('/bills')} />
            <Card style={{ gap: Spacing.sm }}>
              {upcoming.length === 0 && (
                <T variant="muted">
                  No bills found yet. They&apos;re picked up from your bank activity, or add your own.
                </T>
              )}
              {upcoming.map((b) => (
                <UpcomingBill key={b.id} bill={b} data={data} paid={paidFor(b.refId, b.date)} />
              ))}
              <Button title="Manage bills & debt" kind="secondary" onPress={() => router.push('/bills')} />
            </Card>
          </>
          <>
            {/* Goals */}
            <SectionHeader
              title="Goals"
              action="+ New goal"
              onAction={() => router.push({ pathname: '/goal/[id]', params: { id: 'new' } })}
            />
            <Goals goals={goals} />
          </>
        </Split>
      )}
    </Screen>
  );
}

/** Which checking account is for spending and which pays the bills. */
function CheckingRoles({ checking, all, onChange }: { checking: Account[]; all: Account[]; onChange: () => void }) {
  const c = useTheme();
  const [busy, setBusy] = useState<string | null>(null);
  if (!checking.length) return null;
  const next = (r: Account['role']) => (r === null ? 'spending' : r === 'spending' ? 'bills' : null);
  return (
    <Card style={{ gap: Spacing.sm }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <T variant="heading">Checking accounts</T>
        <T variant="small">Tap to set: spending / bills</T>
      </Row>
      {checking.map((a) => (
        <Pressable
          key={a.id}
          disabled={busy === a.id}
          onPress={async () => {
            setBusy(a.id);
            try {
              await setAccountRole(a, next(a.role), all);
              onChange();
            } finally {
              setBusy(null);
            }
          }}
          accessibilityRole="button"
          accessibilityLabel={`${label(a)}, ${a.role ?? 'no role'}. Tap to change`}
          style={({ pressed }) => ({ opacity: pressed || busy === a.id ? 0.6 : 1 })}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Row style={{ gap: Spacing.sm, flexShrink: 1 }}>
              <IconBubble
                emoji={a.role === 'spending' ? '🛒' : a.role === 'bills' ? '🧾' : '🏦'}
                color={a.role === 'spending' ? c.spend : c.billColor}
                size={32}
              />
              <View style={{ flexShrink: 1 }}>
                <T numberOfLines={1}>{label(a)}</T>
                <Badge
                  text={
                    a.role === 'spending' ? 'FOR SPENDING' : a.role === 'bills' ? 'FOR BILLS & CARDS' : 'SET ROLE ›'
                  }
                  tone={a.role ? 'primary' : 'neutral'}
                />
              </View>
            </Row>
            <View style={{ alignItems: 'flex-end' }}>
              <T variant="money">{money(usable(a))}</T>
              {a.balance_available != null &&
                a.balance_ledger != null &&
                Math.abs(a.balance_available - a.balance_ledger) > 0.5 && (
                  <T variant="small">{money(a.balance_ledger)} posted</T>
                )}
            </View>
          </Row>
        </Pressable>
      ))}
    </Card>
  );
}

function UpcomingBill({
  bill,
  data,
  paid,
}: {
  bill: { refId: string; name: string; date: string; amount: number };
  data: HouseholdData;
  paid: boolean;
}) {
  const c = useTheme();
  const full = data.bills.find((x) => x.id === bill.refId);
  const cat = full?.category_id ? data.categories.find((x) => x.id === full.category_id) : null;
  const inDays = daysBetween(today(), bill.date);
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/bill/[id]', params: { id: bill.refId } })}
      accessibilityRole="button"
      style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
      <Row style={{ gap: Spacing.md }}>
        <View style={[styles.dateChip, { backgroundColor: paid ? c.primarySoft : c.track }]}>
          <T variant="small" style={{ fontSize: 10, fontWeight: '700' }}>
            {weekday(bill.date).slice(0, 3).toUpperCase()}
          </T>
          <T style={{ fontWeight: '800', fontSize: 17 }}>{Number(bill.date.slice(8))}</T>
        </View>
        <IconBubble emoji={full ? billEmoji(full, cat) : '🧾'} color={c.billColor} size={32} />
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <T numberOfLines={1} style={{ fontWeight: '600', opacity: paid ? 0.6 : 1 }}>
            {bill.name}
          </T>
          <Badge
            text={paid ? '✓ Paid' : inDays === 0 ? 'Due today' : `In ${inDays} day${inDays === 1 ? '' : 's'}`}
            tone={paid ? 'primary' : inDays <= 2 ? 'warning' : 'neutral'}
          />
        </View>
        <T variant="money" style={{ opacity: paid ? 0.6 : 1 }}>
          {money(bill.amount)}
        </T>
      </Row>
    </Pressable>
  );
}

function Goals({ goals }: { goals: Goal[] }) {
  const c = useTheme();
  if (!goals.length) {
    return (
      <Card>
        <T variant="heading">Save for something</T>
        <T variant="muted">
          Make a goal (a trip, an emergency fund, a car), then mark transfers to savings as going toward it.
        </T>
        <Button title="+ New goal" onPress={() => router.push({ pathname: '/goal/[id]', params: { id: 'new' } })} />
      </Card>
    );
  }
  return (
    <Card style={{ gap: Spacing.md }}>
      {goals.map((g) => {
        const pct = Math.min(1, g.saved / g.target);
        return (
          <Pressable
            key={g.id}
            onPress={() => router.push({ pathname: '/goal/[id]', params: { id: g.id } })}
            accessibilityRole="button"
            accessibilityLabel={`${g.name}: ${money(g.saved)} of ${money(g.target)}`}
            style={({ pressed }) => [{ gap: 6 }, pressed && { opacity: 0.6 }]}>
            <Row style={{ justifyContent: 'space-between' }}>
              <T style={{ fontWeight: '600', flexShrink: 1 }} numberOfLines={1}>
                {g.emoji ?? '🎯'} {g.name}
              </T>
              <T variant="money">
                {moneyWhole(g.saved)} <T variant="small">of {moneyWhole(g.target)}</T>
              </T>
            </Row>
            <ProgressBar value={pct} color={c.saveColor} />
            <T variant="small">
              {Math.round(pct * 100)}%
              {g.target_date
                ? ` · by ${new Date(g.target_date + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', year: 'numeric' })}`
                : ''}
              {g.saved < g.target ? ` · ${money(g.target - g.saved)} to go` : ' · reached 🎉'}
            </T>
          </Pressable>
        );
      })}
    </Card>
  );
}

const styles = StyleSheet.create({
  pill: { borderWidth: StyleSheet.hairlineWidth, borderRadius: Radius.pill, paddingHorizontal: 14, paddingVertical: 8 },
  round: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.pill,
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroLabel: { fontSize: 12, fontWeight: '700', letterSpacing: 0.8 },
  heroValue: { fontSize: 44, fontWeight: '800', fontVariant: ['tabular-nums'] },
  heroDivider: { height: StyleSheet.hairlineWidth, opacity: 0.4, marginVertical: Spacing.sm },
  heroSub: { fontSize: 17, fontWeight: '700', fontVariant: ['tabular-nums'] },
  dateChip: { width: 44, borderRadius: Radius.md, paddingVertical: 4, alignItems: 'center' },
  note: { borderRadius: Radius.md, padding: Spacing.sm },
});
