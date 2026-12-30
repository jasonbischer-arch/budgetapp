// Home: this month vs the budget at a glance. Everyday spending against the
// category budgets (with where you should be by today), bills & fixed costs
// paid so far, and each category's progress, over-budget ones first.
import { router } from 'expo-router';
import { View } from 'react-native';

import { Badge, Button, Card, MeterRow, Row, SectionHeader, T } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { moneyWhole } from '@/lib/format';
import type { MonthBudget } from '@/lib/month-budget';
import { categoryEmoji } from '@/lib/visuals';

type Cat = { id: string; name: string; color: string; icon: string | null; provider_categories: string[] };

/** A bar with a tick for where you'd be if you spent evenly through the month. */
function PaceBar({ value, max, pace, color }: { value: number; max: number; pace?: number; color: string }) {
  const c = useTheme();
  const scale = Math.max(max, value) || 1;
  return (
    <View style={{ height: 12, borderRadius: 6, backgroundColor: c.track, overflow: 'visible' }}>
      <View
        style={{
          width: `${Math.min(1, value / scale) * 100}%`,
          height: '100%',
          borderRadius: 6,
          backgroundColor: color,
        }}
      />
      {max > 0 && value > max && (
        <View
          style={{
            position: 'absolute',
            left: `${(max / scale) * 100}%`,
            top: -3,
            bottom: -3,
            width: 2,
            backgroundColor: c.text,
            opacity: 0.6,
          }}
        />
      )}
      {pace != null && pace > 0 && (
        <View
          style={{
            position: 'absolute',
            left: `${Math.min(1, pace / scale) * 100}%`,
            top: -4,
            bottom: -4,
            width: 3,
            marginLeft: -1.5,
            borderRadius: 2,
            backgroundColor: c.text,
          }}
        />
      )}
    </View>
  );
}

export function MonthBudgetCard({ mb, categories }: { mb: MonthBudget; categories: Cat[] }) {
  const c = useTheme();
  const byId = new Map(categories.map((k) => [k.id, k]));
  const e = mb.everyday;
  const monthName = new Date().toLocaleDateString('en-US', { month: 'long' });
  const hasBudget = e.budget > 0;
  const vsPace = e.spent - e.pace;
  const tone = !hasBudget ? c.spend : e.spent > e.budget ? c.negative : vsPace > 0 ? c.warning : c.positive;
  const status = !hasBudget
    ? null
    : e.spent > e.budget
      ? { text: `Over by ${moneyWhole(e.spent - e.budget)}`, color: c.negative }
      : vsPace > 0
        ? { text: `${moneyWhole(vsPace)} ahead of pace`, color: c.warning }
        : { text: `${moneyWhole(-vsPace)} under pace`, color: c.positive };
  const fixedLeft = Math.max(0, mb.fixed.planned - mb.fixed.paid);
  const shown = mb.categories.slice(0, 6);

  return (
    <>
      <SectionHeader title={`${monthName} vs budget`} action="Budget" onAction={() => router.push('/budget')} />
      <Card>
        <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <View style={{ flexShrink: 1 }}>
            <T variant="small">Spent so far</T>
            <T variant="money" style={{ fontSize: 30, fontWeight: '800' }}>
              {moneyWhole(mb.total.spent)}
            </T>
            {mb.total.planned > 0 && <T variant="small">of {moneyWhole(mb.total.planned)} planned this month</T>}
          </View>
          <View style={{ alignItems: 'flex-end', gap: 4 }}>
            <T variant="small">
              Day {mb.day} of {mb.daysInMonth}
            </T>
            {status && (
              <View
                style={{
                  paddingHorizontal: 10,
                  paddingVertical: 4,
                  borderRadius: Radius.lg,
                  backgroundColor: status.color + '22',
                }}>
                <T style={{ color: status.color, fontWeight: '700', fontSize: 13 }}>{status.text}</T>
              </View>
            )}
          </View>
        </Row>

        {/* Everyday spending vs budget */}
        <View style={{ gap: 6 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T style={{ fontWeight: '700' }}>🛒 Everyday spending</T>
            <T variant="money">
              {moneyWhole(e.spent)}
              {hasBudget ? <T variant="small"> / {moneyWhole(e.budget)}</T> : null}
            </T>
          </Row>
          <PaceBar value={e.spent} max={e.budget} pace={hasBudget ? e.pace : undefined} color={tone} />
          {hasBudget ? (
            <T variant="small">
              {e.spent <= e.budget
                ? `${moneyWhole(e.budget - e.spent)} left · about ${moneyWhole(e.perDay)}/day for the next ${mb.daysLeft} day${mb.daysLeft === 1 ? '' : 's'}.`
                : `${moneyWhole(e.spent - e.budget)} over your everyday budget.`}
              {e.projected != null && e.spent <= e.budget
                ? ` At this rate you'll spend about ${moneyWhole(e.projected)}${e.projected > e.budget ? ` (${moneyWhole(e.projected - e.budget)} over)` : ''}.`
                : ''}{' '}
              The tick shows where an even pace would put you today.
            </T>
          ) : (
            <T variant="small">Set category budgets on the Budget tab to track this against a plan.</T>
          )}
        </View>

        {/* Bills & fixed */}
        {mb.fixed.planned > 0 && (
          <View style={{ gap: 6 }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <T style={{ fontWeight: '700' }}>📌 Bills & fixed</T>
              <T variant="money">
                {moneyWhole(mb.fixed.paid)}
                <T variant="small"> / {moneyWhole(mb.fixed.planned)}</T>
              </T>
            </Row>
            <PaceBar value={mb.fixed.paid} max={mb.fixed.planned} color={c.billColor} />
            <T variant="small">
              {fixedLeft > 0 ? `${moneyWhole(fixedLeft)} still to come out this month.` : 'All paid for this month.'}
            </T>
          </View>
        )}

        {mb.over.length > 0 && (
          <Row style={{ gap: Spacing.xs, flexWrap: 'wrap' }}>
            <T variant="small" style={{ fontWeight: '700' }}>
              Over budget:
            </T>
            {mb.over.map((l) => (
              <Badge
                key={l.categoryId ?? 'none'}
                tone="warning"
                text={`${byId.get(l.categoryId ?? '')?.name ?? 'Uncategorized'} +${moneyWhole(l.spent - (l.budget ?? 0))}`}
              />
            ))}
          </Row>
        )}

        {shown.length > 0 && (
          <View style={{ gap: Spacing.sm }}>
            <T variant="small" style={{ fontWeight: '700', letterSpacing: 0.5 }}>
              BY CATEGORY
            </T>
            {shown.map((l) => {
              const k = l.categoryId ? byId.get(l.categoryId) : undefined;
              const left = l.budget != null && l.budget > 0 ? l.budget - l.spent : null;
              return (
                <MeterRow
                  key={l.categoryId ?? 'none'}
                  label={k?.name ?? 'Uncategorized'}
                  icon={categoryEmoji(k)}
                  color={k?.color}
                  value={l.spent}
                  max={Math.max(l.spent, l.budget ?? 0)}
                  limit={l.budget}
                  figure={l.budget ? `${moneyWhole(l.spent)} / ${moneyWhole(l.budget)}` : moneyWhole(l.spent)}
                  detail={
                    left == null
                      ? 'No budget set'
                      : left >= 0
                        ? `${moneyWhole(left)} left`
                        : `${moneyWhole(-left)} over`
                  }
                  onPress={() =>
                    router.push({ pathname: '/category/[id]', params: { id: l.categoryId ?? 'none', months: '1' } })
                  }
                />
              );
            })}
          </View>
        )}
        <Button title="Open budget" kind="secondary" onPress={() => router.push('/budget')} />
      </Card>
    </>
  );
}
