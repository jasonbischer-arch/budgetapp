// Budget: what's left over every month after bills and category budgets,
// suggestions for where to cut, and a budget for every category.
import { router } from 'expo-router';
import { Pressable, View } from 'react-native';

import { MoneyBar } from '@/components/charts';
import { BudgetView, MonthView } from '@/components/plan-views';
import { Card, ErrorText, Row, Screen, Split, T } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useAuth } from '@/lib/auth';
import { money, moneyWhole } from '@/lib/format';
import { monthlyCashFlow, useHouseholdData } from '@/lib/household-data';

export default function Budget() {
  const c = useTheme();
  const { household } = useAuth();
  const { data, loading, error, reload } = useHouseholdData();
  const cf = monthlyCashFlow(data, household);
  const left = cf.net;

  return (
    <Screen refreshing={loading} onRefresh={reload} wide>
      <T variant="title" style={{ marginTop: Spacing.sm }}>
        Budget
      </T>
      <ErrorText message={error} />

      <Split max={2}>
        <>
          <Card>
            <Row style={{ justifyContent: 'space-between' }}>
              <View style={{ flexShrink: 1 }}>
                <T variant="small" style={{ fontWeight: '700', letterSpacing: 0.6 }}>
                  {left >= 0 ? 'LEFT OVER EVERY MONTH' : 'SHORT EVERY MONTH'}
                </T>
                <T
                  variant="money"
                  color={left >= 0 ? c.positive : c.negative}
                  style={{ fontSize: 34, fontWeight: '800' }}>
                  {moneyWhole(Math.abs(left))}
                </T>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <T variant="small">a year</T>
                <T variant="money">{moneyWhole(left * 12)}</T>
              </View>
            </Row>
            <MoneyBar
              total={Math.max(cf.income, cf.expenses)}
              segments={[
                { key: 'fixed', label: 'Fixed bills', value: cf.split.fixed.total, color: c.billColor },
                {
                  key: 'variable',
                  label: 'Category budgets & spending',
                  value: cf.split.variable.total,
                  color: c.spend,
                },
                {
                  key: 'left',
                  label: left >= 0 ? 'Left over' : 'Short',
                  value: Math.abs(left),
                  color: left >= 0 ? c.saveColor : c.negative,
                },
              ]}
            />
            <T variant="small">
              From {money(cf.income)} a month expected in (paychecks
              {cf.commission.net ? ` + ${money(cf.commission.net)} commission, slow month` : ''}). Categories count at
              your budget where you set one, at your average elsewhere.
            </T>
            <Row style={{ gap: Spacing.lg }}>
              <Pressable onPress={() => router.push('/income')} accessibilityRole="button" hitSlop={6}>
                <T variant="small" color={c.primary} style={{ fontWeight: '600' }}>
                  Paychecks ›
                </T>
              </Pressable>
              <Pressable onPress={() => router.push('/bills')} accessibilityRole="button" hitSlop={6}>
                <T variant="small" color={c.primary} style={{ fontWeight: '600' }}>
                  Bills & debt ›
                </T>
              </Pressable>
              <Pressable onPress={() => router.push('/categories')} accessibilityRole="button" hitSlop={6}>
                <T variant="small" color={c.primary} style={{ fontWeight: '600' }}>
                  Categories ›
                </T>
              </Pressable>
            </Row>
          </Card>

          <MonthView data={data} details />
        </>
        <>
          <BudgetView data={data} reload={reload} />
        </>
      </Split>
    </Screen>
  );
}
