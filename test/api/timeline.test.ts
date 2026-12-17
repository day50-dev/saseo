// F-TIME: the timeline shows the canvas as it was at any step, removed things and all, and can put
// it back that way as a step of its own, which can itself be gone back on.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { fakeLlm } from "../helpers/fakeLlm.ts";
import { testEnv } from "../helpers/env.ts";
import { explained, seed } from "../helpers/seed.ts";
import { startServer, type TestServer } from "../helpers/server.ts";
import type { CanvasState, Item } from "../../shared/canvas.ts";

const llm = await fakeLlm();
const env = testEnv(llm.url);
let s: TestServer;
const C = "/api/canvases/time0001";

before(async () => {
  seed(env.LIBRARIAN_DATA, [{ id: "time0001", name: "Time", items: [explained("eig", "Eigenvectors", 0, 0, { h: 400 }), explained("det", "Determinants", 0, 2000, { h: 400 })] }]);
  s = await startServer(env);
});
after(async () => {
  await s?.stop();
  await llm.close();
});

const state = async () => (await s.api("GET", C)).body as CanvasState;
const live = async () => (await state()).items.filter((i) => !i.hidden);
const at = (items: Item[], id: string) => items.find((i) => i.id === id) as (Item & { x?: number }) | undefined;

describe("F-TIME: going back in time", () => {
  test("a removed card is still there when you look at the canvas as it was; putting it back brings it, and undo brings now back", async () => {
    const then = (await state()).seq;
    await s.api("POST", `${C}/hide`, { ids: ["det"] });
    assert.equal((await s.api("POST", `${C}/move`, { moves: [{ id: "eig", x: 3000, y: 0 }] })).status, 200);
    const note = (await s.api("POST", `${C}/notes`, { text: "later", x: 100, y: 900 })).body.note;
    const now = (await state()).seq;
    assert.equal(at(await live(), "det"), undefined);

    const past = (await s.api("GET", `${C}/at/${then}`)).body as { items: Item[]; at: string };
    assert.ok(at(past.items, "det"), "the removed card, as it was");
    assert.equal(at(past.items, "eig")?.x, 0, "where it was then");
    assert.equal(at(past.items, note.id), undefined, "nothing from after");
    assert.ok(past.at);

    const r = await s.api("POST", `${C}/go-back`, { seq: then });
    assert.equal(r.status, 200);
    assert.deepEqual([r.body.show, r.body.hide], [["det"], [note.id]]);
    let items = await live();
    assert.ok(at(items, "det"));
    assert.equal(at(items, "eig")?.x, 0);
    assert.equal(at(items, note.id), undefined);

    // Undo: back to how it was just before going back.
    await s.api("POST", `${C}/go-back`, { seq: now });
    items = await live();
    assert.equal(at(items, "det"), undefined);
    assert.equal(at(items, "eig")?.x, 3000);
    assert.ok(at(items, note.id));
  });

  test("the timeline says how many tokens the model has written for this canvas, and the count grows with its work", async () => {
    const before = (await s.api("GET", `${C}/timeline`)).body.tokens as number;
    assert.equal(typeof before, "number");
    llm.on(/[\s\S]/, { gist: "Directions a matrix only stretches, never turns, so it acts on them as a plain number." });
    assert.equal((await s.api("POST", `${C}/cards/eig/redo`, {})).status, 200);
    let now = before;
    for (let i = 0; i < 100 && now <= before; i++) {
      await new Promise((r) => setTimeout(r, 100));
      now = (await s.api("GET", `${C}/timeline`)).body.tokens;
    }
    assert.ok(now > before, `grew from ${before} to ${now}`);
  });

  test("a step number is required", async () => {
    assert.equal((await s.api("GET", `${C}/at/x`)).status, 400);
    assert.equal((await s.api("POST", `${C}/go-back`, {})).status, 400);
  });
});
