// F-MAP-ROW: a map's cards (the first and its facets) stand side by side. They are placed at the width they had then;
// drawn, one can grow wider, and those after it move along rather than lie under it.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { fakeLlm } from "../helpers/fakeLlm.ts";
import { testEnv } from "../helpers/env.ts";
import { seed } from "../helpers/seed.ts";
import { startServer, type TestServer } from "../helpers/server.ts";
import type { CanvasState, OutlineItem } from "../../shared/canvas.ts";

const llm = await fakeLlm();
const env = testEnv(llm.url);
let s: TestServer;
const C = "/api/canvases/mrow0001";
const card = (id: string, x: number, extra: Partial<OutlineItem> = {}) =>
  ({ kind: "outline", id, sourceId: "src", unit: "para", span: { from: 0, to: -1, atFrom: 0 }, title: id, x, y: 100, w: 420, h: 400, outlineState: "done", ...extra }) as OutlineItem;
const src = { kind: "image", id: "src", x: 0, y: 100, w: 600, h: 776, naturalW: 1224, naturalH: 1584, asset: "d.png", name: "A paper", doc: { file: "d.pdf", pages: 2, url: "https://example.org/d.pdf", title: "A paper" } };

before(async () => {
  seed(env.LIBRARIAN_DATA, [
    { id: "mrow0001", name: "Row", items: [src as never, card("m1", 700), card("f1", 1200, { facetOf: "m1" }), card("f2", 1700, { facetOf: "m1" }), card("other", 1300, { y: 3000 })] },
  ]);
  s = await startServer(env);
});
after(async () => {
  await s?.stop();
  await llm.close();
});

const items = async () => ((await s.api("GET", C)).body as CanvasState).items as OutlineItem[];

const meet = (a: OutlineItem, b: OutlineItem) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h! && b.y < a.y + a.h!;

describe("F-MAP-ROW: a map's cards are packed like the timeline's boxes, never on each other", () => {
  test("one drawn wider than it was placed: they're packed in turn on a top row and one under it, nothing overlapping, a gap above each lower card for its line", async () => {
    assert.equal((await s.api("POST", `${C}/outlines/m1/size`, { w: 1500, h: 420 })).status, 200);
    const all = await items();
    const at = Object.fromEntries(all.map((i) => [i.id, i]));
    const row = [at.m1, at.f1, at.f2];
    assert.equal(at.m1.x, 700, "the first stays where it was");
    assert.equal(at.m1.y, 100);
    assert.equal(at.f2.y, 100, "the third on the top row");
    assert.equal(at.f1.y, 100 + 420 + 80, "the second under them");
    for (const a of row) for (const b of row) if (a !== b) assert.ok(!meet(a, b), `${a.id} on ${b.id}`);
    assert.ok(at.f1.x >= at.m1.x + 750, "at least halfway along the one before");
    assert.ok(at.f1.x + at.f1.w > at.m1.x + at.m1.w + 40, "ends past it: its line drops in the gap");
    assert.ok(at.f2.x >= at.m1.x + at.m1.w + 80);
    assert.equal(at.other.x, 1300, "not one of the map's cards");
    assert.equal(at.other.y, 3000);
  });
  test("left alone while nothing runs into anything", async () => {
    const was = Object.fromEntries((await items()).map((i) => [i.id, [i.x, i.y]]));
    await s.api("POST", `${C}/outlines/f1/size`, { w: 440, h: 410 });
    const now = Object.fromEntries((await items()).map((i) => [i.id, [i.x, i.y]]));
    assert.deepEqual(now, was);
  });
});
