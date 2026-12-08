// F-OWN-MODEL: someone can use their own OpenAI- or Anthropic-compatible model and key in place of
// the system default, for the work they ask for. The key never comes back to the browser.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { fakeLlm } from "../helpers/fakeLlm.ts";
import { testEnv, until } from "../helpers/env.ts";
import { explained, seed } from "../helpers/seed.ts";
import { startServer, type TestServer } from "../helpers/server.ts";

const system = await fakeLlm();
const mine = await fakeLlm();
const env = testEnv(system.url, { LIBRARIAN_OWN_MODEL_ANY_HOST: "1" });
let s: TestServer;
const KEY = "sk-mine-secret-9876";

before(async () => {
  seed(env.LIBRARIAN_DATA, [{ id: "ownm0001", name: "Own", items: [explained("a", "Chebyshev's inequality", 0, 0)] }]);
  s = await startServer(env);
});
after(async () => {
  await s?.stop();
  await system.close();
  await mine.close();
});

describe("F-OWN-MODEL: your own model", () => {
  test("none set: the default; set, saved without the key ever coming back", async () => {
    assert.deepEqual((await s.api("GET", "/api/me/model")).body, { allowed: true, own: null });
    const r = await s.api("PUT", "/api/me/model", { protocol: "openai", baseUrl: `${mine.url}/v1/`, model: "my-fast-model", apiKey: KEY });
    assert.equal(r.status, 200);
    const got = await s.api("GET", "/api/me/model");
    assert.deepEqual(got.body.own, { protocol: "openai", baseUrl: `${mine.url}/v1`, model: "my-fast-model", keySet: true, keyEnd: "9876" });
    assert.ok(!JSON.stringify(got.body).includes(KEY));
    // Saving again without a key keeps the one saved.
    await s.api("PUT", "/api/me/model", { protocol: "openai", baseUrl: `${mine.url}/v1`, model: "my-fast-model" });
    assert.equal((await s.api("GET", "/api/me/model")).body.own.keyEnd, "9876");
    assert.equal((await s.api("PUT", "/api/me/model", { baseUrl: `${mine.url}/v1`, model: "" })).status, 400, "a model is named");
  });

  test("what they ask for is written by their model, with their key; the system's isn't asked", async () => {
    const before = system.asked.length;
    await s.api("POST", "/api/canvases/ownm0001/descend", { parentId: "a", selection: "variance", context: "bounded by the variance", x: 900, y: 0 });
    const asked = await until(async () => mine.asked.at(-1), 15000, "their model asked");
    assert.ok(asked);
    assert.equal(system.asked.length, before, "the system model wasn't used");
  });

  test("their endpoint's models are listed, before any model is named", async () => {
    const r = await s.api("POST", "/api/me/model/models", { protocol: "openai", baseUrl: `${mine.url}/v1` });
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.models, ["fake-model"], JSON.stringify(r.body));
  });

  test("trying it asks their model; back to the default forgets it", async () => {
    mine.on(/single word: ok/, "ok");
    const t = await s.api("POST", "/api/me/model/test", { protocol: "openai", baseUrl: `${mine.url}/v1`, model: "my-fast-model" });
    assert.equal(t.body.ok, true, JSON.stringify(t.body));
    await s.api("DELETE", "/api/me/model");
    assert.equal((await s.api("GET", "/api/me/model")).body.own, null);
  });

  test("embeddings and decisions are each overridden on their own, beside the language model", async () => {
    await s.api("PUT", "/api/me/model", { protocol: "openai", baseUrl: `${mine.url}/v1`, model: "my-fast-model" });
    assert.equal((await s.api("GET", "/api/me/model?for=embed")).body.own, null, "setting the language model sets nothing else");
    const e = await s.api("PUT", "/api/me/model?for=embed", { baseUrl: mine.url, model: "my-embedder", apiKey: KEY });
    assert.equal(e.status, 200, JSON.stringify(e.body));
    const d = await s.api("PUT", "/api/me/model?for=decision", { baseUrl: `${mine.url}/v1`, model: "my-decider" });
    assert.equal(d.status, 200, JSON.stringify(d.body));
    assert.equal((await s.api("GET", "/api/me/model?for=embed")).body.own.model, "my-embedder");
    assert.equal((await s.api("GET", "/api/me/model?for=decision")).body.own.model, "my-decider");
    assert.equal((await s.api("GET", "/api/me/model")).body.own.model, "my-fast-model");
    assert.ok(!JSON.stringify((await s.api("GET", "/api/me/model?for=embed")).body).includes(KEY));
    // Trying each asks their server, in its own way.
    const n = mine.embedded.length;
    const t = await s.api("POST", "/api/me/model/test?for=embed", { baseUrl: mine.url, model: "my-embedder" });
    assert.equal(t.body.ok, true, JSON.stringify(t.body));
    assert.equal(mine.embedded.length, n + 1);
    const m = mine.decided.length;
    await s.api("POST", "/api/me/model/test?for=decision", { baseUrl: `${mine.url}/v1`, model: "my-decider" });
    assert.equal(mine.decided.length, m + 1, "their decision server was asked");
    // Each goes back to the default alone.
    await s.api("DELETE", "/api/me/model?for=embed");
    assert.equal((await s.api("GET", "/api/me/model?for=embed")).body.own, null);
    assert.equal((await s.api("GET", "/api/me/model?for=decision")).body.own.model, "my-decider");
    await s.api("DELETE", "/api/me/model?for=decision");
    await s.api("DELETE", "/api/me/model");
  });

  test("the admin's settings still show the system's model, not anyone's own", async () => {
    await s.api("PUT", "/api/me/model", { protocol: "openai", baseUrl: `${mine.url}/v1`, model: "my-fast-model", apiKey: KEY });
    const cfg = await s.api("GET", "/api/config");
    if (cfg.status === 200) assert.equal(cfg.body.llm.model, "fake-model");
    await s.api("DELETE", "/api/me/model");
  });
});
