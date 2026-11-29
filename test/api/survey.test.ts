// F-SURVEY: a typed question whose answer is several approaches (methods, lines of evidence) opens as
// a row of cards, one per approach, on a bus from the card that frames it, and one under them for
// what they add up to. The model decides; a question with one answer gets one card, as before.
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
  seed(env.LIBRARIAN_DATA, [{ id: "surv0001", name: "Survey", items: [] }]);
  s = await startServer(env);
});
after(async () => {
  await s?.stop();
  await llm.close();
});
beforeEach(() => {
  llm.reset();
  // Anything else the explaining asks (what the words mean, whether to ask first, courses): a plain answer.
  llm.on(/.*/, { ask: false, why: ["We want to know.", "So we look."], what: { gist: "A way of knowing.", details: [] }, here: [], name: "" });
});

const cards = async () => ((await s.api("GET", "/api/canvases/surv0001")).body as CanvasState).items.filter((i): i is CardItem => i.kind === "card");
const ask = async (q: string) => (await s.api("POST", "/api/canvases/surv0001/sources", { input: q, x: 0, y: 0 })).body as { card: CardItem; answer: CardItem };

describe("F-SURVEY: a question answered by several approaches opens as a row", () => {
  test("one card per approach, side by side to the right, then what they add up to under them", async () => {
    llm.on(/several distinct approaches/, {
      split: true,
      approaches: [
        { name: "Ice cores", gist: "Air bubbles trapped in Antarctic ice, back 800,000 years." },
        { name: "Leaf stomata", gist: "Fossil leaves have fewer pores when CO2 is high." },
        { name: "Boron isotopes", gist: "Shells record ocean acidity, which follows CO2." },
      ],
      together: "The composite record of past CO2",
    });
    const { answer } = await ask("How do we know historical CO2 concentration?");
    const sum = await until(async () => (await cards()).find((c) => c.branch === "sum" && c.stage === "done"), 20000, "what they add up to");
    const all = await cards();
    const frame = all.find((c) => c.id === answer.id)!;
    assert.equal(frame.survey && frame.survey.approaches.length, 3);
    assert.deepEqual(frame.sem!.here, [], "the framing card leaves the approaches to their own cards");
    assert.match(llm.askedFor(/unlimited time/).find((a) => a.user.includes("only frames"))!.user, /Ice cores; Leaf stomata; Boron isotopes/);
    const row = all.filter((c) => c.branch === "method").sort((a, b) => a.x - b.x);
    assert.deepEqual(row.map((c) => c.subject), ["Ice cores", "Leaf stomata", "Boron isotopes"]);
    assert.ok(row.every((c) => c.parentId === frame.id && c.y === row[0].y), "in one row, hung from the framing card");
    assert.ok(row[0].x >= frame.x + frame.w, "to the right of what they explain");
    for (let i = 1; i < row.length; i++) assert.ok(row[i].x >= row[i - 1].x + row[i - 1].w, "side by side, not overlapping");
    assert.ok(row.every((c) => c.stage === "done"));
    assert.equal(sum.parentId, frame.id);
    assert.equal(sum.subject, "The composite record of past CO2");
    assert.ok(sum.y > row[0].y + 300, "under the row");
    assert.match(sum.context!, /Ice cores, Leaf stomata, Boron isotopes/);
  });

  test("a question with one answer gets one card, as before", async () => {
    llm.on(/several distinct approaches/, { split: false, approaches: [], together: "" });
    const { answer } = await ask("What is carbon dioxide?");
    await until(async () => ((await cards()).find((c) => c.id === answer.id)?.stage === "done" ? true : null), 20000, "the answer");
    const all = await cards();
    assert.equal(all.find((c) => c.id === answer.id)!.survey, false);
    assert.equal(all.filter((c) => c.parentId === answer.id).length, 0);
  });
});
