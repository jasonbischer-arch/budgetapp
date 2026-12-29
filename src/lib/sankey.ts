// Sankey layout: columns of boxes (nodes) joined by ribbons (links) whose
// thickness is the amount of money. Pure functions so they're testable.

export interface SankeyNode {
  id: string;
  label: string;
  column: number;
  color: string;
}

export interface SankeyLink {
  source: string;
  target: string;
  value: number;
}

export interface PlacedNode extends SankeyNode {
  value: number;
  x: number;
  y: number;
  height: number;
}

export interface PlacedLink extends SankeyLink {
  /** Top of the ribbon where it leaves the source and where it enters the target. */
  y0: number;
  y1: number;
  thickness: number;
  x0: number;
  x1: number;
  color0: string;
  color1: string;
}

/**
 * Places nodes in their columns (in the order given), sized by the larger of
 * what flows in and what flows out, with `gap` between nodes, and stacks the
 * links in each node in the order of the nodes they connect to.
 */
export function layoutSankey(opts: {
  nodes: SankeyNode[];
  links: SankeyLink[];
  width: number;
  height: number;
  nodeWidth?: number;
  gap?: number;
  /** Boxes are at least this tall (room for a label), even for small amounts. */
  minNodeHeight?: number;
  /** Where the last column's boxes sit (leaves room for labels to their right). */
  lastColumnX?: number;
}) {
  const { width, height } = opts;
  const minH = opts.minNodeHeight ?? 0;
  const nodeWidth = opts.nodeWidth ?? 14;
  const gap = opts.gap ?? 10;
  const links = opts.links.filter((l) => l.value > 0.005);
  const inflow = new Map<string, number>();
  const outflow = new Map<string, number>();
  for (const l of links) {
    outflow.set(l.source, (outflow.get(l.source) ?? 0) + l.value);
    inflow.set(l.target, (inflow.get(l.target) ?? 0) + l.value);
  }
  const value = (id: string) => Math.max(inflow.get(id) ?? 0, outflow.get(id) ?? 0);
  const nodes = opts.nodes.filter((n) => value(n.id) > 0.005);
  const columns = Math.max(...nodes.map((n) => n.column)) + 1;
  // One scale for every column: the fullest column (values + gaps + the
  // boxes held at the minimum height) fits the height.
  let scale = Infinity;
  for (let c = 0; c < columns; c++) {
    const col = nodes.filter((n) => n.column === c);
    const room = height - gap * (col.length - 1);
    let k = col.reduce((s, n) => s + value(n.id), 0);
    if (k <= 0) continue;
    let sc = room / k;
    for (let i = 0; i < 4 && minH > 0; i++) {
      const small = col.filter((n) => value(n.id) * sc < minH);
      const big = col.reduce((s, n) => s + (value(n.id) * sc < minH ? 0 : value(n.id)), 0);
      if (!small.length || big <= 0) break;
      sc = Math.max(0, room - small.length * minH) / big;
      k = big;
    }
    scale = Math.min(scale, sc);
  }
  if (!Number.isFinite(scale)) scale = 0;
  const lastX = opts.lastColumnX ?? width - nodeWidth;
  const colX = (c: number) => (columns === 1 ? 0 : (c * lastX) / (columns - 1));
  const placed: PlacedNode[] = [];
  for (let c = 0; c < columns; c++) {
    let y = 0;
    for (const n of nodes.filter((x) => x.column === c)) {
      const h = Math.max(minH, value(n.id) * scale);
      placed.push({ ...n, value: value(n.id), x: colX(c), y, height: h });
      y += h + gap;
    }
  }
  const byId = new Map(placed.map((n) => [n.id, n]));
  const order = new Map(placed.map((n, i) => [n.id, i]));
  const outY = new Map(placed.map((n) => [n.id, n.y]));
  const inY = new Map(placed.map((n) => [n.id, n.y]));
  const sorted = [...links]
    .filter((l) => byId.has(l.source) && byId.has(l.target))
    .sort((a, b) => order.get(a.source)! - order.get(b.source)! || order.get(a.target)! - order.get(b.target)!);
  const placedLinks: PlacedLink[] = [];
  // Leaving: stack in target order. Entering: stack in source order.
  const out: PlacedLink[] = sorted.map((l) => {
    const s = byId.get(l.source)!;
    const t = byId.get(l.target)!;
    const thickness = l.value * scale;
    const y0 = outY.get(s.id)!;
    outY.set(s.id, y0 + thickness);
    return { ...l, y0, y1: 0, thickness, x0: s.x + nodeWidth, x1: t.x, color0: s.color, color1: t.color };
  });
  for (const l of [...out].sort(
    (a, b) => order.get(a.target)! - order.get(b.target)! || order.get(a.source)! - order.get(b.source)!,
  )) {
    l.y1 = inY.get(l.target)!;
    inY.set(l.target, l.y1 + l.thickness);
    placedLinks.push(l);
  }
  return { nodes: placed, links: out, nodeWidth, scale };
}

/** SVG path for a ribbon: top edge curve, down, bottom edge curve back. */
export function ribbonPath(l: PlacedLink): string {
  const xm = (l.x0 + l.x1) / 2;
  const a = l.y0;
  const b = l.y1;
  const h = l.thickness;
  return `M${l.x0},${a} C${xm},${a} ${xm},${b} ${l.x1},${b} L${l.x1},${b + h} C${xm},${b + h} ${xm},${a + h} ${l.x0},${a + h} Z`;
}
