// A page's sections drawn as blocks: one the model fails (it timed out while the others waited in line) is tried
// again once the rest are done, on its own; only if that fails too is it kept as written.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { fakeLlm } from "../helpers/fakeLlm.ts";
import { testEnv, until } from "../helpers/env.ts";
import { seed } from "../helpers/seed.ts";
import { startServer, type TestServer } from "../helpers/server.ts";
import type { CanvasState, CardItem } from "../../shared/canvas.ts";

const llm = await fakeLlm();
const env = testEnv(llm.url);
let s: TestServer;
const C = "/api/canvases/secs0001";
const pageText = ["## One", "The first section says a thing.", "## Two", "The second section says another thing.", "## Three", "The third section says more."].join("\n\n");
const page: CardItem = { kind: "card", id: "pg", parentId: "", origin: { kind: "page", url: "https://example.org/secs", title: "Sections" }, x: 0, y: 0, w: 900, stage: "done", subject: "Sections", pageText };

before(async () => {
  seed(env.LIBRARIAN_DATA, [
    { id: "secs0001", name: "Sections", items: [page] },
    { id: "secs0002", name: "Sections again", items: [{ ...page, id: "pg2", origin: { kind: "page", url: "https://example.org/secs2", title: "Sections" } }] },
    { id: "secs0003", name: "Shapes again", items: [{ ...page, id: "pg3", origin: { kind: "page", url: "https://example.org/secs3", title: "Sections" }, shaping: "failed" }] },
    { id: "secs0005", name: "Authors", items: [{ ...page, id: "pg5", origin: { kind: "page", url: "https://example.org/secs5", title: "Sections" } }] },
    { id: "secs0006", name: "Authors as parts", items: [{ ...page, id: "pg6", origin: { kind: "page", url: "https://example.org/secs6", title: "Sections" } }] },
    { id: "secs0004", name: "Rewritten", items: [{ ...page, id: "pg4", origin: { kind: "page", url: "https://example.org/secs4", title: "Sections" }, rewriteAs: "less technical" }] },
  ]);
  s = await startServer(env);
});
after(async () => {
  await s?.stop();
  await llm.close();
});

const sections = async () => (((await s.api("GET", C)).body as CanvasState).items.find((i) => i.id === "pg") as CardItem).sections ?? [];

describe("F-SECTIONS-RETRY: a section the model fails is tried again before it's kept as written", () => {
  test("failed once, then drawn on the second try", async () => {
    let failedTwo = false;
    llm.on(/restructuring one section of a page/, (a) => {
      if (/Section: Two/.test(a.user) && !failedTwo) {
        failedTwo = true;
        return undefined; // no answer: the model errors for this one, the first time
      }
      const p = /\[P(\d+)\]/.exec(a.user)?.[1] ?? "0";
      return { blocks: [{ shape: "facts", label: "Drawn", from: [`P${p}`], items: ["It says a thing."] }] };
    });
    assert.equal((await s.api("POST", `${C}/cards/pg/sections`, {})).status, 200);
    const done = await until(async () => {
      const secs = await sections();
      return secs.length && secs.every((x) => x.status !== "working") ? secs : undefined;
    }, 15000, "every section drawn or kept");
    assert.ok(failedTwo, "section Two failed the first time");
    const two = done.find((x) => x.title === "Two")!;
    assert.equal(two.status, "done", "drawn on its second try");
    assert.equal(two.blocks?.[0]?.label, "Drawn");
  });

  test("an answer that draws nothing is a failure, tried again, not a section done as written", async () => {
    let empties = 0;
    llm.on(/restructuring one section of a page/, (a) => {
      if (/Section: Three/.test(a.user) && empties < 1) {
        empties++;
        return { blocks: "not a list" };
      }
      const p = /\[P(\d+)\]/.exec(a.user)?.[1] ?? "0";
      return { blocks: [{ shape: "facts", label: "Drawn again", from: [`P${p}`], items: ["It says a thing."] }] };
    });
    assert.equal((await s.api("POST", `/api/canvases/secs0002/cards/pg2/sections`, {})).status, 200);
    const three = await until(async () => {
      const items = ((await s.api("GET", "/api/canvases/secs0002")).body as CanvasState).items;
      const t = (items.find((i) => i.id === "pg2") as CardItem).sections?.find((x) => x.title === "Three");
      return t && t.status !== "working" ? t : undefined;
    }, 15000, "Three drawn");
    assert.equal(empties, 1, "the empty answer was tried again");
    assert.equal(three.status, "done");
    assert.equal(three.blocks?.[0]?.label, "Drawn again");
  });

  test("when drawing them fails, the card says why, in words to act on", async () => {
    llm.reset();
    llm.on(/RESTRUCTURING a whole page/, { why: [], what: { gist: "", details: [] }, parts: [], together: "", here: [] });
    assert.equal((await s.api("POST", "/api/canvases/secs0003/cards/pg3/reshape", {})).status, 200);
    const card = await until(async () => {
      const c = ((await s.api("GET", "/api/canvases/secs0003")).body as CanvasState).items.find((i) => i.id === "pg3") as CardItem;
      return c.shaping === "failed" && c.shapingError ? c : undefined;
    }, 15000, "the failure and its reason");
    assert.equal(card.shapingError, "the model answered, but with nothing to draw");
    // Tried again after failing, it was asked to think harder.
    assert.deepEqual(llm.askedFor(/RESTRUCTURING a whole page/).map((a) => a.effort), ["medium"]);
  });

  test("a page whose shapes failed has its shapes drawn again, from the text it has, by Try again", async () => {
    llm.on(/RESTRUCTURING a whole page/, { why: ["Why it matters."], what: { gist: "What it is.", details: [] }, parts: [], together: "", here: [], from: { "why-0": ["P1"] } });
    assert.equal((await s.api("POST", "/api/canvases/secs0003/cards/pg3/reshape", {})).status, 200);
    const card = await until(async () => {
      const c = ((await s.api("GET", "/api/canvases/secs0003")).body as CanvasState).items.find((i) => i.id === "pg3") as CardItem;
      return c.shaping === "done" ? c : undefined;
    }, 15000, "shapes drawn");
    assert.equal(card.sem?.what.gist, "What it is.");
    assert.equal(card.pageText, pageText, "not read again");
  });

  test("an answer with nothing to draw is asked once more, thinking harder, before it's a failure", async () => {
    llm.reset();
    let n = 0;
    llm.on(/RESTRUCTURING a whole page/, () => (n++ === 0 ? { why: [], what: { gist: "", details: [] }, parts: [], together: "", here: [] } : { why: ["Why it matters."], what: { gist: "Drawn when it thought.", details: [] }, parts: [], together: "", here: [] }));
    assert.equal((await s.api("POST", "/api/canvases/secs0002/cards/pg2/reshape", {})).status, 200);
    const card = await until(async () => {
      const c = ((await s.api("GET", "/api/canvases/secs0002")).body as CanvasState).items.find((i) => i.id === "pg2") as CardItem;
      return c.shaping === "done" || c.shaping === "failed" ? c : undefined;
    }, 15000, "shapes drawn");
    assert.equal(card.sem?.what.gist, "Drawn when it thought.");
    assert.deepEqual(llm.askedFor(/RESTRUCTURING a whole page/).map((a) => a.effort), ["none", "medium"]);
  });

  test("a page card asked to be rewritten a way is drawn again for it, never from the page's shapes drawn before", async () => {
    llm.reset();
    let n = 0;
    llm.on(/RESTRUCTURING a whole page/, () => ({ why: ["Why it matters."], what: { gist: `Drawn ${++n}.`, details: [] }, parts: [], together: "", here: [] }));
    for (const k of [1, 2]) {
      assert.equal((await s.api("POST", "/api/canvases/secs0004/cards/pg4/reshape", {})).status, 200);
      await until(async () => {
        const c = ((await s.api("GET", "/api/canvases/secs0004")).body as CanvasState).items.find((i) => i.id === "pg4") as CardItem;
        return c.shaping === "done" && c.sem?.what.gist === `Drawn ${k}.` ? c : undefined;
      }, 15000, `drawn the ${k === 1 ? "first" : "second"} time`);
    }
    const asks = llm.askedFor(/RESTRUCTURING a whole page/);
    assert.equal(asks.length, 2, "asked both times, not taken from what was drawn the first time");
    assert.match(asks[0].user, /written again, this way: less technical/);
  });
});

describe("F-SECTIONS-BOX: authors with their affiliations are one box of things", () => {
  test("members given with notes of their own stay in the box, each with its note beside it", async () => {
    llm.reset();
    llm.on(/restructuring one section of a page/, (a) => {
      const p = /\[P(\d+)\]/.exec(a.user)?.[1] ?? "0";
      return { blocks: [{ shape: "box", label: "Authors", from: [`P${p}`], parts: [{ name: "Ada Lovelace", note: "University of London" }, { name: "Alan Turing", note: "" }] }] };
    });
    assert.equal((await s.api("POST", "/api/canvases/secs0005/cards/pg5/sections", {})).status, 200);
    const one = await until(async () => {
      const c = ((await s.api("GET", "/api/canvases/secs0005")).body as CanvasState).items.find((i) => i.id === "pg5") as CardItem;
      const x = c.sections?.find((t) => t.title === "One");
      return x && x.status !== "working" ? x : undefined;
    }, 15000, "One drawn");
    assert.equal(one.blocks?.[0]?.shape, "box");
    assert.deepEqual(one.blocks?.[0]?.items, ["Ada Lovelace (University of London)", "Alan Turing"]);
    const asked = llm.askedFor(/restructuring one section of a page/)[0];
    assert.match(asked.system, /members with details of their own \(authors and their affiliations\) as "parts"/);
  });

  test("drawn as parts, a second look finds they're members of a list: a box, and what they were said to add up to kept after it", async () => {
    llm.reset();
    llm.on(/restructuring one section of a page/, (a) => {
      const p = /\[P(\d+)\]/.exec(a.user)?.[1] ?? "0";
      return {
        blocks: [
          { shape: "facts", label: "Said", from: [`P${p}`], items: ["It says a thing."] },
          { shape: "parts", label: "Authors", from: [`P${p}`], parts: [{ name: "Ada Lovelace", note: "University of London" }, { name: "Alan Turing", note: "" }], together: "Correspondence to ada@example.org" },
        ],
      };
    });
    llm.on(/Look at each of those again/, { members: [2] });
    assert.equal((await s.api("POST", "/api/canvases/secs0006/cards/pg6/sections", {})).status, 200);
    const one = await until(async () => {
      const c = ((await s.api("GET", "/api/canvases/secs0006")).body as CanvasState).items.find((i) => i.id === "pg6") as CardItem;
      const x = c.sections?.find((t) => t.title === "One");
      return x && x.status !== "working" ? x : undefined;
    }, 15000, "One drawn");
    assert.deepEqual(one.blocks?.map((b) => b.shape), ["facts", "box", "facts"]);
    assert.deepEqual(one.blocks?.[1]?.items, ["Ada Lovelace (University of London)", "Alan Turing"]);
    assert.deepEqual(one.blocks?.[2]?.items, ["Correspondence to ada@example.org"]);
    assert.match(llm.askedFor(/Look at each of those again/)[0].user, /^2\. "Authors": Ada Lovelace \(University of London\); Alan Turing\. Together: Correspondence/);
  });
});
