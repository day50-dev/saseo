// When the server's speech recognizer isn't answering (stopped, or its machine is down), listening
// says so plainly, so a call can go back to the browser's own recognizer instead of failing.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { fakeLlm } from "../helpers/fakeLlm.ts";
import { testEnv } from "../helpers/env.ts";
import { startServer, type TestServer } from "../helpers/server.ts";

const llm = await fakeLlm();
// Nothing listens on port 9: a recognizer that isn't running.
const env = testEnv(llm.url, { LIBRARIAN_STT_URL: "http://127.0.0.1:9" });
let s: TestServer;
before(async () => {
  s = await startServer(env);
});
after(async () => {
  await s?.stop();
  await llm.close();
});

test("a recognizer that isn't answering is said plainly, marked so the page can listen itself", async () => {
  const r = await fetch(`${s.url}/api/speech/listen`, { method: "POST", body: Buffer.from("wav bytes") });
  assert.equal(r.status, 503);
  assert.deepEqual(await r.json(), { error: "The server's speech recognition isn't answering.", unavailable: true });
});
