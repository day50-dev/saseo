// Playgrounds written by hand, the way the model is asked to write them: for tests, and to check
// that the drawing kit is enough for real cases (docs/PLAYGROUND.md).
import type { Playground } from "../../shared/canvas.ts";

export const quadratic: Playground = {
  title: "The quadratic formula",
  caption: "Where the curve crosses zero is where the formula's answers are.",
  formula: "$$x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}$$",
  symbols: [
    { symbol: "$a$", meaning: "how steep the U is, and which way it opens" },
    { symbol: "$b$", meaning: "slides the U sideways and down" },
    { symbol: "$c$", meaning: "where the curve crosses the up-and-down axis" },
  ],
  knobs: [
    { id: "a", label: "a", meaning: "how steep, and which way the U opens", type: "range", min: -5, max: 5, step: 0.1, value: 1 },
    { id: "b", label: "b", meaning: "slides the U sideways", type: "range", min: -10, max: 10, step: 0.1, value: -2 },
    { id: "c", label: "c", meaning: "lifts or lowers the whole curve", type: "range", min: -10, max: 10, step: 0.1, value: -3 },
  ],
  views: [
    {
      id: "curve",
      height: 320,
      script: `const { a, b, c } = k;
const f = (x) => a * x * x + b * x + c;
const P = g.axes({ x: [-8, 8], y: [-10, 10], xLabel: "x", yLabel: "y" });
P.fn(f);
if (a !== 0) {
  const vx = -b / (2 * a), vy = f(vx), d = b * b - 4 * a * c;
  P.vline(vx, { color: g.color.muted });
  P.dot(vx, vy, { color: g.color.bad, label: "lowest point" });
  if (d >= 0) {
    const r1 = (-b - Math.sqrt(d)) / (2 * a), r2 = (-b + Math.sqrt(d)) / (2 * a);
    const lo = Math.min(r1, r2), hi = Math.max(r1, r2);
    P.dot(lo, 0, { color: g.color.good, label: g.fmt(lo, 2) });
    if (d > 0) P.dot(hi, 0, { color: g.color.good, label: g.fmt(hi, 2) });
    g.say("Answers", d > 0 ? g.fmt(lo) + " and " + g.fmt(hi) : g.fmt(lo) + " (just touches)");
  } else g.say("Answers", "none: the curve never reaches zero");
} else g.say("Answers", b !== 0 ? g.fmt(-c / b) + " (a = 0 makes it a straight line)" : "none to find: a and b are both 0");`,
    },
  ],
  readouts: [{ label: "Discriminant $b^2 - 4ac$", expr: "b^2 - 4*a*c", digits: 2 }],
  tryThis: ["Make c bigger until the answers disappear.", "Set a to 0 and watch the U flatten into a line."],
};

export const logistic: Playground = {
  title: "The logistic map",
  caption: "Each step, the population becomes r times itself times the room left.",
  formula: "$x_{n+1} = r\\,x_n(1 - x_n)$",
  knobs: [
    { id: "r", label: "r", meaning: "how hard the population grows", type: "range", min: 0, max: 4, step: 0.001, value: 2.8 },
    { id: "x0", label: "start", meaning: "where it starts, as a share of the most there can be", type: "range", min: 0.01, max: 0.99, step: 0.01, value: 0.2 },
  ],
  views: [
    {
      id: "series",
      caption: "Step by step.",
      height: 220,
      script: `const { r, x0 } = k;
let x = x0; const pts = [[0, x]];
for (let n = 1; n <= 60; n++) { x = r * x * (1 - x); pts.push([n, x]); }
const P = g.axes({ x: [0, 60], y: [0, 1], xLabel: "step", yLabel: "x" });
P.path(pts, { color: g.color.series[0], width: 1.5 });
P.points(pts, { r: 3 });
const tail = []; let y = x;
for (let i = 0; i < 64; i++) { y = r * y * (1 - y); tail.push(y.toFixed(4)); }
const n = new Set(tail).size;
g.say("Where it ends up", n === 1 ? "settles at " + tail[0] : n <= 16 ? "repeats " + n + " values" : "never settles");`,
    },
    {
      id: "cobweb",
      caption: "The cobweb: up to the curve, across to the diagonal, again.",
      height: 300,
      script: `const { r, x0 } = k;
const P = g.axes({ x: [0, 1], y: [0, 1], equal: true, xLabel: "x now", yLabel: "x next" });
P.fn((x) => r * x * (1 - x), { from: 0, to: 1 });
P.line(0, 0, 1, 1, { color: g.color.muted });
let x = x0; const pts = [[x, 0]];
for (let i = 0; i < 80; i++) { const y = r * x * (1 - x); pts.push([x, y], [y, y]); x = y; }
P.path(pts, { color: g.color.series[1], width: 1 });`,
    },
  ],
  tryThis: ["Push r past 3 and watch it split in two.", "Past about 3.57 it never settles. Try 3.83, where it calms down again."],
};

const BRIDGES = ["a", "b", "c", "d", "e", "f", "g"];
export const konigsberg: Playground = {
  title: "The seven bridges of Königsberg",
  caption: "Can you walk across every bridge exactly once? Click a bridge to take it away or put it back.",
  knobs: BRIDGES.map((id) => ({ id, label: `Bridge ${id}`, type: "switch" as const, value: true })),
  views: [
    {
      id: "town",
      height: 340,
      script: `const W = g.w, H = g.h;
const water = "rgba(70, 140, 210, 0.35)", land = "rgba(120, 170, 90, 0.18)";
g.rect(0, 0, W, H, { fill: land });
g.rect(0, H * 0.25, W, H * 0.12, { fill: water });
g.rect(0, H * 0.63, W, H * 0.12, { fill: water });
g.rect(W * 0.62, H * 0.37, W * 0.06, H * 0.26, { fill: water });
const spot = { C: [W * 0.4, H * 0.1], A: [W * 0.33, H * 0.5], D: [W * 0.4, H * 0.9], B: [W * 0.84, H * 0.5] };
// Each bridge: where it is, which way it crosses, and the two land masses it joins.
const bridges = {
  a: [W * 0.2, H * 0.31, "v", "C", "A"], b: [W * 0.45, H * 0.31, "v", "C", "A"],
  c: [W * 0.2, H * 0.69, "v", "A", "D"], d: [W * 0.45, H * 0.69, "v", "A", "D"],
  e: [W * 0.84, H * 0.31, "v", "C", "B"], f: [W * 0.84, H * 0.69, "v", "B", "D"],
  g: [W * 0.65, H * 0.5, "h", "A", "B"],
};
const degree = { A: 0, B: 0, C: 0, D: 0 };
for (const [id, [x, y, dir, p, q]] of Object.entries(bridges)) {
  const on = k[id], w = dir === "v" ? 18 : 48, h = dir === "v" ? 48 : 18;
  if (on) { degree[p]++; degree[q]++; }
  g.rect(x - w / 2, y - h / 2, w, h, on ? { fill: "#b08a5a" } : { stroke: g.color.muted, width: 1 });
  g.text(id, x + (dir === "v" ? 14 : 0), y + (dir === "v" ? 4 : -14), { color: on ? g.color.text : g.color.muted, size: 13, align: dir === "v" ? "left" : "center" });
}
for (const [name, [x, y]] of Object.entries(spot)) {
  const odd = degree[name] % 2 === 1;
  g.text(name, x, y, { size: 22, bold: true, align: "center", baseline: "middle", color: odd ? g.color.bad : g.color.text });
  g.text(degree[name] + " bridge" + (degree[name] === 1 ? "" : "s"), x, y + 18, { size: 11, align: "center", baseline: "middle", color: odd ? g.color.bad : g.color.muted });
}
g.onPointer((px, py, kind) => {
  if (kind !== "down") return;
  for (const [id, [x, y]] of Object.entries(bridges)) if (Math.hypot(px - x, py - y) < 28) return g.set(id, !k[id]);
});
// A walk needs every bridge reachable from every other, and at most two land masses with an odd count.
const used = Object.keys(degree).filter((n) => degree[n] > 0);
const seen = new Set(used.slice(0, 1)), queue = used.slice(0, 1);
while (queue.length) { const n = queue.pop(); for (const [id, [, , , p, q]] of Object.entries(bridges)) if (k[id] && (p === n || q === n)) for (const m of [p, q]) if (!seen.has(m)) { seen.add(m); queue.push(m); } }
const odd = used.filter((n) => degree[n] % 2 === 1);
g.say("Land masses with an odd number of bridges", odd.length);
g.say("Can you cross every bridge once?", !used.length ? "no bridges left" : seen.size < used.length ? "no: the bridges don't all connect" : odd.length === 0 ? "yes, and end where you started" : odd.length === 2 ? "yes, starting at " + odd[0] + " and ending at " + odd[1] : "no: more than two land masses have an odd count");`,
    },
  ],
  tryThis: ["Take away one bridge. Which ones make a walk possible?", "Look at the red letters: a walk needs at most two."],
};
