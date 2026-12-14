// The timeline as a tree: down, one row for each thing made, in the order it was made (the unit is an action, not an
// hour); across, a tree. A thing's line drops down its left side, with a branch into each child; its children cascade
// down and to the right, in the order they were made, each starting at least half a box along from the one before (one
// to a row, they never need a whole box's width). Packed by time: each row holds one thing, so a subtree keeps clear of
// another only in the rows they share, and what happened at different times shares columns.
import type { TimelineStep } from "../shared/canvas.ts";

/** Where a thing's line drops, from its left edge. */
export const TRUNK = 14;
/** How far right of the line its children start. */
const INDENT = 20;

export interface TreeRow {
  id: string;
  /** Its row, from the top: the order it was made in. */
  row: number;
  /** Its centre across, from 0 at the left edge of the leftmost box. */
  x: number;
  from?: string;
  step: TimelineStep;
}

/** A row's footprint: its leftmost and rightmost x. */
type Print = Map<number, [number, number]>;

function merge(into: Print, other: Print, off: number) {
  for (const [row, [l, r]] of other) {
    const was = into.get(row);
    into.set(row, was ? [Math.min(was[0], l + off), Math.max(was[1], r + off)] : [l + off, r + off]);
  }
}

/** The least shift that keeps `print` clear of `placed` by `gap` in every row they share; null when they share none. */
function room(placed: Print, print: Print, gap: number): number | null {
  let need: number | null = null;
  for (const [row, [l]] of print) {
    const p = placed.get(row);
    if (p) need = Math.max(need ?? -Infinity, p[1] + gap - l);
  }
  return need;
}

/**
 * Lays out what was added, from the timeline's steps. `width` is a box's width and `gap` the least room between boxes
 * side by side in the same row. Something whose parent isn't among them starts a tree of its own.
 */
export function layTree(steps: TimelineStep[], width: number, gap: number): TreeRow[] {
  const added = steps.filter((s) => s.what === "added" && s.ids[0]);
  const rowOf = new Map(added.map((s, i) => [s.ids[0], i]));
  const kids = new Map<string | null, string[]>();
  for (const s of added) {
    const p = s.from && rowOf.has(s.from) && rowOf.get(s.from)! < rowOf.get(s.ids[0])! ? s.from : null;
    kids.set(p, [...(kids.get(p) ?? []), s.ids[0]]);
  }
  const half = width / 2;
  const step = width / 2;
  const lay = (id: string): { xs: Map<string, number>; print: Print } => {
    const xs = new Map([[id, 0]]);
    const row = rowOf.get(id)!;
    const print: Print = new Map([[row, [-half, half]]]);
    const trunk = -half + TRUNK;
    const acc: Print = new Map();
    let prev: number | null = null;
    let last = row;
    for (const c of kids.get(id) ?? []) {
      const sub = lay(c);
      // Right of its parent's line; at least half a box past the one before; clear of its older siblings' subtrees.
      let off = trunk + INDENT + half;
      if (prev !== null) off = Math.max(off, prev + step);
      off = Math.max(off, room(acc, sub.print, gap) ?? -Infinity);
      prev = off;
      merge(acc, sub.print, off);
      for (const [k, v] of sub.xs) xs.set(k, v + off);
      // The branch from the line into it, in its row.
      merge(acc, new Map([[rowOf.get(c)!, [trunk - 3, off - half]]]), 0);
      last = rowOf.get(c)!;
    }
    merge(print, acc, 0);
    // The line itself, down the rows to its last child.
    for (let r = row + 1; r < last; r++) merge(print, new Map([[r, [trunk - 3, trunk + 3]]]), 0);
    return { xs, print };
  };
  const all = new Map<string, number>();
  const placed: Print = new Map();
  for (const root of kids.get(null) ?? []) {
    const { xs, print } = lay(root);
    const left = Math.min(...[...print.values()].map(([l]) => l));
    const off = Math.max(-left, room(placed, print, gap) ?? -left);
    for (const [k, v] of xs) all.set(k, v + off);
    merge(placed, print, off);
  }
  const byId = new Map(added.map((s) => [s.ids[0], s]));
  return added.map((s) => ({ id: s.ids[0], row: rowOf.get(s.ids[0])!, x: all.get(s.ids[0])!, from: [...kids].find(([, v]) => v.includes(s.ids[0]))?.[0] ?? undefined, step: byId.get(s.ids[0])! }));
}
