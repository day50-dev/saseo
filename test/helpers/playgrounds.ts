// Playgrounds written by hand, the way the model is asked to write them: for tests, and to check
// that the box and its libraries (JSXGraph, D3) are enough for real cases (docs/PLAYGROUND.md).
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
      script: `const board = kit.board({ boundingbox: [-8, 10, 8, -10], axis: true });
const f = (x) => k.a * x * x + k.b * x + k.c;
const d = () => k.b * k.b - 4 * k.a * k.c;
board.create("functiongraph", [f], { strokeWidth: 2 });
const root = (s) => () => (-k.b + s * Math.sqrt(Math.max(0, d()))) / (2 * k.a);
const r1 = board.create("point", [root(-1), 0], { name: "", fixed: true, size: 3, color: kit.color.good });
const r2 = board.create("point", [root(1), 0], { name: "", fixed: true, size: 3, color: kit.color.good });
const low = board.create("point", [() => -k.b / (2 * k.a), () => f(-k.b / (2 * k.a))], { name: "lowest point", fixed: true, size: 3, color: kit.color.bad });
const follow = () => {
  const two = k.a !== 0 && d() > 0, one = k.a !== 0 && d() === 0;
  r1.setAttribute({ visible: two || one }); r2.setAttribute({ visible: two }); low.setAttribute({ visible: k.a !== 0 });
  board.update();
  if (k.a === 0) kit.say("Answers", k.b !== 0 ? kit.fmt(-k.c / k.b) + " (a = 0 makes it a straight line)" : "none to find: a and b are both 0");
  else if (d() < 0) kit.say("Answers", "none: the curve never reaches zero");
  else { const lo = Math.min(root(-1)(), root(1)()), hi = Math.max(root(-1)(), root(1)()); kit.say("Answers", two ? kit.fmt(lo) + " and " + kit.fmt(hi) : kit.fmt(lo) + " (just touches)"); }
};
follow();
return follow;`,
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
      script: `const board = kit.board({ boundingbox: [-3, 1.08, 62, -0.1], axis: true });
const xs = kit.range(0, 60, 61);
let ys = xs.map(() => 0);
const line = board.create("curve", [[0], [0]], { strokeWidth: 1.5 });
line.updateDataArray = function () { this.dataX = xs; this.dataY = ys; };
const follow = () => {
  let x = k.x0; ys = [x];
  for (let n = 1; n <= 60; n++) { x = k.r * x * (1 - x); ys.push(x); }
  board.update();
  const tail = []; let y = x;
  for (let i = 0; i < 64; i++) { y = k.r * y * (1 - y); tail.push(y.toFixed(4)); }
  const n = new Set(tail).size;
  kit.say("Where it ends up", n === 1 ? "settles at " + tail[0] : n <= 16 ? "repeats " + n + " values" : "never settles");
};
follow();
return follow;`,
    },
    {
      id: "cobweb",
      caption: "The cobweb: up to the curve, across to the diagonal, again.",
      height: 300,
      script: `const board = kit.board({ boundingbox: [-0.05, 1.05, 1.05, -0.05], axis: true, keepaspectratio: true });
board.create("functiongraph", [(x) => k.r * x * (1 - x), 0, 1], { strokeWidth: 2 });
board.create("functiongraph", [(x) => x, 0, 1], { strokeColor: kit.color.muted, dash: 2 });
const web = board.create("curve", [[0], [0]], { strokeColor: kit.color.series[1], strokeWidth: 1 });
web.updateDataArray = function () {
  let x = k.x0; const X = [x], Y = [0];
  for (let i = 0; i < 80; i++) { const y = k.r * x * (1 - x); X.push(x, y); Y.push(y, y); x = y; }
  this.dataX = X; this.dataY = Y;
};
board.update();
return () => board.update();`,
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
      script: `const W = kit.w, H = kit.h, svg = kit.svg();
const water = "rgba(70, 140, 210, 0.35)";
svg.append("rect").attr("width", W).attr("height", H).attr("fill", "rgba(120, 170, 90, 0.18)");
for (const [x, y, w, h] of [[0, H * 0.25, W, H * 0.12], [0, H * 0.63, W, H * 0.12], [W * 0.62, H * 0.37, W * 0.06, H * 0.26]])
  svg.append("rect").attr("x", x).attr("y", y).attr("width", w).attr("height", h).attr("fill", water);
const spot = { C: [W * 0.4, H * 0.1], A: [W * 0.33, H * 0.5], D: [W * 0.4, H * 0.9], B: [W * 0.84, H * 0.5] };
// Each bridge: where it is, which way it crosses, and the two land masses it joins.
const bridges = {
  a: [W * 0.2, H * 0.31, "v", "C", "A"], b: [W * 0.45, H * 0.31, "v", "C", "A"],
  c: [W * 0.2, H * 0.69, "v", "A", "D"], d: [W * 0.45, H * 0.69, "v", "A", "D"],
  e: [W * 0.84, H * 0.31, "v", "C", "B"], f: [W * 0.84, H * 0.69, "v", "B", "D"],
  g: [W * 0.65, H * 0.5, "h", "A", "B"],
};
const layer = svg.append("g");
const follow = () => {
  layer.selectAll("*").remove();
  const degree = { A: 0, B: 0, C: 0, D: 0 };
  for (const [id, [x, y, dir, p, q]] of Object.entries(bridges)) {
    const on = k[id], w = dir === "v" ? 18 : 48, h = dir === "v" ? 48 : 18;
    if (on) { degree[p]++; degree[q]++; }
    const hit = layer.append("g").style("cursor", "pointer").on("click", () => kit.set(id, !k[id]));
    hit.append("rect").attr("x", x - 28).attr("y", y - 28).attr("width", 56).attr("height", 56).attr("fill", "transparent");
    hit.append("rect").attr("x", x - w / 2).attr("y", y - h / 2).attr("width", w).attr("height", h)
      .attr("fill", on ? "#b08a5a" : "none").attr("stroke", on ? "none" : kit.color.muted);
    hit.append("text").text(id).attr("x", x + (dir === "v" ? 14 : 0)).attr("y", y + (dir === "v" ? 4 : -14))
      .attr("text-anchor", dir === "v" ? "start" : "middle").attr("fill", on ? kit.color.text : kit.color.muted);
  }
  for (const [name, [x, y]] of Object.entries(spot)) {
    const odd = degree[name] % 2 === 1, c = odd ? kit.color.bad : kit.color.text;
    layer.append("text").text(name).attr("x", x).attr("y", y).attr("text-anchor", "middle").attr("dominant-baseline", "middle")
      .attr("font-size", 22).attr("font-weight", 600).attr("fill", c);
    layer.append("text").text(degree[name] + " bridge" + (degree[name] === 1 ? "" : "s")).attr("x", x).attr("y", y + 18)
      .attr("text-anchor", "middle").attr("font-size", 11).attr("fill", odd ? c : kit.color.muted);
  }
  // A walk needs every bridge reachable from every other, and at most two land masses with an odd count.
  const used = Object.keys(degree).filter((n) => degree[n] > 0);
  const seen = new Set(used.slice(0, 1)), queue = used.slice(0, 1);
  while (queue.length) {
    const n = queue.pop();
    for (const [id, [, , , p, q]] of Object.entries(bridges)) if (k[id] && (p === n || q === n)) for (const m of [p, q]) if (!seen.has(m)) { seen.add(m); queue.push(m); }
  }
  const odd = used.filter((n) => degree[n] % 2 === 1);
  kit.say("Land masses with an odd number of bridges", odd.length);
  kit.say("Can you cross every bridge once?", !used.length ? "no bridges left" : seen.size < used.length ? "no: the bridges don't all connect" : odd.length === 0 ? "yes, and end where you started" : odd.length === 2 ? "yes, starting at " + odd[0] + " and ending at " + odd[1] : "no: more than two land masses have an odd count");
};
follow();
return follow;`,
    },
  ],
  tryThis: ["Take away one bridge. Which ones make a walk possible?", "Look at the red letters: a walk needs at most two."],
};
