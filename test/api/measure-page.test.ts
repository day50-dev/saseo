// F-MEASURE-PAGE: a card made from a page or a PDF gets its four readings (AXIOMS 34), as an explained card does, so the
// rewrite box shows its meters. One made before this is measured when its canvas next opens.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { after, before, describe, test } from "node:test";
import { fakeLlm } from "../helpers/fakeLlm.ts";
import { testEnv, until } from "../helpers/env.ts";
import { explained, seed } from "../helpers/seed.ts";
import { startServer, type TestServer } from "../helpers/server.ts";
import type { CanvasState, CardItem } from "../../shared/canvas.ts";

const llm = await fakeLlm();
const env = testEnv(llm.url);
let s: TestServer;
before(async () => {
  const c = JSON.parse(readFileSync(env.SEMSHAPES_CONFIG, "utf8"));
  c.systemOne = { baseUrl: `${llm.url}/v1`, model: "fake-one", apiKey: "", timeoutSeconds: 10 };
  writeFileSync(env.SEMSHAPES_CONFIG, JSON.stringify(c));
  llm.onDecide(() => 2);
  seed(env.LIBRARIAN_DATA, [
    {
      id: "meas0001",
      name: "A page, unmeasured",
      items: [
        explained("pg", "Ocean gyre", 0, 0, { origin: { kind: "page", url: "https://example.org/gyre", site: "example.org", title: "Ocean gyre" }, pageText: "Wind drives the surface water.", shaping: "done" }),
        // An explained card whose measuring failed: measured too.
        explained("ex", "Linear transformation", 900, 0),
      ],
    },
  ]);
  s = await startServer(env);
});
after(async () => {
  await s?.stop();
  await llm.close();
});

describe("F-MEASURE-PAGE: a page's card is measured", () => {
  test("one made before pages were measured gets its readings when its canvas opens", async () => {
    const card = async () => ((await s.api("GET", "/api/canvases/meas0001")).body as CanvasState).items.find((i) => i.id === "pg") as CardItem;
    assert.equal((await card()).levels, undefined, "not measured yet");
    const c = await until(async () => ((await card()).levels ? await card() : null), 10000, "its readings");
    assert.deepEqual(c.levels, { technical: 2, formal: 2, specific: 2, long: 2 });
    assert.ok(!c.measuring, "done measuring");
    const ex = await until(async () => (((await s.api("GET", "/api/canvases/meas0001")).body as CanvasState).items.find((i) => i.id === "ex") as CardItem).levels, 10000, "the explained card's readings");
    assert.deepEqual(ex, { technical: 2, formal: 2, specific: 2, long: 2 });
  });
});
