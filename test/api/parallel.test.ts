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
  const museums = Array.from({ length: 10 }, (_, i) => `${i + 1}. Museum number ${i + 1}`).join("\n");
  seed(env.LIBRARIAN_DATA, [
    {
      id: "para0001",
      name: "Parallel",
      items: [
        explained("t", "Tsunamis", 0, 0, { h: 400 }),
        // A box on a photo of a list: what it says, and the fine print around it.
        { ...explained("list", "Museums in the county", 0, 6000, { h: 400 }), sem: undefined, transcription: museums, pageText: "Collect a stamp at each museum for a voucher." },
        explained("had", "Museum number 2", 900, 6000, { parentId: "list", selection: "Museum number 2" }),
      ],
    },
  ]);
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
    llm.on(/You pick what a reader asked to have cards on/, { concepts: [{ name: "Seismic waves", quote: "" }, { name: "Plate boundaries", quote: "" }, { name: "Coastal flooding", quote: "" }] });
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

  test("a card for each item of a boxed list: the list is what's picked from, every item, none twice", async () => {
    llm.reset();
    llm.on(/.*/, { ask: false, why: ["A fallback."], what: { gist: "Fallback.", details: [] }, here: [], name: "" });
    llm.on(/conversation box on a card/, { kind: "concepts", request: "every item in the list" });
    llm.on(/You pick what a reader asked to have cards on/, (a) => {
      assert.match(a.user, /What the reader boxed or selected:\n1\. Museum number 1[\s\S]*10\. Museum number 10/, "the list itself goes to the picker");
      return { concepts: Array.from({ length: 10 }, (_, i) => ({ name: `Museum number ${i + 1}`, words: `Museum number ${i + 1}` })) };
    });
    await s.api("POST", "/api/canvases/para0001/cards/list/chat", { text: "a card for each of these, look them all up" });
    const kids = await until(async () => {
      const k = (await cards()).filter((c) => c.parentId === "list" && c.id !== "had");
      return k.length === 9 ? k : null;
    }, 20000, "nine new cards: the tenth already had one");
    assert.ok(!kids.some((c) => c.subject === "Museum number 2"), "not opened twice");
    const rows = new Set(kids.map((c) => c.y));
    assert.equal(rows.size, 2, "more than six wrap into rows");
  });

  test("Stop cancels the reply: the conversation says so, and the slow answer never lands", async () => {
    llm.reset();
    llm.on(/.*/, { ask: false, why: ["A fallback."], what: { gist: "Fallback.", details: [] }, here: [], name: "" });
    llm.on(/conversation box on a card/, { kind: "answer", request: "x" });
    llm.on(/talking with a curious/, () => new Promise((r) => setTimeout(() => r("Too late."), 3000)));
    await s.api("POST", "/api/canvases/para0001/cards/t/chat", { text: "Why do they get taller near shore?" });
    await new Promise((r) => setTimeout(r, 400));
    assert.equal((await s.api("POST", "/api/canvases/para0001/cards/t/chat/stop", {})).status, 200);
    await new Promise((r) => setTimeout(r, 3500));
    const t = (await cards()).find((c) => c.id === "t")!;
    assert.equal(t.chat!.at(-1)!.text, "Stopped.");
    assert.ok(!t.chat!.some((m) => m.text === "Too late."), "the answer was cancelled, not just hidden");
    assert.ok(!t.chatPending);
  });

  test("Stop also reaches the cards it opened that are still being written", async () => {
    llm.reset();
    llm.on(/.*/, { ask: false, why: ["A fallback."], what: { gist: "Fallback.", details: [] }, here: [], name: "" });
    llm.on(/conversation box on a card/, { kind: "concepts", request: "the key ideas" });
    llm.on(/You pick what a reader asked to have cards on/, { concepts: [{ name: "Run-up", quote: "" }, { name: "Shoaling", quote: "" }] });
    llm.on(/unlimited time/, () => new Promise((r) => setTimeout(() => r({ why: ["Late."], what: { gist: "Late.", details: [] }, here: [], name: "" }), 4000)));
    await s.api("POST", "/api/canvases/para0001/cards/t/chat", { text: "Open cards on run-up and shoaling" });
    await until(async () => (await cards()).filter((c) => c.parentId === "t" && (c.subject === "Run-up" || c.subject === "Shoaling")).length === 2, 10000, "the two cards opened");
    await new Promise((r) => setTimeout(r, 600));
    await s.api("POST", "/api/canvases/para0001/cards/t/chat/stop", {});
    const kids = await until(async () => {
      const k = (await cards()).filter((c) => c.parentId === "t" && (c.subject === "Run-up" || c.subject === "Shoaling"));
      return k.every((c) => c.stage === "failed") ? k : null;
    }, 8000, "both stopped");
    for (const k of kids) {
      assert.equal(k.error, "Stopped.");
      assert.ok(!k.retryAt, "not tried again by itself");
    }
  });
});
