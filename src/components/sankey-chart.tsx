// Sankey ("money flow") chart: where money came from, and the categories it
// went to, as ribbons whose thickness is the amount. Tap a box to list
// its transactions. Sized to fit the screen: on a phone the middle "hub"
// column is folded away so it fits the width without scrolling.
import { useState } from 'react';
import { LayoutChangeEvent, useWindowDimensions, View } from 'react-native';
import Svg, { Defs, G, LinearGradient, Path, Rect, Stop, Text as SvgText } from 'react-native-svg';

import { T } from '@/components/ui';
import { useTheme } from '@/hooks/use-theme';
import { money, moneyWhole } from '@/lib/format';
import { layoutSankey, ribbonPath, SankeyLink, SankeyNode } from '@/lib/sankey';

const FONT = 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, system-ui, sans-serif';
const COMPACT_BELOW = 640;

/** Folds a pass-through node away: each way in is split across each way out. */
function foldHub(nodes: SankeyNode[], links: SankeyLink[], hub: string) {
  const hubNode = nodes.find((n) => n.id === hub);
  if (!hubNode) return { nodes, links };
  const ins = links.filter((l) => l.target === hub);
  const outs = links.filter((l) => l.source === hub);
  const total = ins.reduce((s, l) => s + l.value, 0);
  if (total <= 0) return { nodes, links };
  const merged: SankeyLink[] = links.filter((l) => l.source !== hub && l.target !== hub);
  for (const i of ins)
    for (const o of outs) merged.push({ source: i.source, target: o.target, value: (i.value * o.value) / total });
  return {
    nodes: nodes
      .filter((n) => n.id !== hub)
      .map((n) => (n.column > hubNode.column ? { ...n, column: n.column - 1 } : n)),
    links: merged,
  };
}

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, Math.max(1, n - 1)) + '…' : s);

/** Breaks a label into at most `max` lines of about `n` characters. */
function wrap(s: string, n: number, max: number): string[] {
  const lines: string[] = [];
  let cur = '';
  for (const w of s.split(' ')) {
    if (!cur) cur = w;
    else if ((cur + ' ' + w).length <= n) cur += ' ' + w;
    else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  if (lines.length <= max) return lines.map((l) => clip(l, n));
  const kept = lines.slice(0, max);
  kept[max - 1] = clip(lines.slice(max - 1).join(' '), n);
  return kept.map((l) => clip(l, n));
}

export function SankeyChart({
  nodes: allNodes,
  links: allLinks,
  total,
  hub,
  onSelect,
  selected: controlled,
}: {
  nodes: SankeyNode[];
  links: SankeyLink[];
  /** What 100% is (e.g. income). */
  total: number;
  /** A pass-through node (e.g. "Income") that's left out on small screens. */
  hub?: string;
  /** Called with the tapped box's id (null when it's tapped again to clear). */
  onSelect?: (id: string | null) => void;
  /** The highlighted box, when the parent keeps track of it. */
  selected?: string | null;
}) {
  const c = useTheme();
  const win = useWindowDimensions();
  const [width, setWidth] = useState(0);
  const [own, setOwn] = useState<string | null>(null);
  const compact = width > 0 && width < COMPACT_BELOW;
  const { nodes, links } = compact && hub ? foldHub(allNodes, allLinks, hub) : { nodes: allNodes, links: allLinks };
  const picked = controlled === undefined ? own : controlled;
  // A box that's gone (filters changed) isn't highlighted.
  const selected = picked && nodes.some((n) => n.id === picked) ? picked : null;

  const fs = compact ? 10.5 : 11.5;
  // Small boxes get a one-line label ("Shopping $455 (3%)"), so they can be short.
  const minH = compact ? 24 : 17;
  const gap = compact ? 4 : 3;
  const busiest = Math.max(1, ...[0, 1, 2, 3, 4].map((col) => nodes.filter((n) => n.column === col).length));
  // Fit the screen (about 70% of the window), with room for every label
  // plus enough left over for the flows to read.
  const base = busiest * (minH + gap);
  // About 80% of the window, so it fits a laptop screen, but never cramped.
  const h = Math.round(Math.min(Math.max(win.height * 0.8, base + 120), base * 1.8));
  const nodeWidth = compact ? 10 : 12;
  // Last column's labels go to the right of its boxes; reserve room for them.
  const labelW = compact ? Math.min(150, width * 0.4) : Math.min(250, width * 0.22);
  const lastX = Math.max(0, width - labelW - nodeWidth);
  const L =
    width > 0
      ? layoutSankey({ nodes, links, width, height: h, nodeWidth, gap, minNodeHeight: minH, lastColumnX: lastX })
      : null;
  const lastCol = L ? Math.max(0, ...L.nodes.map((n) => n.column)) : 0;
  const colGap = L && lastCol > 0 ? lastX / lastCol - nodeWidth - 12 : 200;
  const touches = (l: { source: string; target: string }) =>
    !selected || l.source === selected || l.target === selected;
  const pct = (v: number) => (total > 0 ? `${Math.round((v / total) * 100)}%` : '');
  const sel = L?.nodes.find((n) => n.id === selected);
  const fmt = compact ? moneyWhole : money;

  return (
    <View style={{ gap: 6 }} onLayout={(e: LayoutChangeEvent) => setWidth(Math.floor(e.nativeEvent.layout.width))}>
      <T variant="small">
        {sel
          ? `${sel.label}: ${money(sel.value)} (${pct(sel.value)}). Tap it again to show everything.`
          : 'Tap a box to see its transactions and recategorize them.'}
      </T>
      {L && (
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
            const last = n.column === lastCol;
            const tx = n.x + nodeWidth + 6;
            const room = last ? labelW - 8 : colGap;
            const chars = Math.max(4, Math.floor(room / (fs * 0.56)));
            const mid = n.y + n.height / 2;
            const lh = fs + 2;
            // Name (wrapped if the box is tall enough) and the amount under it.
            const fitLines = Math.max(1, Math.floor((n.height + 4) / lh));
            const two = fitLines >= 2;
            const dim =
              selected &&
              selected !== n.id &&
              !L.links.some((l) => touches(l) && (l.source === n.id || l.target === n.id));
            const amount = `${fmt(n.value)}${compact ? '' : ` (${pct(n.value)})`}`;
            const lines = two
              ? [...wrap(n.label, chars, Math.min(3, fitLines - 1)), clip(amount, chars)]
              : [clip(`${n.label}  ${moneyWhole(n.value)}${compact ? '' : ` (${pct(n.value)})`}`, chars)];
            const top = mid - (lines.length * lh) / 2 - 1;
            return (
              <G
                key={n.id}
                opacity={dim ? 0.35 : 1}
                onPress={() => {
                  const next = selected === n.id ? null : n.id;
                  setOwn(next);
                  onSelect?.(next);
                }}>
                <Rect x={n.x} y={n.y} width={nodeWidth} height={Math.max(2, n.height)} rx={3} fill={n.color} />
                {lines.map((line, i) => (
                  <SvgText
                    key={i}
                    x={tx}
                    y={top + fs + i * lh}
                    fontSize={fs}
                    fontWeight={i < lines.length - 1 || !two ? '600' : '400'}
                    fontFamily={FONT}
                    fill={two && i === lines.length - 1 ? c.textSecondary : c.text}>
                    {line}
                  </SvgText>
                ))}
              </G>
            );
          })}
        </Svg>
      )}
    </View>
  );
}
