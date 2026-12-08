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
  seed(env.LIBRARIAN_DATA, [{ id: "secs0001", name: "Sections", items: [page] }]);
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
});
