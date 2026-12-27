// F-REVISE: a map is revised, not drawn again from scratch: the model is given the map as it stands (as markup), what
// checking it found (with evidence and fixes), and its look-ups; what comes back is checked as a new map is, and
// replaces it, to be checked again.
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
  seed(env.LIBRARIAN_DATA, [
    {
      id: "revs0001",
      name: "Revise",
      items: [explained("pg", "Ocean gyre", 0, 0, { origin: { kind: "page", url: "https://example.org/gyre", site: "example.org", title: "Ocean gyre" }, pageText: TEXT }), map],
    },
  ]);
  s = await startServer(env);
});
after(async () => {
  await s?.stop();
  await llm.close();
});

const map = async () => ((await s.api("GET", "/api/canvases/revs0001")).body as CanvasState).items.find((i) => i.id === "m1") as OutlineItem;

describe("F-REVISE: a map revised from what checking found", () => {
  test("given the map as it stands and the findings; a reply that fails the checks goes back to be fixed; the revision replaces it, to be checked again", async () => {
    let round = 0;
    llm.on(/Revise it: keep what's right/, () => {
      round++;
      if (round === 1) return { search: "ocean gyre plastic" };
      // A letter with no quote from the text: sent back.
      if (round === 2) return { map: `<map><glance>g</glance><narrative purpose="How a gyre forms"><box id="n1" name="Wind">Wind drives the surface</box><box id="n2" name="Gyre">The water piles up</box><story from="n1" to="n2"></story></narrative></map>` };
      return {
        map: `<map><glance>Wind makes the gyre; the gyre gathers plastic.</glance><narrative purpose="How a gyre forms"><box id="n1" name="Wind">Wind drives the surface</box><box id="n2" name="Gyre">The water piles up in the middle</box><box id="n3" name="Plastic gathers">Gyres gather plastic in their middle</box><story from="n1" to="n2">Wind drives the surface water / The water piles up</story><story from="n2" to="n3">Gyres gather plastic in their middle</story></narrative></map>`,
      };
    });
    const r = await s.api("POST", "/api/canvases/revs0001/outlines/m1/revise", {});
    assert.equal(r.status, 202);
    const m = await until(async () => ((await map()).revising === undefined && (await map()).spelled!.nodes.length === 3 ? await map() : null), 15000, "the revision");
    assert.deepEqual(m.spelled!.nodes.map((n) => n.name), ["Wind", "Gyre", "Plastic gathers"]);
    assert.equal(m.spelled!.nodes[0].at?.para, 0, "a box kept as it was keeps its place in the writing");
    assert.equal(m.checks, undefined, "the findings were about the map it replaced");
    assert.equal(m.checked, undefined, "to be checked again");
    const asked = llm.askedFor(/Revise it: keep what's right/);
    assert.match(asked[0].user, /<box id="n2" name="Plastic">Plastic is made by the wind<\/box>/, "the map as it stands");
    assert.match(asked[0].user, /On "Plastic" \(n2\): The wind doesn't make plastic/, "what checking found");
    assert.match(asked[0].user, /Proposed: Plastic gathers in the gyre's middle\./);
    assert.match(asked.at(-1)!.user, /letter has no quote from the text/, "a map that fails the checks is sent back");
  });
  test("asked to think at a level, the revision thinks at that level", async () => {
    llm.reset();
    llm.on(/Revise it: keep what's right/, () => ({ map: "<map></map>" }));
    const r = await s.api("POST", "/api/canvases/revs0001/outlines/m1/revise", { thinking: "high" });
    assert.equal(r.status, 202);
    await until(async () => (llm.askedFor(/Revise it: keep what's right/).length ? true : undefined), 15000, "the revision asked");
    assert.equal(llm.askedFor(/Revise it: keep what's right/)[0].effort, "high");
  });
});
