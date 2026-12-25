import assert from "node:assert/strict";
import { test } from "node:test";
import { nextWay } from "../../src/PanelPad.tsx";

// A tall map at the start of a row: the row runs along its top, and a PDF sits further off, level with its middle.
const map = { id: "map", x: 0, y: 0, w: 1500, h: 5000 };
const pdf = { id: "pdf", x: -800, y: 0, w: 600, h: 780 };
const next = { id: "next", x: 1700, y: 0, w: 600, h: 300 };
const after = { id: "after", x: 2500, y: 0, w: 600, h: 300 };
const low = { id: "low", x: 3400, y: 2300, w: 600, h: 780 };
const all = [map, pdf, next, after, low];

test("from a tall map, right is what's beside it, not what's level with its middle further off", () => {
  assert.equal(nextWay(map, all, "right")?.id, "next");
  assert.equal(nextWay(next, all, "right")?.id, "after");
  assert.equal(nextWay(map, all, "left")?.id, "pdf");
  assert.equal(nextWay(next, all, "left")?.id, "map");
});

test("what overlaps it isn't past its edge", () => {
  const inside = { id: "inside", x: 200, y: 40, w: 600, h: 300 };
  assert.equal(nextWay(map, [...all, inside], "left")?.id, "pdf");
});
