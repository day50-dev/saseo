// F-ERRAND: something to go and do in several steps, typed in the start box ("find episodes on attention, listen, and tell
// me which is worth it"), is planned as calls and run like a script on its card: each step ticked off with what it found,
// a step's inputs decided from what came before, and what it came to written on the card (the user, 2027-01-01: "give
// good primitives and then trust the model").
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { fakeLlm } from "../helpers/fakeLlm.ts";
import { testEnv, until } from "../helpers/env.ts";
import { seed } from "../helpers/seed.ts";
import { startServer, type TestServer } from "../helpers/server.ts";
import type { CanvasState, CardItem, ImageItem } from "../../shared/canvas.ts";

const dir = mkdtempSync(path.join(tmpdir(), "errand-"));
execFileSync("ffmpeg", ["-loglevel", "error", "-f", "lavfi", "-i", "sine=frequency=440:duration=6", "-c:a", "libmp3lame", "-b:a", "32k", path.join(dir, "ep.mp3")]);
// A stand-in podcast directory, and the episode it finds.
const site = createServer((req, res) => {
  const base = `http://127.0.0.1:${(site.address() as AddressInfo).port}`;
  if (req.url?.startsWith("/search")) {
    const term = new URL(req.url, base).searchParams.get("term");
    return res.writeHead(200, { "Content-Type": "application/json" }).end(
      JSON.stringify({ results: [{ trackName: `Attention, explained (${term})`, collectionName: "A Podcast", releaseDate: "2026-10-12T00:00:00Z", trackTimeMillis: 6000, episodeUrl: `${base}/ep.mp3`, description: "What attention is in a neural network." }] }),
    );
  }
  if (req.url === "/dead.mp3") return res.writeHead(500).end();
  if (req.url === "/ep.mp3") return res.writeHead(200, { "Content-Type": "audio/mpeg" }).end(readFileSync(path.join(dir, "ep.mp3")));
  res.writeHead(404).end();
});
await new Promise<void>((r) => site.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${(site.address() as AddressInfo).port}`;

const ASK = "find an episode on attention, put it on my canvas and tell me if it's worth it";
const llm = await fakeLlm();
const env = testEnv(llm.url, { LIBRARIAN_PODCASTS_API: `${base}/search` });
let s: TestServer;
before(async () => {
  seed(env.LIBRARIAN_DATA, [{ id: "errd0001", name: "Errands", items: [] }]);
  s = await startServer(env);
});
after(async () => {
  await s?.stop();
  await llm.close();
  site.close();
});

describe("F-ERRAND: an errand typed in the start box", () => {
  test("is planned as calls and run like a script on its card, each step ticked off, the last one's words kept", async () => {
    llm.on(/Decide what they want/, { kind: "errand", request: ASK });
    // It names two things, so the start box's structure check may see several cards: an errand is one, all the same.
    llm.on(/Decide which of these structures fits it/, { shape: "several" });
    llm.on(/split|parts of its structure|"parts"/i, { parts: ["the first episode", "the second episode"], make: "" });
    llm.on(/You run errands/, {
      steps: [
        { do: "episodes", with: { query: "attention" }, why: "find episodes on attention" },
        { do: "add", decide: true, why: "put the best one on the canvas" },
        { do: "think", with: { about: "is it worth their time?" }, why: "say whether it's worth it" },
        { do: "email", with: { about: "tell them" }, why: "tell them" },
      ],
    });
    // The add's inputs come from what the search found.
    llm.on(/The next step's inputs depend on what was found/, (a) => {
      const url = /Sound: (\S+)/.exec(a.user)?.[1];
      return { with: [{ url }] };
    });
    llm.on(/Work over everything found so far/, "Worth it: six seconds of a clear tone.");
    llm.on(/write them the email of what it came to/, "Worth it: the episode on your canvas is six seconds of a clear tone.\n\nSaseo");

    const r = await s.api("POST", "/api/canvases/errd0001/sources", { input: ASK, x: 0, y: 0 });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const id = (r.body as { answer: CardItem }).answer.id;
    const card = await until(async () => {
      const st = (await s.api("GET", "/api/canvases/errd0001")).body as CanvasState;
      const c = st.items.find((i) => i.id === id) as CardItem;
      return c.errand?.state === "done" || c.errand?.state === "failed" ? c : undefined;
    }, 60_000);
    const e = card.errand!;
    assert.equal(e.state, "done", e.error ?? "");
    const all = ((await s.api("GET", "/api/canvases/errd0001")).body as CanvasState).items;
    assert.equal(all.filter((i) => i.kind === "card" && !(i as CardItem).hidden && (i as CardItem).selection === "the second episode").length, 0, "not split into a card per thing named");
    assert.deepEqual(e.steps.map((x) => [x.do, x.state]), [["episodes", "done"], ["add", "done"], ["think", "done"], ["email", "done"]]);
    assert.match(e.steps[0].found ?? "", /1 episodes for “attention”/);
    assert.match(e.steps[1].found ?? "", /Added/);
    assert.match(e.steps[2].found ?? "", /^Worth it/);
    assert.equal(e.result, "Worth it: the episode on your canvas is six seconds of a clear tone.\n\nSaseo", "what it came to, on the card");
    assert.match(e.noEmail ?? "", /sign in/, "a visitor's canvas has no address: it says so, and the result stays on the card");
    // What the add step decided was put on the canvas, as Add would: the episode.
    const st = (await s.api("GET", "/api/canvases/errd0001")).body as CanvasState;
    assert.ok(st.items.some((i) => i.kind === "image" && (i as ImageItem).video?.audio), "the episode it found is on the canvas");
    // The model planning saw only the calls and the ask: nothing about episodes in particular.
    const planned = llm.asked.find((a) => /You run errands/.test(a.system))!;
    assert.match(planned.user, /find an episode on attention/);
  });

  test("a step that doesn't work (a dead link) is said on the card, and the rest is planned again another way", async () => {
    llm.reset();
    llm.on(/Decide what they want/, { kind: "errand", request: "put an episode on attention on my canvas" });
    llm.on(/You run errands/, { steps: [{ do: "add", with: { url: `${base}/dead.mp3` }, why: "put the episode on the canvas" }] });
    llm.on(/didn't work, or didn't for some/, { steps: [{ do: "add", with: { url: `${base}/ep.mp3` }, why: "another copy of it instead" }] });
    llm.on(/Work over everything found so far/, "One episode is on your canvas; the first link was dead.");
    const r = await s.api("POST", "/api/canvases/errd0001/sources", { input: "put an episode on attention on my canvas", x: 0, y: 3000 });
    const id = (r.body as { answer: CardItem }).answer.id;
    const card = await until(async () => {
      const st = (await s.api("GET", "/api/canvases/errd0001")).body as CanvasState;
      const c = st.items.find((i) => i.id === id) as CardItem;
      return c.errand?.state === "done" || c.errand?.state === "failed" ? c : undefined;
    }, 60_000);
    const e = card.errand!;
    assert.deepEqual(e.steps.map((x) => [x.why, x.state]), [["put the episode on the canvas", "failed"], ["another copy of it instead", "done"], ["say what it came to", "done"]]);
    assert.ok(e.result, "a plan planned again without an end still ends by saying what it came to");
    assert.ok(e.steps[0].found, "why it didn't work, on the card");
    const replanned = llm.asked.find((a) => /didn't work, or didn't for some/.test(a.system))!;
    assert.match(replanned.user, /Failed/, "the model is shown what failed");
  });
});
