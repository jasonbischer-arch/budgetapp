// Transactions: every transaction for a month, where the money went (by
// category), filters by account and search. Tap one to recategorize it,
// leave it out, or mark it toward a goal.
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { Columns, Legend } from '@/components/charts';
import { MonthPicker, useMonth } from '@/components/month-picker';
import {
  Card,
  Chip,
  Divider,
  ErrorText,
  IconBubble,
  Input,
  MeterRow,
  Row,
  Screen,
  SectionHeader,
  Split,
  T,
} from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { fetchAccounts, fetchCategories, fetchTransactions, monthRange, useQuery } from '@/lib/data';
import { money, moneyWhole, shortDate, weekday } from '@/lib/format';
import { useHouseholdData } from '@/lib/household-data';
import { spendingByCategory, totalsFor } from '@/lib/insights';
import { addDays, today } from '@/lib/schedule';
import { categoryEmoji } from '@/lib/visuals';

export default function Transactions() {
  const c = useTheme();
  const month = useMonth();
  const range = monthRange(month.year, month.index);
  const monthKey = range.from.slice(0, 8) + '01';
  const params = useLocalSearchParams<{ q?: string; review?: string }>();
  const [search, setSearch] = useState(params.q ?? '');
  const [account, setAccount] = useState<string | null>(null);
  const [onlyCat, setOnlyCat] = useState<string | null | undefined>(undefined);
  const [onlyReview, setOnlyReview] = useState(params.review === '1');
  useEffect(() => {
    if (params.review === '1') setOnlyReview(true);
  }, [params.review]);
  useEffect(() => {
    if (params.q) setSearch(params.q);
  }, [params.q]);
  const [day, setDay] = useState<string | null>(null);
  const house = useHouseholdData();

  const { data, loading, error, reload } = useQuery(
    async () => {
      const [txns, categories, accounts] = await Promise.all([
        fetchTransactions(range),
        fetchCategories(),
        fetchAccounts(),
      ]);
      return { txns, categories, accounts };
    },
    { txns: [], categories: [], accounts: [] },
    range.from,
    `transactions:${range.from}`,
  );

  const catById = useMemo(() => new Map(data.categories.map((x) => [x.id, x])), [data.categories]);
  const acctById = useMemo(() => new Map(data.accounts.map((x) => [x.id, x])), [data.accounts]);
  const hiddenAccounts = useMemo(
    () => new Set(data.accounts.filter((a) => a.hidden).map((a) => a.id)),
    [data.accounts],
  );

  // Month totals and categories come from the same numbers as your budget.
  const months = new Set([monthKey]);
  const totals = totalsFor(house.data.flows, months);
  const byCategory = spendingByCategory(house.data.flows, months);
  const maxCat = byCategory[0]?.amount ?? 0;

  // Money out per day (not transfers, savings or excluded).
  const visible = data.txns.filter((t) => !hiddenAccounts.has(t.account_id) && (!account || t.account_id === account));
  const isSpend = (t: (typeof visible)[number]) => {
    const kind = t.category_id ? catById.get(t.category_id)?.kind : undefined;
    return !t.excluded && kind !== 'transfer' && kind !== 'savings' && kind !== 'income';
  };
  const daily = useMemo(() => {
    const out: { date: string; spent: number }[] = [];
    const last = month.isCurrent ? today() : range.to ? addDays(range.to, -1) : today();
    for (let d = range.from; d <= last; d = addDays(d, 1)) {
      const spent = -visible.filter((t) => t.date === d && isSpend(t)).reduce((s, t) => s + t.amount, 0);
      out.push({ date: d, spent: Math.max(0, Math.round(spent * 100) / 100) });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.txns, range.from, month.isCurrent]);
  const avgDay = daily.length ? daily.reduce((s, d) => s + d.spent, 0) / daily.length : 0;

  const q = search.trim().toLowerCase();
  const rows = visible.filter(
    (t) =>
      (!day || t.date === day) &&
      (onlyCat === undefined || t.category_id === onlyCat) &&
      (!onlyReview || !t.reviewed) &&
      (!q ||
        t.description.toLowerCase().includes(q) ||
        (t.merchant ?? '').toLowerCase().includes(q) ||
        (catById.get(t.category_id ?? '')?.name ?? '').toLowerCase().includes(q)),
  );
  const byDay = new Map<string, typeof rows>();
  for (const t of rows) byDay.set(t.date, [...(byDay.get(t.date) ?? []), t]);

  return (
    <Screen
      wide
      refreshing={loading}
      onRefresh={() => {
        reload();
        house.reload();
      }}>
      <Row style={{ justifyContent: 'space-between', marginTop: Spacing.sm }}>
        <T variant="title">Transactions</T>
        <Pressable accessibilityRole="button" onPress={() => router.push('/categories')} hitSlop={8}>
          <T color={c.primary} style={{ fontWeight: '600' }}>
            🏷️ Categories
          </T>
        </Pressable>
      </Row>
      <MonthPicker month={month} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.sm }}>
        <Chip
          label={`🔵 To review (${visible.filter((t) => !t.reviewed).length})`}
          selected={onlyReview}
          onPress={() => setOnlyReview(!onlyReview)}
        />
        <Chip label="All accounts" selected={!account} onPress={() => setAccount(null)} />
        {data.accounts
          .filter((a) => !a.hidden && (a.type === 'depository' || a.type === 'credit'))
          .map((a) => (
            <Chip
              key={a.id}
              label={a.nickname || `${a.name}${a.last_four ? ` ••${a.last_four}` : ''}`}
              selected={account === a.id}
              onPress={() => setAccount(account === a.id ? null : a.id)}
            />
          ))}
      </ScrollView>
      <ErrorText message={error ?? house.error} />

      <Split max={2}>
        <>
          {/* The month in three numbers */}
          <Row style={{ gap: Spacing.md, alignItems: 'stretch' }}>
            {[
              { label: '💸 Spent', value: totals.spent, color: undefined },
              { label: '💰 Came in', value: totals.income, color: c.positive },
              {
                label: totals.net >= 0 ? '📈 Left over' : '📉 Short',
                value: totals.net,
                color: totals.net >= 0 ? c.positive : c.negative,
              },
            ].map((k) => (
              <Card key={k.label} style={{ flex: 1, gap: 2, padding: Spacing.md }}>
                <T variant="small">{k.label}</T>
                <T
                  variant="money"
                  color={k.color}
                  style={{ fontSize: 18, fontWeight: '700' }}
                  numberOfLines={1}
                  adjustsFontSizeToFit>
                  {moneyWhole(k.value)}
                </T>
              </Card>
            ))}
          </Row>

          <SectionHeader title="Day by day" />
          <Card>
            <Columns
              height={110}
              data={daily.map((d) => ({
                key: d.date,
                label: Number(d.date.slice(8)) % 5 === 1 || daily.length < 12 ? String(Number(d.date.slice(8))) : '',
                value: d.spent,
                color: c.spend,
                a11y: `${weekday(d.date)} ${shortDate(d.date)}: ${money(d.spent)}`,
              }))}
              target={avgDay}
              selected={day}
              onSelect={(k) => setDay(k === day ? null : k)}
            />
            <Legend
              items={[
                { label: 'Spent that day', color: c.spend },
                { label: `Average ${money(avgDay)}/day`, color: c.text, dashed: true },
              ]}
            />
            <T variant="small">
              {day
                ? `Showing ${weekday(day)}, ${shortDate(day)}: ${money(daily.find((d) => d.date === day)?.spent ?? 0)}. Tap it again to see the whole month.`
                : 'Tap a day to see just its transactions.'}
            </T>
          </Card>

          <SectionHeader title="Where it went" action="Edit categories" onAction={() => router.push('/categories')} />
          <Card>
            {byCategory.length === 0 && <T variant="muted">No spending this month.</T>}
            {byCategory.map(({ categoryId, amount }) => {
              const cat = categoryId ? catById.get(categoryId) : undefined;
              const budget = cat?.monthly_budget ?? null;
              return (
                <MeterRow
                  key={categoryId ?? 'none'}
                  label={cat?.name ?? 'Uncategorized'}
                  icon={categoryEmoji(cat)}
                  color={cat?.color}
                  value={amount}
                  max={maxCat}
                  limit={budget}
                  figure={money(amount)}
                  detail={
                    budget
                      ? `${money(budget)} budget · ${amount > budget ? `${money(amount - budget)} over` : `${money(budget - amount)} left`}`
                      : undefined
                  }
                  onPress={() => setOnlyCat(onlyCat === (categoryId ?? null) ? undefined : (categoryId ?? null))}
                />
              );
            })}
            {byCategory.some(({ categoryId }) => categoryId && catById.get(categoryId)?.monthly_budget) && (
              <Legend items={[{ label: 'Budget', color: c.text, dashed: true }]} />
            )}
          </Card>
        </>
        <>
          <SectionHeader
            title={`${onlyCat !== undefined ? `${onlyCat ? (catById.get(onlyCat)?.name ?? 'Category') : 'Uncategorized'} · ` : ''}${day ? shortDate(day) : 'All transactions'}`}
            action={onlyCat !== undefined || day ? 'Show all' : undefined}
            onAction={() => {
              setOnlyCat(undefined);
              setDay(null);
            }}
          />
          <Input placeholder="Search" value={search} onChangeText={setSearch} autoCorrect={false} />
          {rows.length === 0 && (
            <Card>
              <T variant="muted">{loading ? 'Loading…' : 'No transactions.'}</T>
            </Card>
          )}
          {[...byDay.entries()].map(([date, txns]) => {
            const dayOut = -txns.filter(isSpend).reduce((s, t) => s + Math.min(0, t.amount), 0);
            return (
              <View key={date} style={{ gap: Spacing.xs }}>
                <Row style={{ justifyContent: 'space-between', paddingHorizontal: 4 }}>
                  <T variant="small" style={{ fontWeight: '700' }}>
                    {weekday(date)}, {shortDate(date)}
                  </T>
                  {dayOut > 0 && <T variant="small">{money(dayOut)} spent</T>}
                </Row>
                <Card style={{ paddingVertical: 4 }}>
                  {txns.map((t, i) => {
                    const cat = t.category_id ? catById.get(t.category_id) : undefined;
                    const acct = acctById.get(t.account_id);
                    return (
                      <View key={t.id}>
                        {i > 0 && <Divider />}
                        <Pressable
                          onPress={() => router.push({ pathname: '/transaction/[id]', params: { id: t.id } })}
                          style={({ pressed }) => [{ paddingVertical: 10 }, pressed && { opacity: 0.6 }]}>
                          <Row style={{ justifyContent: 'space-between' }}>
                            <Row style={{ gap: Spacing.sm, flexShrink: 1 }}>
                              <IconBubble emoji={categoryEmoji(cat)} color={cat?.color ?? c.textMuted} />
                              <View style={{ flexShrink: 1, gap: 2 }}>
                                <T numberOfLines={1} style={t.excluded ? { opacity: 0.5 } : undefined}>
                                  {!t.reviewed && <T color={c.accent}>● </T>}
                                  {t.merchant || t.description}
                                </T>
                                <T variant="small" numberOfLines={1}>
                                  {cat?.name ?? 'Uncategorized'}
                                  {acct ? ` · ${acct.name}` : ''}
                                  {t.status === 'pending' ? ' · Pending' : ''}
                                  {t.excluded ? ' · Excluded' : ''}
                                </T>
                              </View>
                            </Row>
                            <T variant="money" color={t.amount > 0 ? c.positive : undefined}>
                              {t.amount > 0 ? '+' : ''}
                              {money(t.amount)}
                            </T>
                          </Row>
                        </Pressable>
                      </View>
                    );
                  })}
                </Card>
              </View>
            );
          })}
        </>
      </Split>
    </Screen>
  );
}
