// F-CARD-HISTORY: a rewrite keeps what the card held in its history, with what grew from it; any earlier version
// can be brought back, and what it held then goes into the history in its place, so nothing is lost.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { fakeLlm } from "../helpers/fakeLlm.ts";
import { testEnv } from "../helpers/env.ts";
import { explained, seed } from "../helpers/seed.ts";
import { startServer, type TestServer } from "../helpers/server.ts";
import type { CanvasState, CardItem } from "../../shared/canvas.ts";

const llm = await fakeLlm();
const env = testEnv(llm.url);
let s: TestServer;
const grown = [{ id: "x1", at: "here-0", shape: "facts" as const, ask: "Why?", status: "done" as const, items: ["Because"] }];
before(async () => {
  seed(env.LIBRARIAN_DATA, [{ id: "hist0001", name: "History", items: [explained("h", "Eigenvectors", 0, 0, { ext: grown, levels: { technical: 3, formal: 3, specific: 2, long: 2 } })] }]);
  s = await startServer(env);
});
after(async () => {
  await s?.stop();
  await llm.close();
});
const card = async () => ((await s.api("GET", "/api/canvases/hist0001")).body as CanvasState).items.find((i) => i.id === "h") as CardItem;

describe("F-CARD-HISTORY: a card keeps its earlier versions", () => {
  test("a rewrite keeps what it held, and Bring it back restores it, keeping the rewrite in its place", async () => {
    const first = await card();
    assert.equal((await s.api("POST", "/api/canvases/hist0001/cards/h/redo", { how: "less formal", said: "less formal", asks: ["less formal"] })).status, 200);
    const after1 = await card();
    assert.equal(after1.versions?.length, 1);
    assert.deepEqual(after1.versions![0].sem, first.sem, "what it held");
    assert.deepEqual(after1.versions![0].ext, grown, "with what grew from it");
    assert.equal(after1.versions![0].asked, "less formal", "and what replaced it");
    // Wait for the rewrite to settle (it fails here, with no model answer), then bring the first back.
    for (let i = 0; i < 100 && !["done", "failed"].includes((await card()).stage); i++) await new Promise((r) => setTimeout(r, 100));
    const now = await card();
    assert.equal((await s.api("POST", "/api/canvases/hist0001/cards/h/versions/0/back", {})).status, 200);
    const back = await card();
    assert.deepEqual(back.sem, first.sem);
    assert.deepEqual(back.ext, grown);
    assert.deepEqual(back.levels, first.levels);
    assert.equal(back.versions?.length, now.sem ? 1 : 0, "the rewrite, if it wrote one, is kept in its place");
  });
});
