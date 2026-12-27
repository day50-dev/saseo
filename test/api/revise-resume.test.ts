// F-REVISE-RESUME: a revision a restart cut off (a deploy, say) goes on by itself, rather than say "Revising it" for nothing.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { fakeLlm } from "../helpers/fakeLlm.ts";
import { testEnv, until } from "../helpers/env.ts";
import { explained, seed } from "../helpers/seed.ts";
import { startServer, type TestServer } from "../helpers/server.ts";
import type { CanvasState, OutlineItem } from "../../shared/canvas.ts";

const TEXT = "Wind drives the surface water.\n\nThe water piles up in the middle of the basin.\n\nGyres gather plastic in their middle.";
const llm = await fakeLlm();
const env = testEnv(llm.url);
let s: TestServer;
before(async () => {
  const map: OutlineItem = {
    kind: "outline",
    id: "m1",
    sourceId: "pg",
    unit: "para",
    x: 0,
    y: 900,
    w: 600,
    title: "Ocean gyre",
    outlineState: "done",
    spelled: {
      purpose: "How a gyre forms",
      glance: "Wind makes the gyre, the gyre gathers plastic.",
      carry: ["story"],
      nodes: [
        { id: "n1", name: "Wind", says: "Wind drives the surface", at: { para: 0 } },
        { id: "n2", name: "Plastic", says: "Plastic is made by the wind", at: { para: 2 } },
      ],
      letters: [{ letter: "story", from: "n1", to: "n2" }],
    },
    checks: [{ id: "k1", at: "n2", problem: "The wind doesn't make plastic; the gyre gathers it.", evidence: "Paragraph 3 says gyres gather plastic.", fix: ["Plastic gathers in the gyre's middle."], status: "open", when: "2026-12-19T00:00:00Z" }],
    checked: ["n1", "n2"],
  } as OutlineItem;
  llm.on(/Revise it: keep what's right/, () => ({
    map: `<map><glance>Wind makes the gyre; the gyre gathers plastic.</glance><narrative purpose="How a gyre forms"><box id="n1" name="Wind">Wind drives the surface</box><box id="n2" name="Gyre">The water piles up in the middle</box><story from="n1" to="n2">Wind drives the surface water / The water piles up</story></narrative></map>`,
  }));
  seed(env.LIBRARIAN_DATA, [
    {
      id: "revr0001",
      name: "Revise, cut off",
      items: [explained("pg", "Ocean gyre", 0, 0, { origin: { kind: "page", url: "https://example.org/gyre", site: "example.org", title: "Ocean gyre" }, pageText: TEXT }), { ...map, revising: "2026-12-27T00:00:00Z" } as OutlineItem],
    },
  ]);
  s = await startServer(env);
});
after(async () => {
  await s?.stop();
  await llm.close();
});

describe("F-REVISE-RESUME: a revision cut off by a restart", () => {
  test("goes on by itself, and ends revised", async () => {
    const cut = async () => ((await s.api("GET", "/api/canvases/revr0001")).body as CanvasState).items.find((i) => i.id === "m1") as OutlineItem;
    const m = await until(async () => ((await cut()).revising === undefined ? await cut() : null), 15000, "revised after the restart");
    assert.deepEqual(m.spelled!.nodes.map((n) => n.name), ["Wind", "Gyre"]);
  });
});
