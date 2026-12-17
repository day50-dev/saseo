// F-CATEGORIZE: cards moved into countries of their kinds, none on another, each country round its own cards, links
// into the countries a card also belongs to.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { ClusterChart } from "../../shared/canvas.ts";
import { type Box, categorizeLayout, countriesOf, separate } from "../../src/categorize.ts";

const chart: ClusterChart = {
  title: "By kind",
  placed: "group",
  groups: [{ name: "Ingredients", note: "" }, { name: "Tools", note: "" }, { name: "Techniques", note: "" }],
  items: [
    { name: "Eggs", what: "", ref: "egg", group: 0, x: 0, y: 0 },
    { name: "Butter", what: "", ref: "but", group: 0, x: 0, y: 0 },
    { name: "Milk", what: "", ref: "mil", group: 0, x: 0, y: 0 },
    { name: "Whisk", what: "", ref: "whi", group: 1, x: 0, y: 0, also: [2] },
    { name: "Sautéing", what: "", ref: "sau", group: 2, x: 0, y: 0 },
  ],
};
const boxes = () =>
  new Map<string, Box>([
    ["egg", { x: 5000, y: 100, w: 500, h: 300 }],
    ["but", { x: 0, y: 900, w: 500, h: 500 }],
    ["mil", { x: 300, y: 300, w: 500, h: 200 }],
    ["whi", { x: 900, y: 0, w: 500, h: 400 }],
    ["sau", { x: 200, y: 2000, w: 500, h: 250 }],
  ]);
const overlap = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

test("F-CATEGORIZE: each card in its kind's country, none overlapping, the countries apart", () => {
  const b = boxes();
  for (const m of categorizeLayout(chart, b)) b.set(m.id, { ...b.get(m.id)!, x: m.x, y: m.y });
  const ids = [...b.keys()];
  for (const p of ids) for (const q of ids) if (p < q) assert.ok(!overlap(b.get(p)!, b.get(q)!), `${p} and ${q} overlap`);
  const cs = countriesOf(chart, b);
  assert.deepEqual(cs.map((c) => [c.name, c.count]), [["Ingredients", 3], ["Tools", 1], ["Techniques", 1]]);
  for (const c of cs) for (const d of cs) if (c.g < d.g) assert.ok(!overlap(c, d), `${c.name} and ${d.name} overlap`);
  const inside = (box: Box, c: Box) => box.x >= c.x && box.y >= c.y && box.x + box.w <= c.x + c.w && box.y + box.h <= c.y + c.h;
  for (const it of chart.items) assert.ok(inside(b.get(it.ref!)!, cs[it.group]), `${it.name} inside ${cs[it.group].name}`);
  assert.deepEqual(cs[2].links.map((l) => l.ref), ["whi"], "the whisk is linked from Techniques too");
  assert.ok(cs[2].links[0].y + 52 <= cs[2].y + cs[2].h, "its link inside the country");
});

test("F-CATEGORIZE: a split kind lays its own kinds out under their names", () => {
  const split: ClusterChart = { ...chart, splits: { "0": { groups: [{ name: "In the fridge", note: "" }, { name: "In the cupboard", note: "" }], of: [0, 0, 1] } } };
  const b = boxes();
  for (const m of categorizeLayout(split, b)) b.set(m.id, { ...b.get(m.id)!, x: m.x, y: m.y });
  const c = countriesOf(split, b)[0];
  assert.deepEqual(c.subs.map((s) => s.name), ["In the fridge", "In the cupboard"]);
  for (const it of ["egg", "but", "mil"]) {
    const k = c.subs[split.splits!["0"].of[["egg", "but", "mil"].indexOf(it)]];
    assert.ok(b.get(it)!.x >= k.x && b.get(it)!.y >= k.y && b.get(it)!.x + b.get(it)!.w <= k.x + k.w && b.get(it)!.y + b.get(it)!.h <= k.y + k.h, `${it} inside its kind's border`);
  }
  assert.ok(!overlap(c.subs[0], c.subs[1]), "the two kinds' borders apart");
  for (const k of c.subs) assert.ok(k.x > c.x && k.y > c.y && k.x + k.w < c.x + c.w && k.y + k.h < c.y + c.h, `${k.name} inside the country`);
});

test("F-CATEGORIZE: four kinds of a split kind go two by two, near a square, not down one long column", () => {
  const four: ClusterChart = {
    title: "By kind",
    placed: "group",
    groups: [{ name: "Objects", note: "" }],
    items: Array.from({ length: 8 }, (_, i) => ({ name: `c${i}`, what: "", ref: `c${i}`, group: 0, x: 0, y: 0 })),
    splits: { "0": { groups: ["A", "B", "C", "D"].map((name) => ({ name, note: "" })), of: [0, 0, 1, 1, 2, 2, 3, 3] } },
  };
  const b = new Map<string, Box>(four.items.map((it, i) => [it.ref!, { x: 0, y: i * 900, w: 500, h: 800 }]));
  for (const m of categorizeLayout(four, b)) b.set(m.id, { ...b.get(m.id)!, x: m.x, y: m.y });
  const c = countriesOf(four, b)[0];
  const xs = new Set(c.subs.map((k) => k.x));
  const ys = new Set(c.subs.map((k) => k.y));
  assert.equal(xs.size, 2, "two columns");
  assert.equal(ys.size, 2, "two rows");
  for (const k of c.subs) for (const l of c.subs) if (k.name < l.name) assert.ok(!overlap(k, l), `${k.name} and ${l.name} apart`);
  assert.ok(c.w / c.h > 0.6 && c.w / c.h < 1.7, `near a square (${Math.round(c.w)}×${Math.round(c.h)})`);
});

test("F-CATEGORIZE: a country grown into the one below pushes it down, whole, just clear; nothing moves when nothing overlaps", () => {
  const laid = boxes();
  for (const m of categorizeLayout(chart, laid)) laid.set(m.id, { ...laid.get(m.id)!, x: m.x, y: m.y });
  assert.deepEqual(separate(chart, laid), [], "laid out, nothing overlaps, nothing moves");
  // A tall card arrives in Ingredients, under its mates, reaching down into whatever is below or beside.
  const grown = new Map(laid);
  const mates = ["egg", "but", "mil"].map((id) => grown.get(id)!);
  grown.set("but", { ...grown.get("but")!, w: grown.get("but")!.w + 3000 });
  assert.ok(countriesOf(chart, grown).some((a, i, cs) => cs.some((b, j) => j > i && overlap(a, b))), "it does overlap now");
  const moves = separate(chart, grown);
  assert.ok(moves.length > 0, "so something moves");
  for (const m of moves) grown.set(m.id, { ...grown.get(m.id)!, x: m.x, y: m.y });
  const cs = countriesOf(chart, grown);
  for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) assert.ok(!overlap(cs[i], cs[j]), `${cs[i].name} clear of ${cs[j].name}`);
  assert.ok(moves.every((m) => !["egg", "but", "mil"].includes(m.id)), "the grown country stays; the others move");
  assert.ok(mates.length === 3);
});
