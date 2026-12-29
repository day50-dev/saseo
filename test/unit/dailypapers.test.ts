// F-DAILY-PAPERS-KEPT: Hugging Face's list is kept on disk; when they refuse (429) or fail, the last copy is shown,
// across a restart, and they're left alone for a while rather than asked on every visit.
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

// Imported afresh each time, as after a restart: nothing in memory.
const fresh = (tag: string) => `../../server/dailypapers.ts?${tag}`;
type Daily = typeof import("../../server/dailypapers.ts");

process.env.LIBRARIAN_DATA = mkdtempSync(path.join(tmpdir(), "daily-"));

test("a 429 shows the copy kept on disk, even after a restart, and doesn't ask again at once", async () => {
  let status = 200;
  let asked = 0;
  const hf = createServer((_req, res) => {
    asked++;
    if (status !== 200) return res.writeHead(status, { "retry-after": "60" }).end("slow down");
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify([{ title: "A paper", paper: { id: "2601.00001", title: "A paper", upvotes: 3, authors: [] } }]));
  });
  await new Promise<void>((r) => hf.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${(hf.address() as AddressInfo).port}`;
  try {
    const first = (await import(fresh("first"))) as Daily;
    assert.equal((await first.dailyPapers("2026-01-02", base))[0].id, "2601.00001");
    assert.ok(readdirSync(path.join(process.env.LIBRARIAN_DATA!, "dailypapers")).includes("2026-01-02.json"), "kept on disk");

    // A restart (a fresh module, nothing in memory), the copy two hours old, and Hugging Face refusing.
    status = 429;
    const after = (await import(fresh("restart"))) as Daily;
    assert.notEqual(after.dailyPapers, first.dailyPapers, "a fresh module, as after a restart");
    const realNow = Date.now;
    Date.now = () => realNow() + 3 * 60 * 60 * 1000;
    try {
      assert.equal((await after.dailyPapers("2026-01-02", base))[0].id, "2601.00001", "the kept copy, not an error");
      const before = asked;
      await after.dailyPapers("2026-01-02", base);
      assert.equal(asked, before, "left alone after a refusal");
    } finally {
      Date.now = realNow;
    }
    // Nothing kept and refused: that's an error to show.
    await assert.rejects(after.dailyPapers("2026-01-03", base), /429/);
  } finally {
    hf.close();
  }
});

test("after a restart, an old copy is shown at once, never waiting on Hugging Face; the new list is fetched behind it", async () => {
  let title = "Yesterday's paper";
  let slow = 0;
  const hf = createServer((_req, res) => {
    setTimeout(() => {
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify([{ title, paper: { id: "2601.00002", title, upvotes: 1, authors: [] } }]));
    }, slow);
  });
  await new Promise<void>((r) => hf.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${(hf.address() as AddressInfo).port}`;
  try {
    const first = (await import(fresh("swr-first"))) as Daily;
    assert.equal((await first.dailyPapers("2026-02-01", base))[0].title, "Yesterday's paper");
    // A restart, the copy three hours old, and Hugging Face taking two seconds.
    title = "Today's paper";
    slow = 2000;
    const after = (await import(fresh("swr-restart"))) as Daily;
    const realNow = Date.now;
    Date.now = () => realNow() + 3 * 60 * 60 * 1000;
    try {
      const t0 = performance.now();
      const shown = await after.dailyPapers("2026-02-01", base);
      assert.ok(performance.now() - t0 < 500, `answered at once, not after Hugging Face: ${Math.round(performance.now() - t0)} ms`);
      assert.equal(shown[0].title, "Yesterday's paper", "the kept copy");
      await new Promise((r) => setTimeout(r, 2500));
      assert.equal((await after.dailyPapers("2026-02-01", base))[0].title, "Today's paper", "fetched behind it, there for the next visit");
    } finally {
      Date.now = realNow;
    }
  } finally {
    hf.close();
  }
});

// F-DAILY-PAPERS-LATEST: undated, their feed mixes two weeks; Saseo shows the latest day that has papers, as their page does.
test("the latest list is one day's: today's, or the last day before it that has papers", async () => {
  const asked: string[] = [];
  const today = new Date().toISOString().slice(0, 10);
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const hf = createServer((req, res) => {
    const date = new URL(req.url!, "http://x").searchParams.get("date");
    asked.push(date ?? "none");
    const one = (id: string, title: string) => [{ title, paper: { id, title, upvotes: 1, authors: [] } }];
    // Today not reached yet in their time; yesterday has its papers; undated, a mix.
    if (date === today) return res.writeHead(400, { "content-type": "application/json" }).end(JSON.stringify({ error: "date must be less than or equal to yesterday" }));
    const body = date === yesterday ? one("2601.00010", "Yesterday's paper") : date ? [] : one("2601.00099", "From two weeks ago");
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(body));
  });
  await new Promise<void>((r) => hf.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${(hf.address() as AddressInfo).port}`;
  try {
    const d = (await import(fresh("latest-day"))) as Daily;
    const papers = await d.dailyPapers(undefined, base);
    assert.deepEqual(papers.map((p) => p.title), ["Yesterday's paper"]);
    assert.ok(!asked.includes("none"), `always asked for a day: ${asked}`);
  } finally {
    hf.close();
  }
});
