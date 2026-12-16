// F-BORDERS: a canvas zoomed out, its cards as countries of the basic kinds of thing they are (by what each is about,
// never the kind of card), kept until its cards change; a kind split by what the reader says.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { fakeLlm } from "../helpers/fakeLlm.ts";
import { testEnv } from "../helpers/env.ts";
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
      ],
    },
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
    assert.deepEqual(where, { egg: "Ingredients", but: "Ingredients", whi: "Tools", sau: "Techniques", pg: "Tools", n1: "Techniques" });
    const asked = llm.askedFor(/wants to see what kinds of things are on it/)[0];
    assert.match(asked.system, /Never the kind of card that holds it/);
    assert.match(asked.user, /Whisk speed and foam: Turn the speed, watch the foam/, "each card with what it says");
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
  });
});
