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
  /** What this narrative is for, named: one facet of the source, its own card. */
  purpose?: string;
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
  const purpose = str(r.purpose, 120);
  return { ...(purpose ? { purpose } : {}), nodes, letters, glance: str(r.glance, 300), carry };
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
  /** Marks drawn as text: step numerals, and the steps' label (plain). */
  marks: { x: number; y: number; text: string; size: number; plain?: boolean }[];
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
/** The Numeral plate (docs/shapes/numeral.svg): how far the spine sits left of the parent's middle, and the steps right of the spine. */
const SPINE = 40;
const STEP_IN = 70;
const STEP_GAP = 16;

type Pt = { x: number; y: number };
type Pos = { x: number; y: number; h: number };

/**
 * Lays a spelling out, by docs/spec.html. Rows come from the directed letters, each box a row below the lowest thing
 * leading into it; the order within a row is chosen to make no crossings, each box under the middle of what leads to
 * it; a box in a line's way is moved aside, never the line bent. What still can't be drawn as its letter is said in
 * words under the drawing. `height` gives a node box's height and `lineHeight` a said line's, measured where the
 * words are drawn (estimates on a first pass); `width` a box's width (wider once something has grown in it).
 */
export function layoutSpelling(sp: Spelling, height: (id: string) => number, lineHeight: (id: string) => number, width: (id: string) => number = () => BOX_W): Drawing {
  const byId = new Map(sp.nodes.map((n) => [n.id, n]));
  const nm = (id: string) => byId.get(id)?.name ?? id;
  const order = new Map(sp.nodes.map((n, i) => [n.id, i]));
  const out: Drawing = { nodes: [], lines: [], paths: [], shapes: [], marks: [], rings: [], notDrawn: [], width: 0, height: 0 };

  // Steps are stacked under what they're the steps of (the Numeral plate), not given rows of their own.
  const stepsOf = new Map<string, string[]>();
  const stepParent = new Map<string, string>();
  for (const l of sp.letters) {
    if (l.letter !== "steps") continue;
    if (stepParent.has(l.of) || stepsOf.has(l.of)) {
      out.notDrawn.push(`in steps: ${[l.of, ...l.steps].map((x) => `“${nm(x)}”`).join(", ")}`);
      continue;
    }
    const steps = l.steps.filter((t) => !stepParent.has(t) && !stepsOf.has(t));
    for (const t of l.steps) if (!steps.includes(t)) out.notDrawn.push(`a step of “${nm(l.of)}”: “${nm(t)}”`);
    if (!steps.length) continue;
    stepsOf.set(l.of, steps);
    for (const t of steps) stepParent.set(t, l.of);
  }
  // A step's place in the rows is its stack's.
  const host = (id: string) => stepParent.get(id) ?? id;

  const edges: { from: string; to: string; letter: string }[] = [];
  for (const l of sp.letters) {
    if (l.letter === "story") edges.push({ from: l.from, to: l.to, letter: "story" });
    if (l.letter === "fork" || l.letter === "bus") for (const t of l.to) edges.push({ from: l.from, to: t, letter: l.letter });
    if (l.letter === "y") for (const f of l.from) edges.push({ from: f, to: l.to, letter: "y" });
  }
  // Rows are set by edges between stacks: into a step, or within one stack, doesn't count.
  const rowEdge = (e: { from: string; to: string }) => !stepParent.has(e.to) && host(e.from) !== e.to;
  const placed = new Set(edges.flatMap((e) => [host(e.from), host(e.to)]));
  for (const p of stepsOf.keys()) placed.add(p);
  const axisAt = new Map<string, string>();
  for (const l of sp.letters) if (l.letter === "axis") for (const a of l.at) if (!stepParent.has(a.node)) axisAt.set(a.node, a.when);
  const axis = [...axisAt.keys()].sort((a, b) => (parseInt(axisAt.get(a)!) || 0) - (parseInt(axisAt.get(b)!) || 0) || order.get(a)! - order.get(b)!);
  for (const a of axis) placed.add(a);
  const versus = sp.letters.flatMap((l) => (l.letter === "versus" && !stepParent.has(l.a) && !stepParent.has(l.b) ? [[l.a, l.b] as const] : []));
  for (const [a, b] of versus) (placed.add(a), placed.add(b));
  const boxed = (id: string) => placed.has(id) || stepParent.has(id);
  // Said under or beside a thing and nothing else: drawn with it; otherwise the aside bend into its box.
  const under = new Map<string, string[]>();
  const beside = new Map<string, string[]>();
  const satellite = new Set<string>();
  for (const l of sp.letters) {
    if (l.letter !== "describe" && l.letter !== "aside") continue;
    const m = l.letter === "describe" ? under : beside;
    for (const b of l.by) {
      if (!boxed(b)) (m.set(l.of, [...(m.get(l.of) ?? []), b]), satellite.add(b));
      else edges.push({ from: l.of, to: b, letter: "below" });
    }
  }
  // A box that's only in a correspondence sits in its partner's row, beside it, so the rung between them is short.
  const ties: [string, string][] = [];
  for (const l of sp.letters)
    if (l.letter === "correspond")
      for (const [a, b] of l.pairs) {
        if (boxed(a) && !boxed(b) && !satellite.has(b) && !ties.some((t) => t[1] === b)) ties.push([host(a), b]);
        else if (boxed(b) && !boxed(a) && !satellite.has(a) && !ties.some((t) => t[1] === a)) ties.push([host(b), a]);
      }
  for (const n of sp.nodes) if (!boxed(n.id) && !satellite.has(n.id)) placed.add(n.id);
  const inAxis = new Set(axis);

  // A loop the model drew has no top: the arrow that closes it (first found walking in the spelling's order)
  // doesn't count for rows, and is drawn only if it ends up pointing down.
  const back = new Set<(typeof edges)[number]>();
  {
    const state = new Map<string, 1 | 2>();
    const walk = (id: string) => {
      state.set(id, 1);
      for (const e of edges) {
        if (!rowEdge(e) || host(e.from) !== id) continue;
        if (state.get(e.to) === 1) back.add(e);
        else if (!state.has(e.to)) walk(e.to);
      }
      state.set(id, 2);
    };
    for (const id of placed) if (!state.has(id)) walk(id);
  }
  const down = edges.filter((e) => rowEdge(e) && !back.has(e));
  // A versus pair that arrows also lead between can't share a row: the arrows set the rows, and the versus
  // is said below the map.
  const reaches = (a: string, b: string) => {
    const seen = new Set([a]);
    const todo = [a];
    while (todo.length) {
      const x = todo.pop()!;
      for (const e of down)
        if (host(e.from) === x && e.letter !== "below" && !seen.has(e.to)) {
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
    for (const e of down) {
      const f = host(e.from);
      if (e.letter === "story" && inAxis.has(f) && inAxis.has(e.to)) continue;
      if (!rank.has(f) || !rank.has(e.to)) continue;
      if (rank.get(e.to)! < rank.get(f)! + 1) (rank.set(e.to, rank.get(f)! + 1), (moved = true));
    }
    if (axis.length) {
      const r = Math.max(...axis.map((a) => rank.get(a)!));
      for (const a of axis) if (rank.get(a) !== r) (rank.set(a, r), (moved = true));
    }
    for (const [a, b] of sideBySide) {
      const r = Math.max(rank.get(a)!, rank.get(b)!);
      if (rank.get(a) !== r || rank.get(b) !== r) (rank.set(a, r), rank.set(b, r), (moved = true));
    }
    for (const [a, b] of ties) if (rank.has(a) && rank.get(b) !== rank.get(a)) (rank.set(b, rank.get(a)!), (moved = true));
    if (!moved || pass > 60) break; // a cycle the model drew (a loop belongs to return) stops here
  }
  // What nothing leads into sits just above the highest thing it leads to, not at the top by default.
  for (let pass = 0; pass < 4; pass++)
    for (const id of placed) {
      if (inAxis.has(id) || down.some((e) => e.to === id) || versus.some((v) => v.includes(id)) || ties.some((t) => t.includes(id))) continue;
      const kids = down.filter((e) => host(e.from) === id && rank.has(e.to)).map((e) => rank.get(e.to)!);
      if (kids.length) rank.set(id, Math.max(rank.get(id)!, Math.min(...kids) - 1));
    }
  const rows: string[][] = [];
  for (const [id, r] of rank) (rows[r] ??= []).push(id);
  for (let r = 0; r < rows.length; r++) rows[r] ??= [];
  rows.forEach((row) => row.sort((a, b) => order.get(a)! - order.get(b)!));

  // Sizes: a box, what's said under it, its steps' stack, and what's said beside it.
  const underH = (id: string) => ((under.get(id) ?? []).length ? 14 + (under.get(id) ?? []).reduce((s, b) => s + lineHeight(b), 0) : 0);
  // The aside leaves the box's right edge at its middle, clear of the circle (near the top) and the + (at the bottom).
  const asideAt = (id: string) => Math.max(36, Math.min(height(id) / 2, height(id) - 30));
  const asideH = (id: string) => ((beside.get(id) ?? []).length ? asideAt(id) - 24 + (beside.get(id) ?? []).reduce((s, b) => s + lineHeight(b) + 6, 0) : 0);
  const colW = (id: string) => width(id) + ((beside.get(id) ?? []).length ? ASIDE_W + 30 : 0);
  const stepH = (id: string) => Math.max(height(id) + underH(id), asideH(id));
  const stackH = (id: string) => (stepsOf.has(id) ? 46 + stepsOf.get(id)!.reduce((s, t) => s + stepH(t) + STEP_GAP, 0) : 0);
  const blockW = (id: string) => Math.max(colW(id), stepsOf.has(id) ? width(id) / 2 - SPINE + STEP_IN + Math.max(...stepsOf.get(id)!.map(colW)) : 0);
  const blockH = (id: string) => Math.max(height(id) + stackH(id) + underH(id), asideH(id));

  // Places the rows in a given order: each box under the middle of what leads to it (moved by `shift`, to clear a
  // line), pushed right just enough to keep the row's order and spacing; then down the page, each box just under
  // what's above it in its own column and what it hangs from. A versus pair and the timeline share a line.
  const position = (rows: string[][], shift: Map<string, number>) => {
    const pos = new Map<string, Pos>();
    const stack = (id: string) => {
      const p = pos.get(id)!;
      let y = p.y + p.h + 46;
      for (const t of stepsOf.get(id) ?? []) {
        pos.set(t, { x: p.x + width(id) / 2 - SPINE + STEP_IN, y, h: height(t) });
        y += stepH(t) + STEP_GAP;
      }
    };
    const mid = (id: string) => pos.get(id)!.x + width(id) / 2;
    const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    // Each row under what leads into it; then each row over what it leads to; then under again.
    const parentsWant = (row: string[], r: number) => {
      const want = new Map<string, number>();
      for (const id of row) {
        const ps = down.filter((e) => e.to === id && pos.has(e.from) && rank.get(host(e.from))! < r).map((e) => mid(e.from));
        if (ps.length && !inAxis.has(id)) want.set(id, avg(ps) - width(id) / 2);
        else if (pos.has(id)) want.set(id, pos.get(id)!.x - (shift.get(id) ?? 0));
      }
      return want;
    };
    let y = 0;
    rows.forEach((row, r) => {
      place(row, r, y, parentsWant(row, r));
      y += (row.length ? Math.max(...row.map(blockH)) : 0) + ROWGAP;
    });
    for (let r = rows.length - 2; r >= 0; r--) {
      const want = new Map<string, number>();
      for (const id of rows[r]) {
        const cs = down.filter((e) => host(e.from) === id && rank.get(e.to)! > r && pos.has(e.to)).map((e) => mid(e.to));
        want.set(id, cs.length && !inAxis.has(id) ? avg(cs) - width(id) / 2 : pos.get(id)!.x - (shift.get(id) ?? 0));
      }
      place(rows[r], r, pos.get(rows[r][0])?.y ?? 0, want);
    }
    rows.forEach((row, r) => place(row, r, pos.get(row[0])?.y ?? 0, parentsWant(row, r)));
    function place(row: string[], r: number, y: number, want: Map<string, number>) {
      void r;
      const total = row.reduce((s, id) => s + blockW(id), 0) + GAP * Math.max(0, row.length - 1);
      let edge = -Infinity;
      let free = -total / 2;
      const xs = row.map((id) => {
        const at = (want.get(id) ?? Math.max(free, edge)) + (shift.get(id) ?? 0);
        const x = Math.max(at, edge);
        edge = x + blockW(id) + GAP;
        free = edge;
        return x;
      });
      // A row of parts sits centered under what it hangs from; a row a story arrow leads into keeps its first box
      // straight under its arrow, the rest stepping right (the story plate).
      const storied = row.some((id) => down.some((e) => e.to === id && e.letter === "story"));
      const wanted = row.filter((id) => want.has(id));
      const drift = wanted.length && !storied ? wanted.reduce((s, id) => s + xs[row.indexOf(id)] - want.get(id)! - (shift.get(id) ?? 0), 0) / wanted.length : 0;
      row.forEach((id, i) => pos.set(id, { x: xs[i] - Math.max(0, drift), y, h: height(id) }));
      row.forEach(stack);
    }
    const foot = (id: string) => pos.get(id)!.y + blockH(id);
    const done: string[] = [];
    let lastTop = -Infinity;
    for (const row of rows) {
      if (!row.length) continue;
      for (const id of row) {
        const p = pos.get(id)!;
        let y = 0;
        for (const o of done) {
          const q = pos.get(o)!;
          if (p.x < q.x + blockW(o) + 10 && q.x < p.x + blockW(id) + 10) y = Math.max(y, foot(o) + ROWGAP);
        }
        for (const e of down) if (e.to === id && done.includes(host(e.from))) y = Math.max(y, foot(host(e.from)) + ROWGAP);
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
      row.forEach(stack);
    }
    return pos;
  };

  // Where each letter's lines run, by its plate: to find crossings and boxes in the way.
  const top = (pos: Map<string, Pos>, id: string) => ({ x: pos.get(id)!.x + width(id) / 2, y: pos.get(id)!.y });
  const bottom = (pos: Map<string, Pos>, id: string) => ({ x: pos.get(id)!.x + width(id) / 2, y: pos.get(id)!.y + pos.get(id)!.h + underH(id) + stackH(id) });
  const below = (a: { y: number }, b: { y: number }) => b.y > a.y + 20;
  // The Y's sources leave from their inner lower corner, toward what they make.
  const corner = (pos: Map<string, Pos>, f: string, to: string) => {
    const P = pos.get(f)!;
    const t = top(pos, to);
    // The box's own corner, above anything said under it.
    const b = { x: P.x + width(f) / 2, y: P.y + P.h + stackH(f) };
    return P.x + width(f) < t.x ? { x: P.x + width(f), y: b.y } : P.x > t.x ? { x: P.x, y: b.y } : b;
  };
  // A story arrow: straight down when one is over the other; otherwise the bended arrow, down then right into its side.
  const storyWay = (pos: Map<string, Pos>, f: string, to: string): Pt[] | null => {
    const a = bottom(pos, f);
    const b = top(pos, to);
    if (Math.abs(a.x - b.x) < 30) return [a, b];
    const P = pos.get(to)!;
    // It leaves from under the middle, or further right when a box below is in the way.
    const tries = [Math.min(a.x, P.x - 28), Math.min(pos.get(f)!.x + width(f) - 16, P.x - 28), Math.min(pos.get(f)!.x + width(f) - 12, P.x - 28)]
      .filter((vx) => vx >= pos.get(f)!.x + 12)
      .map((vx) => [{ x: vx, y: a.y }, { x: vx, y: P.y + 16 }, { x: P.x, y: P.y + 16 }]);
    return tries.find((w) => !boxesOn(pos, w, [f, to]).length) ?? tries[0] ?? null;
  };
  type Way = { pts: Pt[]; ends: string[] };
  const ways = (pos: Map<string, Pos>): Way[] => {
    const all: Way[] = [];
    for (const e of edges) {
      if (!pos.has(e.from) || !pos.has(e.to) || e.letter === "below") continue;
      if (e.letter === "story") {
        const w = storyWay(pos, e.from, e.to);
        if (w) all.push({ pts: w, ends: [e.from, e.to] });
      } else if (e.letter === "y") {
        const t = top(pos, e.to);
        all.push({ pts: [corner(pos, e.from, e.to), { x: t.x, y: t.y - 34 }, t], ends: [e.from, e.to] });
      } else {
        const a = bottom(pos, e.from);
        const b = top(pos, e.to);
        all.push({ pts: [a, { x: a.x, y: b.y - 30 }, { x: b.x, y: b.y - 30 }, b], ends: [e.from, e.to] });
      }
    }
    return all;
  };
  // The boxes a run of straight lines passes through, other than those it joins (and their stacks).
  const boxesOn = (pos: Map<string, Pos>, pts: Pt[], ends: string[]) =>
    [...pos].filter(([o, q]) => {
      if (ends.includes(o) || ends.includes(host(o))) return false;
      for (let i = 1; i < pts.length; i++)
        for (let k = 0; k <= 40; k++) {
          const x = pts[i - 1].x + ((pts[i].x - pts[i - 1].x) * k) / 40;
          const y = pts[i - 1].y + ((pts[i].y - pts[i - 1].y) * k) / 40;
          if (x > q.x - 6 && x < q.x + width(o) + 6 && y > q.y - 6 && y < q.y + q.h + underH(o) + 6) return true;
        }
      return false;
    });
  const cross = (p: Pt, q: Pt, r: Pt, s: Pt) => {
    const d = (a: Pt, b: Pt, c: Pt) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    return d(p, q, r) * d(p, q, s) < 0 && d(r, s, p) * d(r, s, q) < 0;
  };
  const score = (pos: Map<string, Pos>) => {
    const ws = ways(pos);
    // A story arrow with no form here (its end left of where it leaves) counts as a box in the way.
    let n = edges.filter((e) => e.letter === "story" && pos.has(e.from) && pos.has(e.to) && !storyWay(pos, e.from, e.to)).length * 3;
    for (const w of ws) n += boxesOn(pos, w.pts, w.ends).length * 3;
    for (let i = 0; i < ws.length; i++)
      for (let j = i + 1; j < ws.length; j++) {
        if (ws[i].ends.some((e) => ws[j].ends.includes(e))) continue;
        for (let a = 1; a < ws[i].pts.length; a++) for (let b = 1; b < ws[j].pts.length; b++) if (cross(ws[i].pts[a - 1], ws[i].pts[a], ws[j].pts[b - 1], ws[j].pts[b])) n++;
      }
    return n;
  };
  const keepTogether = (row: string[]) => {
    if (row.some((id) => inAxis.has(id))) row.sort((a, b) => (inAxis.has(a) && inAxis.has(b) ? axis.indexOf(a) - axis.indexOf(b) : inAxis.has(a) ? -1 : inAxis.has(b) ? 1 : 0));
    // Side by side: a second partner goes on the free side of the first's.
    const pairs = [...versus, ...ties];
    const partners = (x: string) => pairs.filter((p) => p.includes(x)).map((p) => (p[0] === x ? p[1] : p[0]));
    for (const [a, b] of pairs) {
      const ia = row.indexOf(a);
      const ib = row.indexOf(b);
      if (ia < 0 || ib < 0 || Math.abs(ia - ib) === 1) continue;
      row.splice(ib, 1);
      const i = row.indexOf(a);
      row.splice(partners(a).includes(row[i + 1]) ? i : i + 1, 0, b);
    }
    // A versus pair faces across the gap between them: what's said beside one goes on its outer side.
    for (const [a, b] of versus) {
      const ia = row.indexOf(a);
      const ib = row.indexOf(b);
      if (ia < 0 || ib < 0 || Math.abs(ia - ib) !== 1 || partners(a).length > 1 || partners(b).length > 1) continue;
      const [l, r] = ia < ib ? [a, b] : [b, a];
      if (beside.has(l) && !beside.has(r)) [row[Math.min(ia, ib)], row[Math.max(ia, ib)]] = [r, l];
    }
  };

  // The order within each row: each box under the middle of what leads to it, then of what it leads to, sweeping
  // down and up; the order with the fewest crossings and boxes in the way is kept.
  rows.forEach(keepTogether);
  const none = new Map<string, number>();
  let pos = position(rows, none);
  let best = { rows: rows.map((r) => [...r]), score: score(pos) };
  const center = (id: string) => pos.get(id)!.x + width(id) / 2;
  for (let sweep = 0; sweep < 8 && best.score; sweep++) {
    const downward = sweep % 2 === 0;
    const order2 = downward ? rows.map((_, i) => i) : rows.map((_, i) => rows.length - 1 - i);
    for (const r of order2) {
      const bary = (id: string) => {
        const xs = downward
          ? down.filter((e) => e.to === id && pos.has(e.from)).map((e) => center(e.from))
          : down.filter((e) => host(e.from) === id && pos.has(e.to)).map((e) => center(e.to));
        return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : center(id);
      };
      const at = new Map(rows[r].map((id) => [id, bary(id)]));
      rows[r].sort((a, b) => at.get(a)! - at.get(b)!);
      keepTogether(rows[r]);
    }
    pos = position(rows, none);
    const s = score(pos);
    if (s < best.score) best = { rows: rows.map((r) => [...r]), score: s };
  }
  // Then a box is moved elsewhere in its row while that leaves fewer.
  for (let pass = 0, better = true; better && pass < 6 && best.score; pass++) {
    better = false;
    for (let r = 0; r < best.rows.length; r++)
      for (let i = 0; i < best.rows[r].length; i++)
        for (let j = 0; j < best.rows[r].length; j++) {
          if (i === j || !best.score) continue;
          const tried = best.rows.map((x) => [...x]);
          tried[r].splice(j, 0, ...tried[r].splice(i, 1));
          keepTogether(tried[r]);
          const sc = score(position(tried, none));
          if (sc < best.score) (best = { rows: tried, score: sc }), (better = true);
        }
  }
  // A box in a line's way is moved aside (docs/spec.html: move the box, never bend the line).
  // Each is tried on both sides of the line; the side that leaves fewer lines blocked is kept.
  let shift = new Map<string, number>();
  pos = position(best.rows, shift);
  for (let round = 0; round < 8; round++) {
    const now = score(pos);
    if (!now) break;
    let found: { shift: Map<string, number>; pos: Map<string, Pos>; score: number } | null = null;
    for (const w of ways(pos))
      for (const [o, q] of boxesOn(pos, w.pts, w.ends)) {
        const h = host(o);
        if (w.ends.includes(h)) continue;
        const xs = w.pts.map((p) => p.x);
        // Just clear of the line's nearest upright, or clear of the whole line.
        const near = xs.flatMap((x) => [x + 8 - q.x, x - 8 - (q.x + width(o))]);
        for (const by of [...near, Math.max(...xs) + 24 - q.x, -(q.x + blockW(h) - Math.min(...xs) + 24)]) {
          const tried = new Map(shift).set(h, (shift.get(h) ?? 0) + by);
          const p2 = position(best.rows, tried);
          const s2 = score(p2);
          if (s2 < now && (!found || s2 < found.score)) found = { shift: tried, pos: p2, score: s2 };
        }
      }
    // A story arrow with no form here: its end moved under it, or to its right for the bended arrow.
    for (const e of edges) {
      if (e.letter !== "story" || !pos.has(e.from) || !pos.has(e.to) || stepParent.has(e.to) || storyWay(pos, e.from, e.to)) continue;
      const a = bottom(pos, e.from);
      const P = pos.get(e.to)!;
      for (const by of [a.x - width(e.to) / 2 - P.x, a.x + 40 - P.x]) {
        const tried = new Map(shift).set(e.to, (shift.get(e.to) ?? 0) + by);
        const p2 = position(best.rows, tried);
        const s2 = score(p2);
        if (s2 < now && (!found || s2 < found.score)) found = { shift: tried, pos: p2, score: s2 };
      }
    }
    if (!found) break;
    shift = found.shift;
    pos = found.pos;
  }

  // Strokes, letter by letter, each as its plate draws it; what can't be is said in words.
  const T = (id: string) => top(pos, id);
  const B = (id: string) => bottom(pos, id);
  const clear = (pts: Pt[], ends: string[]) => !boxesOn(pos, pts, ends).length;
  const head = (x: number, y: number) => out.shapes.push({ points: `${x - 5},${y - 9} ${x + 5},${y - 9} ${x},${y}` });
  const headRight = (x: number, y: number) => out.shapes.push({ points: `${x - 9},${y - 5} ${x - 9},${y + 5} ${x},${y}` });
  // The story arrow: its head is always the same size; only the shaft gets longer.
  const storyDown = (x: number, y0: number, y1: number) => {
    const n = Math.max(y0 + 4, y1 - 22);
    out.shapes.push({ story: true, points: [[y0, 7], [n, 7], [n, 0], [y1, 12], [n, 24], [n, 17], [y0, 17]].map(([a, b]) => `${x - 12 + b},${a}`).join(" ") });
  };
  const noWay = (what: string, a: string, b: string) => out.notDrawn.push(`${what}: “${nm(a)}” and “${nm(b)}”`);
  if (axis.length > 1) {
    const a = pos.get(axis[0])!;
    const b = pos.get(axis.at(-1)!)!;
    out.paths.push({ d: `M${a.x - 20} ${a.y + 30} H${b.x + width(axis.at(-1)!) + 20}`, w: 5, grey: true });
  }
  for (const l of sp.letters) {
    if (l.letter === "story") {
      if (!pos.has(l.from) || !pos.has(l.to) || (inAxis.has(l.from) && inAxis.has(l.to))) continue;
      // Between two steps of one stack the numerals already draw the order (ill-formed, and sent back by the checker).
      if (stepParent.has(l.to) && stepParent.get(l.to) === stepParent.get(l.from)) continue;
      if (stepParent.has(l.to)) {
        noWay("leads to a step of something else", l.from, l.to);
        continue;
      }
      if (!below(B(l.from), T(l.to))) {
        out.notDrawn.push(`leads back to something above it: “${nm(l.from)}” to “${nm(l.to)}”`);
        continue;
      }
      const w = storyWay(pos, l.from, l.to);
      if (!w || !clear(w, [l.from, l.to])) {
        noWay("leads to it, with no clear way for its arrow", l.from, l.to);
        continue;
      }
      if (w.length === 2) storyDown(w[0].x, w[0].y + 8, w[1].y - 8);
      else {
        const [a, c, e] = w;
        out.paths.push({ d: `M${a.x} ${a.y + 4} V${c.y - 16} Q${c.x} ${c.y} ${c.x + 16} ${c.y} H${e.x - 9}`, w: 2.5 });
        headRight(e.x, e.y);
      }
    }
    if (l.letter === "fork" && pos.has(l.from)) {
      const a = B(l.from);
      const up = l.to.filter((t) => pos.has(t) && !below(a, T(t)));
      for (const t of up) out.notDrawn.push(`leads back to something above it: “${nm(l.from)}” to “${nm(t)}”`);
      const fw = l.to.filter((t) => pos.has(t) && !up.includes(t));
      if (!fw.length) continue;
      out.paths.push({ d: `M${a.x} ${a.y} V${a.y + 18}`, w: 3 });
      for (const t of fw) {
        const b = T(t);
        out.paths.push({ d: `M${a.x} ${a.y + 18} C${a.x} ${a.y + 44}, ${b.x} ${a.y + 30}, ${b.x} ${b.y - 9}`, w: 1.6 });
        head(b.x, b.y);
      }
    }
    if (l.letter === "bus" && pos.has(l.from)) {
      const a = B(l.from);
      const parts = l.to.filter((t) => pos.has(t));
      for (const t of parts) if (!below(a, T(t))) noWay("a part of it is above it", l.from, t);
      const busY = Math.min(...parts.filter((t) => below(a, T(t))).map((t) => T(t).y)) - 30;
      // Each part's leading arrow drops straight in; one with a box in its way is said, never bent round it.
      const ts = parts.filter((t) => below(a, T(t)) && clear([{ x: T(t).x, y: busY }, T(t)], [l.from, t]));
      for (const t of parts) if (below(a, T(t)) && !ts.includes(t)) noWay("a part of it, with a box in the way", l.from, t);
      if (!ts.length) continue;
      const xs = ts.map((t) => T(t).x);
      out.paths.push({ d: `M${a.x} ${a.y} V${busY}`, w: 3.5 }, { d: `M${Math.min(a.x, ...xs)} ${busY} H${Math.max(a.x, ...xs)}`, w: 3.5 });
      for (const t of ts) {
        const b = T(t);
        out.paths.push({ d: `M${b.x} ${busY} V${b.y - 9}`, w: 3.5 });
        head(b.x, b.y);
      }
    }
    if (l.letter === "steps" && stepsOf.get(l.of)?.length && pos.has(l.of)) {
      // The Numeral plate: a label, the angular bend down to a spine, and from it an arrow into each step,
      // its numeral level with the step's first line.
      const steps = stepsOf.get(l.of)!;
      const P = pos.get(l.of)!;
      const cx = P.x + width(l.of) / 2;
      const y0 = P.y + P.h;
      const sx = cx - SPINE;
      out.paths.push({ d: `M${cx} ${y0} V${y0 + 12}`, w: 2.5 });
      out.marks.push({ x: cx, y: y0 + 27, text: `${steps.length} steps`, size: 13, plain: true });
      out.paths.push({ d: `M${cx - 12} ${y0 + 34} L${sx} ${y0 + 62}`, w: 2.5 });
      const ys = steps.map((t) => pos.get(t)!.y + 16);
      out.paths.push({ d: `M${sx} ${y0 + 62} V${Math.max(...ys)}`, w: 2.5 });
      steps.forEach((t, i) => {
        const y = ys[i];
        out.paths.push({ d: `M${sx} ${y} H${sx + 30}`, w: 2.5 });
        headRight(sx + 38, y);
        out.marks.push({ x: sx + 52, y: y + 8, text: String(i + 1), size: 20 });
        out.paths.push({ d: `M${sx + 64} ${y - 10} V${y + 6} Q${sx + 64} ${y + 18} ${sx + 48} ${y + 20}`, w: 2 });
      });
    }
    if (l.letter === "y" && pos.has(l.to)) {
      const t = T(l.to);
      const j = { x: t.x, y: t.y - 34 };
      let drawn = 0;
      for (const f of l.from.filter((f) => pos.has(f))) {
        const c = corner(pos, f, l.to);
        if (!below(c, j) && c.y > j.y - 4) {
          noWay("one of what makes it is below it", f, l.to);
          continue;
        }
        if (!clear([c, j], [f, l.to])) {
          noWay("one of what makes it, with a box in the way", f, l.to);
          continue;
        }
        out.paths.push({ d: `M${c.x} ${c.y} L${j.x} ${j.y}`, w: 1.6 });
        drawn++;
      }
      if (!drawn) continue;
      out.paths.push({ d: `M${j.x} ${j.y} V${t.y - 9}`, w: 1.6 });
      head(t.x, t.y);
    }
    if ((l.letter === "describe" || l.letter === "aside") && pos.has(l.of)) {
      // Something said beside or under a thing that is also part of the structure: the aside bend into it below.
      const a = pos.get(l.of)!;
      for (const b of l.by.filter((b) => pos.has(b))) {
        const t = T(b);
        const sx = a.x + width(l.of);
        const sy = a.y + asideAt(l.of);
        out.paths.push({ d: `M${sx} ${sy} H${sx + 12} Q${sx + 26} ${sy} ${sx + 26} ${sy + 16} V${t.y - 26} Q${sx + 26} ${t.y - 18} ${t.x} ${t.y - 18} V${t.y - 9}`, w: l.letter === "aside" ? 1.6 : 1.4, ...(l.letter === "aside" ? { dot: true } : {}) });
        head(t.x, t.y);
      }
    }
    if (l.letter === "versus") {
      if (!pos.has(l.a) || !pos.has(l.b)) continue;
      if (rank.get(l.a) === undefined || rank.get(l.a) !== rank.get(l.b)) {
        out.notDrawn.push(`set against each other: “${nm(l.a)}” and “${nm(l.b)}”`);
        continue;
      }
      const [p, q] = pos.get(l.a)!.x < pos.get(l.b)!.x ? [l.a, l.b] : [l.b, l.a];
      const vy = Math.max(pos.get(p)!.y, pos.get(q)!.y) + 30;
      if (!clear([{ x: pos.get(p)!.x + width(p), y: vy }, { x: pos.get(q)!.x, y: vy }], [p, q])) {
        out.notDrawn.push(`set against each other: “${nm(l.a)}” and “${nm(l.b)}”`);
        continue;
      }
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
      for (const [f, t] of rungs) {
        const from = at(f);
        const to = at(t);
        // A rung that would cross another box isn't drawn: it's said below the map.
        if (!clear([from, to], [f.id, t.id])) {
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
      // Under its steps, when it has them.
      const bx = p.x + 18;
      const by = p.y + p.h;
      out.paths.push({ d: `M${bx + 12} ${by} L${bx} ${by + 12}`, w: 1.6 });
      let ly = by + 14 + stackH(id);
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
      const sy = p.y + asideAt(id);
      const ax = sx + 26;
      let ly = sy - 14;
      const ends: number[] = [];
      for (const b of as) {
        ends.push(ly + 14);
        out.lines.push({ id: b, x: ax + 20, y: ly + 4, w: LINE_W });
        ly += lineHeight(b) + 6;
      }
      // The plate (deck p. 11), dotted (the user, 2026-12-11): the first aside straight out, level with its thing; the
      // bend turns down to the rest.
      out.paths.push({ d: `M${sx} ${sy} H${ax + 8}`, w: 1.6, dot: true });
      headRight(ax + 16, sy);
      const rest = ends.slice(1);
      if (rest.length) {
        out.paths.push({ d: `M${sx + 10} ${sy} Q${ax} ${sy} ${ax} ${sy + 16} V${Math.max(...rest) - 8}`, w: 1.6, dot: true });
        for (const e of rest) (out.paths.push({ d: `M${ax} ${e - 8} Q${ax} ${e} ${ax + 8} ${e}`, w: 1.6, dot: true }), headRight(ax + 16, e));
      }
    }
  }
  // Moved so the drawing starts at (0, 0).
  const all = out.nodes.map((n) => ({ x0: n.x, x1: n.x + (stepParent.has(n.id) ? colW(n.id) : blockW(n.id)), y1: n.y + (stepParent.has(n.id) ? stepH(n.id) : blockH(n.id)) }));
  const minX = all.length ? Math.min(...all.map((a) => a.x0), ...out.paths.flatMap((p) => xsOf(p.d))) - 30 : 0;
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

/** The x of every point of an SVG path (absolute commands). */
function xsOf(d: string): number[] {
  const xs: number[] = [];
  const parts = d.match(/[MLCQHV]|-?\d+(?:\.\d+)?/g) ?? [];
  let cmd = "";
  let k = 0;
  for (const p of parts) {
    if (/[A-Z]/.test(p)) (cmd = p), (k = 0);
    else {
      if (cmd === "H" || (cmd !== "V" && k % 2 === 0)) xs.push(Number(p));
      k++;
    }
  }
  return xs;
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

/** How a map's boxes are joined, letter by letter, in words. */
export function spellingJoins(sp: Spelling): string[] {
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
  return joined.filter((j): j is string => Boolean(j));
}

/** A map in words, for the model: its boxes, then how they're joined, letter by letter. */
export function spellingText(sp: Spelling): string {
  return [sp.glance, ...sp.nodes.map((n) => `- ${n.name}: ${n.says}`), ...spellingJoins(sp).map((j) => `  ${j}`)].filter(Boolean).join("\n");
}
