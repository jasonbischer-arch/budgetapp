import { layoutSankey, ribbonPath } from "../src/lib/sankey.ts";

const assert = (c: unknown, m: string) => { if (!c) throw new Error("FAIL: " + m); console.log("ok -", m); };
const near = (a: number, b: number) => Math.abs(a - b) < 0.01;

const nodes = [
  { id: "pay", label: "Paychecks", column: 0, color: "#0EA5E9" },
  { id: "inc", label: "Income", column: 1, color: "#0EA5E9" },
  { id: "save", label: "Left over", column: 2, color: "#10B981" },
  { id: "fixed", label: "Bills", column: 2, color: "#6366F1" },
  { id: "mort", label: "Mortgage", column: 3, color: "#8B5CF6" },
  { id: "util", label: "Utilities", column: 3, color: "#6366F1" },
];
const links = [
  { source: "pay", target: "inc", value: 4200 },
  { source: "inc", target: "save", value: 480 },
  { source: "inc", target: "fixed", value: 3720 },
  { source: "fixed", target: "mort", value: 3000 },
  { source: "fixed", target: "util", value: 720 },
];
const L = layoutSankey({ nodes, links, width: 600, height: 400, gap: 10 });
const n = (id: string) => L.nodes.find((x) => x.id === id)!;
assert(near(n("inc").height, n("save").height + n("fixed").height), "income box = what flows out of it");
assert(near(n("fixed").height, n("mort").height + n("util").height), "bills box = its categories");
assert(n("save").y < n("fixed").y && near(n("fixed").y, n("save").y + n("save").height + 10), "boxes stack in order with a gap");
const toMort = L.links.find((l) => l.target === "mort")!;
const toUtil = L.links.find((l) => l.target === "util")!;
assert(near(toMort.y0, n("fixed").y) && near(toUtil.y0, n("fixed").y + toMort.thickness), "ribbons leave a box stacked top to bottom");
assert(near(toMort.y1, n("mort").y), "a ribbon enters its target at the top");
assert(n("mort").x > n("fixed").x && n("pay").x === 0, "columns go left to right");
assert(ribbonPath(toMort).startsWith("M") && ribbonPath(toMort).endsWith("Z"), "ribbon path is a closed shape");
