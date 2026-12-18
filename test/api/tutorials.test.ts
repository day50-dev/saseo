// F-TUTORIALS: Saseo's own videos go on a canvas like any other video: listed, added, played from
// our copy, and stopped at a moment with what was said. YouTube is never asked about them.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import type { CanvasState, CardItem, ImageItem } from "../../shared/canvas.ts";
import { fakeLlm } from "../helpers/fakeLlm.ts";
import { testEnv, until } from "../helpers/env.ts";
import { explained, seed } from "../helpers/seed.ts";
import { startServer, type TestServer } from "../helpers/server.ts";

const llm = await fakeLlm();
const env = testEnv(llm.url);
const ID = "saseo-tst01";
let s: TestServer;
before(async () => {
  seed(env.LIBRARIAN_DATA, [{ id: "tuto0001", name: "Tutorials", items: [explained("e1", "Cards", 2000, 0)] }]);
  const dir = path.join(env.LIBRARIAN_DATA, "videos");
  mkdirSync(dir, { recursive: true });
  // Four seconds of a plain picture, as the tutorial.
  execFileSync("ffmpeg", ["-loglevel", "error", "-f", "lavfi", "-i", "color=c=steelblue:s=320x180:d=4", "-pix_fmt", "yuv420p", path.join(dir, `${ID}.mp4`)]);
  execFileSync("ffmpeg", ["-loglevel", "error", "-f", "lavfi", "-i", "color=c=steelblue:s=320x180", "-frames:v", "1", path.join(dir, `${ID}.jpg`)]);
  writeFileSync(path.join(dir, `${ID}.json`), JSON.stringify({ videoId: ID, title: "Selecting a term", channel: "Saseo", duration: 4, description: "", thumbnail: "", embeddable: false }));
  writeFileSync(path.join(dir, `${ID}.captions.json`), JSON.stringify([{ t: 0, text: "Select the words you don't follow." }, { t: 2, text: "They get a card of their own." }]));
  s = await startServer(env);
});
after(async () => {
  await s?.stop();
  await llm.close();
});

describe("F-TUTORIALS: Saseo's own videos on the canvas", () => {
  test("listed, put on a canvas ready to play from our copy, and stopped at a moment with what was said", async () => {
    assert.deepEqual((await s.api("GET", "/api/tutorials")).body.tutorials, [{ videoId: ID, title: "Selecting a term", duration: 4 }]);
    const added = (await s.api("POST", "/api/canvases/tuto0001/tutorials", { videoId: ID, x: 10, y: 20 })).body.image as ImageItem;
    assert.deepEqual([added.video?.videoId, added.video?.hosted, added.name, Boolean(added.asset)], [ID, "ready", "Selecting a term", true]);
    const file = await fetch(`${s.url}/api/videos/${ID}.mp4`);
    assert.equal(file.status, 200);
    assert.equal(file.headers.get("content-type"), "video/mp4");
    // Stopped at 2.5 seconds: the frame, cut from our copy, and what was said around it.
    const r = await s.api("POST", `/api/canvases/tuto0001/videos/${added.id}/moments`, { t: 2.5, x: 10, y: 500 });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const view = (await s.api("GET", "/api/canvases/tuto0001")).body as CanvasState;
    const moment = view.items.find((i): i is ImageItem => i.kind === "image" && Boolean(i.moment))!;
    assert.deepEqual([moment.naturalW, moment.naturalH], [320, 180]);
    assert.match(moment.transcript ?? "", /a card of their own/);
    // Words from what was said are explained as the lecture's (AXIOMS 28): why it needs them, how it uses them.
    const said = view.items.find((i): i is CardItem => i.kind === "card" && i.parentId === moment.id)!;
    llm.on(/You are a research librarian/, { shape: "concept", why: ["The tutorial is showing what selecting does.", "So it needs the card that selecting makes."], what: { gist: "A card of its own", details: [] }, parts: [], together: "", here: ["It shows one being made."], name: "", terms: [], standIns: [], good: [] });
    const d = await s.api("POST", "/api/canvases/tuto0001/descend", { parentId: said.id, selection: "a card of their own", context: "", x: 400, y: 500 });
    assert.equal(d.status, 200, JSON.stringify(d.body));
    const written = await until(async () => {
      const c = ((await s.api("GET", "/api/canvases/tuto0001")).body as CanvasState).items.find((i): i is CardItem => i.kind === "card" && i.id === d.body.card.id);
      return c?.stage === "done" ? c : null;
    }, 20000, "the explanation written");
    assert.equal(written.sem?.from, "the lecture");
    const asked = llm.asked.find((a) => /start with why the lecture needs it/.test(a.system));
    assert.ok(asked, "asked for why the lecture needs it, not where the idea came from");
    assert.match(asked!.system, /how the lecture uses it, there and after/);
    // Words from Saseo's own explanation aren't grabbed from anything: the ordinary card.
    const o = await s.api("POST", "/api/canvases/tuto0001/descend", { parentId: "e1", selection: "Cards", context: "", x: 2900, y: 0 });
    const plain = await until(async () => {
      const c = ((await s.api("GET", "/api/canvases/tuto0001")).body as CanvasState).items.find((i): i is CardItem => i.kind === "card" && i.id === o.body.card.id);
      return c?.stage === "done" ? c : null;
    }, 20000, "the ordinary explanation written");
    assert.equal(plain.sem?.from, undefined);
    // Only Saseo's own, and only ones it has.
    assert.equal((await s.api("POST", "/api/canvases/tuto0001/tutorials", { videoId: "saseo-nope1", x: 0, y: 0 })).status, 404);
    assert.equal((await s.api("POST", "/api/canvases/tuto0001/tutorials", { videoId: "dQw4w9WgXcQ", x: 0, y: 0 })).status, 404);
  });
});
