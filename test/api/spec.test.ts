// F-SPEC: the shape language's specification is served from the site, with its drawings, and nothing else in docs is.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { fakeLlm } from "../helpers/fakeLlm.ts";
import { testEnv } from "../helpers/env.ts";
import { startServer, type TestServer } from "../helpers/server.ts";

const llm = await fakeLlm();
const env = testEnv(llm.url);
let s: TestServer;
before(async () => {
  s = await startServer(env);
});
after(async () => {
  await s?.stop();
  await llm.close();
});

describe("F-SPEC: the specification on the site", () => {
  test("the page and the drawings it shows are served; the rest of docs isn't", async () => {
    const page = await fetch(`${s.url}/docs/spec.html`);
    assert.equal(page.status, 200);
    const html = await page.text();
    assert.match(html, /<h1>Saseo Shape Language<\/h1>/);
    for (const src of [...html.matchAll(/<img src="([^"]+)"/g)].map((m) => m[1])) {
      assert.equal((await fetch(`${s.url}/docs/${src}`)).status, 200, src);
    }
    const other = await fetch(`${s.url}/docs/AXIOMS.md`);
    assert.ok(!(await other.text()).includes("AXIOMS"), "other docs aren't served");
  });
});
