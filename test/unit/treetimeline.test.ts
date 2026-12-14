// The timeline as a tree: one row per thing made, children left to right under what they came from, no two boxes or
// lines in each other's way, and what happened at different times sharing columns.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { TimelineStep } from "../../shared/canvas.ts";
import { DROP, layTree } from "../../src/treeTimeline.ts";

let seq = 0;
const add = (id: string, from?: string): TimelineStep => ({ seq: ++seq, at: "2026-12-14T10:00:00Z", what: "added", ids: [id], label: id, kind: "card", ...(from ? { from } : {}) });
const W = 100;
const G = 20;

test("one row per thing made, in order; the parent centred over its children, which cascade half a box apart", () => {
  const rows = layTree([add("a"), add("b", "a"), add("c", "a"), add("d", "a"), { seq: ++seq, at: "", what: "moved", ids: ["a"], label: "" }], W, G);
  assert.deepEqual(rows.map((r) => [r.id, r.row]), [["a", 0], ["b", 1], ["c", 2], ["d", 3]]);
  const x = Object.fromEntries(rows.map((r) => [r.id, r.x]));
  assert.equal(x.c - x.b, W / 2, "half a box past the one before");
  assert.equal(x.d - x.c, W / 2);
  assert.equal(x.a, (x.b + x.d) / 2, "the parent centred over them");
  assert.equal(rows.find((r) => r.id === "b")!.from, "a");
});

test("no drop from a parent's rail crosses a box", () => {
  const rows = layTree([add("a"), add("b", "a"), add("b1", "b"), add("c", "a"), add("b2", "b"), add("d", "a"), add("e")], W, G);
  const at = new Map(rows.map((r) => [r.id, r]));
  for (const r of rows) {
    const p = r.from && at.get(r.from);
    if (!p) continue;
    const dropX = r.x + DROP;
    for (const o of rows)
      if (o.row > p.row && o.row < r.row) assert.ok(dropX <= o.x - W / 2 || dropX >= o.x + W / 2, `${r.id}'s drop clear of ${o.id}`);
  }
});

test("separate starts at different times share columns", () => {
  const rows = layTree([add("a"), add("a1", "a"), add("a2", "a"), add("b"), add("b1", "b")], W, G);
  const x = Object.fromEntries(rows.map((r) => [r.id, r.x]));
  assert.equal(x.b, Math.min(...Object.values(x)), "b, made after a's tree, goes back to the left");
});

test("a later start keeps clear of lines still running down past its row", () => {
  // a's second child comes after b: the line from a down to it crosses b's row.
  const rows = layTree([add("a"), add("a1", "a"), add("b"), add("a2", "a")], W, G);
  const x = Object.fromEntries(rows.map((r) => [r.id, r.x]));
  // a2's drop from a's rail runs down past b's row.
  const line = x.a2 + DROP;
  assert.ok(x.b + W / 2 <= line - 3 || x.b - W / 2 >= line + 3, `b clear of a2's drop (b ${x.b}, drop at ${line})`);
});

test("something whose parent was made later, or isn't there, starts its own tree", () => {
  const rows = layTree([add("a", "zz"), add("b", "c"), add("c")], W, G);
  assert.deepEqual(rows.map((r) => r.from ?? null), [null, null, null]);
});
