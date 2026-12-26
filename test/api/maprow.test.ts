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

describe("F-MAP-ROW: a map's cards don't overlap when one grows", () => {
  test("the first grows: the facets after it move along, keeping their gap; others are left alone", async () => {
    assert.equal((await s.api("POST", `${C}/outlines/m1/size`, { w: 1500, h: 420 })).status, 200);
    const at = Object.fromEntries((await items()).map((i) => [i.id, i]));
    assert.equal(at.f1.x, 700 + 1500 + 80);
    assert.equal(at.f2.x, at.f1.x + 420 + 80);
    assert.equal(at.other.x, 1300, "not one of the map's cards");
  });
  test("a facet grows: only those after it move", async () => {
    const before = Object.fromEntries((await items()).map((i) => [i.id, i.x]));
    await s.api("POST", `${C}/outlines/f1/size`, { w: 900, h: 400 });
    const at = Object.fromEntries((await items()).map((i) => [i.id, i.x]));
    assert.equal(at.m1, before.m1);
    assert.equal(at.f1, before.f1);
    assert.equal(at.f2, before.f1 + 900 + 80);
  });
});
