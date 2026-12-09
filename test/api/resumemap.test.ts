// F-MAP-RESUME: a map a restart stopped partway is taken up again when its canvas is opened, not left
// "mapping" forever with a clock running. Through the real server.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { fakeLlm } from "../helpers/fakeLlm.ts";
import { testEnv, until } from "../helpers/env.ts";
import { seed } from "../helpers/seed.ts";
import { startServer, type TestServer } from "../helpers/server.ts";
import type { Item, OutlineItem } from "../../shared/canvas.ts";

const llm = await fakeLlm();
const env = testEnv(llm.url);
let s: TestServer;
const at = new Date(Date.now() - 7 * 60_000).toISOString();

before(async () => {
  // Left "mapping" by a server that stopped: what it maps is gone too, so taking it up again ends at once, saying why.
  const map = { kind: "outline", id: "om", sourceId: "gone", unit: "para", span: { from: 0, to: -1, atFrom: 0 }, title: "MetroMesh", x: 0, y: 0, w: 900, outlineState: "mapping", at, mapProgress: { done: 9, of: 19, at, started: at, phase: "notes" } } as OutlineItem;
  seed(env.LIBRARIAN_DATA, [{ id: "rmap0001", name: "Stopped", items: [map] }]);
  s = await startServer(env);
});
after(async () => {
  await s?.stop();
  await llm.close();
});

describe("F-MAP-RESUME: a map stopped by a restart is taken up again", () => {
  test("opening its canvas starts it again; it doesn't stay mapping", async () => {
    await s.api("GET", "/api/canvases/rmap0001");
    const m = await until(async () => {
      const items = (await s.api("GET", "/api/canvases/rmap0001")).body.items as Item[];
      const o = items.find((i) => i.id === "om") as OutlineItem;
      return o.outlineState !== "mapping" ? o : undefined;
    }, 8000, "taken up again");
    assert.equal(m.outlineState, "failed");
    assert.match(m.outlineError ?? "", /isn't on the canvas any more/);
  });
});
