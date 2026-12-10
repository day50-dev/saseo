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
