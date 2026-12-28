// Sankey ("money flow") chart: where money came from, and the categories it
// went to, as ribbons whose thickness is the amount. Tap a box to list
// its transactions. Scrolls sideways on a phone so labels stay readable.
import { useState } from 'react';
import { LayoutChangeEvent, ScrollView, View } from 'react-native';
import Svg, { Defs, G, LinearGradient, Path, Rect, Stop, Text as SvgText } from 'react-native-svg';

import { T } from '@/components/ui';
import { useTheme } from '@/hooks/use-theme';
import { money } from '@/lib/format';
import { layoutSankey, ribbonPath, SankeyLink, SankeyNode } from '@/lib/sankey';

const MIN_WIDTH = 680;
const FONT = 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, system-ui, sans-serif';

export function SankeyChart({
  nodes,
  links,
  total,
  height,
  onSelect,
  selected: controlled,
}: {
  nodes: SankeyNode[];
  links: SankeyLink[];
  /** What 100% is (e.g. income). */
  total: number;
  /** Defaults to enough room for a label on every box in the busiest column. */
  height?: number;
  /** Called with the tapped box's id (null when it's tapped again to clear). */
  onSelect?: (id: string | null) => void;
  /** The highlighted box, when the parent keeps track of it. */
  selected?: string | null;
}) {
  const c = useTheme();
  const [boxWidth, setBoxWidth] = useState(0);
  const [own, setOwn] = useState<string | null>(null);
  const picked = controlled === undefined ? own : controlled;
  // A box that's gone (filters changed) isn't highlighted.
  const selected = picked && nodes.some((n) => n.id === picked) ? picked : null;
  const setSelected = setOwn;
  const width = Math.max(MIN_WIDTH, boxWidth);
  const busiest = Math.max(1, ...[0, 1, 2, 3, 4].map((col) => nodes.filter((n) => n.column === col).length));
  const h = height ?? Math.max(440, busiest * 62);
  const L = layoutSankey({ nodes, links, width, height: h, nodeWidth: 14, gap: 8 });
  const lastCol = Math.max(0, ...L.nodes.map((n) => n.column));
  const touches = (l: { source: string; target: string }) =>
    !selected || l.source === selected || l.target === selected;
  const pct = (v: number) => (total > 0 ? `${((v / total) * 100).toFixed(1)}%` : '');
  const sel = L.nodes.find((n) => n.id === selected);

  const chart = (
    <Svg width={width} height={h} accessibilityLabel="Money flow chart">
      <Defs>
        {L.links.map((l, i) => (
          <LinearGradient key={i} id={`g${i}`} x1={l.x0} y1="0" x2={l.x1} y2="0" gradientUnits="userSpaceOnUse">
            <Stop offset="0" stopColor={l.color0} stopOpacity={0.32} />
            <Stop offset="1" stopColor={l.color1} stopOpacity={0.32} />
          </LinearGradient>
        ))}
      </Defs>
      {L.links.map((l, i) => (
        <Path key={i} d={ribbonPath(l)} fill={`url(#g${i})`} opacity={touches(l) ? 1 : 0.15} />
      ))}
      {L.nodes.map((n) => {
        const right = n.column < lastCol;
        const tx = right ? n.x + L.nodeWidth + 8 : n.x - 8;
        const anchor = right ? 'start' : 'end';
        const mid = n.y + n.height / 2;
        const two = n.height >= 30;
        const show = n.height >= 10;
        const dim =
          selected && selected !== n.id && !L.links.some((l) => touches(l) && (l.source === n.id || l.target === n.id));
        return (
          <G
            key={n.id}
            opacity={dim ? 0.35 : 1}
            onPress={() => {
              const next = selected === n.id ? null : n.id;
              setSelected(next);
              onSelect?.(next);
            }}>
            <Rect x={n.x} y={n.y} width={L.nodeWidth} height={Math.max(2, n.height)} rx={3} fill={n.color} />
            {show && (
              <>
                <SvgText
                  x={tx}
                  y={two ? mid - 3 : mid + 4}
                  fontSize={12}
                  fontWeight="600"
                  fontFamily={FONT}
                  fill={c.text}
                  textAnchor={anchor}>
                  {n.label.length > 26 ? n.label.slice(0, 25) + '…' : n.label}
                  {two ? '' : `  ${money(n.value)}`}
                </SvgText>
                {two && (
                  <SvgText
                    x={tx}
                    y={mid + 13}
                    fontSize={12}
                    fontFamily={FONT}
                    fill={c.textSecondary}
                    textAnchor={anchor}>
                    {money(n.value)} ({pct(n.value)})
                  </SvgText>
                )}
              </>
            )}
          </G>
        );
      })}
    </Svg>
  );

  return (
    <View style={{ gap: 8 }} onLayout={(e: LayoutChangeEvent) => setBoxWidth(e.nativeEvent.layout.width)}>
      <T variant="small">
        {sel
          ? `${sel.label}: ${money(sel.value)} (${pct(sel.value)}). Tap it again to show everything.`
          : `Tap a box to see its transactions and recategorize them.${boxWidth > 0 && boxWidth < MIN_WIDTH ? ' Swipe sideways to see it all →' : ''}`}
      </T>
      {boxWidth >= MIN_WIDTH ? (
        chart
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator contentContainerStyle={{ paddingRight: 4 }}>
          {chart}
        </ScrollView>
      )}
    </View>
  );
}
