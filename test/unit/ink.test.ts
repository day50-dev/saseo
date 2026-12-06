import assert from "node:assert/strict";
import { test } from "node:test";
import { type InkItem, type Item, inkFrom, inkPlace } from "../../shared/canvas.ts";

test("strokes become a box with points relative to its corner", () => {
  const ink = inkFrom([[10, 20, 30, 40], [50, 25]])!;
  assert.deepEqual({ x: ink.x, y: ink.y, w: ink.w, h: ink.h }, { x: 3, y: 13, w: 54, h: 34 });
  assert.deepEqual(ink.strokes, [[7, 7, 27, 27], [47, 12]]);
});

test("nothing drawable is nothing", () => {
  assert.equal(inkFrom(null), null);
  assert.equal(inkFrom([]), null);
  assert.equal(inkFrom([[1], ["a", "b"], "x"]), null);
});

test("ink on something is shown as far from it as when drawn; loose ink stays put", () => {
  const ink: InkItem = { kind: "ink", id: "i", at: "", x: 110, y: 60, w: 10, h: 10, strokes: [[0, 0]], on: { id: "c", ax: 100, ay: 50 } };
  const card = { kind: "note", id: "c", x: 300, y: 400 } as unknown as Item;
  assert.deepEqual(inkPlace(ink, new Map([["c", card]])), { x: 310, y: 410 });
  assert.deepEqual(inkPlace(ink, new Map()), { x: 110, y: 60 });
  assert.deepEqual(inkPlace({ ...ink, on: undefined }, new Map([["c", card]])), { x: 110, y: 60 });
});
