// F-HEAR-MAP: a video with no captions is listened to; its transcript says how far that's got, and a map
// asked for meanwhile waits for the whole of it rather than giving up or mapping half (the user, 2026-12-30:
// "wait for it", "show some status"). Through the real server, a fake model and a fake recognizer.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { fakeLlm } from "../helpers/fakeLlm.ts";
import { testEnv, until } from "../helpers/env.ts";
import { seed } from "../helpers/seed.ts";
import { startServer, type TestServer } from "../helpers/server.ts";
import type { CanvasState, OutlineItem } from "../../shared/canvas.ts";

const llm = await fakeLlm();
const env = testEnv(llm.url, { LIBRARIAN_STT_URL: llm.url });
let s: TestServer;
const C = "/api/canvases/hear0001";
const videos = path.join(env.LIBRARIAN_DATA, "videos");
const heardFile = path.join(videos, "saseo-hear1.heard.json");

before(async () => {
  seed(env.LIBRARIAN_DATA, [
    {
      id: "hear0001",
      name: "Hearing",
      items: [{ kind: "image", id: "hv1", asset: "", name: "A talk", x: 0, y: 0, w: 640, h: 360, naturalW: 320, naturalH: 180, video: { videoId: "saseo-hear1", title: "A talk", channel: "Me", duration: 90, embeddable: false, hosted: "ready" } }],
    },
  ]);
  mkdirSync(videos, { recursive: true });
  execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-f", "lavfi", "-i", "testsrc=size=160x90:rate=5", "-f", "lavfi", "-i", "sine=frequency=440", "-t", "90", "-pix_fmt", "yuv420p", "-c:v", "libx264", "-c:a", "aac", path.join(videos, "saseo-hear1.mp4")]);
  // Heard partway: the first half minute.
  writeFileSync(heardFile, JSON.stringify({ upTo: 30, done: false, caps: [{ t: 0, text: "First we look at the beam." }] }));
  s = await startServer(env);
});
after(async () => {
  await s?.stop();
  await llm.close();
});

describe("F-HEAR-MAP: a video being listened to", () => {
  test("its transcript says it's still being heard, and how far", async () => {
    const r = await s.api("GET", `${C}/videos/hv1/transcript`);
    assert.equal(r.status, 200);
    assert.equal(r.body.hearing, true);
    assert.equal(r.body.upTo, 30);
  });

  test("a map waits for the whole of it, then is made from it", async () => {
    const r = await s.api("POST", `${C}/outlines`, { sourceId: "hv1" });
    assert.equal(r.status, 200);
    const id = (r.body.outline as OutlineItem).id;
    const map = async () => (((await s.api("GET", C)).body as CanvasState).items.find((i) => i.id === id) as OutlineItem);
    await until(async () => JSON.parse(readFileSync(heardFile, "utf8")).done || null, 60_000, "the rest heard");
    const got = await until(async () => ((await map()).outlineState !== "mapping" || (await map()).mapProgress?.parts ? await map() : null), 30_000, "past listening");
    assert.doesNotMatch(got.outlineError ?? "", /transcript|listening/i);
    assert.equal(llm.heard.length >= 2, true, "the rest was heard");
    assert.equal((await s.api("GET", `${C}/videos/hv1/transcript`)).body.hearing, undefined);
  });
});
