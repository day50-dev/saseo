// The timeline as a tree: one row per thing made, children left to right under what they came from, no two boxes or
// lines in each other's way, and what happened at different times sharing columns.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { TimelineStep } from "../../shared/canvas.ts";
import { layTree, TRUNK } from "../../src/treeTimeline.ts";

let seq = 0;
const add = (id: string, from?: string): TimelineStep => ({ seq: ++seq, at: "2026-12-14T10:00:00Z", what: "added", ids: [id], label: id, kind: "card", ...(from ? { from } : {}) });
const W = 100;
const G = 20;

test("one row per thing made, in order; children cascade down and right, half a box apart, right of the parent's line", () => {
  const rows = layTree([add("a"), add("b", "a"), add("c", "a"), add("d", "a"), { seq: ++seq, at: "", what: "moved", ids: ["a"], label: "" }], W, G);
  assert.deepEqual(rows.map((r) => [r.id, r.row]), [["a", 0], ["b", 1], ["c", 2], ["d", 3]]);
  const x = Object.fromEntries(rows.map((r) => [r.id, r.x]));
  assert.ok(x.b < x.c && x.c < x.d, "children left to right");
  assert.equal(x.c - x.b, W / 2, "half a box past the one before");
  assert.equal(x.d - x.c, W / 2);
  assert.ok(x.b - W / 2 > x.a - W / 2 + TRUNK, "right of the line down the parent's left side");
  assert.equal(rows.find((r) => r.id === "b")!.from, "a");
});

test("a child's own children keep clear of its younger siblings in the rows they share", () => {
  // b's child b1 is made after c: c's row and b1's row differ, but b1 must clear c's branch and box where they meet.
  const rows = layTree([add("a"), add("b", "a"), add("c", "a"), add("b1", "b"), add("d", "a")], W, G);
  const x = Object.fromEntries(rows.map((r) => [r.id, r.x]));
  // d is made after b1, so it starts clear of b1's box in no shared row; it still cascades right of c.
  assert.ok(x.d > x.c);
  // In b1's row, the parent's line to d runs past: b1 sits right of that line.
  assert.ok(x.b1 - W / 2 > x.a - W / 2 + TRUNK);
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
  // The line drops down a's left side.
  const line = x.a - W / 2 + TRUNK;
  assert.ok(x.b + W / 2 <= line - 3 || x.b - W / 2 >= line + 3, `b clear of the line down a's left side (b ${x.b}, line at ${line})`);
});

test("something whose parent was made later, or isn't there, starts its own tree", () => {
  const rows = layTree([add("a", "zz"), add("b", "c"), add("c")], W, G);
  assert.deepEqual(rows.map((r) => r.from ?? null), [null, null, null]);
});
