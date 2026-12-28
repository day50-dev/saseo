// Categorize (docs/BRAINSTORM.md, "Borders"): the canvas's cards moved into countries of the basic kinds of thing they
// are, and the borders drawn round them. Mechanics only: which kind each card is in, and what else it belongs to, is
// the model's (server/borders.ts). A card is in its best kind; each other kind it belongs to shows a link to it.
import { type ClusterChart, clusterIds } from "../shared/canvas.ts";

export type Box = { x: number; y: number; w: number; h: number };
export type Move = { id: string; x: number; y: number };

export const GAP = 60;
export const PAD = 70;
export const HEAD = 50;
export const SUB_HEAD = 90;
/** A split kind's own border, inside its country, this far round its cards. */
export const SUB_PAD = 24;
export const LINK_W = 340;
export const LINK_H = 52;
const REGION_GAP = 420;
const PER_ROW = 4;

/** A kind's members on the canvas now, by id, in the order sorted; when it's been split, its own kinds, and theirs. */
type Node = { path: string; name?: string; ids: string[]; kids?: Node[] };
function treeOf(chart: ClusterChart, path: string, boxes: Map<string, Box>): Node {
  const sp = chart.splits?.[path];
  if (!sp) return { path, ids: clusterIds(chart, path).map((i) => chart.items[i].ref).filter((r): r is string => Boolean(r && boxes.has(r))) };
  const kids = sp.groups.map((k, ki) => ({ ...treeOf(chart, `${path}.${ki}`, boxes), name: k.name })).filter((n) => n.ids.length);
  return { path, ids: kids.flatMap((n) => n.ids), kids };
}

/** The cards linked to from a kind: those that belong to it too, though their best kind is another. */
export function linksInto(chart: ClusterChart, g: number, boxes: Map<string, Box>): { ref: string; name: string }[] {
  return chart.items.filter((it) => it.group !== g && it.also?.includes(g) && it.ref && boxes.has(it.ref)).map((it) => ({ ref: it.ref!, name: it.name }));
}

/** Rows of link tiles across a width: how tall they are. */
const linkRows = (n: number, width: number) => (n ? Math.ceil(n / Math.max(1, Math.floor((width + GAP / 2) / (LINK_W + GAP / 2)))) * (LINK_H + GAP / 2) + GAP / 2 : 0);

/** Cards packed in a few columns, each to the shortest: where each goes, from the block's corner, and its size. */
function pack(ids: string[], boxes: Map<string, Box>) {
  const cols = Math.min(3, Math.max(1, Math.ceil(Math.sqrt(ids.length))));
  const colW = Math.max(...ids.map((id) => boxes.get(id)!.w));
  const tops = new Array(cols).fill(0);
  const at = new Map<string, { x: number; y: number }>();
  for (const id of ids) {
    const c = tops.indexOf(Math.min(...tops));
    at.set(id, { x: c * (colW + GAP), y: tops[c] });
    tops[c] += boxes.get(id)!.h + GAP;
  }
  return { at, w: cols * colW + (cols - 1) * GAP, h: Math.max(...tops) - GAP };
}

/**
 * A kind laid out, from its corner: its cards packed, or, split, its own kinds in a grid, each with its border round
 * it and room above for its name, as many columns as make it nearest a square (four of a size go two by two), never
 * one long column down the screen. Each of those kinds is laid out the same way, so a kind split again nests.
 */
function lay(n: Node, boxes: Map<string, Box>): { w: number; h: number; place: (x: number, y: number) => Map<string, { x: number; y: number }> } {
  if (!n.kids) {
    const p = pack(n.ids, boxes);
    return { w: p.w, h: p.h, place: (x, y) => new Map([...p.at].map(([id, a]) => [id, { x: x + a.x, y: y + a.y }])) };
  }
  const kids = n.kids.map((k) => lay(k, boxes));
  // Each kind's outside: its border's padding round it, its name's room above.
  // Each kind's name is written inside the bottom of its border, where there's usually room: the room is kept there.
  const outer = kids.map((k) => ({ w: k.w + 2 * SUB_PAD, h: SUB_PAD + k.h + SUB_HEAD }));
  const gridOf = (cols: number) => {
    const colW = Array.from({ length: cols }, (_, c) => Math.max(0, ...outer.filter((_, i) => i % cols === c).map((o) => o.w)));
    const rowH = Array.from({ length: Math.ceil(outer.length / cols) }, (_, r) => Math.max(0, ...outer.slice(r * cols, r * cols + cols).map((o) => o.h)));
    const w = colW.reduce((a, b) => a + b + GAP, 0) - GAP;
    const h = rowH.reduce((a, b) => a + b + GAP, 0) - GAP;
    return { cols, colW, rowH, w, h, off: Math.abs(Math.log(w / h)) };
  };
  const best = Array.from({ length: outer.length }, (_, i) => gridOf(i + 1)).reduce((a, b) => (b.off < a.off ? b : a));
  return {
    w: best.w,
    h: best.h,
    place: (x, y) => {
      const at = new Map<string, { x: number; y: number }>();
      kids.forEach((k, i) => {
        const c = i % best.cols;
        const r = Math.floor(i / best.cols);
        const bx = x + best.colW.slice(0, c).reduce((a, b) => a + b + GAP, 0);
        const by = y + best.rowH.slice(0, r).reduce((a, b) => a + b + GAP, 0);
        for (const [id, a] of k.place(bx + SUB_PAD, by + SUB_PAD)) at.set(id, a);
      });
      return at;
    },
  };
}

/**
 * Where every card goes when the canvas is categorized: each kind a country, its cards packed inside under its name
 * (under its own kinds' names, when split), room left at the bottom for the links into it; the countries in rows,
 * starting where the canvas's cards start.
 */
export function categorizeLayout(chart: ClusterChart, boxes: Map<string, Box>): Move[] {
  if (!boxes.size) return [];
  // Where the sorted things are now (a note going along with its card doesn't count).
  const sorted = chart.items.flatMap((it) => (it.ref && boxes.has(it.ref) ? [boxes.get(it.ref)!] : []));
  const all = sorted.length ? sorted : [...boxes.values()];
  const x0 = Math.min(...all.map((b) => b.x));
  const y0 = Math.min(...all.map((b) => b.y));
  const moves: Move[] = [];
  let x = x0 + PAD;
  let y = y0 + HEAD;
  let tallest = 0;
  let inRow = 0;
  chart.groups.forEach((_, g) => {
    const root = treeOf(chart, String(g), boxes);
    if (!root.ids.length) return;
    const laid = lay(root, boxes);
    const innerW = Math.max(LINK_W, laid.w);
    const innerH = laid.h + linkRows(linksInto(chart, g, boxes).length, innerW);
    if (inRow === PER_ROW) {
      x = x0 + PAD;
      y += tallest + REGION_GAP;
      tallest = 0;
      inRow = 0;
    }
    for (const [id, at] of laid.place(x, y)) moves.push({ id, x: Math.round(at.x), y: Math.round(at.y) });
    x += innerW + 2 * PAD + REGION_GAP;
    tallest = Math.max(tallest, HEAD + innerH + PAD);
    inRow++;
  });
  return moves;
}

/** One of a kind's own kinds, where it's drawn: its path ("2.1.0"), how deep it is, and whether it's split again. */
export type Zone = { path: string; name: string; ids: string[]; depth: number; x: number; y: number; w: number; h: number; count: number; split: boolean };

export type Country = {
  g: number;
  name: string;
  /** The country, from its border's corner: round its cards where they are now, with room for its name and links. */
  x: number;
  y: number;
  w: number;
  h: number;
  count: number;
  /** Its cards, to move together by its name. */
  ids: string[];
  split: boolean;
  /** Its own kinds, when split, and theirs when split again, outermost first: each one's border round its cards. */
  subs: Zone[];
  links: { ref: string; name: string; x: number; y: number }[];
};

/** The countries as drawn, round where their cards are now (they may have been moved since). */
export function countriesOf(chart: ClusterChart, boxes: Map<string, Box>): Country[] {
  const out: Country[] = [];
  // What a kind takes up: round its cards, or round its own kinds, with room at its bottom for its name.
  const zones: Zone[] = [];
  const extent = (n: Node, depth: number): Box => {
    if (!n.kids) {
      const bs = n.ids.map((id) => boxes.get(id)!);
      const x = Math.min(...bs.map((b) => b.x));
      const y = Math.min(...bs.map((b) => b.y));
      return { x, y, w: Math.max(...bs.map((b) => b.x + b.w)) - x, h: Math.max(...bs.map((b) => b.y + b.h)) - y };
    }
    const mine: Zone[] = [];
    const at = zones.length;
    for (const k of n.kids) {
      const e = extent(k, depth + 1);
      const z = { path: k.path, name: k.name!, ids: k.ids, depth, x: e.x - SUB_PAD, y: e.y - SUB_PAD, w: e.w + 2 * SUB_PAD, h: e.h + SUB_PAD + SUB_HEAD, count: k.ids.length, split: Boolean(k.kids) };
      mine.push(z);
    }
    // Outermost first: drawn under the kinds inside them.
    zones.splice(at, 0, ...mine);
    const x = Math.min(...mine.map((z) => z.x));
    const y = Math.min(...mine.map((z) => z.y));
    return { x, y, w: Math.max(...mine.map((z) => z.x + z.w)) - x, h: Math.max(...mine.map((z) => z.y + z.h)) - y };
  };
  chart.groups.forEach((grp, g) => {
    const root = treeOf(chart, String(g), boxes);
    if (!root.ids.length) return;
    zones.length = 0;
    const e = extent(root, 0);
    const innerW = Math.max(LINK_W, e.w);
    const perRow = Math.max(1, Math.floor((innerW + GAP / 2) / (LINK_W + GAP / 2)));
    const bottomOf = e.y + e.h;
    const links = linksInto(chart, g, boxes).map((l, i) => ({ ...l, x: e.x + (i % perRow) * (LINK_W + GAP / 2), y: bottomOf + GAP / 2 + Math.floor(i / perRow) * (LINK_H + GAP / 2) }));
    const top = e.y - HEAD;
    const bottom = bottomOf + linkRows(links.length, innerW) + PAD;
    out.push({ g, name: grp.name, x: e.x - PAD, y: top, w: innerW + 2 * PAD, h: bottom - top, count: root.ids.length, ids: root.ids, split: Boolean(root.kids), subs: [...zones], links });
  });
  return out;
}

/**
 * Countries that have grown into each other (a card arrived below its kind, and the kind now reaches into the one
 * beneath): each overlapped country is pushed down as a whole, keeping its own layout, just far enough to clear, and
 * so on down. Nothing moves when nothing overlaps. Moves are for the countries' cards.
 */
export function separate(chart: ClusterChart, boxes: Map<string, Box>): Move[] {
  const at = new Map([...boxes].map(([id, b]) => [id, { ...b }]));
  const moved = new Set<string>();
  const hits = (a: Country, b: Country) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  for (let round = 0; round < 50; round++) {
    const cs = countriesOf(chart, at).sort((a, b) => a.y - b.y || a.x - b.x);
    let pushed = false;
    for (let i = 0; i < cs.length && !pushed; i++)
      for (let j = i + 1; j < cs.length && !pushed; j++) {
        const [a, b] = [cs[i], cs[j]];
        if (!hits(a, b)) continue;
        // The lower one goes down below the upper, with the gap countries keep.
        const dy = a.y + a.h + GAP - b.y;
        for (const id of b.ids) {
          const box = at.get(id)!;
          box.y += dy;
          moved.add(id);
        }
        pushed = true;
      }
    if (!pushed) break;
  }
  return [...moved].map((id) => ({ id, x: Math.round(at.get(id)!.x), y: Math.round(at.get(id)!.y) }));
}
