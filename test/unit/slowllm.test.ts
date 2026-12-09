// A request the load balancer sends somewhere slow is cancelled and asked again: past the time limit,
// or streaming under twenty tokens a second; three tries in all. Limits shortened for the test.
import assert from "node:assert/strict";
import { createServer, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { describe, test } from "node:test";

process.env.LIBRARIAN_LLM_SLOW_MS = "1500";
process.env.LIBRARIAN_LLM_TPS_GRACE_MS = "600";
const { chat, chatStream } = await import("../../server/llm.ts");

/** A model server whose nth request (from 1) is answered by `answer(n, res)`. */
async function server(answer: (n: number, res: ServerResponse) => void) {
  let n = 0;
  const s = createServer((req, res) => {
    req.resume();
    req.on("end", () => answer(++n, res));
  });
  await new Promise<void>((r) => s.listen(0, "127.0.0.1", r));
  const ep = { baseUrl: `http://127.0.0.1:${(s.address() as AddressInfo).port}`, model: "m", apiKey: "", timeoutSeconds: 30, protocol: "openai" as const };
  return { ep, count: () => n, close: () => (s.closeAllConnections(), s.close()) };
}
const sse = (res: ServerResponse) => res.writeHead(200, { "content-type": "text/event-stream" });
const piece = (res: ServerResponse, t: string) => res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: t } }] })}\n\n`);

describe("slow model requests are cancelled and asked again", () => {
  test("a stream under twenty tokens a second is dropped; the next, quick one is the answer", async () => {
    const s = await server((n, res) => {
      sse(res);
      if (n === 1) {
        // A token every 300 ms: about three a second.
        let k = 0;
        const t = setInterval(() => (res.writableEnded || res.destroyed ? clearInterval(t) : piece(res, `slow${k++} `)), 300);
        res.on("close", () => clearInterval(t));
        return;
      }
      for (const w of ["Quick", " ", "answer"]) piece(res, w);
      res.end("data: [DONE]\n\n");
    });
    const out = await chatStream(s.ep, [{ role: "user", content: "hi" }], () => {});
    s.close();
    assert.equal(out, "Quick answer");
    assert.equal(s.count(), 2);
  });

  test("a reply that doesn't come in time is dropped and asked again", async () => {
    const s = await server((n, res) => {
      if (n === 1) return; // never answers
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ choices: [{ message: { content: "Second time" } }] }));
    });
    const out = await chat(s.ep, [{ role: "user", content: "hi" }]);
    s.close();
    assert.equal(out, "Second time");
    assert.equal(s.count(), 2);
  });

  test("three slow tries in a row: it says so", async () => {
    const s = await server(() => {});
    await assert.rejects(chat(s.ep, [{ role: "user", content: "hi" }]), /too slow 3 times/);
    s.close();
    assert.equal(s.count(), 3);
  });
  test("a stream cut off partway is asked again", async () => {
    const s = await server((n, res) => {
      sse(res);
      piece(res, "Part");
      if (n === 1) return void setTimeout(() => res.destroy(), 100);
      piece(res, "way");
      res.end("data: [DONE]\n\n");
    });
    const out = await chatStream(s.ep, [{ role: "user", content: "hi" }], () => {});
    s.close();
    assert.equal(out, "Partway");
    assert.equal(s.count(), 2);
  });
});
