// The timeline as a tree: one row per thing made, children left to right under what they came from, no two boxes or
// lines in each other's way, and what happened at different times sharing columns.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { TimelineStep } from "../../shared/canvas.ts";
import { layTree } from "../../src/treeTimeline.ts";

let seq = 0;
const add = (id: string, from?: string): TimelineStep => ({ seq: ++seq, at: "2026-12-14T10:00:00Z", what: "added", ids: [id], label: id, kind: "card", ...(from ? { from } : {}) });
const W = 100;
const G = 20;

test("one row per thing made, in order; children left to right, centred under their parent", () => {
  const rows = layTree([add("a"), add("b", "a"), add("c", "a"), add("d", "a"), { seq: ++seq, at: "", what: "moved", ids: ["a"], label: "" }], W, G);
  assert.deepEqual(rows.map((r) => [r.id, r.row]), [["a", 0], ["b", 1], ["c", 2], ["d", 3]]);
  const x = Object.fromEntries(rows.map((r) => [r.id, r.x]));
  assert.ok(x.b < x.c && x.c < x.d, "children left to right");
  assert.ok(x.c - x.b >= W + G && x.d - x.c >= W + G, "side by side, not on top of each other");
  assert.equal(x.a, (x.b + x.d) / 2, "the parent centred over them");
  assert.equal(rows.find((r) => r.id === "b")!.from, "a");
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
  const lo = Math.min(x.a, x.a2) - 6;
  const hi = Math.max(x.a, x.a2) + 6;
  assert.ok(x.b + W / 2 <= lo || x.b - W / 2 >= hi, `b clear of the line from a to a2 (b ${x.b}, line ${lo}..${hi})`);
});

test("something whose parent was made later, or isn't there, starts its own tree", () => {
  const rows = layTree([add("a", "zz"), add("b", "c"), add("c")], W, G);
  assert.deepEqual(rows.map((r) => r.from ?? null), [null, null, null]);
});
