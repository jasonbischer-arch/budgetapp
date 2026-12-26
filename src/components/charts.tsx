// Small charts built from plain views (no native chart library), so they work
// the same on iPhone and the web. Every chart names its values in text too:
// color is never the only way to tell parts apart.
import { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Row, T } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { money } from '@/lib/format';

export interface Segment {
  key: string;
  label: string;
  value: number;
  color: string;
  /** Shown after the amount in the legend, e.g. "20%". */
  note?: string;
}

/**
 * Where money goes: one bar split into parts (bills, savings, spent, left),
 * with a legend that lists each part's amount and share.
 */
export function MoneyBar({
  segments,
  total,
  height = 16,
  legend = true,
}: {
  segments: Segment[];
  /** What 100% is (defaults to the sum of the parts). */
  total?: number;
  height?: number;
  legend?: boolean;
}) {
  const c = useTheme();
  const shown = segments.filter((s) => s.value > 0.004);
  const sum = total ?? shown.reduce((s, x) => s + x.value, 0);
  return (
    <View style={{ gap: Spacing.sm }}>
      <View
        style={[styles.bar, { height, borderRadius: height / 2, backgroundColor: c.track }]}
        accessible
        accessibilityLabel={shown.map((s) => `${s.label} ${money(s.value)}`).join(', ')}>
        {shown.map((s) => (
          <View key={s.key} style={{ flex: Math.max(s.value, 0), backgroundColor: s.color, height: '100%' }} />
        ))}
        {total != null && total > sum && <View style={{ flex: total - sum }} />}
      </View>
      {legend && (
        <View style={{ gap: 6 }}>
          {segments.map((s) => (
            <Row key={s.key} style={{ justifyContent: 'space-between', gap: Spacing.sm }}>
              <Row style={{ gap: Spacing.sm, flexShrink: 1 }}>
                <View style={[styles.swatch, { backgroundColor: s.color }]} />
                <T numberOfLines={1} style={{ flexShrink: 1 }}>
                  {s.label}
                </T>
              </Row>
              <T variant="money">
                {money(s.value)}
                <T variant="small">
                  {'  '}
                  {s.note ?? (sum > 0 ? `${Math.round((Math.max(s.value, 0) / sum) * 100)}%` : '')}
                </T>
              </T>
            </Row>
          ))}
        </View>
      )}
    </View>
  );
}

export interface Column {
  key: string;
  /** Under the column (keep it short: "M", "12"). */
  label: string;
  value: number;
  color?: string;
  /** Future or not counted yet: drawn lighter. */
  faded?: boolean;
  /** Spoken by screen readers. */
  a11y?: string;
}

/**
 * Vertical columns (one series), e.g. spending per day, with an optional
 * dashed target line. Tap a column to select it.
 */
export function Columns({
  data,
  height = 120,
  target,
  selected,
  onSelect,
  color,
}: {
  data: Column[];
  height?: number;
  /** A dashed line, e.g. the per-day amount you planned. */
  target?: number;
  selected?: string | null;
  onSelect?: (key: string) => void;
  color?: string;
}) {
  const c = useTheme();
  const max = Math.max(1, target ?? 0, ...data.map((d) => d.value)) * 1.08;
  const y = (v: number) => height - (v / max) * height;
  return (
    <View style={{ gap: 4 }}>
      <View style={{ height }}>
        <View style={[styles.base, { top: height - 1, backgroundColor: c.border }]} />
        <View style={[StyleSheet.absoluteFill, { flexDirection: 'row', gap: 2 }]}>
          {data.map((d) => {
            const h = d.value > 0 ? Math.max(3, (d.value / max) * height) : 0;
            const isSel = selected === d.key;
            const col = (
              <View style={{ flex: 1, justifyContent: 'flex-end', height: '100%' }}>
                <View
                  style={{
                    marginHorizontal: '12%',
                    height: h,
                    borderTopLeftRadius: 4,
                    borderTopRightRadius: 4,
                    backgroundColor: d.color ?? color ?? c.bar,
                    opacity: d.faded ? 0.3 : selected == null || isSel ? 1 : 0.6,
                  }}
                />
              </View>
            );
            return onSelect ? (
              <Pressable
                key={d.key}
                onPress={() => onSelect(d.key)}
                accessibilityRole="button"
                accessibilityState={{ selected: isSel }}
                accessibilityLabel={d.a11y ?? `${d.label}: ${money(d.value)}`}
                style={{ flex: 1 }}>
                {col}
              </Pressable>
            ) : (
              <View key={d.key} style={{ flex: 1 }} accessible accessibilityLabel={d.a11y ?? `${d.label}: ${money(d.value)}`}>
                {col}
              </View>
            );
          })}
        </View>
        {target != null && target > 0 && <Dashes top={y(target) - 1} color={c.text} />}
      </View>
      <Row style={{ gap: 2 }}>
        {data.map((d) => (
          <T
            key={d.key}
            variant="small"
            numberOfLines={1}
            style={{ flex: 1, textAlign: 'center', fontSize: 10, fontWeight: selected === d.key ? '700' : '400' }}>
            {d.label}
          </T>
        ))}
      </Row>
    </View>
  );
}

export interface StackColumn {
  key: string;
  label: string;
  /** Over the column, e.g. "$100/day". */
  top?: string;
  parts: { key: string; value: number; color: string }[];
  a11y?: string;
}

/** Columns split into parts (e.g. each paycheck: bills, savings, spending). Tap to select. */
export function StackedColumns({
  data,
  height = 150,
  selected,
  onSelect,
}: {
  data: StackColumn[];
  height?: number;
  selected?: string | null;
  onSelect?: (key: string) => void;
}) {
  const c = useTheme();
  const max = Math.max(1, ...data.map((d) => d.parts.reduce((s, p) => s + Math.max(0, p.value), 0)));
  return (
    <View style={{ gap: 4 }}>
      <Row style={{ gap: 6, alignItems: 'flex-end', height: height + 18 }}>
        {data.map((d) => {
          const isSel = selected === d.key;
          const total = d.parts.reduce((s, p) => s + Math.max(0, p.value), 0);
          const body = (
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end', height: '100%' }}>
              {d.top && (
                <T variant="small" numberOfLines={1} style={{ fontSize: 10, fontWeight: isSel ? '700' : '500' }}>
                  {d.top}
                </T>
              )}
              <View
                style={{
                  width: '72%',
                  height: (total / max) * height,
                  borderRadius: 4,
                  overflow: 'hidden',
                  gap: 2,
                  opacity: selected == null || isSel ? 1 : 0.55,
                  justifyContent: 'flex-end',
                }}>
                {[...d.parts].reverse().map((p) =>
                  p.value > 0 ? <View key={p.key} style={{ flex: p.value, backgroundColor: p.color }} /> : null,
                )}
              </View>
            </View>
          );
          return onSelect ? (
            <Pressable
              key={d.key}
              onPress={() => onSelect(d.key)}
              accessibilityRole="button"
              accessibilityState={{ selected: isSel }}
              accessibilityLabel={d.a11y ?? d.label}
              style={{ flex: 1, height: '100%' }}>
              {body}
            </Pressable>
          ) : (
            <View key={d.key} style={{ flex: 1, height: '100%' }}>
              {body}
            </View>
          );
        })}
      </Row>
      <View style={{ height: 1, backgroundColor: c.border }} />
      <Row style={{ gap: 6 }}>
        {data.map((d) => (
          <T
            key={d.key}
            variant="small"
            numberOfLines={1}
            style={{ flex: 1, textAlign: 'center', fontSize: 10, fontWeight: selected === d.key ? '700' : '400' }}>
            {d.label}
          </T>
        ))}
      </Row>
    </View>
  );
}

/** A chart legend: swatches with names. */
export function Legend({ items }: { items: { label: string; color: string; dashed?: boolean }[] }) {
  return (
    <Row style={{ gap: Spacing.md, flexWrap: 'wrap' }}>
      {items.map((i) => (
        <Row key={i.label} style={{ gap: 6 }}>
          {i.dashed ? (
            <View style={{ width: 14, height: 2, backgroundColor: i.color }} />
          ) : (
            <View style={[styles.swatch, { backgroundColor: i.color }]} />
          )}
          <T variant="small">{i.label}</T>
        </Row>
      ))}
    </Row>
  );
}

/** A ring showing how much of something is used (e.g. this period's spending money). */
export function Gauge({ used, total, children }: { used: number; total: number; children?: ReactNode }) {
  const c = useTheme();
  const pct = total > 0 ? Math.min(1, Math.max(0, used / total)) : 0;
  const over = total > 0 && used > total;
  return (
    <View style={{ gap: 6 }}>
      <View style={[styles.bar, { height: 10, borderRadius: 5, backgroundColor: c.track }]}>
        <View style={{ width: `${pct * 100}%`, backgroundColor: over ? c.negative : c.spend, height: '100%' }} />
      </View>
      {children}
    </View>
  );
}

function Dashes({ top, color }: { top: number; color: string }) {
  return (
    <View pointerEvents="none" style={[styles.dashes, { top }]}>
      {Array.from({ length: 36 }, (_, i) => (
        <View key={i} style={{ flex: 1, height: 2, marginRight: 3, backgroundColor: color, opacity: 0.8 }} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', overflow: 'hidden', gap: 2 },
  swatch: { width: 10, height: 10, borderRadius: 2 },
  base: { position: 'absolute', left: 0, right: 0, height: 1 },
  dashes: { position: 'absolute', left: 0, right: 0, flexDirection: 'row' },
});
