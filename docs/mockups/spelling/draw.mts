// Draws a spelling (a piece written in the letters of docs/SHAPES.md) with those letters and nothing else.
// Layout is mechanical, from the letters: what a letter says decides where things go, so the same spelling
// always draws the same way. Holes (return, correspond, hole) aren't drawn: they're listed under the drawing.
// Run: node --import tsx docs/mockups/spelling/draw.mts <spelling.json> <out.html> [title]
import { readFileSync, writeFileSync } from "node:fs";

type L = Record<string, unknown> & { letter: string };
type N = { id: string; name: string; says?: string };
const [, , SRC, OUT, TITLE = ""] = process.argv;
const sp = JSON.parse(readFileSync(SRC, "utf8")) as { nodes: N[]; letters: L[]; glance?: string };
const nodes = new Map(sp.nodes.map((n) => [n.id, n]));
const ids = (v: unknown): string[] => (Array.isArray(v) ? v : [v]).filter((x): x is string => typeof x === "string" && nodes.has(x));
const one = (v: unknown) => ids(v)[0];
const LET = sp.letters.filter((l) => l && typeof l.letter === "string");

// ---- Structure: the letters that place things one under another.
const edges: { from: string; to: string; letter: string }[] = [];
for (const l of LET) {
  if (l.letter === "story" && one(l.from) && one(l.to)) edges.push({ from: one(l.from)!, to: one(l.to)!, letter: "story" });
  if ((l.letter === "fork" || l.letter === "bus") && one(l.from)) for (const t of ids(l.to)) edges.push({ from: one(l.from)!, to: t, letter: l.letter });
  if (l.letter === "y" && one(l.to)) for (const f of ids(l.from)) edges.push({ from: f, to: one(l.to)!, letter: "y" });
  if (l.letter === "steps" && one(l.of)) for (const t of ids(l.steps)) edges.push({ from: one(l.of)!, to: t, letter: "steps" });
}
const placed = new Set(edges.flatMap((e) => [e.from, e.to]));
// Said beside or under a thing, and nothing else: drawn with it, not in a row of its own.
const under = new Map<string, string[]>(); // describe
const beside = new Map<string, string[]>(); // aside
const satellite = new Set<string>();
for (const l of LET) {
  if (l.letter !== "describe" && l.letter !== "aside") continue;
  const of = one(l.of);
  if (!of) continue;
  const m = l.letter === "describe" ? under : beside;
  for (const b of ids(l.by)) if (!placed.has(b) && b !== of) (m.set(of, [...(m.get(of) ?? []), b]), satellite.add(b));
}
// Placed in time: one row, in order, on the timeline.
const axisAt = new Map<string, string>();
for (const l of LET) if (l.letter === "axis" && Array.isArray(l.at)) for (const a of l.at as { node: string; when: string }[]) if (nodes.has(a.node)) axisAt.set(a.node, String(a.when));
const axis = [...axisAt.keys()].sort((a, b) => parseInt(axisAt.get(a)!) - parseInt(axisAt.get(b)!) || sp.nodes.findIndex((n) => n.id === a) - sp.nodes.findIndex((n) => n.id === b));
for (const a of axis) placed.add(a);
for (const l of LET)
  if ((l.letter === "describe" || l.letter === "aside") && one(l.of))
    for (const b of ids(l.by)) if (placed.has(b) && b !== one(l.of)) edges.push({ from: one(l.of)!, to: b, letter: "below" });
// Set against each other: side by side.
const versus = LET.filter((l) => l.letter === "versus" && one(l.a) && one(l.b)).map((l) => [one(l.a)!, one(l.b)!] as const);
for (const [a, b] of versus) (placed.add(a), placed.add(b));
for (const n of sp.nodes) if (!placed.has(n.id) && !satellite.has(n.id)) placed.add(n.id);

// ---- Rows: the longest path down; the timeline is one row; a versus pair shares a row.
const rank = new Map<string, number>([...placed].map((id) => [id, 0]));
const inAxis = new Set(axis);
for (let pass = 0; pass < 60; pass++) {
  let moved = false;
  for (const e of edges) {
    if (e.letter === "story" && inAxis.has(e.from) && inAxis.has(e.to)) continue;
    if (!rank.has(e.from) || !rank.has(e.to)) continue;
    if (rank.get(e.to)! < rank.get(e.from)! + 1) (rank.set(e.to, rank.get(e.from)! + 1), (moved = true));
  }
  if (axis.length) {
    const r = Math.max(...axis.map((a) => rank.get(a)!));
    for (const a of axis) if (rank.get(a) !== r) (rank.set(a, r), (moved = true));
  }
  for (const [a, b] of versus) {
    const r = Math.max(rank.get(a)!, rank.get(b)!);
    if (rank.get(a) !== r || rank.get(b) !== r) (rank.set(a, r), rank.set(b, r), (moved = true));
  }
  if (!moved) break;
}
const rows: string[][] = [];
for (const [id, r] of rank) (rows[r] ??= []).push(id);
const order = (id: string) => sp.nodes.findIndex((n) => n.id === id);
rows.forEach((row) => row.sort((a, b) => order(a) - order(b)));

// ---- Sizes.
const W = 230, GAP = 70, ROWGAP = 96, ASIDE_W = 200;
const wrap = (t: string, n: number) =>
  t.split(/\s+/).reduce<string[]>((ls, w) => {
    if (ls.length && (ls[ls.length - 1] + " " + w).length <= n) ls[ls.length - 1] += " " + w;
    else ls.push(w);
    return ls;
  }, []);
const boxH = (id: string) => (axisAt.has(id) ? 16 : 0) + 16 + wrap(nodes.get(id)!.name, 23).length * 18 + wrap(nodes.get(id)!.says ?? "", 31).length * 16 + 10;
const lineH = (id: string) => (wrap(`${nodes.get(id)!.name}: ${nodes.get(id)!.says ?? ""}`, 30).length * 15 + 6);
const underH = (id: string) => ((under.get(id) ?? []).length ? 14 + (under.get(id) ?? []).reduce((s, b) => s + lineH(b), 0) : 0);
const asideH = (id: string) => (beside.get(id) ?? []).reduce((s, b) => s + lineH(b) + 4, 0);
const colW = (id: string) => W + ((beside.get(id) ?? []).length ? ASIDE_W + 40 : 0);

// Rows ordered by where their parents sit, two sweeps, then each versus pair made adjacent.
const pos = new Map<string, { x: number; y: number; h: number }>();
const layoutRow = (row: string[], y: number) => {
  const width = row.reduce((s, id) => s + colW(id), 0) + GAP * (row.length - 1);
  let x = -width / 2;
  for (const id of row) (pos.set(id, { x, y, h: boxH(id) }), (x += colW(id) + GAP));
};
let y = 0;
const rowY: number[] = [];
rows.forEach((row, r) => {
  rowY[r] = y;
  layoutRow(row, y);
  y += Math.max(...row.map((id) => Math.max(boxH(id) + underH(id), asideH(id)))) + ROWGAP;
});
for (let sweep = 0; sweep < 4; sweep++)
  rows.forEach((row, r) => {
    if (!r) return;
    const bary = (id: string) => {
      const ps = edges.filter((e) => e.to === id && pos.has(e.from)).map((e) => pos.get(e.from)!.x + W / 2);
      return ps.length ? ps.reduce((a, b) => a + b, 0) / ps.length : pos.get(id)!.x;
    };
    if (!row.some((id) => inAxis.has(id))) row.sort((a, b) => bary(a) - bary(b));
    else row.sort((a, b) => (inAxis.has(a) && inAxis.has(b) ? axis.indexOf(a) - axis.indexOf(b) : inAxis.has(a) ? -1 : inAxis.has(b) ? 1 : 0));
    for (const [a, b] of versus) {
      const ia = row.indexOf(a), ib = row.indexOf(b);
      if (ia >= 0 && ib >= 0 && Math.abs(ia - ib) !== 1) (row.splice(ib, 1), row.splice(row.indexOf(a) + 1, 0, b));
    }
    layoutRow(row, rowY[r]);
  });
rows[0] && versus.forEach(([a, b]) => {
  const row = rows[0];
  const ia = row.indexOf(a), ib = row.indexOf(b);
  if (ia >= 0 && ib >= 0 && Math.abs(ia - ib) !== 1) (row.splice(ib, 1), row.splice(row.indexOf(a) + 1, 0, b), layoutRow(row, rowY[0]));
});

// ---- Drawing, letter by letter.
const LINE = "#1f3b63", STORY = "#4a7fc1", GREY = "#9a978d";
const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const T = (x: number, y: number, t: string, o: { size?: number; w?: number; c?: string; a?: string } = {}) =>
  `<text x="${x}" y="${y}" style="font-size:${o.size ?? 14}px;font-weight:${o.w ?? 400};fill:${o.c ?? "#1d1d1b"}"${o.a ? ` text-anchor="${o.a}"` : ""}>${esc(t)}</text>`;
let back = "", front = "";
const P = (d: string, w: number, c = LINE) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}"/>`;
const headDown = (x: number, y: number, c = LINE) => `<path d="M${x - 5} ${y - 9} L${x + 5} ${y - 9} L${x} ${y} Z" fill="${c}"/>`;
const headRight = (x: number, y: number) => `<path d="M${x - 9} ${y - 5} L${x - 9} ${y + 5} L${x} ${y} Z" fill="${LINE}"/>`;
const storyDown = (x: number, y0: number, y1: number) => {
  const k = (y1 - y0) / 40;
  return `<polygon points="${[[0, 7], [26, 7], [26, 0], [40, 12], [26, 24], [26, 17], [0, 17]].map(([a, b]) => `${x - 12 + b},${y0 + a * k}`).join(" ")}" fill="${STORY}" stroke="${LINE}" stroke-width="1"/>`;
};
const top = (id: string) => ({ x: pos.get(id)!.x + W / 2, y: pos.get(id)!.y });
const bottom = (id: string) => ({ x: pos.get(id)!.x + W / 2, y: pos.get(id)!.y + pos.get(id)!.h + underH(id) });
const notDrawn: string[] = [];
const nm = (id: string) => nodes.get(id)?.name ?? id;

// The timeline: one grey line through the row, behind it.
if (axis.length > 1) {
  const a = pos.get(axis[0])!, b = pos.get(axis.at(-1)!)!;
  back += P(`M${a.x - 20} ${a.y + 30} H${b.x + W + 20}`, 5, GREY);
}
for (const l of LET) {
  if (l.letter === "story") {
    const f = one(l.from), t = one(l.to);
    if (!f || !t || !pos.has(f) || !pos.has(t)) continue;
    if (inAxis.has(f) && inAxis.has(t)) continue; // the timeline carries it
    const a = bottom(f), b = top(t);
    if (Math.abs(a.x - b.x) < 30 && b.y > a.y) front += storyDown(a.x, a.y + 8, b.y - 8);
    else front += P(`M${a.x} ${a.y} C${a.x} ${(a.y + b.y) / 2}, ${b.x} ${(a.y + b.y) / 2}, ${b.x} ${b.y - 9}`, 1.6) + headDown(b.x, b.y);
  }
  if (l.letter === "describe" || l.letter === "aside") {
    const of = one(l.of);
    const bs = ids(l.by).filter((b) => pos.has(b) && of && pos.has(of));
    if (!of || !bs.length) continue;
    const a = pos.get(of)!;
    const sx = a.x + W, sy = a.y + 24;
    for (const b of bs) {
      const t = top(b);
      front += P(`M${sx} ${sy} H${sx + 12} Q${sx + 26} ${sy} ${sx + 26} ${sy + 16} V${t.y - 26} Q${sx + 26} ${t.y - 18} ${t.x} ${t.y - 18} V${t.y - 9}`, 1.4) + headDown(t.x, t.y);
    }
  }
  if (l.letter === "fork") {
    const f = one(l.from);
    if (!f || !pos.has(f)) continue;
    const a = bottom(f);
    front += P(`M${a.x} ${a.y} V${a.y + 18}`, 3);
    for (const t of ids(l.to).filter((t) => pos.has(t))) {
      const b = top(t);
      front += P(`M${a.x} ${a.y + 18} C${a.x} ${a.y + 44}, ${b.x} ${a.y + 30}, ${b.x} ${b.y - 9}`, 1.6) + headDown(b.x, b.y);
    }
  }
  if (l.letter === "bus" || l.letter === "steps") {
    const f = one(l.from ?? l.of);
    const ts = ids(l.letter === "bus" ? l.to : l.steps).filter((t) => pos.has(t));
    if (!f || !pos.has(f) || !ts.length) continue;
    const a = bottom(f);
    const busY = Math.min(...ts.map((t) => top(t).y)) - 30;
    const xs = ts.map((t) => top(t).x);
    const w = l.letter === "bus" ? 3.5 : 2.2;
    front += P(`M${a.x} ${a.y} V${busY}`, w) + P(`M${Math.min(a.x, ...xs)} ${busY} H${Math.max(a.x, ...xs)}`, w);
    ts.forEach((t, i) => {
      const b = top(t);
      front += P(`M${b.x} ${busY} V${b.y - 9}`, w) + headDown(b.x, b.y);
      if (l.letter === "steps") front += T(pos.get(t)!.x - 18, b.y + 20, String(i + 1), { w: 700, size: 20, c: LINE });
    });
  }
  if (l.letter === "y") {
    const t = one(l.to);
    const fs = ids(l.from).filter((f) => pos.has(f));
    if (!t || !pos.has(t) || !fs.length) continue;
    const b = top(t);
    const jy = b.y - 34;
    for (const f of fs) front += P(`M${bottom(f).x} ${bottom(f).y} L${b.x} ${jy}`, 1.6);
    front += P(`M${b.x} ${jy} V${b.y - 9}`, 1.6) + headDown(b.x, b.y);
  }
  if (l.letter === "versus") {
    const a = one(l.a), b = one(l.b);
    if (!a || !b || !pos.has(a) || !pos.has(b)) continue;
    const [p, q] = pos.get(a)!.x < pos.get(b)!.x ? [a, b] : [b, a];
    if (rank.get(a) !== rank.get(b)) { notDrawn.push(`versus between “${nm(a)}” and “${nm(b)}” (not on one row)`); continue; }
    front += T((pos.get(p)!.x + colW(p) + pos.get(q)!.x) / 2, pos.get(p)!.y + 24, "vs", { w: 700, size: 15, c: LINE, a: "middle" });
  }
  if (l.letter === "return" || l.letter === "correspond" || l.letter === "hole") {
    const what =
      l.letter === "return" ? `return from “${nm(one(l.from) ?? "")}” to “${nm(one(l.to) ?? "")}”`
      : l.letter === "correspond" ? `correspondence: ${(Array.isArray(l.pairs) ? (l.pairs as string[][]) : []).map((p) => `${nm(p[0])} ≈ ${nm(p[1])}`).join("; ")}`
      : `hole: ${String(l.says ?? "")}`;
    notDrawn.push(what);
  }
}

// Boxes, then what's said under them (the description bend) and beside them (the aside bend).
for (const [id, p] of pos) {
  const n = nodes.get(id)!;
  front += `<rect x="${p.x}" y="${p.y}" width="${W}" height="${p.h}" rx="3" fill="#fff" stroke="#bdb9ad" stroke-width="1.3"/>`;
  let ty = p.y + 20;
  if (axisAt.has(id)) (front += T(p.x + 12, ty - 2, axisAt.get(id)!, { size: 11.5, w: 700, c: "#6b6a64" })), (ty += 16);
  for (const line of wrap(n.name, 23)) (front += T(p.x + 12, ty, line, { w: 700 })), (ty += 18);
  for (const line of wrap(n.says ?? "", 31)) (front += T(p.x + 12, ty - 2, line, { size: 12.5, c: "#55544e" })), (ty += 16);
  const us = under.get(id) ?? [];
  if (us.length) {
    const bx = p.x + 18, by = p.y + p.h;
    front += P(`M${bx + 12} ${by} L${bx} ${by + 12}`, 1.6);
    let ly = by + 14;
    const last = us.reduce((s, b) => s + lineH(b), 0) - lineH(us.at(-1)!) + 9;
    front += P(`M${bx} ${by + 12} V${by + 14 + last}`, 1.2);
    for (const b of us) {
      front += P(`M${bx} ${ly + 9} H${bx + 14}`, 1.2) + headRight(bx + 20, ly + 9);
      wrap(`${nm(b)}: ${nodes.get(b)!.says ?? ""}`, 30).forEach((line, i) => (front += T(bx + 24, ly + 13 + i * 15, line, { size: 12.5 })));
      ly += lineH(b);
    }
  }
  const as = beside.get(id) ?? [];
  if (as.length) {
    const sx = p.x + W, sy = p.y + 24;
    const ax = sx + 26;
    let ly = p.y + 10;
    front += P(`M${sx} ${sy} H${sx + 10} Q${ax} ${sy} ${ax} ${sy + 16}`, 1.4);
    const ends: number[] = [];
    for (const b of as) {
      ends.push(ly + 14);
      wrap(`${nm(b)}: ${nodes.get(b)!.says ?? ""}`, 30).forEach((line, i) => (front += T(ax + 20, ly + 18 + i * 15, line, { size: 12.5 })));
      ly += lineH(b) + 4;
    }
    front += P(`M${ax} ${sy + 16} V${Math.max(...ends) - 8}`, 1.4);
    for (const e of ends) front += P(`M${ax} ${e - 8} Q${ax} ${e} ${ax + 8} ${e}`, 1.4) + headRight(ax + 16, e);
  }
}

// ---- Page.
const all = [...pos.values()];
const minX = Math.min(...all.map((p) => p.x)) - 40;
const maxX = Math.max(...[...pos].map(([id, p]) => p.x + colW(id))) + 40;
const maxY = Math.max(...[...pos].map(([id, p]) => p.y + p.h + Math.max(underH(id), asideH(id) - p.h))) + 40;
const head = 70;
const svgW = maxX - minX, svgH = maxY + head;
writeFileSync(
  OUT,
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(TITLE || "Spelling")}</title>
<style>body{margin:0;background:#f6f4ef;font:15px/1.5 system-ui,sans-serif;color:#1d1d1b}main{padding:16px;max-width:${Math.max(900, svgW + 40)}px;margin:0 auto}
svg{width:100%;height:auto;display:block}svg text{font-family:system-ui,-apple-system,"Segoe UI",sans-serif}.nd{color:#6b6a64;font-size:13.5px}</style></head><body><main>
<svg viewBox="${minX} ${-head} ${svgW} ${svgH}">${T(minX + 20, -head + 30, TITLE, { w: 700, size: 18 })}${T(minX + 20, -head + 52, sp.glance ?? "", { size: 13, c: "#6b6a64" })}${back}${front}</svg>
${notDrawn.length ? `<div class="nd"><b>Not drawn (holes until designed):</b><ul>${notDrawn.map((n) => `<li>${esc(n)}</li>`).join("")}</ul></div>` : ""}
</main></body></html>`,
);
console.log("wrote", OUT, Math.round(svgW), "x", Math.round(svgH), notDrawn.length ? `(${notDrawn.length} not drawn)` : "");
