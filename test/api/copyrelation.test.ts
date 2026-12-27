// F-COPY-RELATION: a relation card copied (or moved) to a new canvas without its two ends still says what it compared.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { fakeLlm } from "../helpers/fakeLlm.ts";
import { testEnv } from "../helpers/env.ts";
import { seed } from "../helpers/seed.ts";
import { startServer, type TestServer } from "../helpers/server.ts";
import type { CanvasState, CardItem } from "../../shared/canvas.ts";

const llm = await fakeLlm();
const env = testEnv(llm.url);
let s: TestServer;
const card = (id: string, subject: string, x: number, more: Partial<CardItem> = {}) =>
  ({ kind: "card", id, x, y: 0, w: 420, stage: "done", subject, selection: subject, ...more }) as CardItem;
before(async () => {
  seed(env.LIBRARIAN_DATA, [{ id: "corl0001", name: "Two things", items: [card("a1", "graph Laplacian", 0), card("b1", "positive semi-definite", 500), card("r1", "How they differ", 1000, { relates: ["a1", "b1"], parentId: "a1" })] }]);
  s = await startServer(env);
});
after(async () => {
  await s?.stop();
  await llm.close();
});

describe("F-COPY-RELATION", () => {
  test("copied alone, a relation card keeps its ends' names", async () => {
    const r = await s.api("POST", "/api/canvases/corl0001/copy-out", { ids: ["r1"] });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const there = (await s.api("GET", `/api/canvases/${(r.body as { canvas: { id: string } }).canvas.id}`)).body as CanvasState;
    const rel = there.items.find((i) => i.id === "r1") as CardItem;
    assert.deepEqual(rel.relatesNames, ["graph Laplacian", "positive semi-definite"]);
  });
  test("copied with its ends, it names them itself", async () => {
    const r = await s.api("POST", "/api/canvases/corl0001/copy-out", { ids: ["a1", "b1", "r1"] });
    const there = (await s.api("GET", `/api/canvases/${(r.body as { canvas: { id: string } }).canvas.id}`)).body as CanvasState;
    assert.equal((there.items.find((i) => i.id === "r1") as CardItem).relatesNames, undefined);
  });
});
