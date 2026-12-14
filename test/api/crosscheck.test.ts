// F-CROSSCHECK (AXIOMS 27): a background confirmation pass over a card's pieces, through the real server and a fake
// model. A finding is kept only with a suggested fix; the card's own words are never changed.
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { fakeLlm } from "../helpers/fakeLlm.ts";
import { testEnv, until } from "../helpers/env.ts";
import { explained, seed } from "../helpers/seed.ts";
import { startServer, type TestServer } from "../helpers/server.ts";
import type { CardItem, CanvasState, CrossCheck } from "../../shared/canvas.ts";

const llm = await fakeLlm();
const env = testEnv(llm.url, { SANDBOX_LOCAL: "1" });
let s: TestServer;
before(async () => {
  seed(env.LIBRARIAN_DATA, [{ id: "xchk0001", name: "Checked", items: [explained("eig", "Eigenvectors", 0, 0)] }]);
  s = await startServer(env);
});
after(async () => {
  await s?.stop();
  await llm.close();
});
beforeEach(() => llm.reset());

const card = async () => ((await s.api("GET", "/api/canvases/xchk0001")).body as CanvasState).items.find((i) => i.id === "eig") as CardItem;

describe("F-CROSSCHECK: a card's pieces are cross-checked, and only findings with a fix are kept", () => {
  test("the model can look things up first; a doubt with no fix, or about a piece not asked about, is dropped; every piece asked about counts as checked", async () => {
    let round = 0;
    llm.on(/careful peer reviewer/, () =>
      round++ === 0
        ? { search: "eigenvectors history" }
        : {
            findings: [
              { at: "why-0", problem: "It wasn't a need people had.", evidence: "A history says otherwise [1].", fix: ["Eigenvectors came out of the study of rotating bodies."] },
              { at: "what-0", problem: "Seems vague.", evidence: "", fix: [] },
              { at: "nowhere", problem: "Not a piece.", evidence: "", fix: ["Something."] },
            ],
          },
    );
    await s.api("POST", "/api/canvases/xchk0001/cards/eig/checks", {});
    const c = await until(async () => ((await card()).checked?.length ? await card() : null), 15000, "the pass to finish");
    assert.deepEqual(c.checks!.map((k: CrossCheck) => [k.at, k.fix]), [["why-0", ["Eigenvectors came out of the study of rotating bodies."]]]);
    assert.ok(c.checked!.includes("why-0") && c.checked!.includes("what-0"), "every piece in the pass counted as checked");
    assert.match(llm.askedFor(/careful peer reviewer/)[0].user, /why-0: People needed Eigenvectors/);
    assert.equal(llm.askedFor(/careful peer reviewer/).length, 2, "it looked something up, then answered");
  });

  test("taking the fix adds it beside the piece, which keeps its words; setting one aside leaves no trace on the card", async () => {
    const before = await card();
    const k = before.checks![0];
    await s.api("POST", `/api/canvases/xchk0001/cards/eig/checks/${k.id}`, { action: "add" });
    const after = await card();
    assert.equal(after.checks![0].status, "added");
    const e = after.ext!.find((x) => x.at === "why-0")!;
    assert.deepEqual([e.shape, e.items, e.label, e.status], ["aside", k.fix, "Cross-check", "done"]);
    assert.deepEqual(after.sem!.why, before.sem!.why, "the card's own words unchanged");
    const again = await s.api("POST", `/api/canvases/xchk0001/cards/eig/checks/${k.id}`, { action: "add" });
    assert.equal(again.status, 200);
    assert.equal((await card()).ext!.filter((x) => x.label === "Cross-check").length, 1, "taken once only");
  });
});
