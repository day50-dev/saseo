// F-LENS: a goal of the reader's own is the lens on everything written for them. Selected words and
// a box on a picture are read for their purpose: what the words mean here, and what to search for.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { fakeLlm } from "../helpers/fakeLlm.ts";
import { testEnv, until } from "../helpers/env.ts";
import { explained, seed } from "../helpers/seed.ts";
import { startServer, type TestServer } from "../helpers/server.ts";

const llm = await fakeLlm();
const env = testEnv(llm.url);
let s: TestServer;
const GOAL = "See how old antisemitic tropes get repurposed for a new scapegoat";
before(async () => {
  seed(env.LIBRARIAN_DATA, [{ id: "lens0001", name: "Lens", items: [explained("a", "Conspiracy theories", 0, 0)] }]);
  s = await startServer(env);
  await s.api("POST", "/api/canvases/lens0001/goals", { text: GOAL });
});
after(async () => {
  await s?.stop();
  await llm.close();
});

describe("F-LENS: the reader's goal orients what's written", () => {
  test("words selected are read for the reader's purpose: their goal goes with them", async () => {
    llm.on(/A reader selected some words/, { concept: "Blood libel", searchQuery: "blood libel trope modern use" });
    const r = await s.api("POST", "/api/canvases/lens0001/descend", { parentId: "a", selection: "blood libel", context: "Old accusations like the blood libel recur.", x: 900, y: 0 });
    assert.equal(r.status, 200);
    const asked = await until(async () => llm.askedFor(/A reader selected some words/).at(-1), 15000, "the words resolved");
    assert.match(asked.user, new RegExp(GOAL));
    assert.match(asked.user, /Let it decide the concept/);
  });

  test("the explanation itself is written through the same lens", async () => {
    const asked = await until(async () => llm.asked.find((a) => a.user.includes(GOAL) && /lens for everything you write/.test(a.user) && !/A reader selected/.test(a.system)), 20000, "an explanation written with the goal");
    assert.ok(asked);
  });
});
