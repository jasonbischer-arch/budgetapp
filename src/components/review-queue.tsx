// "To review": new transactions waiting for a quick look. Tap one to fix its
// category or how it counts; tap ✓ when it's right.
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Badge, Card, Divider, IconBubble, Row, T } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { Category, markReviewed, Transaction } from '@/lib/data';
import { money, shortDate } from '@/lib/format';
import { categoryEmoji } from '@/lib/visuals';

export function ReviewQueue({
  items,
  categories,
  onChanged,
  limit = 5,
}: {
  items: Transaction[];
  categories: Category[];
  onChanged: () => void;
  limit?: number;
}) {
  const c = useTheme();
  const [done, setDone] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const left = items.filter((t) => !done.has(t.id));
  if (!left.length) return null;
  const catById = new Map(categories.map((k) => [k.id, k]));

  async function check(ids: string[]) {
    setDone((s) => new Set([...s, ...ids]));
    try {
      await markReviewed(ids);
      onChanged();
    } catch {
      setDone((s) => new Set([...s].filter((x) => !ids.includes(x))));
    }
  }

  return (
    <Card style={{ borderColor: c.accent, borderWidth: 1.5, gap: Spacing.sm }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Row style={{ gap: Spacing.sm }}>
          <T variant="heading">To review</T>
          <Badge text={String(left.length)} tone="primary" />
        </Row>
        <Pressable
          disabled={busy}
          onPress={async () => {
            setBusy(true);
            await check(left.map((t) => t.id));
            setBusy(false);
          }}
          accessibilityRole="button"
          hitSlop={8}>
          <T variant="small" color={c.primary} style={{ fontWeight: '700' }}>
            ✓ Mark all reviewed
          </T>
        </Pressable>
      </Row>
      <T variant="small">New transactions. Check the category, then tap ✓. Tap one to change it.</T>
      {left.slice(0, limit).map((t, i) => {
        const cat = t.category_id ? catById.get(t.category_id) : undefined;
        return (
          <View key={t.id}>
            {i > 0 && <Divider />}
            <Row style={{ gap: Spacing.sm, paddingVertical: 6 }}>
              <Pressable
                onPress={() => router.push({ pathname: '/transaction/[id]', params: { id: t.id } })}
                accessibilityRole="button"
                accessibilityLabel={`${t.merchant || t.description}, ${money(t.amount)}, ${cat?.name ?? 'uncategorized'}. Edit`}
                style={({ pressed }) => ({ flex: 1, minWidth: 0, opacity: pressed ? 0.6 : 1 })}>
                <Row style={{ gap: Spacing.sm }}>
                  <IconBubble emoji={categoryEmoji(cat)} color={cat?.color ?? c.textMuted} size={32} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <T numberOfLines={1}>{t.merchant || t.description}</T>
                    <T variant="small" numberOfLines={1}>
                      {cat?.name ?? 'Uncategorized'} · {shortDate(t.date)}
                      {t.status === 'pending' ? ' · pending' : ''}
                    </T>
                  </View>
                  <T variant="money" color={t.amount > 0 ? c.positive : undefined}>
                    {t.amount > 0 ? '+' : ''}
                    {money(t.amount)}
                  </T>
                </Row>
              </Pressable>
              <Pressable
                onPress={() => check([t.id])}
                accessibilityRole="button"
                accessibilityLabel={`Mark ${t.merchant || t.description} reviewed`}
                hitSlop={6}
                style={({ pressed }) => ({
                  width: 34,
                  height: 34,
                  borderRadius: Radius.pill,
                  backgroundColor: c.primarySoft,
                  alignItems: 'center',
                  justifyContent: 'center',
                  opacity: pressed ? 0.6 : 1,
                })}>
                <T color={c.primary} style={{ fontWeight: '800' }}>
                  ✓
                </T>
              </Pressable>
            </Row>
          </View>
        );
      })}
      {left.length > limit && (
        <Pressable
          onPress={() => router.push({ pathname: '/transactions', params: { review: '1' } })}
          accessibilityRole="button">
          <T variant="small" color={c.primary} style={{ fontWeight: '700' }}>
            See all {left.length} ›
          </T>
        </Pressable>
      )}
    </Card>
  );
}
