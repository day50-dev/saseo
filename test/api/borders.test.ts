// F-BORDERS: a canvas zoomed out, its cards as countries of the basic kinds of thing they are (by what each is about,
// never the kind of card), kept until its cards change; a kind split by what the reader says.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { fakeLlm } from "../helpers/fakeLlm.ts";
import { testEnv, until } from "../helpers/env.ts";
import { explained, objectCard, seed } from "../helpers/seed.ts";
import { startServer, type TestServer } from "../helpers/server.ts";
import type { ClusterChart, NoteItem } from "../../shared/canvas.ts";

const llm = await fakeLlm();
const env = testEnv(llm.url);
let s: TestServer;
before(async () => {
  seed(env.LIBRARIAN_DATA, [
    {
      id: "bord0001",
      name: "Recipes",
      items: [
        explained("egg", "Eggs", 0, 0),
        explained("but", "Butter", 0, 600),
        explained("whi", "Balloon whisk", 900, 0),
        explained("sau", "Sautéing", 900, 600),
        objectCard("pg", { type: "playground", title: "Whisk speed and foam", caption: "Turn the speed, watch the foam", code: "draw()" } as never, 1800, 0),
        { kind: "note", id: "n1", x: 0, y: 1400, w: 200, h: 80, text: "Buy more butter" } as NoteItem,
        // A note left on a card: it stays with its card, not sorted as a thing of its own.
        { kind: "note", id: "n2", x: 0, y: -200, w: 200, h: 80, text: "Room temperature, always", on: { id: "egg" } } as NoteItem,
      ],
    },
    { id: "bord0002", name: "Counted", items: [explained("a1", "Flour", 0, 0), explained("a2", "Sieve", 900, 0)] },
  ]);
  s = await startServer(env);
});
after(async () => {
  await s?.stop();
  await llm.close();
});

const borders = async () => (await s.api("GET", "/api/canvases/bord0001/borders")).body as { chart: ClusterChart };

describe("F-BORDERS: the canvas by kind", () => {
  test("its cards in countries of what each is, each card with its place on the canvas", async () => {
    llm.on(/wants to see what kinds of things are on it/, { groups: [{ name: "Ingredients", note: "What goes in" }, { name: "Tools", note: "What it's made with" }, { name: "Techniques", note: "What's done" }] });
    llm.on(/Put each thing in the group it fits best/, (a) => ({ groups: a.user.split("The things:\n")[1].split("\n").map((l) => (/Eggs|Butter/.test(l) ? 1 : /whisk|Whisk speed/i.test(l) ? 2 : 3)) }));
    const { chart } = await borders();
    assert.deepEqual(chart.groups.map((g) => g.name), ["Ingredients", "Tools", "Techniques"]);
    const where = Object.fromEntries(chart.items.map((it) => [it.ref, chart.groups[it.group].name]));
    assert.deepEqual(where, { egg: "Ingredients", but: "Ingredients", whi: "Tools", sau: "Techniques", pg: "Tools", n1: "Techniques" }, "the note on Eggs isn't sorted on its own");
    const asked = llm.askedFor(/wants to see what kinds of things are on it/)[0];
    assert.match(asked.system, /Never the kind of card that holds it/);
    assert.match(asked.user, /Whisk speed and foam: Turn the speed, watch the foam/, "each card with what it says");
  });

  test("while it sorts, how far along it is, counted in model calls", async () => {
    llm.on(/wants to see what kinds of things are on it/, () => new Promise((r) => setTimeout(() => r({ groups: [{ name: "Ingredients", note: "" }, { name: "Tools", note: "" }] }), 2000)));
    const sorting = s.api("GET", "/api/canvases/bord0002/borders");
    const seen = await until(async () => {
      const p = (await s.api("GET", "/api/canvases/bord0002/borders/progress")).body as { of?: number };
      return p.of ? p : null;
    }, 1500, "the count");
    assert.deepEqual(seen, { done: 0, of: 3 }, "naming the kinds, then one batch to sort, one for what else");
    await sorting;
    assert.deepEqual((await s.api("GET", "/api/canvases/bord0002/borders/progress")).body, {}, "nothing once it's done");
  });

  test("kept while its cards are the same: asked again, the model isn't", async () => {
    const before = llm.askedFor(/wants to see what kinds of things are on it/).length;
    const { chart } = await borders();
    assert.equal(chart.groups.length, 3);
    assert.equal(llm.askedFor(/wants to see what kinds of things are on it/).length, before);
  });

  test("a kind split by what the reader says, and kept", async () => {
    llm.on(/wants it split up/, { groups: [{ name: "In the fridge", note: "Kept cold" }, { name: "In the cupboard", note: "Kept dry" }] });
    const r = await s.api("POST", "/api/canvases/bord0001/borders/split", { path: "0", by: "how they're stored" });
    assert.equal(r.status, 200);
    const split = (r.body as { chart: ClusterChart }).chart.splits!["0"];
    assert.deepEqual(split.groups.map((g) => g.name), ["In the fridge", "In the cupboard"]);
    assert.match(llm.askedFor(/wants it split up/)[0].user, /Split it by: how they're stored/);
    assert.ok((await borders()).chart.splits?.["0"], "kept");
    // And unsplit: the kind is one again, and stays so.
    const u = await s.api("POST", "/api/canvases/bord0001/borders/unsplit", { path: "0" });
    assert.equal(u.status, 200);
    assert.equal((u.body as { chart: ClusterChart }).chart.splits?.["0"], undefined);
    assert.equal((await borders()).chart.splits?.["0"], undefined, "kept unsplit");
    await s.api("POST", "/api/canvases/bord0001/borders/split", { path: "0", by: "how they're stored" });
  });

  test("categorized on keeps where things were; off hands it back; peeking sorts nothing", async () => {
    const before = { egg: { x: 0, y: 0 }, but: { x: 0, y: 600 } };
    const on = await s.api("POST", "/api/canvases/bord0001/borders/categorized", { on: true, before });
    assert.equal(on.status, 200);
    const peek = (await s.api("GET", "/api/canvases/bord0001/borders?peek=1")).body as { on: boolean; before: object };
    assert.equal(peek.on, true);
    assert.deepEqual(peek.before, before);
    const off = (await s.api("POST", "/api/canvases/bord0001/borders/categorized", { on: false })).body as { on: boolean; before: object };
    assert.equal(off.on, false);
    assert.deepEqual(off.before, before, "where to put them back");
  });

  test("a card added later goes into the kinds already there: nothing sorted again, the splits kept", async () => {
    const sorts = llm.askedFor(/wants to see what kinds of things are on it/).length;
    llm.on(/Put each thing in the group it fits best/, (a) => ({ groups: a.user.split("The things:\n")[1].split("\n").map(() => 1) }));
    await s.api("POST", "/api/canvases/bord0001/notes", { text: "Cream", x: 0, y: 3000 });
    const { chart } = await borders();
    assert.equal(llm.askedFor(/wants to see what kinds of things are on it/).length, sorts, "not sorted again");
    assert.deepEqual(chart.groups.map((g) => g.name), ["Ingredients", "Tools", "Techniques"]);
    const cream = chart.items.find((it) => it.name === "Cream")!;
    assert.equal(chart.groups[cream.group].name, "Ingredients");
    assert.equal(chart.splits!["0"].of.length, 3, "the split now holds it too");
    assert.equal(chart.items.find((it) => it.ref === "egg")!.group, 0, "what was sorted stays");
  });
});
