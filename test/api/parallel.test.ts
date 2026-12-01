// Work that doesn't depend on other work runs at the same time: cards opened together are written
// together, not one after another.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { fakeLlm } from "../helpers/fakeLlm.ts";
import { testEnv, until } from "../helpers/env.ts";
import { explained, seed } from "../helpers/seed.ts";
import { startServer, type TestServer } from "../helpers/server.ts";
import type { CardItem, CanvasState } from "../../shared/canvas.ts";

const llm = await fakeLlm();
const env = testEnv(llm.url);
let s: TestServer;
before(async () => {
  seed(env.LIBRARIAN_DATA, [{ id: "para0001", name: "Parallel", items: [explained("t", "Tsunamis", 0, 0, { h: 400 })] }]);
  s = await startServer(env);
});
after(async () => {
  await s?.stop();
  await llm.close();
});

const cards = async () => ((await s.api("GET", "/api/canvases/para0001")).body as CanvasState).items.filter((i): i is CardItem => i.kind === "card");

describe("F-PARALLEL: work runs at once where it can", () => {
  test("cards opened together are written together", async () => {
    llm.on(/.*/, { ask: false, why: ["A fallback."], what: { gist: "Fallback.", details: [] }, here: [], name: "" });
    llm.on(/conversation box on a card/, { kind: "concepts", request: "the key ideas" });
    llm.on(/You pick concepts/, { concepts: [{ name: "Seismic waves", quote: "" }, { name: "Plate boundaries", quote: "" }, { name: "Coastal flooding", quote: "" }] });
    // Each explanation takes a while; count how many are being written at once.
    let now = 0;
    let most = 0;
    llm.on(/unlimited time/, async () => {
      most = Math.max(most, ++now);
      await new Promise((r) => setTimeout(r, 1500));
      now--;
      return { why: ["Because."], what: { gist: "A thing.", details: [] }, here: [], name: "" };
    });
    await s.api("POST", "/api/canvases/para0001/cards/t/chat", { text: "Open cards on the key ideas" });
    await until(async () => (await cards()).filter((c) => c.parentId === "t" && c.stage === "done").length === 3, 30000, "three cards written");
    assert.equal(most, 3, "all three at once, not one after another");
  });
});
