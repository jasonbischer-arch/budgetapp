// Bills & debt: every recurring bill (found from your bank activity or added
// by you), every debt with its payoff date, and a planner for paying debt
// off faster.
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { BillCalendar } from '@/components/bill-calendar';
import { Columns } from '@/components/charts';
import { BillsView } from '@/components/plan-views';
import { Card, Divider, ErrorText, Input, Row, Screen, SectionHeader, Segmented, Split, T } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { debtPlan } from '@/lib/debt';
import { duration, money, moneyWhole, monthYear } from '@/lib/format';
import { debtDetails, HouseholdData, periodBills, useHouseholdData } from '@/lib/household-data';
import { today } from '@/lib/schedule';

export default function Bills() {
  const { data, loading, error, reload } = useHouseholdData();
  return (
    <Screen refreshing={loading} onRefresh={reload} wide>
      <ErrorText message={error} />
      <Split max={2}>
        <>
          <SectionHeader title="Bills calendar" />
          <BillCalendar bills={periodBills(data)} payments={data.recent} />
          <DebtPlanner data={data} />
        </>
        <BillsView data={data} reload={reload} />
      </Split>
    </Screen>
  );
}

/** Pay debt off faster: an extra amount each month, highest rate or smallest balance first. */
function DebtPlanner({ data }: { data: HouseholdData }) {
  const c = useTheme();
  const [extraText, setExtraText] = useState('200');
  const [order, setOrder] = useState<'avalanche' | 'snowball'>('avalanche');
  const extra = Math.max(0, Number(extraText.replace(/[^0-9.]/g, '')) || 0);

  const debts = useMemo(
    () =>
      data.bills
        .filter((b) => b.is_debt)
        .map((b) => ({ bill: b, d: debtDetails(b, data.accounts, data.liabilities) }))
        .filter((x) => (x.d.balance ?? 0) > 0 && (x.d.payment ?? 0) > 0)
        .map((x) => ({
          id: x.bill.id,
          name: x.bill.name,
          balance: x.d.balance ?? 0,
          apr: x.d.apr ?? 0,
          payment: x.d.payment ?? 0,
          aprKnown: x.d.apr != null,
        })),
    [data.bills, data.accounts, data.liabilities],
  );
  const t = today();
  const base = useMemo(() => debtPlan(debts, 0, order, t), [debts, order, t]);
  const plan = useMemo(() => debtPlan(debts, extra, order, t), [debts, extra, order, t]);
  if (!debts.length) return null;

  const total = debts.reduce((s, d) => s + d.balance, 0);
  const saved = base.interest - plan.interest;
  const sooner = base.months != null && plan.months != null ? base.months - plan.months : null;
  const endDate = (m: number | null) => {
    if (m == null) return 'never';
    const d = new Date();
    d.setMonth(d.getMonth() + m);
    return d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
  };
  // Chart: what's owed, every 3 months.
  const step = Math.max(1, Math.ceil(plan.timeline.length / 16));
  const points = plan.timeline.filter((_, i) => i % step === 0 || i === plan.timeline.length - 1);

  return (
    <>
      <SectionHeader title="Pay off debt faster" />
      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <View>
            <T variant="small">Total debt (with payments)</T>
            <T variant="money" style={{ fontSize: 22, fontWeight: '800' }}>
              {moneyWhole(total)}
            </T>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <T variant="small">Debt-free</T>
            <T variant="money" style={{ fontSize: 22, fontWeight: '800' }} color={c.positive}>
              {endDate(plan.months)}
            </T>
          </View>
        </Row>
        <T variant="small" style={{ fontWeight: '700' }}>
          Extra each month
        </T>
        <Input
          value={extraText}
          onChangeText={setExtraText}
          keyboardType="decimal-pad"
          placeholder="e.g. 200"
          accessibilityLabel="Extra payment each month"
        />
        <Segmented
          options={[
            { value: 'avalanche', label: '🔥 Highest rate first' },
            { value: 'snowball', label: '⛄ Smallest first' },
          ]}
          value={order}
          onChange={setOrder}
        />
        <View style={{ backgroundColor: c.primarySoft, borderRadius: 12, padding: Spacing.md, gap: 2 }}>
          {extra > 0 && plan.months != null ? (
            <>
              <T style={{ fontWeight: '700' }} color={c.primary}>
                {sooner != null && sooner > 0 ? `${duration(sooner)} sooner` : 'Same time'} · saves{' '}
                {money(Math.max(0, saved))} in interest
              </T>
              <T variant="small">
                Debt-free {endDate(plan.months)} instead of {endDate(base.months)}. Interest left:{' '}
                {money(plan.interest)}.
              </T>
            </>
          ) : (
            <T variant="small">
              At your usual payments you&apos;re debt-free {endDate(base.months)}, paying {money(base.interest)} in
              interest. Add an extra amount to see how much sooner.
            </T>
          )}
        </View>
        <Columns
          height={90}
          data={points.map((v, i) => ({
            key: String(i),
            label: i === 0 ? 'Now' : i === points.length - 1 ? endDate(plan.months).split(' ')[0] : '',
            value: v,
            color: c.billColor,
          }))}
        />
        <T variant="small">What you owe over time, with the extra payment.</T>
        <Divider />
        {debts
          .map((d) => ({ d, p: plan.debts.find((x) => x.id === d.id)!, b: base.debts.find((x) => x.id === d.id)! }))
          .sort((a, b) => (a.p.months ?? 9999) - (b.p.months ?? 9999))
          .map(({ d, p, b }) => (
            <Row key={d.id} style={{ justifyContent: 'space-between', gap: Spacing.sm }}>
              <View style={{ flexShrink: 1 }}>
                <T numberOfLines={1} style={{ fontWeight: '600' }}>
                  {d.name}
                </T>
                <T variant="small">
                  {money(d.balance)} · {d.aprKnown ? `${d.apr}%` : 'rate unknown'} · {money(d.payment)}/mo
                </T>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <T style={{ fontWeight: '700' }}>{p.payoffDate ? monthYear(p.payoffDate) : 'never'}</T>
                {b.payoffDate && p.payoffDate && b.payoffDate !== p.payoffDate && (
                  <T variant="small">was {monthYear(b.payoffDate)}</T>
                )}
              </View>
            </Row>
          ))}
        {debts.some((d) => !d.aprKnown) && (
          <T variant="small">Debts without an interest rate are counted at 0%. Tap one below to add its rate.</T>
        )}
      </Card>
    </>
  );
}
