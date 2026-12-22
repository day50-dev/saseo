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
const ask = async (q: string, x = 0, y = 0) => (await s.api("POST", "/api/canvases/surv0001/sources", { input: q, x, y })).body as { card: CardItem; answer: CardItem };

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

  test("the row goes where its whole width is free, not on top of what's there", async () => {
    llm.on(/several distinct approaches/, { split: true, approaches: [{ name: "Ice cores", gist: "a" }, { name: "Leaf stomata", gist: "b" }], together: "Together" });
    // The question at x 5000: its answer beside it, and the row would start at 6600, y 96. A note is there.
    await s.api("POST", "/api/canvases/surv0001/notes", { text: "in the way", x: 6700, y: 200 });
    const { answer } = await ask("How do we know historical CO2 concentration, again?", 5000, 0);
    const row = await until(async () => {
      const r = (await cards()).filter((c) => c.parentId === answer.id && c.branch === "method");
      return r.length === 2 ? r : null;
    }, 20000, "the row");
    const notes = ((await s.api("GET", "/api/canvases/surv0001")).body as CanvasState).items.filter((i) => i.kind === "note");
    for (const c of row) for (const n of notes) {
      const overlaps = c.x < n.x + n.w && n.x < c.x + c.w && c.y < n.y + 120 && n.y < c.y + 1000;
      assert.ok(!overlaps, `${c.subject} isn't on top of the note`);
    }
  });

  test("asking for a card on each thing just listed opens them in a row, and those cards aren't split again", async () => {
    llm.on(/several distinct approaches/, { split: false, approaches: [], together: "" });
    const { card: question, answer } = await ask("How are the magnitudes of historical earthquakes determined?", 0, 20000);
    await until(async () => ((await cards()).find((c) => c.id === answer.id)?.stage === "done" ? true : null), 20000, "the answer");
    // Asked on the question: are there several methods? The answer lists them.
    llm.on(/conversation box on a card/, { kind: "answer", request: "x" });
    llm.on(/talking with a curious/, "Yes: macroseismic intensity, and trenching faults.");
    await s.api("POST", `/api/canvases/surv0001/cards/${question.id}/chat`, { text: "aren't there multiple methods?" });
    await until(async () => ((await cards()).find((c) => c.id === question.id)?.chatPending === false ? true : null), 20000, "the reply");
    // Then: a card for each. The concepts come from the conversation, not the question's words.
    llm.on(/conversation box on a card/, { kind: "concepts", request: "a card for each method" });
    llm.on(/You pick what a reader asked to have cards on/, (a) =>
      a.user.includes("Reader: aren't there multiple methods?") && a.user.includes("You: Yes: macroseismic intensity")
        ? { concepts: [{ name: "Macroseismic intensity", words: "macroseismic intensity", quote: "macroseismic intensity" }, { name: "Fault trenching", words: "trenching faults", quote: "trenching faults" }] }
        : { concepts: [{ name: "historical earthquakes", quote: "" }] },
    );
    // Were a card opened on these split, it would be split into these.
    llm.on(/several distinct approaches/, { split: true, approaches: [{ name: "A", gist: "a" }, { name: "B", gist: "b" }], together: "T" });
    await s.api("POST", `/api/canvases/surv0001/cards/${question.id}/chat`, { text: "so a card for each" });
    const row = await until(async () => {
      const r = (await cards()).filter((c) => c.parentId === question.id && c.branch === "part");
      return r.length === 2 && r.every((c) => c.stage === "done") ? r.sort((a, b) => a.x - b.x) : null;
    }, 20000, "a card for each");
    assert.deepEqual(row.map((c) => c.subject), ["Macroseismic intensity", "Fault trenching"]);
    // Each records the words it explains, where they were said, even when named differently.
    assert.deepEqual(row.map((c) => c.mark), [{ piece: "chat-1", text: "macroseismic intensity" }, { piece: "chat-1", text: "trenching faults" }]);
    assert.equal(row[0].y, row[1].y, "side by side");
    assert.ok(row[1].x >= row[0].x + row[0].w);
    const all = await cards();
    for (const c of row) {
      assert.ok(!c.survey, `${c.subject} isn't split: it's a card on part of the question, not its answer`);
      assert.equal(all.filter((k) => k.parentId === c.id).length, 0);
    }
  });

  test("'try that again' asks for what the conversation was about: the intent sees what came before", async () => {
    llm.on(/several distinct approaches/, { split: false, approaches: [], together: "" });
    const { card: question, answer } = await ask("How is past sea level known?", 0, 40000);
    await until(async () => ((await cards()).find((c) => c.id === answer.id)?.stage === "done" ? true : null), 20000, "the answer");
    llm.on(/conversation box on a card/, { kind: "answer", request: "x" });
    llm.on(/talking with a curious/, "Coral terraces and salt-marsh cores.");
    await s.api("POST", `/api/canvases/surv0001/cards/${question.id}/chat`, { text: "a card for each method please" });
    await until(async () => ((await cards()).find((c) => c.id === question.id)?.chatPending === false ? true : null), 20000, "the reply");
    // Only read with what came before does "ok try that again" ask for cards.
    llm.on(/conversation box on a card/, (a) =>
      a.user.includes("Reader: a card for each method please") ? { kind: "concepts", request: "a card on each method" } : { kind: "answer", request: "x" },
    );
    llm.on(/You pick what a reader asked to have cards on/, { concepts: [{ name: "Coral terraces", quote: "" }, { name: "Salt-marsh cores", quote: "" }] });
    await s.api("POST", `/api/canvases/surv0001/cards/${question.id}/chat`, { text: "ok try that again" });
    const row = await until(async () => {
      const r = (await cards()).filter((c) => c.parentId === question.id && c.branch === "part");
      return r.length === 2 ? r : null;
    }, 20000, "the cards");
    assert.equal(row.length, 2);
    assert.match(llm.askedFor(/talking with a curious/)[0].system, /Never say you can't make\s+cards/, "a reply in words knows what the canvas makes");
  });

  test("a question with one answer gets one card, as before", async () => {
    llm.on(/several distinct approaches/, { split: false, approaches: [], together: "" });
    const { answer } = await ask("What is carbon dioxide?");
    await until(async () => ((await cards()).find((c) => c.id === answer.id)?.stage === "done" ? true : null), 20000, "the answer");
    const all = await cards();
    assert.equal(all.find((c) => c.id === answer.id)!.survey, false);
    assert.equal(all.filter((c) => c.parentId === answer.id).length, 0);
  });
  test("a framing card answered in titled sections is sent back for one idea, not failed", async () => {
    llm.on(/several distinct approaches/, {
      split: true,
      approaches: [
        { name: "Pollen records", gist: "Lake mud keeps pollen layer by layer." },
        { name: "Tree rings", gist: "Ring widths follow the weather." },
      ],
      together: "Past climate",
    });
    llm.on(/only frames/, { shape: "free", sections: [{ title: "Why it's hard", kind: "list", items: ["No one was there."] }] }, 1);
    const { answer } = await ask("How do we know past climate?", 0, 4000);
    const frame = await until(async () => (await cards()).find((c) => c.id === answer.id && (c.stage === "done" || c.stage === "failed")), 20000, "the framing card");
    assert.equal(frame.stage, "done", frame.error ?? "");
    assert.ok(frame.sem!.what.gist || frame.sem!.why.length, "drawn as one idea");
    assert.equal(llm.askedFor(/the "concept" shape, with why and what/).length, 1, "sent back once, told why");
  });
});
