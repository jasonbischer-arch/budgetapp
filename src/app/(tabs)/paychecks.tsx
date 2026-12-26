// Paychecks: each payday and everything it covers until the next one —
// bills by due date, savings, money set aside for later bills, and what's
// left to spend per day.
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import { Legend, MoneyBar, StackedColumns } from '@/components/charts';
import { Badge, Button, Card, Divider, ErrorText, Input, Row, Screen, SectionHeader, Segmented, T } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useAuth } from '@/lib/auth';
import { saveSavingsRule } from '@/lib/data';
import { money, moneyWhole, shortDate, weekday } from '@/lib/format';
import { HouseholdData, payPeriods, useHouseholdData } from '@/lib/household-data';
import type { PayPeriod } from '@/lib/periods';

const day3 = (iso: string) => `${weekday(iso).slice(0, 3)} ${shortDate(iso)}`;

export default function Paychecks() {
  const c = useTheme();
  const { household } = useAuth();
  const { data, loading, error, reload } = useHouseholdData();
  const periods = useMemo(() => payPeriods(data, household, 8), [data, household]);
  const [selected, setSelected] = useState<string | null>(null);
  const sel = periods.find((p) => p.start === selected) ?? null;

  return (
    <Screen refreshing={loading} onRefresh={reload}>
      <View style={{ gap: 2, marginTop: Spacing.sm }}>
        <T variant="title">Paychecks</T>
        <T variant="muted">Each payday covers the bills due until the next one.</T>
      </View>
      <ErrorText message={error} />

      <SavingsSetting />

      {periods.length === 0 && !loading && (
        <Card>
          <T variant="heading">No paychecks yet</T>
          <T variant="muted">Add your paychecks to see what each one covers.</T>
          <Button title="Add paychecks" onPress={() => router.push({ pathname: '/plan', params: { section: 'income' } })} />
        </Card>
      )}

      {periods.length > 0 && (
        <Card>
          <T variant="heading">Every paycheck at a glance</T>
          <StackedColumns
            data={periods.map((p) => ({
              key: p.start,
              label: shortDate(p.start),
              top: `${moneyWhole(p.perDay)}/d`,
              a11y: `${day3(p.start)}: ${money(p.income)} in, ${money(p.perDay)} a day to spend`,
              parts: [
                { key: 'bills', value: p.billsTotal, color: c.billColor },
                { key: 'save', value: p.savings, color: c.saveColor },
                { key: 'aside', value: Math.max(0, -p.carry), color: c.textMuted },
                { key: 'spend', value: Math.max(0, p.toSpend), color: c.spend },
              ],
            }))}
            selected={selected}
            onSelect={(k) => setSelected(k === selected ? null : k)}
          />
          <Legend
            items={[
              { label: 'Bills', color: c.billColor },
              { label: 'Savings', color: c.saveColor },
              { label: 'Set aside for later bills', color: c.textMuted },
              { label: 'Spending money', color: c.spend },
            ]}
          />
          <T variant="small">
            {sel
              ? `${day3(sel.start)}: ${money(sel.income)} in · bills ${money(sel.billsTotal)} · savings ${money(sel.savings)} · ${money(sel.toSpend)} to spend (${money(sel.perDay)}/day)`
              : 'Tap a paycheck to see its numbers. The top number is spending money per day.'}
          </T>
        </Card>
      )}

      {periods.map((p) => (
        <PeriodCard key={p.start} period={p} data={data} />
      ))}
    </Screen>
  );
}

/** Savings from every paycheck: a % of it, a flat amount, or none. */
function SavingsSetting() {
  const c = useTheme();
  const { household, refreshHousehold } = useAuth();
  type Kind = 'none' | 'percent' | 'flat';
  const current: Kind =
    household?.savings_percent != null ? 'percent' : household?.savings_per_check != null ? 'flat' : 'none';
  const [kind, setKind] = useState<Kind>(current);
  const [value, setValue] = useState('');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    setKind(current);
    setValue(
      household?.savings_percent != null
        ? String(household.savings_percent)
        : household?.savings_per_check != null
          ? String(household.savings_per_check)
          : '',
    );
  }, [current, household?.savings_percent, household?.savings_per_check]);

  const n = Number(value.replace(/[^0-9.]/g, ''));
  const valid = kind === 'none' || (value.trim() !== '' && n > 0 && (kind === 'flat' || n <= 100));
  const changed =
    kind !== current ||
    (kind === 'percent' && n !== household?.savings_percent) ||
    (kind === 'flat' && n !== household?.savings_per_check);

  async function save() {
    if (!household || !valid) return;
    setSaving(true);
    setErr(null);
    try {
      await saveSavingsRule(household.id, {
        percent: kind === 'percent' ? n : null,
        flat: kind === 'flat' ? n : null,
      });
      await refreshHousehold();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <Row style={{ justifyContent: 'space-between' }}>
        <T variant="heading">💰 Save from every paycheck</T>
        <T style={{ fontWeight: '700' }} color={c.saveColor}>
          {current === 'percent'
            ? `${household?.savings_percent}%`
            : current === 'flat'
              ? money(household?.savings_per_check)
              : 'Not set'}
        </T>
      </Row>
      <Segmented
        options={[
          { value: 'none', label: 'None' },
          { value: 'percent', label: '% of check' },
          { value: 'flat', label: '$ Flat' },
        ]}
        value={kind}
        onChange={(k) => {
          setKind(k);
          setValue('');
        }}
      />
      {kind !== 'none' && (
        <Input
          value={value}
          onChangeText={setValue}
          keyboardType="decimal-pad"
          placeholder={kind === 'percent' ? 'Percent, e.g. 20' : 'Amount per paycheck, e.g. 300'}
          accessibilityLabel={kind === 'percent' ? 'Savings percent of each paycheck' : 'Savings amount per paycheck'}
        />
      )}
      {kind === 'percent' && n > 100 && (
        <T variant="small" color={c.negative}>
          Enter 100% or less.
        </T>
      )}
      <ErrorText message={err} />
      {changed && <Button title="Save" onPress={save} loading={saving} disabled={!valid} />}
    </Card>
  );
}

/** One payday and everything it covers until the next one. */
export function PeriodCard({ period: p, data }: { period: PayPeriod; data: HouseholdData }) {
  const c = useTheme();
  return (
    <View style={{ gap: Spacing.sm }}>
      <SectionHeader title={`${day3(p.start)} → ${day3(p.end)} · ${p.days} days`} />
      <Card style={p.current ? { borderColor: c.primary, borderWidth: 1.5 } : undefined}>
        <Row style={{ justifyContent: 'space-between' }}>
          <Row style={{ gap: Spacing.sm }}>
            <T variant="heading">Payday {day3(p.start)}</T>
            {p.current && <Badge text="NOW" tone="primary" />}
          </Row>
          <T variant="money" color={c.positive} style={{ fontSize: 17 }}>
            +{money(p.income)}
          </T>
        </Row>
        <MoneyBar
          legend={false}
          total={p.income + Math.max(0, p.carry)}
          segments={[
            { key: 'bills', label: 'Bills', value: p.billsTotal, color: c.billColor },
            { key: 'save', label: 'Savings', value: p.savings, color: c.saveColor },
            { key: 'aside', label: 'Set aside', value: Math.max(0, -p.carry), color: c.textMuted },
            { key: 'spend', label: 'Spending', value: Math.max(0, p.toSpend), color: c.spend },
          ]}
        />

        {/* Money in */}
        {p.deposits.map((d) => {
          const edit = data.expected.find((e) =>
            d.sourceId ? e.income_source_id === d.sourceId && e.pay_date === d.date : `extra:${e.id}` === d.key,
          );
          return (
            <Pressable
              key={d.key}
              onPress={() =>
                router.push(
                  edit
                    ? { pathname: '/payday', params: { id: edit.id } }
                    : { pathname: '/payday', params: { source: d.sourceId ?? '', date: d.date, name: d.name, scheduled: String(d.amount) } },
                )
              }
              accessibilityRole="button"
              accessibilityLabel={`${d.name} ${money(d.amount)}. Edit amount`}
              style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
              <Row style={{ justifyContent: 'space-between' }}>
                <T numberOfLines={1} style={{ flexShrink: 1 }}>
                  💵 {d.name}
                  {d.date !== p.start ? <T variant="small"> · {shortDate(d.date)}</T> : null}
                  {d.edited ? <T variant="small"> · your amount</T> : null}
                </T>
                <T variant="money" color={c.positive}>
                  +{money(d.amount)} <T variant="small">✎</T>
                </T>
              </Row>
            </Pressable>
          );
        })}
        <Divider />

        {/* Bills by due date */}
        {p.bills.length === 0 && <T variant="small">No bills due this paycheck.</T>}
        {p.bills.map((b) => (
          <Pressable
            key={b.key}
            onPress={() => router.push({ pathname: '/bill/[id]', params: { id: b.billId } })}
            accessibilityRole="button"
            style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
            <Row style={{ justifyContent: 'space-between', gap: Spacing.sm }}>
              <Row style={{ gap: Spacing.sm, flexShrink: 1 }}>
                <View style={{ width: 4, alignSelf: 'stretch', borderRadius: 2, backgroundColor: c.billColor }} />
                <View style={{ flexShrink: 1 }}>
                  <T numberOfLines={1}>{b.name}</T>
                  <T variant="small">
                    Due {day3(b.date)}
                    {b.paid ? ' · ✓ paid' : ''}
                  </T>
                </View>
              </Row>
              <T variant="money" numberOfLines={1}>
                −{money(b.amount)}
              </T>
            </Row>
          </Pressable>
        ))}
        {p.savings > 0 && (
          <Row style={{ justifyContent: 'space-between' }}>
            <T>💰 Savings</T>
            <T variant="money" color={c.saveColor}>
              −{money(p.savings)}
            </T>
          </Row>
        )}
        {p.carry < -0.004 && (
          <Row style={{ justifyContent: 'space-between' }}>
            <View style={{ flexShrink: 1 }}>
              <T>📦 Set aside for later bills</T>
              <T variant="small">Keeps a later paycheck with big bills from coming up short.</T>
            </View>
            <T variant="money" numberOfLines={1}>
              −{money(-p.carry)}
            </T>
          </Row>
        )}
        {p.carry > 0.004 && (
          <Row style={{ justifyContent: 'space-between' }}>
            <View style={{ flexShrink: 1 }}>
              <T>📦 From earlier paychecks</T>
              <T variant="small">Money set aside before, for the bills due now.</T>
            </View>
            <T variant="money" color={c.positive} numberOfLines={1}>
              +{money(p.carry)}
            </T>
          </Row>
        )}
        <Divider />
        <Row style={{ justifyContent: 'space-between' }}>
          <View>
            <T style={{ fontWeight: '700' }}>Spending money</T>
            <T variant="small">
              {money(p.toSpend)} over {p.days} days
            </T>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <T variant="money" style={{ fontSize: 22, fontWeight: '800' }} color={c.spend}>
              {money(p.perDay)}
            </T>
            <T variant="small">per day</T>
          </View>
        </Row>
        {p.current && p.progress && (
          <T variant="small">
            So far: {money(p.progress.spent)} spent · {money(Math.max(0, p.progress.perDayLeft))}/day left for{' '}
            {p.progress.daysLeft} days
          </T>
        )}
      </Card>
    </View>
  );
}
