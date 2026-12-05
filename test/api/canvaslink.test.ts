// F-CANVAS-LINK: another of the reader's canvases, put on this one: a card that stands for it, with
// what it's about (its threads' subjects, its open goals) for the librarian to read, and a way there.
import assert from "node:assert/strict";
import { appendFileSync } from "node:fs";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { fakeLlm } from "../helpers/fakeLlm.ts";
import { testEnv } from "../helpers/env.ts";
import { explained, seed } from "../helpers/seed.ts";
import { startServer, type TestServer } from "../helpers/server.ts";
import type { CanvasLink, CardItem } from "../../shared/canvas.ts";

const llm = await fakeLlm();
const env = testEnv(llm.url);
let s: TestServer;
before(async () => {
  seed(env.LIBRARIAN_DATA, [
    { id: "here0001", name: "Here", items: [] },
    {
      id: "zeta0001",
      name: "Zeta",
      items: [
        explained("z1", "Riemann zeta function", 0, 0),
        explained("z2", "Analytic continuation", 900, 0, { parentId: "z1", selection: "analytic continuation" }),
        explained("z3", "Euler product", 0, 1200),
      ],
    },
  ]);
  const goal = { id: "g1", text: "Understand the GRH", kind: "goal", status: "open", cards: ["z1"], by: "librarian", at: "2026-11-01T00:00:00.000Z" };
  appendFileSync(path.join(env.LIBRARIAN_DATA, "canvases", "zeta0001.jsonl"), `${JSON.stringify({ seq: 4, at: "2026-11-01T00:00:04.000Z", event: { type: "goal", goal } })}\n`);
  s = await startServer(env);
});
after(async () => {
  await s?.stop();
  await llm.close();
});

describe("F-CANVAS-LINK: another canvas, as a card", () => {
  test("stands for it: its name, what it's about (threads first), its goals", async () => {
    const r = await s.api("POST", "/api/canvases/here0001/canvases", { canvasId: "zeta0001", x: 100, y: 200 });
    assert.equal(r.status, 200);
    const card = (r.body as { card: CardItem }).card;
    const o = card.object as CanvasLink;
    assert.equal(o.type, "canvas");
    assert.equal(o.canvasId, "zeta0001");
    assert.equal(card.subject, o.name);
    assert.equal(o.cards, 3);
    assert.deepEqual(o.subjects, ["Riemann zeta function", "Euler product", "Analytic continuation"], "the threads it starts first");
    assert.deepEqual(o.goals, ["Understand the GRH"]);
    assert.deepEqual([card.x, card.y, card.stage], [100, 200, "done"]);
  });

  test("shows it as it is now, and won't put a canvas on itself or one that isn't there", async () => {
    const now = await s.api("GET", "/api/canvases/zeta0001/link");
    assert.equal((now.body as CanvasLink).cards, 3);
    assert.equal((await s.api("POST", "/api/canvases/here0001/canvases", { canvasId: "here0001" })).status, 400);
    assert.equal((await s.api("POST", "/api/canvases/here0001/canvases", { canvasId: "nope0001" })).status, 404);
  });
});
