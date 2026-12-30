import { test } from "node:test";
import assert from "node:assert/strict";
import { deadLink } from "../../server/linkcheck.ts";

/** A fake web: each method's status for the one URL asked, or a thrown error. */
const web = (head: number | Error, get: number | Error) =>
  (async (_url: string, init?: RequestInit) => {
    const r = init?.method === "HEAD" ? head : get;
    if (r instanceof Error) throw r;
    return new Response(null, { status: r });
  }) as typeof fetch;
const noHost = Object.assign(new TypeError("fetch failed"), { cause: { code: "ENOTFOUND" } });

test("only what surely doesn't work is called dead", async () => {
  assert.equal(await deadLink("https://x.org/a", web(404, 404)), "it returns 404, not found");
  assert.equal(await deadLink("https://x.org/a", web(410, 410)), "it returns 410, gone");
  assert.equal(await deadLink("https://x.org/a", web(200, 200)), null);
  // HEAD answered wrongly: the GET a reader's click makes decides.
  assert.equal(await deadLink("https://x.org/a", web(405, 200)), null);
  assert.equal(await deadLink("https://x.org/a", web(404, 200)), null);
  // Robots turned away, or no answer: can't be told, left as it is.
  assert.equal(await deadLink("https://x.org/a", web(403, 403)), null);
  assert.equal(await deadLink("https://x.org/a", web(new Error("timeout"), new Error("timeout"))), null);
  assert.equal(await deadLink("https://x.org/a", web(noHost, noHost)), "the site doesn't exist");
});

test("a card's pages are checked once, and what's dead is struck through with why", async () => {
  const { checkSources } = await import("../../server/linkcheck.ts");
  let card = {
    kind: "card",
    id: "c1",
    sources: [
      { n: 1, url: "https://x.org/dead", title: "Dead", snippet: "", searcher: "web" },
      { n: 2, url: "https://x.org/fine", title: "Fine", snippet: "", searcher: "web" },
      { n: 3, url: "https://x.org/old", title: "Reported", snippet: "", searcher: "web", broken: "the wrong page" },
    ],
  };
  const asked: string[] = [];
  const fetcher = (async (url: string) => (asked.push(String(url)), new Response(null, { status: String(url).endsWith("dead") ? 404 : 200 }))) as typeof fetch;
  const store = { findItem: async () => card, update: async (_id: string, patch: object) => void (card = { ...card, ...patch }) };
  await checkSources(store as never, "c1", fetcher);
  const [dead, fine, old] = card.sources as { broken?: string; checked?: string }[];
  assert.equal(dead.broken, "it returns 404, not found");
  assert.ok(dead.checked && fine.checked && !fine.broken);
  assert.equal(old.broken, "the wrong page");
  assert.ok(!old.checked && !asked.some((u) => u.endsWith("old")), "what was already reported isn't asked");
  const n = asked.length;
  await checkSources(store as never, "c1", fetcher);
  assert.equal(asked.length, n, "once");
});
