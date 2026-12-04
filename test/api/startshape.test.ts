// F-START-SHAPE: what's typed in the start box may be more than one card. The model picks the
// structure first (one thing, two compared, two connected, several named, a topic with something
// made for it), then splits the query into it: "compare zeta and GRH" is a card on each and the
// comparison under them, hung from both. One card when unsure, as before.
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { fakeLlm } from "../helpers/fakeLlm.ts";
import { testEnv, until } from "../helpers/env.ts";
import { seed } from "../helpers/seed.ts";
import { startServer, type TestServer } from "../helpers/server.ts";
import type { CardItem, CanvasState } from "../../shared/canvas.ts";

const llm = await fakeLlm();
const env = testEnv(llm.url);
let s: TestServer;
before(async () => {
  seed(env.LIBRARIAN_DATA, [{ id: "shap0001", name: "Shapes", items: [] }]);
  s = await startServer(env);
});
after(async () => {
  await s?.stop();
  await llm.close();
});
beforeEach(() => {
  llm.reset();
  // Everything else the explaining asks: a plain answer.
  llm.on(/.*/, { ask: false, why: ["We want to know.", "So we look."], what: { gist: "A way of knowing.", details: [] }, here: [], name: "" });
});

const SHAPE = /Decide which of these structures fits it/;
const cards = async () => ((await s.api("GET", "/api/canvases/shap0001")).body as CanvasState).items.filter((i): i is CardItem => i.kind === "card");
const start = async (q: string, x: number, y = 0) => (await s.api("POST", "/api/canvases/shap0001/sources", { input: q, x, y })).body as { card: CardItem; answer: CardItem };

describe("F-START-SHAPE: a start that is more than one card", () => {
  test("compare A and B: a card on each, side by side, and how they differ under them, hung from both", async () => {
    llm.on(SHAPE, { shape: "compare" });
    llm.on(/asking to compare two things/, { parts: ["Riemann zeta function", "Generalized Riemann Hypothesis"] });
    const { card: note, answer } = await start("Compare Riemann zeta and grh", 0);
    const rel = await until(async () => (await cards()).find((c) => c.relates?.includes(answer.id) && c.stage === "done"), 20000, "the comparison");
    const all = await cards();
    const pair = all.filter((c) => c.parentId === note.id).sort((a, b) => a.x - b.x);
    assert.deepEqual(pair.map((c) => c.selection), ["Riemann zeta function", "Generalized Riemann Hypothesis"]);
    assert.equal(pair[0].id, answer.id, "the answer card is the first of them");
    assert.equal(pair[0].y, pair[1].y, "side by side");
    assert.ok(pair[1].x >= pair[0].x + pair[0].w, "not overlapping");
    assert.ok(pair.every((c) => c.stage === "done" && !c.objectKind), "each explained, not a table");
    assert.deepEqual(rel.relates, [pair[0].id, pair[1].id]);
    assert.equal(rel.relKind, "differs");
    assert.ok(rel.y > pair[0].y + 300, "under them");
    assert.ok(rel.x > pair[0].x && rel.x < pair[1].x, "between them");
  });

  test("how A relates to B: the same three cards, the third about the connection", async () => {
    llm.on(SHAPE, { shape: "relate" });
    llm.on(/asking how two things are connected/, { parts: ["Entropy", "Information"] });
    const { answer } = await start("how does entropy relate to information", 5000);
    const rel = await until(async () => (await cards()).find((c) => c.relates?.includes(answer.id)), 20000, "the connection");
    assert.equal(rel.relKind, undefined, "an open question of how they relate");
  });

  test("several things named: a card each, in a row", async () => {
    llm.on(SHAPE, { shape: "several" });
    llm.on(/naming several things/, { parts: ["Emmy Noether", "Emil Artin", "David Hilbert"] });
    const { card: note } = await start("Noether, Artin and Hilbert", 10000);
    const row = await until(async () => {
      const r = (await cards()).filter((c) => c.parentId === note.id);
      return r.length === 3 && r.every((c) => c.stage === "done") ? r.sort((a, b) => a.x - b.x) : null;
    }, 20000, "the row");
    assert.deepEqual(row.map((c) => c.selection), ["Emmy Noether", "Emil Artin", "David Hilbert"]);
    assert.ok(row.every((c) => c.y === row[0].y));
    assert.ok(!(await cards()).some((c) => c.relates?.some((id) => row.some((r) => r.id === id))), "nothing hung under a list");
  });

  test("a topic with something made: explained, and the thing made beside it", async () => {
    llm.on(SHAPE, { shape: "explain_and_make" });
    llm.on(/asking for a topic to be explained and something made/, { parts: ["Logistic map"], make: "a playground of the logistic map" });
    llm.on(/conversation box on a card/, { kind: "playground", request: "the logistic map" });
    const { answer } = await start("explain the logistic map with a playground", 15000);
    const made = await until(async () => (await cards()).find((c) => c.parentId === answer.id && c.objectKind === "playground"), 20000, "the playground");
    const explained = (await cards()).find((c) => c.id === answer.id)!;
    assert.equal(explained.objectKind, undefined, "the explanation isn't swallowed by the playground");
    assert.equal(explained.selection, "Logistic map");
    assert.equal(made.request, "a playground of the logistic map");
  });

  test("one thing, or a split that doesn't fit: one card, as before", async () => {
    const { card: note } = await start("Quasi-Frobenius ring", 20000);
    await until(async () => (await cards()).find((c) => c.parentId === note.id && c.stage === "done"), 20000, "the answer");
    llm.on(SHAPE, { shape: "compare" });
    llm.on(/asking to compare two things/, { parts: ["only one"] });
    const { card: note2 } = await start("compare it", 25000);
    await until(async () => (await cards()).find((c) => c.parentId === note2.id && c.stage === "done"), 20000, "the answer");
    for (const n of [note, note2]) assert.equal((await cards()).filter((c) => c.parentId === n.id).length, 1);
  });
});
