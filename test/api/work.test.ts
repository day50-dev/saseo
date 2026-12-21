// Looking at someone's own work in a box on a photo: read by the model, the algebra followed by SymPy
// underneath, and what they're doing named by the model.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { fakeLlm } from "../helpers/fakeLlm.ts";
import { testEnv, until } from "../helpers/env.ts";
import { seed } from "../helpers/seed.ts";
import { startServer, type TestServer } from "../helpers/server.ts";
import type { CanvasState, CardItem, ImageItem } from "../../shared/canvas.ts";

const llm = await fakeLlm();
const env = testEnv(llm.url);
let s: TestServer;
const C = "/api/canvases/work0001";
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const photo: ImageItem = { kind: "image", id: "hw", x: 0, y: 0, w: 900, h: 675, naturalW: 1600, naturalH: 1200, asset: "hw.jpg", name: "homework.jpg" };

before(async () => {
  seed(env.LIBRARIAN_DATA, [{ id: "work0001", name: "Homework", items: [photo] }]);
  s = await startServer(env);
});
after(async () => {
  await s?.stop();
  await llm.close();
});

const card = async (id: string) => ((await s.api("GET", C)).body as CanvasState).items.find((i) => i.id === id) as CardItem;

describe("F-WORK: looking at someone's own work", () => {
  test("the model reads it, SymPy's evidence goes to the model, and the card names what they're doing", async () => {
    llm.on(/./, {});
    llm.on(/own written work/, {
      problem: "A linear equation",
      steps: [
        { latex: "3(x-2)+4 = 2x+9", sympy: "3*(x-2)+4 = 2*x+9" },
        { latex: "3x-6+4 = 2x+9", sympy: "3*x-6+4 = 2*x+9" },
        { latex: "3x+2 = 2x+9", sympy: "3*x+2 = 2*x+9" },
        { latex: "x = 7", sympy: "x = 7" },
      ],
    });
    llm.on(/colleague's own work/, {
      opening: "You're isolating x.",
      ideas: [
        { name: "Combining like terms", lines: [2, 3], what: "Adding the constants.", note: "The usual sum here is \\(-2\\); you have \\(+2\\).", differs: true, origin: "" },
        { name: "", lines: [1], what: "nameless ideas are dropped", note: "" },
      ],
      invite: "What does line 3 become with \\(-2\\)?",
    });
    const r = await s.api("POST", `${C}/regions`, { imageId: "hw", rect: { x: 100, y: 100, w: 600, h: 700 }, card: { x: 1000, y: 0 }, marked: PNG, crop: PNG, look: true });
    assert.equal(r.status, 200);
    const id = (r.body as { card: CardItem }).card.id;
    await until(async () => (await card(id)).stage === "done", 20000, "looked at");
    const c = await card(id);
    assert.equal(c.look, true);
    assert.equal(c.subject, "A linear equation");
    const w = c.work!;
    assert.deepEqual(w.lines.map((l) => l.follows), [undefined, "yes", "no", "yes"]);
    assert.equal(w.opening, "You're isolating x.");
    assert.deepEqual(w.ideas.map((d) => [d.name, d.lines, d.differs]), [["Combining like terms", [2, 3], true]]);
    assert.match(w.invite, /line 3/);
    // What SymPy found went to the model as evidence, line by line.
    const told = llm.askedFor(/colleague's own work/).at(-1)!;
    assert.match(told.user, /2\. 3x-6\+4 = 2x\+9\s+\[follows\]/);
    assert.match(told.user, /3\. 3x\+2 = 2x\+9\s+\[doesn't follow/);
  });
  test("nothing to read in the box: the card says so", async () => {
    llm.on(/own written work/, { problem: "", steps: [] });
    const id = ((await s.api("POST", `${C}/regions`, { imageId: "hw", rect: { x: 0, y: 0, w: 50, h: 50 }, card: { x: 1000, y: 1800 }, marked: PNG, crop: PNG, look: true })).body as { card: CardItem }).card.id;
    await until(async () => (await card(id)).stage === "failed", 20000, "failed");
    assert.match((await card(id)).error ?? "", /Couldn't find any math/);
  });
});

describe("F-BOX-ASK: your own question about a box", () => {
  test("the box is read and the question answered as the card's first message; it follows up like any card", async () => {
    llm.reset();
    llm.on(/./, {});
    llm.on(/asked a question of their own/, (a) => {
      assert.match(JSON.stringify(a.messages.at(-1)!.content), /My question: which of these are open on Sundays\?/);
      return { subject: "Museums in Los Angeles County", transcription: "1. Adamson House\n2. African American Firefighter Museum", pageText: "Historic places", answer: "The list doesn't say; from what I know, **Adamson House** opens Wednesday to Sunday." };
    });
    const r = await s.api("POST", `${C}/regions`, { imageId: "hw", rect: { x: 10, y: 10, w: 400, h: 500 }, card: { x: 1000, y: 900 }, marked: PNG, crop: PNG, ask: "  which of these are open on Sundays?  " });
    assert.equal(r.status, 200);
    const id = (r.body as { card: CardItem }).card.id;
    await until(async () => (await card(id)).stage === "done", 20000, "answered");
    const c = await card(id);
    assert.equal(c.boxQuestion, "which of these are open on Sundays?");
    assert.equal(c.look, undefined);
    assert.equal(c.subject, "Museums in Los Angeles County");
    assert.match(c.transcription!, /Adamson House/);
    assert.deepEqual(c.chat!.map((m) => [m.role, m.text]), [
      ["user", "which of these are open on Sundays?"],
      ["assistant", "The list doesn't say; from what I know, **Adamson House** opens Wednesday to Sunday."],
    ]);
  });

  test("a question about the box is answered from it, even when it reads as wanting it from outside: there's nothing yet to be outside of", async () => {
    llm.reset();
    llm.on(/./, {});
    llm.on(/asked a question of their own/, { subject: "Equation (1)", transcription: "\\(X^{r,0}_t = e(x_t)\\)", answer: "It runs the same blocks again, feeding each loop's result into the next." });
    llm.on(/conversation box on a card/, { kind: "outside", request: "what the math does" });
    const r = await s.api("POST", `${C}/regions`, { imageId: "hw", rect: { x: 10, y: 10, w: 400, h: 500 }, card: { x: 1000, y: 5000 }, marked: PNG, crop: PNG, ask: "what's the math doing here?" });
    const id = (r.body as { card: CardItem }).card.id;
    await until(async () => (await card(id)).stage === "done", 20000, "answered");
    const c = await card(id);
    assert.deepEqual(c.chat!.map((m) => m.role), ["user", "assistant"]);
    assert.match(c.chat![1].text, /runs the same blocks again/);
    const opened = ((await s.api("GET", C)).body as CanvasState).items.filter((i) => i.kind === "card" && (i as CardItem).parentId === id);
    assert.equal(opened.length, 0, "no card opened instead");
  });

  test("asked to make something of what's in the box (cards for each), it's made, from what the box says, not written out", async () => {
    llm.reset();
    llm.on(/./, {});
    llm.on(/asked a question of their own/, { subject: "Museums in Los Angeles County", transcription: "1. Adamson House\n2. Banning Museum\n3. The Gamble House", answer: "A long wall of words about every museum." });
    llm.on(/conversation box on a card/, { kind: "set", request: "the museums in the list" });
    llm.on(/notable people, groups, works, places or things/, (a) => {
      assert.match(a.user, /Adamson House[\s\S]*Gamble House/, "made from what the box says");
      return { title: "Museums in the list", entries: [{ name: "Adamson House", subtitle: "museum", note: "A 1930 house on the beach." }, { name: "Banning Museum", subtitle: "museum", note: "A Greek Revival mansion." }] };
    });
    const r = await s.api("POST", `${C}/regions`, { imageId: "hw", rect: { x: 10, y: 10, w: 400, h: 500 }, card: { x: 1000, y: 3000 }, marked: PNG, crop: PNG, ask: "look up these museums and make cards for them" });
    const id = (r.body as { card: CardItem }).card.id;
    const made = await until(async () => ((await s.api("GET", C)).body as CanvasState).items.find((i): i is CardItem => i.kind === "card" && i.parentId === id && i.objectKind === "set" && i.stage === "done"), 20000, "the set");
    assert.deepEqual(made.object?.type === "set" ? made.object.entries.map((e) => e.title) : [], ["Adamson House", "Banning Museum"]);
    const c = await card(id);
    assert.equal(c.subject, "Museums in Los Angeles County", "the box is still read");
    assert.equal(c.chat![0].text, "look up these museums and make cards for them");
    assert.ok(!c.chat!.some((m) => m.text.includes("wall of words")), "no answer written instead");
  });
});

