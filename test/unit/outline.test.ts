import assert from "node:assert/strict";
import { describe, it, test } from "node:test";
import { labelAt, type OutlineItem, stepSpan, freeSpot } from "../../shared/canvas.ts";
import { cleanOutline, digest, type Passage } from "../../server/outline.ts";

const pages: Passage[] = Array.from({ length: 10 }, (_, i) => ({ text: i % 4 === 0 ? `## Part ${i / 4 + 1}` : `Paragraph ${i} says something.`, at: i + 1 }));

test("a short source is shown whole, each passage numbered with its page", () => {
  const d = digest(pages, 0, 10, "page");
  assert.match(d, /^\[0\] \(p\. 1\) ## Part 1$/m);
  assert.match(d, /^\[9\] \(p\. 10\) Paragraph 9/m);
});

test("a long one is shown by its headings, its opening and each part's first lines", () => {
  const long: Passage[] = Array.from({ length: 400 }, (_, i) => ({ text: i % 40 === 0 ? `## Chapter ${i / 40}` : "x".repeat(300), at: Math.floor(i / 3) + 1 }));
  const d = digest(long, 0, 400, "page", 8000);
  assert.ok(d.length < 9000, `${d.length}`);
  for (let k = 0; k < 10; k++) assert.match(d, new RegExp(`## Chapter ${k}`));
});

test("a transcript too long is every stretch cut short alike, told by its time", () => {
  const caps: Passage[] = Array.from({ length: 270 }, (_, i) => ({ text: "word ".repeat(100), at: i * 40 }));
  const d = digest(caps, 0, 270, "time");
  assert.ok(d.length < 30_000, `${d.length}`);
  assert.match(d, /\[99\] \(1:06:00\)/);
});

test("the model's map is made sound: inside the span, steps in order and one per start", () => {
  const o = cleanOutline(
    {
      why: [{ name: "Old problem", words: "It starts here", from: 1 }],
      what: { name: "The idea", words: "What it is", from: 99 },
      steps: [{ name: "B", from: 6 }, { name: "A", from: 2 }, { name: "A again", from: 2 }, { name: "Outside", from: 50 }, { name: "", from: 3 }],
      lands: { name: "Result", from: 9 },
    },
    pages,
    0,
    10,
  )!;
  assert.deepEqual(o.steps.map((s) => [s.name, s.from, s.at]), [["A", 2, 3], ["B", 6, 7]]);
  assert.equal(o.what.from, 0, "a place outside the span is the span's start");
  assert.equal(o.lands?.at, 10);
  assert.equal(cleanOutline({ steps: [] }, pages, 0, 10), null, "no what, no map");
});

test("a step opens onto its own span, and a place falls under the step it's in", () => {
  const item = {
    kind: "outline", id: "o", sourceId: "s", unit: "page", span: { from: 0, to: 10, atFrom: 1 }, title: "T", x: 0, y: 0, w: 1, outlineState: "done", at: "",
    outline: { why: [], what: { name: "W", words: "", from: 0, at: 1 }, steps: [{ name: "A", words: "", from: 2, at: 3 }, { name: "B", words: "", from: 6, at: 7 }] },
  } as OutlineItem;
  assert.deepEqual(stepSpan(item, 0), { from: 2, to: 6, atFrom: 3, atTo: 7 });
  assert.deepEqual(stepSpan(item, 1), { from: 6, to: 10, atFrom: 7 });
  assert.equal(labelAt(item, { from: 1 }), "what");
  assert.equal(labelAt(item, { from: 4 }), "step-0");
  assert.equal(labelAt(item, { at: 8 }), "step-1");
  assert.equal(labelAt(item, { from: 12 }), null);
});

describe("freeSpot", () => {
  const want = { x: 1000, y: 0, w: 980, h: 700 };
  it("takes the spot asked for when it's clear", () => {
    assert.deepEqual(freeSpot([{ x: 0, y: 0, w: 900, h: 800 }], want), { x: 1000, y: 0 });
  });
  it("goes below what's in the way, in the same column", () => {
    assert.deepEqual(freeSpot([{ x: 1100, y: 0, w: 400, h: 300 }], want), { x: 1000, y: 360 });
  });
  it("moves right, past a column that stays full too far down", () => {
    const tall = { x: 1100, y: -200, w: 400, h: 5000 };
    assert.deepEqual(freeSpot([tall], want), { x: 1560, y: 0 });
  });
  it("rightward: level with where it was asked, past what's in the way, never further down", () => {
    const short = { x: 1100, y: 0, w: 400, h: 300 };
    assert.deepEqual(freeSpot([short], want, 60, 1400, "right"), { x: 1560, y: 0 });
    assert.deepEqual(freeSpot([short, { x: 1600, y: 500, w: 300, h: 300 }], want, 60, 1400, "right"), { x: 1960, y: 0 });
  });
});

describe("freeSpot, any way", () => {
  test("blocked to the right of a PDF, the page goes the nearest clear way, not on to the far side of what's in the way", () => {
    const pdf = { x: 40, y: 80, w: 620, h: 800 };
    const card = { x: 724, y: 80, w: 960, h: 1200 };
    const want = { x: 724, y: 80, w: 480, h: 650 };
    const at = freeSpot([pdf, card], want, 60, 1400, "any");
    for (const b of [pdf, card]) assert.ok(at.x >= b.x + b.w || b.x >= at.x + want.w || at.y >= b.y + b.h || b.y >= at.y + want.h, `clear of ${JSON.stringify(b)}: ${JSON.stringify(at)}`);
    assert.ok(Math.hypot(at.x - want.x, at.y - want.y) < card.x + card.w + 60 - want.x, `nearer than past the card: ${JSON.stringify(at)}`);
  });
  test("where it was wanted, when that's clear", () => {
    assert.deepEqual(freeSpot([{ x: 0, y: 0, w: 100, h: 100 }], { x: 500, y: 0, w: 100, h: 100 }, 60, 1400, "any"), { x: 500, y: 0 });
  });
});
