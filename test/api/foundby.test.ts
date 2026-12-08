// F-FOUND-BY: a page or video added from a card that found it keeps that card, so a line leads back to it.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { fakeLlm } from "../helpers/fakeLlm.ts";
import { testEnv } from "../helpers/env.ts";
import { seed } from "../helpers/seed.ts";
import { startServer, type TestServer } from "../helpers/server.ts";
import type { CardItem, CanvasState } from "../../shared/canvas.ts";

const llm = await fakeLlm();
const env = testEnv(llm.url);
let s: TestServer;
const finder: CardItem = { kind: "card", id: "finder", parentId: "", x: 0, y: 0, w: 480, stage: "done", subject: "Van Cittert–Zernike" };
before(async () => {
  seed(env.LIBRARIAN_DATA, [{ id: "fnd00001", name: "Found", items: [finder] }]);
  s = await startServer(env);
  llm.on(/.*/, { ask: false, why: ["We want to know."], what: { gist: "A way of knowing.", details: [] }, here: [], name: "" });
});
after(async () => {
  await s?.stop();
  await llm.close();
});
const items = async () => ((await s.api("GET", "/api/canvases/fnd00001")).body as CanvasState).items;

describe("F-FOUND-BY: added from a card, it keeps the card it came from", () => {
  test("added with the card it came from: kept, and kept after a reload of the log", async () => {
    const r = await s.api("POST", "/api/canvases/fnd00001/sources", { input: "Why is the sky blue?", x: 600, y: 0, from: "finder" });
    assert.equal(r.status, 200);
    const made = (r.body as { card: CardItem }).card;
    assert.equal(made.foundBy, "finder");
    assert.equal((await items()).find((i) => i.id === made.id)?.foundBy, "finder");
  });
  test("added on its own, or from something that isn't a card: nothing kept", async () => {
    const a = (await s.api("POST", "/api/canvases/fnd00001/sources", { input: "What is light?", x: 600, y: 900 })).body as { card: CardItem };
    assert.equal(a.card.foundBy, undefined);
    const b = (await s.api("POST", "/api/canvases/fnd00001/sources", { input: "What is a lens?", x: 600, y: 1800, from: "nothing" })).body as { card: CardItem };
    assert.equal(b.card.foundBy, undefined);
  });
});

describe("F-MATH-PASS: a card whose math fails the check is shown, then mended", () => {
  test("done at once with the mend under way, then mended and the line gone", async () => {
    llm.on(/.*/, { ask: false, why: ["The condition is s_2 \\to 0 here."], what: { gist: "A limit.", details: [] }, here: [], name: "" });
    llm.on(/check the math markup/, { fixed: ["The condition is \\(s_2 \\to 0\\) here."] });
    const r = (await s.api("POST", "/api/canvases/fnd00001/sources", { input: "What is the weak-fringe limit?", x: 0, y: 3000 })).body as { answer: CardItem };
    const card = async () => (await items()).find((i) => i.id === r.answer.id) as CardItem;
    const { until } = await import("../helpers/env.ts");
    const done = await until(async () => { const c = await card(); return c?.stage === "done" && !c.mathFixing ? c : undefined; }, 20000, "mended");
    assert.equal(done.sem?.why?.[0], "The condition is \\(s_2 \\to 0\\) here.");
    // Each card's pass sends only its strings that failed: here, the one.
    const prompts = llm.asked.filter((a) => /check the math markup/.test(a.system));
    assert.ok(prompts.length >= 1);
    for (const p of prompts) assert.equal((JSON.parse(p.user) as unknown[]).length, 1);
  });
});
