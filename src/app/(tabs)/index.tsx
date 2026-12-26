// Today: what's safe to spend right now, where this paycheck is going, and
// what's coming up. Everything is worked out per pay period (see
// lib/periods.ts): bills by due date, savings, and spending money per day.
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Columns, Legend, MoneyBar, StackedColumns } from '@/components/charts';
import { Badge, Button, Card, ErrorText, GradientCard, IconBubble, Row, Screen, SectionHeader, T } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useAuth } from '@/lib/auth';
import { money, moneyWhole, shortDate, weekday } from '@/lib/format';
import { balances, payPeriods, useHouseholdData } from '@/lib/household-data';
import { budgetHelpDue, cutSuggestions } from '@/lib/insights';
import type { PayPeriod, PeriodBill } from '@/lib/periods';
import { addDays, daysBetween, today } from '@/lib/schedule';
import { billEmoji, categoryEmoji } from '@/lib/visuals';

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

const dayLetter = (iso: string) => weekday(iso).slice(0, 1);

export default function Today() {
  const c = useTheme();
  const { household } = useAuth();
  const { data, loading, error, reload } = useHouseholdData();
  const periods = useMemo(() => payPeriods(data, household, 6), [data, household]);
  const cur = periods.find((p) => p.current) ?? null;
  const [day, setDay] = useState<string | null>(null);
  const { cash, cards } = balances(data.accounts);

  const cuts = cutSuggestions(data.flows, data.categories, new Date(), data.firstDate);
  const showCheckIn =
    new Date().getDate() <= 7 &&
    budgetHelpDue(
      cuts,
      new Map(data.categories.map((k) => [k.id, k.monthly_budget])),
      household?.budget_help_month ?? null,
      new Date(),
    );

  const noAccounts = !loading && data.accounts.length === 0;
  const noPaychecks = !loading && data.incomes.length === 0;

  return (
    <Screen refreshing={loading} onRefresh={reload}>
      <Row style={{ justifyContent: 'space-between', marginTop: Spacing.sm }}>
        <View style={{ gap: 2, flexShrink: 1 }}>
          <T variant="muted">{greeting()}</T>
          <T variant="title" numberOfLines={1}>
            {household?.name ?? 'Today'}
          </T>
        </View>
        <Pressable
          onPress={() => router.push('/accounts')}
          accessibilityRole="button"
          accessibilityLabel="Banks and accounts"
          hitSlop={8}
          style={({ pressed }) => [styles.pill, { backgroundColor: c.card, borderColor: c.border, opacity: pressed ? 0.6 : 1 }]}>
          <T style={{ fontWeight: '600' }}>🏦 Banks</T>
        </Pressable>
      </Row>
      <ErrorText message={error} />

      {noAccounts && (
        <Card>
          <T variant="heading">Connect your first bank</T>
          <T variant="muted">Link checking, savings and credit cards to start tracking.</T>
          <Button title="Connect a bank" onPress={() => router.push('/accounts')} />
        </Card>
      )}
      {!noAccounts && noPaychecks && (
        <Card>
          <T variant="heading">Add your paychecks</T>
          <T variant="muted">
            Paychecks are found from your deposits after your bank syncs, or you can add them yourself. Then you&apos;ll
            see what&apos;s safe to spend each day.
          </T>
          <Button title="Add paychecks" onPress={() => router.push({ pathname: '/plan', params: { section: 'income' } })} />
        </Card>
      )}

      {cur && <SafeToSpend period={cur} />}

      {showCheckIn && (
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push({ pathname: '/plan', params: { section: 'budget' } })}
          style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
          <Card style={{ backgroundColor: c.primarySoft, borderColor: c.primary }}>
            <T style={{ fontWeight: '700' }} color={c.primary}>
              🗓️ Your monthly budget check-in is ready ›
            </T>
          </Card>
        </Pressable>
      )}

      {cur && (
        <>
          <SectionHeader
            title={`This paycheck · ${weekday(cur.start).slice(0, 3)} ${shortDate(cur.start)}`}
            action="All paychecks"
            onAction={() => router.push('/paychecks')}
          />
          <WhereItGoes period={cur} />

          <SectionHeader title="Spending each day" />
          <DailySpending period={cur} selected={day} onSelect={(d) => setDay(d === day ? null : d)} data={data} />

          <SectionHeader title={`Bills this paycheck (${cur.bills.length})`} />
          <BillTimeline bills={cur.bills} data={data} />
        </>
      )}

      {periods.length > 1 && (
        <>
          <SectionHeader title="Coming paychecks" action="Details" onAction={() => router.push('/paychecks')} />
          <Card>
            <StackedColumns
              data={periods.map((p) => ({
                key: p.start,
                label: `${shortDate(p.start)}`,
                top: `${moneyWhole(p.perDay)}/d`,
                a11y: `${shortDate(p.start)}: ${money(p.income)} in, bills ${money(p.billsTotal)}, savings ${money(p.savings)}, ${money(p.toSpend)} to spend, ${money(p.perDay)} a day`,
                parts: [
                  { key: 'bills', value: p.billsTotal, color: c.billColor },
                  { key: 'save', value: p.savings, color: c.saveColor },
                  { key: 'aside', value: Math.max(0, -p.carry), color: c.textMuted },
                  { key: 'spend', value: Math.max(0, p.toSpend), color: c.spend },
                ],
              }))}
              onSelect={() => router.push('/paychecks')}
            />
            <Legend
              items={[
                { label: 'Bills', color: c.billColor },
                { label: 'Savings', color: c.saveColor },
                { label: 'Set aside for later bills', color: c.textMuted },
                { label: 'Spending money', color: c.spend },
              ]}
            />
          </Card>
        </>
      )}

      {!noAccounts && (
        <>
          <SectionHeader title="Balances" action="Accounts" onAction={() => router.push('/accounts')} />
          <Row style={{ gap: Spacing.md, alignItems: 'stretch' }}>
            <Card style={{ flex: 1, gap: 2, padding: Spacing.md }}>
              <T variant="small">💵 Checking & savings</T>
              <T variant="money" style={{ fontSize: 20, fontWeight: '700' }}>
                {moneyWhole(cash)}
              </T>
            </Card>
            <Card style={{ flex: 1, gap: 2, padding: Spacing.md }}>
              <T variant="small">💳 Owed on cards</T>
              <T variant="money" style={{ fontSize: 20, fontWeight: '700' }}>
                {moneyWhole(cards)}
              </T>
            </Card>
          </Row>
        </>
      )}
    </Screen>
  );
}

/** The hero: safe to spend today, and what's left until payday. */
export function SafeToSpend({ period: p }: { period: PayPeriod }) {
  const c = useTheme();
  const pr = p.progress!;
  const over = pr.left < 0;
  const payday = addDays(p.end, 1);
  const used = p.toSpend > 0 ? Math.min(1, Math.max(0, pr.spent / p.toSpend)) : 1;
  return (
    <GradientCard colors={c.gradMoney}>
      <T color={c.heroMuted} style={styles.heroLabel}>
        SAFE TO SPEND TODAY
      </T>
      <Row style={{ alignItems: 'flex-end', gap: Spacing.sm }}>
        <T color={c.heroText} style={styles.heroValue} numberOfLines={1} adjustsFontSizeToFit>
          {moneyWhole(Math.max(0, pr.perDayLeft))}
        </T>
        <T color={c.heroMuted} style={{ fontSize: 16, marginBottom: 8 }}>
          a day
        </T>
      </Row>
      <T color={c.heroText} style={{ fontSize: 15 }}>
        {over
          ? `Over by ${money(-pr.left)} this pay period`
          : `${money(pr.left)} left until payday ${weekday(payday).slice(0, 3)} ${shortDate(payday)} · ${pr.daysLeft} day${pr.daysLeft === 1 ? '' : 's'}`}
      </T>
      <View style={[styles.heroTrack, { backgroundColor: 'rgba(255,255,255,0.25)' }]}>
        <View style={{ width: `${used * 100}%`, height: '100%', backgroundColor: c.heroText, borderRadius: 4 }} />
      </View>
      <Row style={{ justifyContent: 'space-between' }}>
        <T color={c.heroMuted} style={{ fontSize: 13 }}>
          Spent {money(pr.spent)}
          {pr.spentToday > 0 ? ` (${money(pr.spentToday)} today)` : ''}
        </T>
        <T color={c.heroMuted} style={{ fontSize: 13 }}>
          of {money(p.toSpend)}
        </T>
      </Row>
    </GradientCard>
  );
}

/** Where this paycheck goes: bills, savings, set aside, spent, left. */
export function WhereItGoes({ period: p }: { period: PayPeriod }) {
  const c = useTheme();
  const pr = p.progress!;
  return (
    <Card>
      <Row style={{ justifyContent: 'space-between' }}>
        <View style={{ flexShrink: 1 }}>
          <T variant="heading">{money(p.income)} coming in</T>
          <T variant="small" numberOfLines={2}>
            {p.deposits.map((d) => d.name).join(' + ')} · through {weekday(p.end).slice(0, 3)} {shortDate(p.end)} ({p.days}{' '}
            days)
          </T>
        </View>
      </Row>
      <MoneyBar
        total={p.income + Math.max(0, p.carry)}
        segments={[
          { key: 'bills', label: 'Bills due', value: p.billsTotal, color: c.billColor },
          { key: 'save', label: 'Savings', value: p.savings, color: c.saveColor },
          ...(p.carry < 0
            ? [{ key: 'aside', label: 'Set aside for later bills', value: -p.carry, color: c.textMuted }]
            : []),
          { key: 'spent', label: 'Spent so far', value: pr.spent, color: c.spend },
          { key: 'left', label: 'Left to spend', value: Math.max(0, pr.left), color: c.track, note: `${money(pr.perDayLeft)}/day` },
        ]}
      />
      {p.carry > 0 && (
        <T variant="small">
          Includes {money(p.carry)} set aside from earlier paychecks for the bills due now.
        </T>
      )}
    </Card>
  );
}

/** Spending per day this pay period, against what you planned per day. */
export function DailySpending({
  period: p,
  selected,
  onSelect,
  data,
}: {
  period: PayPeriod;
  selected: string | null;
  onSelect: (d: string) => void;
  data: ReturnType<typeof useHouseholdData>['data'];
}) {
  const c = useTheme();
  const t = today();
  const daily = p.progress!.daily;
  const catById = new Map(data.categories.map((x) => [x.id, x]));
  const sel = selected ?? t;
  const items = data.recent
    .filter((a) => a.date === sel && !a.bill_id)
    .sort((a, b) => a.amount - b.amount);
  const selSpent = daily.find((d) => d.date === sel)?.spent ?? 0;
  return (
    <Card>
      <Columns
        data={daily.map((d) => ({
          key: d.date,
          label: d.date === t ? 'Today' : `${dayLetter(d.date)}${Number(d.date.slice(8))}`,
          value: d.spent,
          color: d.spent > p.perDay ? c.negative : c.spend,
          faded: d.date > t,
          a11y: `${weekday(d.date)} ${shortDate(d.date)}: ${money(d.spent)} spent`,
        }))}
        target={p.perDay}
        selected={sel}
        onSelect={onSelect}
      />
      <Legend
        items={[
          { label: 'Spent', color: c.spend },
          { label: 'Over the day’s amount', color: c.negative },
          { label: `Planned ${money(p.perDay)}/day`, color: c.text, dashed: true },
        ]}
      />
      <View style={{ gap: 6 }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <T style={{ fontWeight: '700' }}>
            {sel === t ? 'Today' : `${weekday(sel)}, ${shortDate(sel)}`}
          </T>
          <T variant="money">{money(selSpent)}</T>
        </Row>
        {items.length === 0 && <T variant="small">{sel > t ? 'Still to come.' : 'Nothing spent.'}</T>}
        {items.slice(0, 8).map((a) => {
          const cat = a.category_id ? catById.get(a.category_id) : undefined;
          return (
            <Pressable
              key={a.id}
              onPress={() => router.push({ pathname: '/transaction/[id]', params: { id: a.id } })}
              style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
              <Row style={{ justifyContent: 'space-between' }}>
                <Row style={{ gap: Spacing.sm, flexShrink: 1 }}>
                  <IconBubble emoji={categoryEmoji(cat)} color={cat?.color ?? c.textMuted} size={28} />
                  <T numberOfLines={1} style={{ flexShrink: 1 }}>
                    {a.merchant || a.description}
                  </T>
                </Row>
                <T variant="money" color={a.amount > 0 ? c.positive : undefined}>
                  {a.amount > 0 ? '+' : ''}
                  {money(a.amount)}
                </T>
              </Row>
            </Pressable>
          );
        })}
      </View>
    </Card>
  );
}

/** Bills due this pay period, by date, with paid / due status. */
export function BillTimeline({ bills, data }: { bills: PeriodBill[]; data: ReturnType<typeof useHouseholdData>['data'] }) {
  const c = useTheme();
  const t = today();
  if (!bills.length) {
    return (
      <Card>
        <T variant="muted">No bills due before your next payday. 🎉</T>
      </Card>
    );
  }
  return (
    <Card style={{ gap: Spacing.sm }}>
      {bills.map((b) => {
        const full = data.bills.find((x) => x.id === b.billId);
        const cat = full?.category_id ? data.categories.find((x) => x.id === full.category_id) : null;
        const inDays = daysBetween(t, b.date);
        const status = b.paid
          ? { text: '✓ Paid', tone: 'primary' as const }
          : inDays < 0
            ? { text: `Was due ${shortDate(b.date)}`, tone: 'warning' as const }
            : inDays === 0
              ? { text: 'Due today', tone: 'warning' as const }
              : { text: `In ${inDays} day${inDays === 1 ? '' : 's'}`, tone: 'neutral' as const };
        return (
          <Pressable
            key={b.key}
            onPress={() => router.push({ pathname: '/bill/[id]', params: { id: b.billId } })}
            accessibilityRole="button"
            accessibilityLabel={`${b.name}, ${money(b.amount)}, due ${weekday(b.date)} ${shortDate(b.date)}, ${status.text}`}
            style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
            <Row style={{ gap: Spacing.md }}>
              <View style={[styles.dateChip, { backgroundColor: b.paid ? c.primarySoft : c.track }]}>
                <T variant="small" style={{ fontSize: 10, fontWeight: '700' }}>
                  {weekday(b.date).slice(0, 3).toUpperCase()}
                </T>
                <T style={{ fontWeight: '800', fontSize: 17 }}>{Number(b.date.slice(8))}</T>
              </View>
              <IconBubble emoji={full ? billEmoji(full, cat) : '🧾'} color={c.billColor} size={32} />
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <T numberOfLines={1} style={{ fontWeight: '600', opacity: b.paid ? 0.6 : 1 }}>
                  {b.name}
                </T>
                <Badge text={status.text} tone={status.tone} />
              </View>
              <T variant="money" style={{ opacity: b.paid ? 0.6 : 1 }}>
                {money(b.amount)}
              </T>
            </Row>
          </Pressable>
        );
      })}
    </Card>
  );
}

const styles = StyleSheet.create({
  pill: { borderWidth: StyleSheet.hairlineWidth, borderRadius: Radius.pill, paddingHorizontal: 14, paddingVertical: 8 },
  heroLabel: { fontSize: 12, fontWeight: '700', letterSpacing: 0.8 },
  heroValue: { fontSize: 48, fontWeight: '800', fontVariant: ['tabular-nums'] },
  heroTrack: { height: 8, borderRadius: 4, overflow: 'hidden', marginTop: Spacing.sm },
  dateChip: { width: 44, borderRadius: Radius.md, paddingVertical: 4, alignItems: 'center' },
});
