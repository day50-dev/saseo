// F-ZOTERO in the page, on a server not registered as a Zotero app: the Zotero page offers only a
// pasted key, explains where to make one, and shows Zotero's refusal plainly; a good key links it.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, describe, test } from "node:test";
import { chromium, type Browser } from "playwright-core";
import { fakeLlm } from "../helpers/fakeLlm.ts";
import { testEnv } from "../helpers/env.ts";
import { explained, seed } from "../helpers/seed.ts";
import { startServer, type TestServer } from "../helpers/server.ts";

const CHROME = process.env.CHROME ?? "/usr/bin/google-chrome";
const SHOTS = process.env.ZOTERO_SHOTS;
const GOOD = "goodzoterokey001";
const zServer = createServer((req, res) => {
  const k = req.headers["zotero-api-key"];
  const send = (status: number, v: unknown) => (res.writeHead(status, { "content-type": "application/json" }), res.end(JSON.stringify(v)));
  if (req.url === "/keys/current") return k === GOOD ? send(200, { userID: 7, username: "ana", access: { user: { library: true, write: true } } }) : send(403, "Forbidden");
  if (k !== GOOD) return send(403, "Forbidden");
  if (req.url?.startsWith("/users/7/items/top")) return send(200, [{ key: "I1", data: { itemType: "journalArticle", title: "Attention Is All You Need", creators: [], date: "2017", url: "https://arxiv.org/abs/1706.03762" } }]);
  send(404, {});
});
await new Promise<void>((r) => zServer.listen(0, "127.0.0.1", () => r()));
const llm = await fakeLlm();
let s: TestServer;
let browser: Browser;
before(async () => {
  const env = testEnv(llm.url, { ZOTERO_API_URL: `http://127.0.0.1:${(zServer.address() as AddressInfo).port}` });
  seed(env.LIBRARIAN_DATA, [
    { id: "zsrc0001", name: "Sources", items: [explained("z1", "Transformers", 0, 0, { sources: [{ n: 1, url: "https://arxiv.org/abs/1706.03762", title: "Attention Is All You Need", snippet: "", searcher: "keenable" }] })] },
  ]);
  s = await startServer(env);
  browser = await chromium.launch({ executablePath: CHROME });
});
after(async () => {
  await browser?.close();
  await s?.stop();
  await llm.close();
  zServer.close();
});

describe("F-ZOTERO: connecting with a key you made", () => {
  test("without Zotero's sign-in, the page offers a key; a wrong one is said plainly, a right one shows the library", async () => {
    const p = await (await browser.newContext({ viewport: { width: 1200, height: 900 } })).newPage();
    await p.goto(`${s.url}/zotero`);
    await p.getByLabel("Your Zotero key").waitFor();
    assert.equal(await p.getByRole("button", { name: "Connect your Zotero library" }).count(), 0, "no sign-in without a registered app");
    assert.equal(await p.getByRole("link", { name: "make one at zotero.org" }).getAttribute("href"), "https://www.zotero.org/settings/keys/new");
    await p.getByLabel("Your Zotero key").fill("wrongzoterokey01");
    await p.getByRole("button", { name: "Connect" }).click();
    await p.getByText("Zotero doesn't know that key").waitFor();
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/zotero-key.png` });
    await p.getByLabel("Your Zotero key").fill(GOOD);
    await p.getByRole("button", { name: "Connect" }).click();
    await p.getByText("Connected as").waitFor();
    await p.getByText("Attention Is All You Need").waitFor();
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/zotero-linked.png` });
    // Beside a source on a canvas, just Ⓩ, named for what it does; this one is in the library already.
    await p.goto(`${s.url}/c/zsrc0001`);
    const z = p.getByRole("button", { name: "Add to Zotero" });
    await z.waitFor();
    assert.equal((await z.textContent())?.trim(), "Ⓩ");
    await z.click();
    const done = p.getByRole("button", { name: "Already in Zotero" });
    await done.waitFor();
    assert.equal((await done.textContent())?.trim(), "Ⓩ✓");
    await p.context().close();
  });
});
