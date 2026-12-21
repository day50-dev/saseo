// The librarian looks across the reader's other canvases: their own only, dated, never someone else's or one in the trash.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { testEnv, useEnv } from "../helpers/env.ts";
import type { CardItem } from "../../shared/canvas.ts";

useEnv(testEnv("http://127.0.0.1:9"));
const C = await import("../../server/canvas.ts");
const O = await import("../../server/othercanvases.ts");

const card = (id: string, subject: string): CardItem => ({
  kind: "card", id, parentId: "", x: 0, y: 0, w: 300, stage: "done", subject,
  sem: { why: [], what: { gist: `${subject}, in one line`, details: [] }, parts: [], together: "", here: [], name: "" },
});

describe("F-OTHER-CANVASES: the librarian sees the reader's other canvases", () => {
  test("their own, with dates and today's, newest first; read one; never another's or a trashed one", async () => {
    const here = await C.createCanvas("Mixture of loops", "ana");
    const attention = await C.createCanvas("Attention", "ana");
    const old = await C.createCanvas("Old notes", "ana");
    const trashed = await C.createCanvas("Thrown away", "ana");
    const theirs = await C.createCanvas("Someone else's", "bo");
    await (await C.canvasStore(attention.id))!.add(card("a1", "KV caches"));
    await (await C.canvasStore(theirs.id))!.add(card("b1", "Secret plans"));
    await C.updateCanvas(trashed.id, { trashed: true });
    const store = (await C.canvasStore(here.id))!;
    const list = await C.actor.run({ id: "ana", name: "Ana" }, () => O.otherCanvases(store));
    const today = new Date().toISOString().slice(0, 10);
    assert.match(list, new RegExp(`^Today is ${today}\\.`));
    assert.match(list, new RegExp(`"Attention" \\(/c/${attention.id}\\), started \\d{4}-\\d\\d-\\d\\d, last worked on \\d{4}-\\d\\d-\\d\\d: "KV caches"`));
    assert.match(list, /"Old notes"/);
    assert.ok(list.indexOf("Attention") < list.indexOf("Old notes"), "last worked on first");
    assert.doesNotMatch(list, /Mixture of loops/, "not the canvas it's on");
    assert.doesNotMatch(list, /Thrown away/, "not one in the trash");
    assert.doesNotMatch(list, /Someone else's|Secret plans/, "never another person's");
    const read = await C.actor.run({ id: "ana", name: "Ana" }, () => O.readOtherCanvas(store, attention.id));
    assert.match(read, /card "KV caches": KV caches, in one line/);
    assert.match(read, /started \d{4}-\d\d-\d\d, last worked on \d{4}-\d\d-\d\d \(today is /);
    for (const id of [theirs.id, trashed.id]) {
      const no = await C.actor.run({ id: "ana", name: "Ana" }, () => O.readOtherCanvas(store, id));
      assert.match(no, /^No canvas ".*" of theirs/);
      assert.doesNotMatch(no, /Secret plans/);
    }
  });
});
