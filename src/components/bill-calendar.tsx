// Bills calendar: the month with each bill on its due day — green ✓ paid,
// blue coming up, orange past due and not paid yet. Tap a day to list them.
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Legend } from '@/components/charts';
import { Card, Row, T } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { money, monthLabel, shortDate, weekday } from '@/lib/format';
import { addDays, BillSchedule, dueDates, endOfMonth, startOfMonth, toISO, today } from '@/lib/schedule';
import { tint } from '@/lib/visuals';

export function BillCalendar({
  bills,
  payments,
}: {
  bills: BillSchedule[];
  /** Recent payments that belong to bills (bill_id set). */
  payments: { bill_id: string | null; date: string; amount: number }[];
}) {
  const c = useTheme();
  const t = today();
  const [offset, setOffset] = useState(0);
  const base = new Date(t + 'T12:00:00');
  const first = startOfMonth(toISO(new Date(base.getFullYear(), base.getMonth() + offset, 1, 12)));
  const last = endOfMonth(first);
  const [sel, setSel] = useState<string | null>(null);

  const due = bills.flatMap((b) => dueDates(b, first, last)).filter((b) => b.amount > 0);
  const status = (b: { refId: string; date: string }) => {
    const paid = payments.some(
      (p) => p.bill_id === b.refId && p.amount < 0 && p.date >= addDays(b.date, -10) && p.date <= addDays(b.date, 5),
    );
    if (paid) return 'paid' as const;
    return b.date < t ? ('late' as const) : ('upcoming' as const);
  };
  const color = { paid: c.positive, upcoming: c.accent, late: c.warning };
  const byDay = new Map<string, typeof due>();
  for (const b of due) byDay.set(b.date, [...(byDay.get(b.date) ?? []), b]);

  // Weeks starting Sunday.
  const startDow = new Date(first + 'T12:00:00').getDay();
  const days: (string | null)[] = [...Array(startDow).fill(null)];
  for (let d = first; d <= last; d = addDays(d, 1)) days.push(d);
  while (days.length % 7) days.push(null);
  const total = due.reduce((s, b) => s + b.amount, 0);
  const paidTotal = due.filter((b) => status(b) === 'paid').reduce((s, b) => s + b.amount, 0);
  const selected = sel ? (byDay.get(sel) ?? []) : [];

  return (
    <Card>
      <Row style={{ justifyContent: 'space-between' }}>
        <Pressable onPress={() => setOffset((o) => o - 1)} hitSlop={10} accessibilityLabel="Previous month">
          <T variant="heading" color={c.primary}>
            ‹
          </T>
        </Pressable>
        <T variant="heading">
          {monthLabel(new Date(first + 'T12:00:00').getFullYear(), new Date(first + 'T12:00:00').getMonth())}
        </T>
        <Pressable onPress={() => setOffset((o) => o + 1)} hitSlop={10} accessibilityLabel="Next month">
          <T variant="heading" color={c.primary}>
            ›
          </T>
        </Pressable>
      </Row>
      <T variant="small">
        {money(total)} in bills this month · {money(paidTotal)} paid
      </T>
      <Row style={{ gap: 4 }}>
        {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => (
          <T key={i} variant="small" style={{ flex: 1, textAlign: 'center', fontWeight: '700' }}>
            {d}
          </T>
        ))}
      </Row>
      <View style={{ gap: 4 }}>
        {Array.from({ length: days.length / 7 }, (_, w) => (
          <Row key={w} style={{ gap: 4 }}>
            {days.slice(w * 7, w * 7 + 7).map((d, i) => {
              if (!d) return <View key={i} style={{ flex: 1, aspectRatio: 1 }} />;
              const list = byDay.get(d) ?? [];
              const isToday = d === t;
              const states = [...new Set(list.map(status))];
              return (
                <Pressable
                  key={d}
                  onPress={() => setSel(sel === d ? null : d)}
                  accessibilityRole="button"
                  accessibilityLabel={`${shortDate(d)}: ${list.length ? list.map((b) => `${b.name} ${money(b.amount)} ${status(b)}`).join(', ') : 'no bills'}`}
                  style={{
                    flex: 1,
                    aspectRatio: 1,
                    borderRadius: Radius.sm,
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 3,
                    backgroundColor: sel === d ? tint(c.primary, 0.16) : list.length ? c.cardAlt : 'transparent',
                    borderWidth: isToday ? 1.5 : 0,
                    borderColor: c.primary,
                  }}>
                  <T
                    variant="small"
                    style={{ fontWeight: list.length ? '800' : '400' }}
                    color={list.length ? c.text : undefined}>
                    {Number(d.slice(8))}
                  </T>
                  {list.length > 0 && (
                    <Row style={{ gap: 2 }}>
                      {states.map((s) => (
                        <View key={s} style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: color[s] }} />
                      ))}
                    </Row>
                  )}
                </Pressable>
              );
            })}
          </Row>
        ))}
      </View>
      <Legend
        items={[
          { label: '✓ Paid', color: color.paid },
          { label: 'Coming up', color: color.upcoming },
          { label: 'Past due', color: color.late },
        ]}
      />
      {sel && (
        <View style={{ gap: 6 }}>
          <T style={{ fontWeight: '700' }}>
            {weekday(sel)}, {shortDate(sel)}
          </T>
          {selected.length === 0 && <T variant="small">No bills due.</T>}
          {selected.map((b) => {
            const s = status(b);
            return (
              <Pressable
                key={b.id}
                onPress={() => router.push({ pathname: '/bill/[id]', params: { id: b.refId } })}
                accessibilityRole="button"
                style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <Row style={{ gap: Spacing.sm, flexShrink: 1 }}>
                    <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color[s] }} />
                    <T numberOfLines={1} style={{ flexShrink: 1 }}>
                      {b.name}
                    </T>
                  </Row>
                  <T variant="money">
                    {money(b.amount)} <T variant="small">{s === 'paid' ? '✓ paid' : s === 'late' ? 'past due' : ''}</T>
                  </T>
                </Row>
              </Pressable>
            );
          })}
        </View>
      )}
    </Card>
  );
}
