// The same card asked for twice (the user, 2027-01-01): whether it's the same is the model's call, never a match of the
// words; when it is, no second card is made and the ask's line goes to the one there. And once the canvas is quiet,
// a check joins cards to the ones they're the same as or bear on, by the cross-link.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { fakeLlm } from "../helpers/fakeLlm.ts";
import { testEnv, until } from "../helpers/env.ts";
import { explained, seed } from "../helpers/seed.ts";
import { startServer, type TestServer } from "../helpers/server.ts";
import type { CanvasState, CardItem } from "../../shared/canvas.ts";

const llm = await fakeLlm();
const env = testEnv(llm.url, { LIBRARIAN_QUIET_MS: "500", LIBRARIAN_QUIET_TICK_MS: "300" });
let s: TestServer;

before(async () => {
  seed(env.LIBRARIAN_DATA, [
    {
      id: "same0001",
      name: "Asked twice",
      items: [
        explained("bench", "Benchmark", 0, 0),
        explained("pk", "Pass@k metric", 600, 0, { parentId: "bench", selection: "pass@k" }),
        explained("eval", "Evaluation scoring protocol", 0, 900),
      ],
    },
    {
      id: "join0001",
      name: "To join",
      items: [explained("j1", "Pass@k estimator", 0, 0), explained("j2", "Pass@k metric", 0, 900), explained("j3", "Bread baking", 0, 1800)],
    },
  ]);
  s = await startServer(env);
});
after(async () => {
  await s?.stop();
  await llm.close();
});

const cards = async (cid: string) => ((await s.api("GET", `/api/canvases/${cid}`)).body as CanvasState).items.filter((i): i is CardItem => i.kind === "card");

describe("F-JOIN: once the canvas is quiet, cards are joined to the ones they're the same as or bear on", () => {
  test("the model's joins are drawn as cross-links; every card is looked at once", async () => {
    llm.reset();
    llm.on(/For each new card, is there another card on\s+the canvas it is the same as/, { joins: [["j1", "j2"], ["j3", "nobody"]] });
    // A request makes the canvas one to watch; then it goes quiet.
    await s.api("POST", "/api/canvases/join0001/seen", { seq: 0 });
    const all = await until(async () => {
      const cs = await cards("join0001");
      return cs.every((c) => c.joinLooked) ? cs : undefined;
    }, 15000, "all looked at");
    assert.deepEqual(all.find((c) => c.id === "j1")!.joined, ["j2"]);
    assert.equal(all.find((c) => c.id === "j3")!.joined, undefined, "a join to nothing there is dropped");
    const asked = llm.askedFor(/For each new card/)[0];
    assert.match(asked.user, /\[j1\] NEW Pass@k estimator/);
  });
});

describe("F-SAME-CARD: asked for again, the card already there is used", () => {
  test("the model finds it the same: no second card, the ask's line and its words go to the one there", async () => {
    llm.reset();
    llm.on(/./, "{}");
    llm.on(/Is it the same thing one of the cards already on\s+the canvas explains/, { same: "pk" });
    const r = await s.api("POST", "/api/canvases/same0001/descend", { parentId: "eval", selection: "Pass@k", context: "scored by Pass@k", piece: "what-0", x: 600, y: 900 });
    const id = (r.body as { card: CardItem }).card.id;
    const made = await until(async () => (await cards("same0001")).find((c) => c.id === id && c.sameAs), 15000, "found the same");
    assert.equal(made.sameAs, "pk");
    assert.equal(made.hidden, true, "the card made for the ask is put away");
    const pk = (await cards("same0001")).find((c) => c.id === "pk")!;
    assert.deepEqual(pk.alsoFrom, [{ parentId: "eval", mark: { piece: "what-0", text: "Pass@k" }, context: "scored by Pass@k" }]);
    // The model was shown the cards, not the one asked from, and decided; nothing matched the words in code.
    const asked = llm.askedFor(/Is it the same thing/)[0];
    assert.match(asked.user, /\[pk\] Pass@k metric/);
    assert.doesNotMatch(asked.user, /\[eval\]/);
  });

  test("the model finds none the same: a card of its own, as ever", async () => {
    llm.reset();
    llm.on(/./, "{}");
    llm.on(/Is it the same thing one of the cards already on\s+the canvas explains/, { same: "" });
    const r = await s.api("POST", "/api/canvases/same0001/descend", { parentId: "eval", selection: "pass@1", x: 600, y: 1800 });
    const id = (r.body as { card: CardItem }).card.id;
    await until(async () => {
      const c = (await cards("same0001")).find((x) => x.id === id);
      return c && c.stage !== "reading" ? c : undefined;
    }, 15000, "went on to be written");
    const c = (await cards("same0001")).find((x) => x.id === id)!;
    assert.equal(c.sameAs, undefined);
    assert.notEqual(c.hidden, true);
  });
});
