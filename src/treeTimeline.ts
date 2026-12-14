// The timeline as a tree: down, one row for each thing made, in the order it was made (the unit is an action, not an
// hour); across, a tree, each thing centred over what came from it, its children left to right in the order they were
// made. Packed by time: each row holds one thing, so a subtree keeps clear of another only in the rows they share, and
// what happened at different times shares columns.
import type { TimelineStep } from "../shared/canvas.ts";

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
 * side by side. Something whose parent isn't among them starts a tree of its own.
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
  const sep = width + gap;
  const lay = (id: string): { xs: Map<string, number>; print: Print } => {
    const xs = new Map([[id, 0]]);
    const print: Print = new Map([[rowOf.get(id)!, [-half, half]]]);
    const placed: { id: string; off: number; xs: Map<string, number>; print: Print }[] = [];
    const acc: Print = new Map();
    let prev: number | null = null;
    for (const c of kids.get(id) ?? []) {
      const sub = lay(c);
      let off = room(acc, sub.print, gap) ?? 0;
      // Children left to right, in the order they were made.
      if (prev !== null) off = Math.max(off, prev + sep);
      prev = off;
      merge(acc, sub.print, off);
      placed.push({ id: c, off, ...sub });
    }
    if (placed.length) {
      const mid = (placed[0].off + placed.at(-1)!.off) / 2;
      for (const p of placed) {
        for (const [k, v] of p.xs) xs.set(k, v + p.off - mid);
        merge(print, p.print, p.off - mid);
        // The line down to it crosses the rows between.
        const lo = Math.min(0, p.off - mid) - 6;
        const hi = Math.max(0, p.off - mid) + 6;
        for (let r = rowOf.get(id)! + 1; r < rowOf.get(p.id)!; r++) merge(print, new Map([[r, [lo, hi]]]), 0);
      }
    }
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
