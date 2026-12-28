// F-REANSWER: the librarian's question answered again while the card is still being written from the first answer
// (the wrong option, picked): that writing is stopped, and the card is written from the new answer only.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { fakeLlm } from "../helpers/fakeLlm.ts";
import { testEnv, until } from "../helpers/env.ts";
import { explained, seed } from "../helpers/seed.ts";
import { startServer, type TestServer } from "../helpers/server.ts";
import type { CanvasState, CardItem } from "../../shared/canvas.ts";

const llm = await fakeLlm();
const env = testEnv(llm.url);
let s: TestServer;
before(async () => {
  seed(env.LIBRARIAN_DATA, [
    {
      id: "rean0002",
      name: "Answer again",
      items: [
        explained("root", "Category theory", 0, 0),
        explained("ra", "Monads", 900, 0, { parentId: "root", selection: "monads", stage: "asking", sem: undefined, clarify: { question: "What are you after?", options: ["Using them in code", "The category theory"] } }),
      ],
    },
  ]);
  s = await startServer(env);
});
after(async () => {
  await s?.stop();
  await llm.close();
});

const card = async () => ((await s.api("GET", "/api/canvases/rean0002")).body as CanvasState).items.find((i) => i.id === "ra") as CardItem;

test("F-REANSWER: answered again mid-writing, the first answer's writing stops and the new answer's is what the card gets", async () => {
  // Anything asked with the first answer hangs, as a long write would.
  let firstAsked = 0;
  llm.on(/Using them in code/, async () => {
    firstAsked++;
    await new Promise((r) => setTimeout(r, 30_000));
    return { explanation: "too late" };
  });
  const r1 = await s.api("POST", "/api/canvases/rean0002/cards/ra/answer", { answer: "Using them in code" });
  assert.equal(r1.status, 200);
  await until(async () => (firstAsked > 0 ? true : undefined), 10_000, "the first answer being written from");
  const t = Date.now();
  const r2 = await s.api("POST", "/api/canvases/rean0002/cards/ra/answer", { answer: "The category theory", again: true });
  assert.equal(r2.status, 200, JSON.stringify(r2.body));
  assert.ok(Date.now() - t < 9_000, "the first writing stopped, not waited out");
  const c = await card();
  assert.equal(c.clarify?.answer, "The category theory");
  assert.notEqual(c.error, "Stopped.", "the stop isn't left on the card");
  // Whatever comes of the new answer, the first never lands on the card afterwards.
  await new Promise((r) => setTimeout(r, 1500));
  const after = await card();
  assert.equal(after.clarify?.answer, "The category theory");
  assert.notEqual(after.error, "Stopped.");
});
