// F-THINKING: how hard the model thinks is set on the account: off unless the person sets it, for whatever model does
// their work (Saseo's or their own); cross-checks think at medium at least, high when it's set to high.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { fakeLlm } from "../helpers/fakeLlm.ts";
import { testEnv, until } from "../helpers/env.ts";
import { explained, seed } from "../helpers/seed.ts";
import { startServer, type TestServer } from "../helpers/server.ts";


const llm = await fakeLlm();
const env = testEnv(llm.url, { SANDBOX_LOCAL: "1" });
let s: TestServer;
before(async () => {
  seed(env.LIBRARIAN_DATA, [{ id: "thnk0001", name: "Thinking", items: [explained("a", "Eigenvectors", 0, 0), explained("b", "Rotations", 900, 0)] }]);
  s = await startServer(env);
});
after(async () => {
  await s?.stop();
  await llm.close();
});

const relateAndWait = async () => {
  llm.reset();
  const r = await s.api("POST", "/api/canvases/thnk0001/relate", { a: "a", b: "b", x: 400, y: 900 });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  // Its first asks of the model are enough to see how it was asked.
  await until(async () => (llm.asked.some((x) => !/careful peer reviewer/.test(x.system)) ? true : undefined), 15000, "the model asked");
  await new Promise((r) => setTimeout(r, 300));
  return llm.asked.filter((a) => !/careful peer reviewer/.test(a.system));
};

describe("F-THINKING: how hard it thinks, set on the account", () => {
  test("off unless set: the model is asked not to think", async () => {
    assert.deepEqual((await s.api("GET", "/api/me/thinking")).body, { thinking: "off" });
    const asked = await relateAndWait();
    assert.ok(asked.length > 0);
    assert.ok(asked.every((a) => a.effort === "none"), JSON.stringify(asked.map((a) => a.effort)));
  });
  test("set to high, its work is asked to think hard; a level it doesn't know is refused", async () => {
    assert.equal((await s.api("PUT", "/api/me/thinking", { thinking: "high" })).status, 200);
    assert.equal((await s.api("PUT", "/api/me/thinking", { thinking: "lots" })).status, 400);
    assert.deepEqual((await s.api("GET", "/api/me/thinking")).body, { thinking: "high" });
    const asked = await relateAndWait();
    const made = ((await s.api("GET", "/api/canvases/thnk0001")).body as { items: { kind: string; relates?: unknown; thinking?: string }[] }).items.filter((i) => i.kind === "card" && i.relates);
    assert.equal(made.at(-1)?.thinking, "high", "a card made says how hard it thought");
    // A call that chooses its own (a quick first answer, asked with thinking off) keeps it; the rest think hard.
    const relating = asked.filter((a) => /dragged a connection/.test(a.system));
    assert.ok(relating.length && relating.every((a) => a.effort === "high"), JSON.stringify(asked.map((a) => [a.effort, a.system.slice(0, 60)])));
  });
  test("a rewrite asked to think at a level thinks at that level, whatever the account has; the account's own is unchanged", async () => {
    assert.equal((await s.api("PUT", "/api/me/thinking", { thinking: "off" })).status, 200);
    llm.reset();
    assert.equal((await s.api("POST", "/api/canvases/thnk0001/cards/b/redo", { how: "simpler", said: "simpler", asks: [], thinking: "high" })).status, 200);
    await until(async () => (llm.asked.some((a) => !/careful peer reviewer/.test(a.system) && a.effort === "high") ? true : undefined), 15000, "rewritten thinking hard");
    assert.deepEqual((await s.api("GET", "/api/me/thinking")).body, { thinking: "off" });
    const card = async (id: string) => ((await s.api("GET", "/api/canvases/thnk0001")).body as { items: { id: string; thinking?: string }[] }).items.find((i) => i.id === id);
    assert.equal((await card("b"))?.thinking, "high", "the card says how hard it thought, for its Redo to show");
  });
  test("a cross-check thinks at medium when it's set lower", async () => {
    llm.reset();
    llm.on(/careful peer reviewer/, { findings: [] });
    await s.api("POST", "/api/canvases/thnk0001/cards/a/checks", {});
    await until(async () => (llm.askedFor(/careful peer reviewer/).length ? true : undefined), 15000, "the check");
    assert.ok(llm.askedFor(/careful peer reviewer/).every((a) => a.effort === "medium"));
  });
  test("a cross-check thinks at high when it's set to high: medium is its least", async () => {
    llm.reset();
    llm.on(/careful peer reviewer/, { findings: [] });
    assert.equal((await s.api("PUT", "/api/me/thinking", { thinking: "high" })).status, 200);
    await s.api("POST", "/api/canvases/thnk0001/cards/b/checks", {});
    await until(async () => (llm.askedFor(/careful peer reviewer/).length ? true : undefined), 15000, "the check");
    assert.ok(llm.askedFor(/careful peer reviewer/).every((a) => a.effort === "high"));
    assert.equal((await s.api("PUT", "/api/me/thinking", { thinking: "off" })).status, 200);
  });
});
