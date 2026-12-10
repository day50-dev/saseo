// A source spelled in the letters of docs/SHAPES.md, and laid out with those letters only. The model chooses
// which letters the content needs and where (server/spelling.ts); this cleans what it returns and places it,
// mechanically, so the same spelling always draws the same way. Letters not yet designed (return,
// hole) are kept but not drawn: the view lists them under the drawing. Correspondence is drawn provisionally, as
// dotted rungs with a ring at each end (docs/SHAPES.md).

export interface SpellNode {
  id: string;
  name: string;
  says: string;
  /** Where in the source it's said, to go and look: its paragraph, and the page (a PDF) or the moment (a video). */
  at?: { para: number; page?: number; t?: number };
}

export type Letter =
  | { letter: "story"; from: string; to: string }
  | { letter: "bus"; from: string; to: string[] }
  | { letter: "y"; from: string[]; to: string }
  | { letter: "fork"; from: string; to: string[] }
  | { letter: "describe"; of: string; by: string[] }
  | { letter: "aside"; of: string; by: string[] }
  | { letter: "steps"; of: string; steps: string[] }
  | { letter: "versus"; a: string; b: string }
  | { letter: "axis"; at: { node: string; when: string }[] }
  | { letter: "return"; from: string; to: string }
  | { letter: "correspond"; pairs: [string, string][] }
  | { letter: "hole"; between: string[]; says: string };

export interface Spelling {
  nodes: SpellNode[];
  letters: Letter[];
  /** One sentence: its shape from far back. */
  glance: string;
  /** The letters that carry it, as voted. */
  carry: string[];
}

const str = (v: unknown, n: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, n) : "");

/** What the model returned, kept only where it's well formed and names nodes that exist. */
export function cleanSpelling(raw: unknown, carry: string[] = []): Spelling | null {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const nodes: SpellNode[] = [];
  const seen = new Set<string>();
  for (const n of Array.isArray(r.nodes) ? r.nodes : []) {
    const o = (n && typeof n === "object" ? n : {}) as Record<string, unknown>;
    const id = str(o.id, 20);
    const name = str(o.name, 120);
    if (!id || !name || seen.has(id)) continue;
    seen.add(id);
    nodes.push({ id, name, says: str(o.says, 300) });
  }
  if (!nodes.length) return null;
  const one = (v: unknown) => (typeof v === "string" && seen.has(v) ? v : "");
  const many = (v: unknown) => [...new Set((Array.isArray(v) ? v : [v]).filter((x): x is string => typeof x === "string" && seen.has(x)))];
  const letters: Letter[] = [];
  for (const l of Array.isArray(r.letters) ? r.letters : []) {
    const o = (l && typeof l === "object" ? l : {}) as Record<string, unknown>;
    switch (o.letter) {
      case "story":
      case "return":
        if (one(o.from) && one(o.to) && o.from !== o.to) letters.push({ letter: o.letter, from: one(o.from), to: one(o.to) });
        break;
      case "bus":
      case "fork": {
        const to = many(o.to).filter((t) => t !== o.from);
        if (one(o.from) && to.length) letters.push({ letter: o.letter, from: one(o.from), to });
        break;
      }
      case "y": {
        const from = many(o.from).filter((f) => f !== o.to);
        if (one(o.to) && from.length) letters.push({ letter: "y", from, to: one(o.to) });
        break;
      }
      case "describe":
      case "aside": {
        const by = many(o.by).filter((b) => b !== o.of);
        if (one(o.of) && by.length) letters.push({ letter: o.letter, of: one(o.of), by });
        break;
      }
      case "steps": {
        const steps = many(o.steps).filter((b) => b !== o.of);
        if (one(o.of) && steps.length) letters.push({ letter: "steps", of: one(o.of), steps });
        break;
      }
      case "versus":
        if (one(o.a) && one(o.b) && o.a !== o.b) letters.push({ letter: "versus", a: one(o.a), b: one(o.b) });
        break;
      case "axis": {
        const at = (Array.isArray(o.at) ? o.at : [])
          .map((a) => (a && typeof a === "object" ? (a as Record<string, unknown>) : {}))
          .filter((a) => one(a.node))
          .map((a) => ({ node: one(a.node), when: str(a.when, 24) }));
        if (at.length) letters.push({ letter: "axis", at });
        break;
      }
      case "correspond": {
        const pairs = (Array.isArray(o.pairs) ? o.pairs : []).filter((p): p is [string, string] => Array.isArray(p) && !!one(p[0]) && !!one(p[1]));
        if (pairs.length) letters.push({ letter: "correspond", pairs });
        break;
      }
      case "hole":
        if (str(o.says, 300)) letters.push({ letter: "hole", between: many(o.between), says: str(o.says, 300) });
        break;
    }
  }
  return { nodes, letters, glance: str(r.glance, 300), carry };
}

// ---- Layout ----

/** Where a node's box sits, and its blocks said under it (describe) and beside it (aside). */
export interface PlacedNode {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  when?: string;
}
export interface PlacedLine {
  /** The node it says, for its words. */
  id: string;
  x: number;
  y: number;
  w: number;
}
export interface Drawing {
  nodes: PlacedNode[];
  /** Lines said under or beside a node, each a node's words. */
  lines: PlacedLine[];
  /** Strokes: d, stroke width, whether it's the timeline's grey, and whether it's a correspondence's dotted rung. */
  paths: { d: string; w: number; grey?: boolean; dot?: boolean }[];
  /** The small rings at each end of a correspondence's rung. */
  rings: { x: number; y: number }[];
  /** Filled shapes: arrowheads, and story arrows (fat). */
  shapes: { points: string; story?: boolean }[];
  /** Marks drawn as text: step numerals. */
  marks: { x: number; y: number; text: string; size: number }[];
  /** Holes and letters this drawing couldn't place, said in words under it. */
  notDrawn: string[];
  width: number;
  height: number;
}

export const BOX_W = 230;
const GAP = 70;
const ROWGAP = 96;
const ASIDE_W = 220;
export const LINE_W = 200;

/**
 * Lays a spelling out. `height` gives a node box's height and `lineHeight` a said line's, measured where
 * the words are drawn; both may be estimates on a first pass.
 */
/** `width`: a box's width (wider once something has grown in it); BOX_W otherwise. */
export function layoutSpelling(sp: Spelling, height: (id: string) => number, lineHeight: (id: string) => number, width: (id: string) => number = () => BOX_W): Drawing {
  const byId = new Map(sp.nodes.map((n) => [n.id, n]));
  const nm = (id: string) => byId.get(id)?.name ?? id;
  const order = new Map(sp.nodes.map((n, i) => [n.id, i]));
  const edges: { from: string; to: string; letter: string }[] = [];
  for (const l of sp.letters) {
    if (l.letter === "story") edges.push({ from: l.from, to: l.to, letter: "story" });
    if (l.letter === "fork" || l.letter === "bus") for (const t of l.to) edges.push({ from: l.from, to: t, letter: l.letter });
    if (l.letter === "y") for (const f of l.from) edges.push({ from: f, to: l.to, letter: "y" });
    if (l.letter === "steps") for (const t of l.steps) edges.push({ from: l.of, to: t, letter: "steps" });
  }
  const placed = new Set(edges.flatMap((e) => [e.from, e.to]));
  const axisAt = new Map<string, string>();
  for (const l of sp.letters) if (l.letter === "axis") for (const a of l.at) axisAt.set(a.node, a.when);
  const axis = [...axisAt.keys()].sort((a, b) => (parseInt(axisAt.get(a)!) || 0) - (parseInt(axisAt.get(b)!) || 0) || order.get(a)! - order.get(b)!);
  for (const a of axis) placed.add(a);
  const versus = sp.letters.flatMap((l) => (l.letter === "versus" ? [[l.a, l.b] as const] : []));
  for (const [a, b] of versus) (placed.add(a), placed.add(b));
  // Said under or beside a thing and nothing else: drawn with it; otherwise in the row below it.
  const under = new Map<string, string[]>();
  const beside = new Map<string, string[]>();
  const satellite = new Set<string>();
  for (const l of sp.letters) {
    if (l.letter !== "describe" && l.letter !== "aside") continue;
    const m = l.letter === "describe" ? under : beside;
    for (const b of l.by) {
      if (!placed.has(b)) (m.set(l.of, [...(m.get(l.of) ?? []), b]), satellite.add(b));
      else edges.push({ from: l.of, to: b, letter: "below" });
    }
  }
  // A box that's only in a correspondence sits in its partner's row, beside it, so the rung between them is short.
  const ties: [string, string][] = [];
  for (const l of sp.letters)
    if (l.letter === "correspond")
      for (const [a, b] of l.pairs) {
        if (placed.has(a) && !placed.has(b) && !satellite.has(b) && !ties.some((t) => t[1] === b)) ties.push([a, b]);
        else if (placed.has(b) && !placed.has(a) && !satellite.has(a) && !ties.some((t) => t[1] === a)) ties.push([b, a]);
      }
  for (const n of sp.nodes) if (!placed.has(n.id) && !satellite.has(n.id)) placed.add(n.id);
  const inAxis = new Set(axis);

  // A loop the model drew has no top: the arrow that closes it (first found walking in the spelling's order)
  // doesn't count for rows, and is drawn only if it ends up pointing down.
  const back = new Set<(typeof edges)[number]>();
  {
    const state = new Map<string, 1 | 2>();
    const walk = (id: string) => {
      state.set(id, 1);
      for (const e of edges) {
        if (e.from !== id) continue;
        if (state.get(e.to) === 1) back.add(e);
        else if (!state.has(e.to)) walk(e.to);
      }
      state.set(id, 2);
    };
    for (const n of sp.nodes) if (!state.has(n.id)) walk(n.id);
  }
  // A versus pair that arrows also lead between can't share a row: the arrows set the rows, and the versus
  // is said below the map.
  const reaches = (a: string, b: string) => {
    const seen = new Set([a]);
    const todo = [a];
    while (todo.length) {
      const x = todo.pop()!;
      for (const e of edges)
        if (e.from === x && !back.has(e) && e.letter !== "below" && !seen.has(e.to)) {
          if (e.to === b) return true;
          seen.add(e.to);
          todo.push(e.to);
        }
    }
    return false;
  };
  const sideBySide = versus.filter(([a, b]) => !reaches(a, b) && !reaches(b, a));
  // Rows: the longest path down; the timeline is one row; a versus pair shares a row.
  const rank = new Map<string, number>([...placed].map((id) => [id, 0]));
  for (let pass = 0; pass < 80; pass++) {
    let moved = false;
    for (const e of edges) {
      if (back.has(e)) continue;
      if (e.letter === "story" && inAxis.has(e.from) && inAxis.has(e.to)) continue;
      if (!rank.has(e.from) || !rank.has(e.to)) continue;
      if (rank.get(e.to)! < rank.get(e.from)! + 1) (rank.set(e.to, rank.get(e.from)! + 1), (moved = true));
    }
    if (axis.length) {
      const r = Math.max(...axis.map((a) => rank.get(a)!));
      for (const a of axis) if (rank.get(a) !== r) (rank.set(a, r), (moved = true));
    }
    for (const [a, b] of sideBySide) {
      const r = Math.max(rank.get(a)!, rank.get(b)!);
      if (rank.get(a) !== r || rank.get(b) !== r) (rank.set(a, r), rank.set(b, r), (moved = true));
    }
    for (const [a, b] of ties) if (rank.get(b) !== rank.get(a)) (rank.set(b, rank.get(a)!), (moved = true));
    if (!moved || pass > 60) break; // a cycle the model drew (a loop belongs to return) stops here
  }
  const rows: string[][] = [];
  for (const [id, r] of rank) (rows[r] ??= []).push(id);
  for (let r = 0; r < rows.length; r++) rows[r] ??= [];
  rows.forEach((row) => row.sort((a, b) => order.get(a)! - order.get(b)!));

  const underH = (id: string) => ((under.get(id) ?? []).length ? 14 + (under.get(id) ?? []).reduce((s, b) => s + lineHeight(b), 0) : 0);
  const asideH = (id: string) => (beside.get(id) ?? []).reduce((s, b) => s + lineHeight(b) + 6, 0);
  const colW = (id: string) => width(id) + ((beside.get(id) ?? []).length ? ASIDE_W + 30 : 0);
  const pos = new Map<string, { x: number; y: number; h: number }>();
  const rowY: number[] = [];
  // A row is centred; or, given where each box would like to be (under what it hangs from), each goes
  // there, pushed right just enough to keep the row's order and spacing, and the row shifted back to
  // keep its middle where they wanted it.
  const layoutRow = (row: string[], y: number, want?: Map<string, number>) => {
    if (!want || !row.some((id) => want.has(id))) {
      const width = row.reduce((s, id) => s + colW(id), 0) + GAP * Math.max(0, row.length - 1);
      let x = -width / 2;
      for (const id of row) (pos.set(id, { x, y, h: height(id) }), (x += colW(id) + GAP));
      return;
    }
    let edge = -Infinity;
    const xs = row.map((id, i) => {
      const at = want.get(id) ?? (i ? edge : 0);
      const x = Math.max(at, edge);
      edge = x + colW(id) + GAP;
      return x;
    });
    const wanted = row.filter((id) => want.has(id));
    const drift = wanted.reduce((s, id) => s + xs[row.indexOf(id)] - want.get(id)!, 0) / wanted.length;
    row.forEach((id, i) => pos.set(id, { x: xs[i] - Math.max(0, drift), y, h: height(id) }));
  };
  let y = 0;
  rows.forEach((row, r) => {
    rowY[r] = y;
    layoutRow(row, y);
    y += (row.length ? Math.max(...row.map((id) => Math.max(height(id) + underH(id), asideH(id)))) : 0) + ROWGAP;
  });
  const keepVersusTogether = (row: string[]) => {
    for (const [a, b] of versus) {
      const ia = row.indexOf(a);
      const ib = row.indexOf(b);
      if (ia >= 0 && ib >= 0 && Math.abs(ia - ib) !== 1) (row.splice(ib, 1), row.splice(row.indexOf(a) + 1, 0, b));
    }
    for (const [a, b] of ties) {
      const ia = row.indexOf(a);
      const ib = row.indexOf(b);
      if (ia >= 0 && ib >= 0 && ib !== ia + 1) (row.splice(ib, 1), row.splice(row.indexOf(a) + 1, 0, b));
    }
  };
  for (let sweep = 0; sweep < 4; sweep++)
    rows.forEach((row, r) => {
      if (row.some((id) => inAxis.has(id))) row.sort((a, b) => (inAxis.has(a) && inAxis.has(b) ? axis.indexOf(a) - axis.indexOf(b) : inAxis.has(a) ? -1 : inAxis.has(b) ? 1 : 0));
      const want = new Map<string, number>();
      if (r && !row.some((id) => inAxis.has(id))) {
        const bary = (id: string) => {
          const ps = edges.filter((e) => e.to === id && pos.has(e.from) && rank.get(e.from)! < r).map((e) => pos.get(e.from)!.x + width(e.from) / 2);
          return ps.length ? ps.reduce((a, b) => a + b, 0) / ps.length : null;
        };
        for (const id of row) {
          const b = bary(id);
          if (b !== null) want.set(id, b - width(id) / 2);
        }
        row.sort((a, b) => (want.get(a) ?? pos.get(a)!.x) - (want.get(b) ?? pos.get(b)!.x));
      }
      keepVersusTogether(row);
      layoutRow(row, rowY[r], want);
    });
  // Down the page, each box goes just under what is above it in its own column and what it hangs from, not
  // under the tallest box of the row before: a box grown long pushes down only what is under it. A versus
  // pair and the timeline still share a line.
  const foot = (id: string) => pos.get(id)!.y + Math.max(pos.get(id)!.h + underH(id), asideH(id));
  const done: string[] = [];
  let lastTop = -Infinity;
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    if (!row.length) continue;
    for (const id of row) {
      const p = pos.get(id)!;
      let y = 0;
      for (const o of done) {
        const q = pos.get(o)!;
        if (p.x < q.x + colW(o) + 10 && q.x < p.x + colW(id) + 10) y = Math.max(y, foot(o) + ROWGAP);
      }
      for (const e of edges) if (e.to === id && done.includes(e.from)) y = Math.max(y, foot(e.from) + ROWGAP);
      p.y = Math.max(y, lastTop + 1);
    }
    for (const [a, b] of versus)
      if (row.includes(a) && row.includes(b)) {
        const y = Math.max(pos.get(a)!.y, pos.get(b)!.y);
        pos.get(a)!.y = pos.get(b)!.y = y;
      }
    const ax = row.filter((id) => inAxis.has(id));
    if (ax.length) {
      const y = Math.max(...ax.map((id) => pos.get(id)!.y));
      for (const id of ax) pos.get(id)!.y = y;
    }
    lastTop = Math.min(...row.map((id) => pos.get(id)!.y));
    done.push(...row);
  }

  // Strokes, letter by letter.
  const out: Drawing = { nodes: [], lines: [], paths: [], shapes: [], marks: [], rings: [], notDrawn: [], width: 0, height: 0 };
  const top = (id: string) => ({ x: pos.get(id)!.x + width(id) / 2, y: pos.get(id)!.y });
  const bottom = (id: string) => ({ x: pos.get(id)!.x + width(id) / 2, y: pos.get(id)!.y + pos.get(id)!.h + underH(id) });
  const head = (x: number, y: number) => out.shapes.push({ points: `${x - 5},${y - 9} ${x + 5},${y - 9} ${x},${y}` });
  const headRight = (x: number, y: number) => out.shapes.push({ points: `${x - 9},${y - 5} ${x - 9},${y + 5} ${x},${y}` });
  // The story arrow: its head is always the same size; only the shaft gets longer.
  const storyDown = (x: number, y0: number, y1: number) => {
    const n = Math.max(y0 + 4, y1 - 22);
    out.shapes.push({ story: true, points: [[y0, 7], [n, 7], [n, 0], [y1, 12], [n, 24], [n, 17], [y0, 17]].map(([a, b]) => `${x - 12 + b},${a}`).join(" ") });
  };
  // A line goes down the page, into the top of what it leads to. One that would have to climb back up would
  // run through the boxes between: it isn't drawn, it's said below the map.
  const below = (a: { y: number }, b: { y: number }) => b.y > a.y + 20;
  type Pt = { x: number; y: number };
  // The boxes a run of straight lines passes through, other than those it joins.
  const boxesOn = (pts: Pt[], ends: string[]) =>
    [...pos].filter(([o, q]) => {
      if (ends.includes(o)) return false;
      for (let i = 1; i < pts.length; i++)
        for (let k = 0; k <= 40; k++) {
          const x = pts[i - 1].x + ((pts[i].x - pts[i - 1].x) * k) / 40;
          const y = pts[i - 1].y + ((pts[i].y - pts[i - 1].y) * k) / 40;
          if (x > q.x - 6 && x < q.x + width(o) + 6 && y > q.y - 6 && y < q.y + q.h + underH(o) + 6) return true;
        }
      return false;
    });
  // Arrows that come into the middle of a box's top, other than the y's own.
  const intoTop = (id: string) => edges.filter((e) => e.to === id && e.letter !== "y" && e.letter !== "below");
  if (axis.length > 1) {
    const a = pos.get(axis[0])!;
    const b = pos.get(axis.at(-1)!)!;
    out.paths.push({ d: `M${a.x - 20} ${a.y + 30} H${b.x + width(axis.at(-1)!) + 20}`, w: 5, grey: true });
  }
  for (const l of sp.letters) {
    if (l.letter === "story") {
      if (!pos.has(l.from) || !pos.has(l.to) || (inAxis.has(l.from) && inAxis.has(l.to))) continue;
      const a = bottom(l.from);
      const b = top(l.to);
      if (!below(a, b)) {
        out.notDrawn.push(`leads back to something above it: “${nm(l.from)}” to “${nm(l.to)}”`);
        continue;
      }
      if (Math.abs(a.x - b.x) < 30) storyDown(a.x, a.y + 8, b.y - 8);
      else (out.paths.push({ d: `M${a.x} ${a.y} C${a.x} ${(a.y + b.y) / 2}, ${b.x} ${(a.y + b.y) / 2}, ${b.x} ${b.y - 9}`, w: 1.6 }), head(b.x, b.y));
    }
    if (l.letter === "fork" && pos.has(l.from)) {
      const a = bottom(l.from);
      const up = l.to.filter((t) => pos.has(t) && !below(a, top(t)));
      for (const t of up) out.notDrawn.push(`leads back to something above it: “${nm(l.from)}” to “${nm(t)}”`);
      const ways = l.to.filter((t) => pos.has(t) && !up.includes(t));
      if (!ways.length) continue;
      out.paths.push({ d: `M${a.x} ${a.y} V${a.y + 18}`, w: 3 });
      for (const t of ways) {
        const b = top(t);
        out.paths.push({ d: `M${a.x} ${a.y + 18} C${a.x} ${a.y + 44}, ${b.x} ${a.y + 30}, ${b.x} ${b.y - 9}`, w: 1.6 });
        head(b.x, b.y);
      }
    }
    if ((l.letter === "bus" || l.letter === "steps") && pos.has(l.letter === "bus" ? l.from : l.of)) {
      const f = l.letter === "bus" ? l.from : l.of;
      const a = bottom(f);
      const all = (l.letter === "bus" ? l.to : l.steps).filter((t) => pos.has(t));
      for (const t of all) if (!below(a, top(t))) out.notDrawn.push(`${l.letter === "bus" ? "a part of it is above it" : "a step of it is above it"}: “${nm(f)}” and “${nm(t)}”`);
      const ts = all.filter((t) => below(a, top(t)));
      if (!ts.length) continue;
      const busY = Math.min(...ts.map((t) => top(t).y)) - 30;
      const w = l.letter === "bus" ? 3.5 : 2.2;
      // A branch can't drop straight down through a box in its way (one of the others, put above it by
      // something else, like a story arrow between them): it runs down beside the column and in at the side.
      const blocked = (t: string) => {
        const p = pos.get(t)!;
        return [...pos].some(([o, q]) => o !== t && o !== f && q.y > busY && q.y < p.y && q.x < p.x + width(t) / 2 && p.x + width(t) / 2 < q.x + colW(o));
      };
      const side = (t: string) => Math.min(pos.get(t)!.x, ...[...pos].filter(([o, q]) => o !== t && q.y > busY && q.y < pos.get(t)!.y && q.x < pos.get(t)!.x + width(t) && pos.get(t)!.x < q.x + colW(o)).map(([, q]) => q.x)) - 26;
      const xs = ts.map((t) => (blocked(t) ? side(t) : top(t).x));
      out.paths.push({ d: `M${a.x} ${a.y} V${busY}`, w }, { d: `M${Math.min(a.x, ...xs)} ${busY} H${Math.max(a.x, ...xs)}`, w });
      ts.forEach((t, i) => {
        const b = top(t);
        if (blocked(t)) {
          const sx = xs[i];
          const p = pos.get(t)!;
          out.paths.push({ d: `M${sx} ${busY} V${p.y + 24} H${p.x - 9}`, w });
          headRight(p.x, p.y + 24);
          if (l.letter === "steps") out.marks.push({ x: sx - 14, y: p.y + 20, text: String(i + 1), size: 20 });
          return;
        }
        out.paths.push({ d: `M${b.x} ${busY} V${b.y - 9}`, w });
        head(b.x, b.y);
        if (l.letter === "steps") out.marks.push({ x: pos.get(t)!.x - 18, y: b.y + 20, text: String(i + 1), size: 20 });
      });
    }
    if (l.letter === "y" && pos.has(l.to)) {
      const t = top(l.to);
      const jy = t.y - 34;
      const from = l.from.filter((f) => pos.has(f));
      for (const f of from) if (!below(bottom(f), { y: jy })) out.notDrawn.push(`one of what makes it is below it: “${nm(f)}” and “${nm(l.to)}”`);
      const ins = from.filter((f) => below(bottom(f), { y: jy }));
      if (!ins.length) continue;
      // Another arrow already comes into the middle of its top: the y comes in beside it, on the side its
      // parts are, so the two never share a stem.
      const others = intoTop(l.to).filter((e) => pos.has(e.from));
      const mid = ins.reduce((s, f) => s + bottom(f).x, 0) / ins.length;
      const otherX = others.length ? others.reduce((s, e) => s + bottom(e.from).x, 0) / others.length : t.x;
      const jx = others.length ? t.x + (mid >= otherX ? 1 : -1) * width(l.to) / 4 : t.x;
      const j = { x: jx, y: jy };
      // Each part comes straight in; or straight down first, then in; or round the boxes in its way.
      let drawn = 0;
      for (const f of ins) {
        const a = bottom(f);
        const ends = [f, l.to];
        const tries: Pt[][] = [[a, j], [a, { x: a.x, y: jy - 24 }, j]];
        const inWay = boxesOn([a, j], ends);
        if (inWay.length) {
          const left = a.x < jx;
          const gx = left ? Math.min(...inWay.map(([, q]) => q.x)) - 24 : Math.max(...inWay.map(([o, q]) => q.x + width(o))) + 24;
          const ty = Math.max(a.y + 8, Math.min(a.y + 16, ...inWay.map(([, q]) => q.y - 16)));
          tries.push([a, { x: a.x, y: ty }, { x: gx, y: ty }, { x: gx, y: jy - 24 }, j]);
        }
        const way = tries.find((pts) => !boxesOn(pts, ends).length);
        if (!way) {
          out.notDrawn.push(`one of what makes it can't reach it past the boxes between: “${nm(f)}” and “${nm(l.to)}”`);
          continue;
        }
        out.paths.push({ d: way.map((p, i) => `${i ? "L" : "M"}${p.x} ${p.y}`).join(" "), w: 1.6 });
        drawn++;
      }
      if (!drawn) continue;
      out.paths.push({ d: `M${jx} ${jy} V${t.y - 9}`, w: 1.6 });
      head(jx, t.y);
    }
    if ((l.letter === "describe" || l.letter === "aside") && pos.has(l.of)) {
      // Something said beside or under a thing that is also part of the structure: the aside bend into it below.
      const a = pos.get(l.of)!;
      for (const b of l.by.filter((b) => pos.has(b))) {
        const t = top(b);
        const sx = a.x + width(l.of);
        const sy = a.y + 24;
        out.paths.push({ d: `M${sx} ${sy} H${sx + 12} Q${sx + 26} ${sy} ${sx + 26} ${sy + 16} V${t.y - 26} Q${sx + 26} ${t.y - 18} ${t.x} ${t.y - 18} V${t.y - 9}`, w: 1.4 });
        head(t.x, t.y);
      }
    }
    if (l.letter === "versus") {
      if (!pos.has(l.a) || !pos.has(l.b)) continue;
      if (rank.get(l.a) !== rank.get(l.b)) {
        out.notDrawn.push(`set against each other: “${nm(l.a)}” and “${nm(l.b)}”`);
        continue;
      }
      const [p, q] = pos.get(l.a)!.x < pos.get(l.b)!.x ? [l.a, l.b] : [l.b, l.a];
      // ⊣⊢: each runs a line into its own wall, and the two walls face each other in the gap, never touching.
      const x0 = pos.get(p)!.x + width(p);
      const x1 = pos.get(q)!.x;
      const x = (pos.get(p)!.x + colW(p) + x1) / 2;
      const y = Math.max(pos.get(p)!.y, pos.get(q)!.y) + 30;
      out.paths.push({ d: `M${x0} ${y} H${x - 6} M${x - 6} ${y - 18} V${y + 18}`, w: 3 }, { d: `M${x1} ${y} H${x + 6} M${x + 6} ${y - 18} V${y + 18}`, w: 3 });
    }
    if (l.letter === "return") out.notDrawn.push(`comes back round: “${nm(l.from)}” to “${nm(l.to)}”`);
    if (l.letter === "correspond") {
      // Rungs: a dotted line between each pair's nearer sides, a ring at each end; neither leads to the other.
      // Each ring sits at the middle of its box's side; when several rungs leave one side, they share it evenly.
      type End = { id: string; side: "right" | "left" | "bottom" | "top" };
      const rungs: [End, End][] = [];
      for (const [a, b] of l.pairs) {
        if (!pos.has(a) || !pos.has(b)) continue;
        const [p, q] = pos.get(a)!.x <= pos.get(b)!.x ? [a, b] : [b, a];
        if (pos.get(q)!.x >= pos.get(p)!.x + width(p) + 12) rungs.push([{ id: p, side: "right" }, { id: q, side: "left" }]);
        else {
          const [u, v] = pos.get(p)!.y <= pos.get(q)!.y ? [p, q] : [q, p];
          rungs.push([{ id: u, side: "bottom" }, { id: v, side: "top" }]);
        }
      }
      const key = (e: End) => `${e.id} ${e.side}`;
      const share = new Map<string, number>();
      for (const r of rungs) for (const e of r) share.set(key(e), (share.get(key(e)) ?? 0) + 1);
      const taken = new Map<string, number>();
      const at = (e: End) => {
        const i = taken.get(key(e)) ?? 0;
        taken.set(key(e), i + 1);
        const f = (i + 1) / (share.get(key(e))! + 1);
        const P = pos.get(e.id)!;
        if (e.side === "right") return { x: P.x + width(e.id) + 5, y: P.y + P.h * f };
        if (e.side === "left") return { x: P.x - 5, y: P.y + P.h * f };
        if (e.side === "bottom") return { x: P.x + width(e.id) * f, y: P.y + P.h + underH(e.id) + 5 };
        return { x: P.x + width(e.id) * f, y: P.y - 5 };
      };
      // A rung that would cross another box isn't drawn: it's said below the map.
      const crosses = (a: { x: number; y: number }, b: { x: number; y: number }, ends: string[]) =>
        [...pos].some(([o, q]) => {
          if (ends.includes(o)) return false;
          for (let k = 1; k < 40; k++) {
            const x = a.x + ((b.x - a.x) * k) / 40;
            const y = a.y + ((b.y - a.y) * k) / 40;
            if (x > q.x && x < q.x + width(o) && y > q.y && y < q.y + q.h) return true;
          }
          return false;
        });
      for (const [f, t] of rungs) {
        const from = at(f);
        const to = at(t);
        if (crosses(from, to, [f.id, t.id])) {
          out.notDrawn.push(`these stand for each other: “${nm(f.id)}” and “${nm(t.id)}”`);
          continue;
        }
        out.paths.push({ d: `M${from.x} ${from.y} L${to.x} ${to.y}`, w: 2, dot: true });
        out.rings.push(from, to);
      }
    }
    if (l.letter === "hole") out.notDrawn.push(l.says);
  }

  // Boxes, and the lines said under (the description bend) and beside (the aside bend) them.
  for (const [id, p] of pos) {
    out.nodes.push({ id, x: p.x, y: p.y, w: width(id), h: p.h, ...(axisAt.has(id) ? { when: axisAt.get(id) } : {}) });
    const us = under.get(id) ?? [];
    if (us.length) {
      const bx = p.x + 18;
      const by = p.y + p.h;
      out.paths.push({ d: `M${bx + 12} ${by} L${bx} ${by + 12}`, w: 1.6 });
      let ly = by + 14;
      const ends: number[] = [];
      for (const b of us) {
        ends.push(ly + 9);
        out.lines.push({ id: b, x: bx + 24, y: ly, w: LINE_W });
        ly += lineHeight(b);
      }
      out.paths.push({ d: `M${bx} ${by + 12} V${Math.max(...ends)}`, w: 1.2 });
      for (const e of ends) (out.paths.push({ d: `M${bx} ${e} H${bx + 14}`, w: 1.2 }), headRight(bx + 20, e));
    }
    const as = beside.get(id) ?? [];
    if (as.length) {
      const sx = p.x + width(id);
      const sy = p.y + 24;
      const ax = sx + 26;
      let ly = p.y + 10;
      const ends: number[] = [];
      out.paths.push({ d: `M${sx} ${sy} H${sx + 10} Q${ax} ${sy} ${ax} ${sy + 16}`, w: 1.4 });
      for (const b of as) {
        ends.push(ly + 14);
        out.lines.push({ id: b, x: ax + 20, y: ly + 4, w: LINE_W });
        ly += lineHeight(b) + 6;
      }
      out.paths.push({ d: `M${ax} ${sy + 16} V${Math.max(...ends) - 8}`, w: 1.4 });
      for (const e of ends) (out.paths.push({ d: `M${ax} ${e - 8} Q${ax} ${e} ${ax + 8} ${e}`, w: 1.4 }), headRight(ax + 16, e));
    }
  }
  // Moved so the drawing starts at (0, 0).
  const all = out.nodes.map((n) => ({ x0: n.x, x1: n.x + colW(n.id), y1: n.y + Math.max(n.h + underH(n.id), asideH(n.id)) }));
  const minX = all.length ? Math.min(...all.map((a) => a.x0)) - 30 : 0;
  for (const n of out.nodes) (n.x -= minX), (n.y += 10);
  for (const l of out.lines) (l.x -= minX), (l.y += 10);
  for (const m of out.marks) (m.x -= minX), (m.y += 10);
  for (const r of out.rings) (r.x -= minX), (r.y += 10);
  out.paths = out.paths.map((p) => ({ ...p, d: shiftPath(p.d, -minX, 10) }));
  out.shapes = out.shapes.map((s) => ({ ...s, points: s.points.replace(/(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/g, (_, a, b) => `${Number(a) - minX},${Number(b) + 10}`) }));
  out.width = all.length ? Math.max(...all.map((a) => a.x1)) - minX + 30 : 0;
  out.height = all.length ? Math.max(...all.map((a) => a.y1)) + 40 : 0;
  return out;
}

/** Moves every point of an SVG path (absolute commands: M, L, C, Q, H, V) by (dx, dy). */
function shiftPath(d: string, dx: number, dy: number): string {
  const parts = d.match(/[MLCQHV]|-?\d+(?:\.\d+)?/g) ?? [];
  let cmd = "";
  let k = 0;
  const out: string[] = [];
  for (const p of parts) {
    if (/[A-Z]/.test(p)) {
      cmd = p;
      k = 0;
      out.push(p);
      continue;
    }
    const n = Number(p);
    if (cmd === "H") out.push(String(n + dx));
    else if (cmd === "V") out.push(String(n + dy));
    else out.push(String(k % 2 === 0 ? n + dx : n + dy));
    k++;
  }
  return out.join(" ");
}

/** A map in words, for the model: its boxes, then how they're joined, letter by letter. */
export function spellingText(sp: Spelling): string {
  const nm = new Map(sp.nodes.map((n) => [n.id, n.name]));
  const of = (id: string) => `“${nm.get(id) ?? id}”`;
  const all = (ids: string[]) => ids.map(of).join(", ");
  const joined = sp.letters.map((l) => {
    switch (l.letter) {
      case "story": return `${of(l.from)} leads to ${of(l.to)}`;
      case "bus": return `${of(l.from)} has the parts ${all(l.to)}`;
      case "y": return `${all(l.from)} together make ${of(l.to)}`;
      case "fork": return `${of(l.from)} goes separate ways: ${all(l.to)}`;
      case "describe": return `${of(l.of)} is described by ${all(l.by)}`;
      case "aside": return `beside ${of(l.of)}: ${all(l.by)}`;
      case "steps": return `${of(l.of)} in steps: ${all(l.steps)}`;
      case "versus": return `${of(l.a)} is set against ${of(l.b)}`;
      case "axis": return `in time: ${l.at.map((a) => `${a.when} ${of(a.node)}`).join(", ")}`;
      case "return": return `${of(l.from)} comes back round to ${of(l.to)}`;
      case "correspond": return `these stand for each other: ${l.pairs.map((p) => `${of(p[0])} and ${of(p[1])}`).join("; ")}`;
      case "hole": return l.says;
    }
  });
  return [sp.glance, ...sp.nodes.map((n) => `- ${n.name}: ${n.says}`), ...joined.map((j) => `  ${j}`)].filter(Boolean).join("\n");
}
