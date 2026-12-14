// The timeline as a tree: down, one row for each thing made, in the order it was made (the unit is an action, not an
// hour); across, a tree, each thing centred over its children, as trees are drawn. Its children cascade down and to the
// right in the order they were made, each starting at least half a box along from the one before: one to a row, they
// never need a whole box's width. A rail runs under it and each child has its own drop from the rail, just right of the
// child's middle, where the box before it ends, so no line crosses a box. Packed by time: each row holds one thing, so
// a subtree keeps clear of another only in the rows they share, and what happened at different times shares columns.
import type { TimelineStep } from "../shared/canvas.ts";

/** Where a child's drop from its parent's rail meets it: this far right of its middle. */
export const DROP = 10;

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
type Span = Map<number, [number, number]>;
/** What a subtree takes up, row by row: its boxes, and the lines running down past other rows. */
type Print = { box: Span; line: Span };
/** How far a line keeps from anything else. */
const LINE_GAP = 4;

const empty = (): Print => ({ box: new Map(), line: new Map() });

function mergeSpan(into: Span, other: Span, off: number) {
  for (const [row, [l, r]] of other) {
    const was = into.get(row);
    into.set(row, was ? [Math.min(was[0], l + off), Math.max(was[1], r + off)] : [l + off, r + off]);
  }
}
function merge(into: Print, other: Print, off: number) {
  mergeSpan(into.box, other.box, off);
  mergeSpan(into.line, other.line, off);
}

/** The least shift that keeps `print` clear of `placed` in every row they share (boxes by `gap`, a line by a little). */
function room(placed: Print, print: Print, gap: number): number | null {
  let need: number | null = null;
  const pairs: [Span, Span, number][] = [
    [placed.box, print.box, gap],
    [placed.box, print.line, LINE_GAP],
    [placed.line, print.box, LINE_GAP],
    [placed.line, print.line, LINE_GAP],
  ];
  for (const [a, b, g] of pairs)
    for (const [row, [l]] of b) {
      const p = a.get(row);
      if (p) need = Math.max(need ?? -Infinity, p[1] + g - l);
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
    const print: Print = { box: new Map([[row, [-half, half]]]), line: new Map() };
    const acc = empty();
    const offs: number[] = [];
    let prev: number | null = null;
    for (const c of kids.get(id) ?? []) {
      const sub = lay(c);
      // Its drop from the rail runs down every row between this and it.
      const withDrop = empty();
      merge(withDrop, sub.print, 0);
      for (let r = row + 1; r < rowOf.get(c)!; r++) mergeSpan(withDrop.line, new Map([[r, [DROP - 1, DROP + 1]]]), 0);
      // At least half a box past the one before; clear of its older siblings' subtrees and drops.
      let off: number = prev === null ? 0 : prev + step;
      off = Math.max(off, room(acc, withDrop, gap) ?? -Infinity);
      prev = off;
      offs.push(off);
      merge(acc, withDrop, off);
      for (const [k, v] of sub.xs) xs.set(k, v + off);
    }
    if (offs.length) {
      // Centred over its children.
      const mid = (offs[0] + offs.at(-1)!) / 2;
      for (const k of [...xs.keys()]) if (k !== id) xs.set(k, xs.get(k)! - mid);
      merge(print, acc, -mid);
    }
    return { xs, print };
  };
  const all = new Map<string, number>();
  const placed = empty();
  for (const root of kids.get(null) ?? []) {
    const { xs, print } = lay(root);
    const left = Math.min(...[...print.box.values(), ...print.line.values()].map(([l]) => l));
    const off = Math.max(-left, room(placed, print, gap) ?? -left);
    for (const [k, v] of xs) all.set(k, v + off);
    merge(placed, print, off);
  }
  const byId = new Map(added.map((s) => [s.ids[0], s]));
  return added.map((s) => ({ id: s.ids[0], row: rowOf.get(s.ids[0])!, x: all.get(s.ids[0])!, from: [...kids].find(([, v]) => v.includes(s.ids[0]))?.[0] ?? undefined, step: byId.get(s.ids[0])! }));
}
