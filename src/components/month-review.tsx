// Month in review: a month at a glance in plain words — what came in, what
// went out, what stood out, and how the budgets did.
import { View } from 'react-native';

import { Card, Row, T } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { Category } from '@/lib/data';
import { money, moneyWhole } from '@/lib/format';
import { MonthReview } from '@/lib/insights';
import { categoryEmoji } from '@/lib/visuals';

const monthName = (m: string) =>
  new Date(m + 'T12:00:00').toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

export function MonthReviewCard({
  review: r,
  categories,
  title,
  netWorthChange,
}: {
  review: MonthReview;
  categories: Category[];
  title?: string;
  netWorthChange?: number | null;
}) {
  const c = useTheme();
  const cat = (id: string | null) => (id ? categories.find((k) => k.id === id) : undefined);
  const lines: { icon: string; text: string; tone?: 'good' | 'bad' }[] = [];
  if (r.spentChange != null && Math.abs(r.spentChange) >= 1) {
    lines.push(
      r.spentChange < 0
        ? { icon: '👏', text: `You spent ${money(-r.spentChange)} less than the month before.`, tone: 'good' }
        : { icon: '📈', text: `You spent ${money(r.spentChange)} more than the month before.`, tone: 'bad' },
    );
  }
  if (r.biggestJump) {
    const k = cat(r.biggestJump.categoryId);
    lines.push({
      icon: '🔎',
      text: `${k?.name ?? 'Uncategorized'} was ${money(r.biggestJump.amount)}, about ${money(r.biggestJump.amount - r.biggestJump.usual)} more than usual.`,
      tone: 'bad',
    });
  }
  if (r.budgets.under + r.budgets.over > 0) {
    lines.push({
      icon: r.budgets.over === 0 ? '✅' : '🎯',
      text:
        r.budgets.over === 0
          ? `You stayed within all ${r.budgets.under} budgets.`
          : `${r.budgets.under} of ${r.budgets.under + r.budgets.over} budgets on track; ${r.budgets.over} went over.`,
      tone: r.budgets.over === 0 ? 'good' : undefined,
    });
  }
  if (r.saved > 0) lines.push({ icon: '💰', text: `${money(r.saved)} went to savings and investments.`, tone: 'good' });
  if (netWorthChange != null && Math.abs(netWorthChange) >= 1) {
    lines.push({
      icon: netWorthChange >= 0 ? '🚀' : '📉',
      text: `Net worth ${netWorthChange >= 0 ? 'grew' : 'fell'} ${money(Math.abs(netWorthChange))}.`,
      tone: netWorthChange >= 0 ? 'good' : 'bad',
    });
  }

  return (
    <Card>
      <T variant="heading">{title ?? `${monthName(r.month)} in review`}</T>
      <Row style={{ gap: Spacing.md }}>
        {[
          { k: 'Came in', v: r.income, color: c.positive },
          { k: 'Spent', v: r.spent, color: undefined },
          { k: r.net >= 0 ? 'Left over' : 'Short', v: Math.abs(r.net), color: r.net >= 0 ? c.positive : c.negative },
        ].map((x) => (
          <View key={x.k} style={{ flex: 1 }}>
            <T variant="small">{x.k}</T>
            <T
              variant="money"
              color={x.color}
              style={{ fontSize: 18, fontWeight: '800' }}
              numberOfLines={1}
              adjustsFontSizeToFit>
              {moneyWhole(x.v)}
            </T>
          </View>
        ))}
      </Row>
      {lines.map((l) => (
        <Row key={l.text} style={{ gap: Spacing.sm, alignItems: 'flex-start' }}>
          <T>{l.icon}</T>
          <T style={{ flex: 1 }} color={l.tone === 'good' ? c.positive : undefined}>
            {l.text}
          </T>
        </Row>
      ))}
      {r.top.length > 0 && (
        <View style={{ gap: 4 }}>
          <T variant="small" style={{ fontWeight: '700' }}>
            Top spending
          </T>
          {r.top.map((x, i) => {
            const k = cat(x.categoryId);
            return (
              <Row key={x.categoryId ?? 'none'} style={{ justifyContent: 'space-between' }}>
                <T numberOfLines={1} style={{ flexShrink: 1 }}>
                  {i + 1}. {categoryEmoji(k)} {k?.name ?? 'Uncategorized'}
                </T>
                <T variant="money">{money(x.amount)}</T>
              </Row>
            );
          })}
        </View>
      )}
    </Card>
  );
}
