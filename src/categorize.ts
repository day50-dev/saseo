// Categorize (docs/BRAINSTORM.md, "Borders"): the canvas's cards moved into countries of the basic kinds of thing they
// are, and the borders drawn round them. Mechanics only: which kind each card is in, and what else it belongs to, is
// the model's (server/borders.ts). A card is in its best kind; each other kind it belongs to shows a link to it.
import { type ClusterChart, clusterIds } from "../shared/canvas.ts";

export type Box = { x: number; y: number; w: number; h: number };
export type Move = { id: string; x: number; y: number };

export const GAP = 60;
export const PAD = 70;
export const HEAD = 50;
export const SUB_HEAD = 70;
export const LINK_W = 340;
export const LINK_H = 52;
const REGION_GAP = 420;
const PER_ROW = 4;

/** A kind's members on the canvas now, by id, in the order sorted; split into its kinds when it's been split. */
function blocksOf(chart: ClusterChart, g: number, boxes: Map<string, Box>): { name?: string; ids: string[] }[] {
  const idsIn = (idx: number[]) => idx.map((i) => chart.items[i].ref).filter((r): r is string => Boolean(r && boxes.has(r)));
  const sp = chart.splits?.[String(g)];
  if (!sp) return [{ ids: idsIn(clusterIds(chart, String(g))) }];
  return sp.groups.map((k, ki) => ({ name: k.name, ids: idsIn(clusterIds(chart, `${g}.${ki}`)) })).filter((b) => b.ids.length);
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
  let rowH = 0;
  let inRow = 0;
  chart.groups.forEach((_, g) => {
    const blocks = blocksOf(chart, g, boxes);
    if (!blocks.length) return;
    const packed = blocks.map((b) => ({ ...b, ...pack(b.ids, boxes) }));
    const innerW = Math.max(LINK_W, ...packed.map((p) => p.w));
    const split = blocks.some((b) => b.name);
    const innerH = packed.reduce((s, p) => s + (split ? SUB_HEAD : 0) + p.h + GAP, 0) - GAP + linkRows(linksInto(chart, g, boxes).length, innerW);
    if (inRow === PER_ROW) {
      x = x0 + PAD;
      y += rowH + REGION_GAP;
      rowH = 0;
      inRow = 0;
    }
    let by = y;
    for (const p of packed) {
      if (split) by += SUB_HEAD;
      for (const [id, at] of p.at) moves.push({ id, x: Math.round(x + at.x), y: Math.round(by + at.y) });
      by += p.h + GAP;
    }
    x += innerW + 2 * PAD + REGION_GAP;
    rowH = Math.max(rowH, HEAD + innerH + PAD);
    inRow++;
  });
  return moves;
}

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
  /** Its own kinds, when split: each one's name, over its cards. */
  subs: { name: string; x: number; y: number }[];
  links: { ref: string; name: string; x: number; y: number }[];
};

/** The countries as drawn, round where their cards are now (they may have been moved since). */
export function countriesOf(chart: ClusterChart, boxes: Map<string, Box>): Country[] {
  const out: Country[] = [];
  chart.groups.forEach((grp, g) => {
    const blocks = blocksOf(chart, g, boxes);
    const ids = blocks.flatMap((b) => b.ids);
    if (!ids.length) return;
    const bs = ids.map((id) => boxes.get(id)!);
    const minX = Math.min(...bs.map((b) => b.x));
    const minY = Math.min(...bs.map((b) => b.y));
    const maxX = Math.max(...bs.map((b) => b.x + b.w));
    const maxY = Math.max(...bs.map((b) => b.y + b.h));
    const innerW = Math.max(LINK_W, maxX - minX);
    const split = blocks.some((b) => b.name);
    const subs = split
      ? blocks.map((b) => ({ name: b.name!, x: Math.min(...b.ids.map((id) => boxes.get(id)!.x)), y: Math.min(...b.ids.map((id) => boxes.get(id)!.y)) - SUB_HEAD + 14 }))
      : [];
    const perRow = Math.max(1, Math.floor((innerW + GAP / 2) / (LINK_W + GAP / 2)));
    const links = linksInto(chart, g, boxes).map((l, i) => ({ ...l, x: minX + (i % perRow) * (LINK_W + GAP / 2), y: maxY + GAP / 2 + Math.floor(i / perRow) * (LINK_H + GAP / 2) }));
    const top = minY - HEAD - (split ? SUB_HEAD : 0);
    const bottom = maxY + linkRows(links.length, innerW) + PAD;
    out.push({ g, name: grp.name, x: minX - PAD, y: top, w: innerW + 2 * PAD, h: bottom - top, count: ids.length, ids, split, subs, links });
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
