import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { TIDY_ACROSS, TIDY_DOWN, TIDY_UNDER, tidyLayout, type Box } from "../../src/tidyLayout.ts";

const overlap = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

describe("tidyLayout: Tidy up by the canvas's links", () => {
  // As on a canvas the user tidied: a card, three opened from it, one on how two of them relate.
  const boxes = new Map<string, Box>([
    ["eig", { x: 80, y: 30, w: 330, h: 920 }],
    ["lin", { x: 450, y: 30, w: 245, h: 170 }],
    ["diag", { x: 450, y: 370, w: 245, h: 650 }],
    ["char", { x: 430, y: 1030, w: 245, h: 580 }],
    ["roots", { x: 275, y: 1610, w: 245, h: 140 }],
  ]);
  const nodes = [
    { id: "eig" },
    { id: "lin", parent: "eig" },
    { id: "diag", parent: "eig" },
    { id: "char", parent: "eig" },
    { id: "roots", parent: "eig", relates: ["eig", "char"] as [string, string] },
  ];
  const out = tidyLayout(boxes, nodes);

  test("what was opened from a card goes to its right, with room for the lines, in the order it was", () => {
    const eig = out.get("eig")!;
    for (const id of ["lin", "diag", "char"]) assert.equal(out.get(id)!.x, eig.x + eig.w + TIDY_ACROSS, id);
    assert.equal(out.get("lin")!.y, eig.y, "the first level with the card");
    assert.equal(out.get("diag")!.y, out.get("lin")!.y + 170 + TIDY_DOWN);
    assert.equal(out.get("char")!.y, out.get("diag")!.y + 650 + TIDY_DOWN);
  });

  test("a card on how two relate is centered under the two, past the lower", () => {
    const [a, b, r] = ["eig", "char", "roots"].map((id) => out.get(id)!);
    assert.equal(r.x + r.w / 2, Math.round((a.x + a.w / 2 + b.x + b.w / 2) / 2 - r.w / 2) + r.w / 2);
    assert.equal(r.y, Math.max(a.y + a.h, b.y + b.h) + TIDY_UNDER);
  });

  test("nothing overlaps, and the card everything hangs from stays where it was", () => {
    const all = [...out.values()];
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) assert.ok(!overlap(all[i], all[j]), `${i} and ${j}`);
    assert.deepEqual(out.get("eig"), boxes.get("eig"));
  });

  test("what the learner placed stays put; what hangs from it is laid out from where it is", () => {
    const o = tidyLayout(boxes, nodes.map((n) => (n.id === "lin" ? { ...n, pinned: true } : n)));
    assert.deepEqual(o.get("lin"), boxes.get("lin"));
  });

  test("a loop of parents doesn't hang it", () => {
    const o = tidyLayout(new Map([["a", { x: 0, y: 0, w: 10, h: 10 }], ["b", { x: 0, y: 0, w: 10, h: 10 }]]), [{ id: "a", parent: "b" }, { id: "b", parent: "a" }]);
    assert.equal(o.size, 2);
  });
});
