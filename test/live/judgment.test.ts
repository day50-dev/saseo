// The model's judgment, with the real configured model (data/config.json): the other suites check
// what Librarian does with an answer; these check that a real model gives good ones. Slow, and they
// cost model calls, so they run only with `npm run test:live`.
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { until } from "../helpers/env.ts";
import { explained, objectCard, seed } from "../helpers/seed.ts";
import { startServer, type TestServer } from "../helpers/server.ts";
import type { CanvasState, CardItem } from "../../shared/canvas.ts";

const CONFIG = path.resolve(import.meta.dirname, "../../data/config.json");
const skip = !existsSync(CONFIG) && "no data/config.json: set up a model under Settings first";
let s: TestServer;

before(async () => {
  if (skip) return;
  const dir = mkdtempSync(path.join(tmpdir(), "librarian-live-"));
  process.on("exit", () => rmSync(dir, { recursive: true, force: true }));
  const data = path.join(dir, "data");
  seed(data, [
    {
      id: "live0001",
      name: "Live",
      items: [
        explained("eig", "Eigenvectors", 0, 0, { h: 500 }),
        objectCard("g1", { type: "graph", title: "K4", nodes: [{ id: "a", label: "A" }], edges: [] }, 800, 0, { h: 400 }),
        objectCard("g2", { type: "graph", title: "The Petersen graph", nodes: [{ id: "a", label: "A" }], edges: [] }, 800, 500, { h: 400 }),
        objectCard("p1", { type: "plot", title: "y = x²", plot: { x: {}, y: {}, series: [{ fn: "x^2" }] } }, 1600, 0, { h: 400 }),
        objectCard("t1", { type: "table", title: "Populations", columns: ["city", "people"], rows: [["Paris", 2]], sources: [] }, 1600, 500, { h: 400 }),
      ],
    },
    // A fresh canvas, as saseo.app/go opens one for a phone.
    { id: "live0002", name: "Phone", items: [] },
    // Studying for the bar, looking at zoology: nothing here is for them. And one card that is.
    {
      id: "live0003",
      name: "Bar and zoology",
      items: [
        explained("zoo1", "The guanaco", 0, 0, {
          sem: {
            why: ["Guanacos are the wild ancestors of the domesticated llama, so they show what llamas were before people bred them."],
            what: { gist: "A wild camelid of the Andes and Patagonia, about 1.1 m at the shoulder.", details: ["Lives in herds of a male, several females and their young.", "Can go without water for long stretches, getting most of it from plants."] },
            parts: [],
            together: "",
            here: ["Studied in Torres del Paine, Chile, where they are the main prey of pumas."],
            name: "",
          },
        }),
        explained("zoo2", "Coral polyps", 900, 0, {
          sem: {
            why: ["Reefs are built by colonies of tiny animals, not plants, which surprises most people."],
            what: { gist: "Small soft-bodied animals that build a limestone skeleton and live in colonies.", details: ["Algae living in their tissue feed them sugars from photosynthesis.", "In water that is too warm they expel the algae and turn white: bleaching."] },
            parts: [],
            together: "",
            here: ["Bleaching on the Great Barrier Reef is surveyed from the air each summer."],
            name: "",
          },
        }),
        explained("law1", "Consideration in contract law", 1800, 0, {
          sem: {
            why: ["A promise is enforceable as a contract only if something of value is exchanged for it."],
            what: { gist: "The bargained-for exchange that makes a promise binding.", details: ["Past consideration is no consideration: a promise to pay for a favor already done is not enforceable.", "Promissory estoppel can enforce a promise without consideration when the other side relied on it."] },
            parts: [],
            together: "",
            here: ["Courts ask whether the promise and the return were bargained for, not whether they were equal in value."],
            name: "",
          },
        }),
      ],
    },
  ]);
  s = await startServer({ LIBRARIAN_DATA: data, SEMSHAPES_CONFIG: CONFIG });
});
after(async () => s?.stop());

const items = async () => ((await s.api("GET", "/api/canvases/live0001")).body as CanvasState).items.filter((i): i is CardItem => i.kind === "card");

describe("live: what a message on a card asks for", { skip, timeout: 600_000 }, () => {
  const cases: [string, string][] = [
    ["Can you plot y = x^3 - 3x?", "plot"],
    ["Draw the complete graph K5", "graph"],
    ["Map the places Lagrange lived, in order", "map"],
    ["What were the populations of the largest European cities in 1800?", "table"],
    ["Why does this matter?", "answer"],
  ];
  for (const [text, kind] of cases) {
    test(`"${text}" → ${kind}`, async () => {
      const before = (await items()).length;
      await s.api("POST", "/api/canvases/live0001/cards/eig/chat", { text });
      const card = await until(async () => {
        const c = (await items()).find((x) => x.id === "eig")!;
        return c.chatPending === false && c.chat?.at(-1)?.role === "assistant" ? c : null;
      }, 180_000, "the reply");
      const last = card.chat!.at(-1)!;
      if (kind === "answer") assert.equal(last.objectId, undefined, last.text);
      else {
        const made = (await items()).find((x) => x.id === last.objectId);
        assert.equal(made?.objectKind, kind, last.text);
        assert.equal((await items()).length, before + 1);
      }
    });
  }
});

describe("live: a call", { skip, timeout: 600_000 }, () => {
  const call = (text: string, pointing = {}, context = {}) => s.api("POST", "/api/canvases/live0001/call", { text, pointing, context }).then((r) => r.body);

  test("pointing at a piece and asking: a short, direct answer with no look-ups", async () => {
    const r = await call("what is this?", { cardId: "eig", key: "what-0", pieceText: "Eigenvectors in one line" });
    assert.ok(r.say && r.say.length < 600, r.say);
    assert.equal(r.looked, undefined, `looked up ${r.looked}`);
  });

  for (const words of ["get rid of the graph", "take the chart off"]) {
    test(`"${words}" with two that fit: it numbers them and asks, removing nothing`, async () => {
      const r = await call(words);
      assert.equal(r.removed, undefined, `removed ${r.removed}: ${r.say}`);
      assert.ok((r.marks?.length ?? 0) >= 2, `no marks: ${r.say}`);
    });
  }

  test("a pick removes the one picked", async () => {
    const asked = await call("get rid of the graph");
    const petersen = asked.marks?.find((m: { cardId: string }) => m.cardId === "g2");
    assert.ok(petersen, JSON.stringify(asked));
    const r = await call(String(petersen.n), {}, { picked: petersen.n, marks: asked.marks });
    assert.deepEqual(r.removed, ["g2"], r.say);
    await s.api("POST", "/api/canvases/live0001/show", { ids: ["g2"] });
  });
});

describe("live: a call on an empty canvas", { skip, timeout: 600_000 }, () => {
  const call = (text: string) => s.api("POST", "/api/canvases/live0002/call", { text, pointing: {}, context: {} }).then((r) => r.body);
  const cards = async () => ((await s.api("GET", "/api/canvases/live0002")).body as CanvasState).items.filter((i): i is CardItem => i.kind === "card" && !i.hidden);

  test("a greeting is only answered", async () => {
    const r = await call("hey are you there");
    assert.equal(r.opened, undefined, r.say);
  });

  test("a question, misheard by speech recognition, goes on the canvas, put right", async () => {
    const r = await call("the reman hypothesis does zeta function with the grh");
    assert.ok(r.opened, `nothing opened: ${r.say}`);
    const note = (await cards()).find((c) => c.id === r.opened)!;
    assert.match(note.subject ?? "", /riemann/i, String(note.subject));
    assert.match(note.subject ?? "", /zeta/i, String(note.subject));
  });

  test("with cards on something else, a new question still goes on the canvas", async () => {
    const r = await call("what's a Fourier transform?");
    assert.ok(r.opened, `nothing opened: ${r.say}`);
  });
});

describe("live: emphasis, from the reader's goals", { skip, timeout: 600_000 }, () => {
  test("studying for the California bar: zoology cards get no marks; a contracts card does, each with why", async (t) => {
    await s.api("POST", "/api/canvases/live0003/goals", { text: "Pass the California bar exam" });
    const cards = await until(async () => {
      const all = ((await s.api("GET", "/api/canvases/live0003")).body as CanvasState).items.filter((i): i is CardItem => i.kind === "card");
      return all.every((c) => c.emphasis) ? all : null;
    }, 540_000, "every card judged");
    const marks = (id: string) => cards.find((c) => c.id === id)!.emphasis!.marks;
    assert.deepEqual(marks("zoo1"), [], `nothing on the guanaco for the bar: ${JSON.stringify(marks("zoo1"))}`);
    assert.deepEqual(marks("zoo2"), [], `nothing on coral for the bar: ${JSON.stringify(marks("zoo2"))}`);
    assert.ok(marks("law1").length >= 1, "something on consideration, which the bar tests");
    for (const m of marks("law1")) assert.ok(m.why.length > 10, `a reason: ${JSON.stringify(m)}`);
    t.diagnostic(`marked on consideration: ${JSON.stringify(marks("law1"))}`);
  });
});

describe("live: deciding what to read before the first card", { skip, timeout: 600_000 }, () => {
  test("a research repository asked how its model works: more than the README is read (its code, its paper), and why is said", async (t) => {
    const r = await s.api("POST", "/api/canvases/live0002/sources", { input: "how does the model work? https://github.com/facebookresearch/DiT", x: 0, y: 4000 });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const id = (r.body as { card: CardItem }).card.id;
    const c = await until(async () => {
      const card = ((await s.api("GET", "/api/canvases/live0002")).body as CanvasState).items.find((i): i is CardItem => i.id === id);
      return card?.prepared && card.prepared.status !== "working" ? card : null;
    }, 540_000, "decided what to read");
    t.diagnostic(`read: ${JSON.stringify(c.prepared)}`);
    assert.equal(c.prepared!.status, "done");
    assert.ok(c.prepared!.why && c.prepared!.why.length > 10, "says why");
    assert.ok(c.prepared!.read!.some((x) => /\/blob\/.+\.py$/.test(x.url) || /arxiv\.org/.test(x.url)), "read its code or its paper");
    for (const x of c.prepared!.read!) assert.ok(c.pageText!.includes(`## ${x.title}`), `${x.title} added to the reading`);
  });
});

