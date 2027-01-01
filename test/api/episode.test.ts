// F-EPISODE: a podcast episode (a link to an mp3, or a page that plays one) goes on the canvas as the episode alone, kept
// as a video whose picture is its cover art, played from our own copy (the user, 2027-01-01: "Just the audio", "As a
// video"). A page with no sound on it is still read as a page. Real yt-dlp and ffmpeg, on a page served here.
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
import type { CanvasState, ImageItem } from "../../shared/canvas.ts";

// Ten seconds of a tone, and a cover picture.
const dir = mkdtempSync(path.join(tmpdir(), "episode-"));
execFileSync("ffmpeg", ["-loglevel", "error", "-f", "lavfi", "-i", "sine=frequency=440:duration=10", "-c:a", "libmp3lame", "-b:a", "32k", path.join(dir, "ep.mp3")]);
execFileSync("ffmpeg", ["-loglevel", "error", "-f", "lavfi", "-i", "color=c=red:s=640x360", "-frames:v", "1", path.join(dir, "art.jpg")]);
const site = createServer((req, res) => {
  const base = `http://127.0.0.1:${(site.address() as AddressInfo).port}`;
  if (req.url === "/ep.mp3") return res.writeHead(200, { "Content-Type": "audio/mpeg" }).end(readFileSync(path.join(dir, "ep.mp3")));
  if (req.url === "/art.jpg") return res.writeHead(200, { "Content-Type": "image/jpeg" }).end(readFileSync(path.join(dir, "art.jpg")));
  if (req.url === "/episode")
    return res
      .writeHead(200, { "Content-Type": "text/html" })
      .end(`<html><head><title>How voting is like a Klein bottle | A Podcast</title><meta property="og:image" content="${base}/art.jpg"></head><body><h1>How voting is like a Klein bottle</h1><audio controls src="${base}/ep.mp3"></audio><p>Words about the episode.</p></body></html>`);
  res.writeHead(200, { "Content-Type": "text/html" }).end("<html><head><title>Just words</title></head><body><p>No sound here, only words to read.</p></body></html>");
});
await new Promise<void>((r) => site.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${(site.address() as AddressInfo).port}`;

const llm = await fakeLlm();
const env = testEnv(llm.url);
let s: TestServer;
before(async () => {
  seed(env.LIBRARIAN_DATA, [{ id: "epis0001", name: "Listening", items: [] }]);
  s = await startServer(env);
});
after(async () => {
  await s?.stop();
  await llm.close();
  site.close();
});

const hosted = (id: string) =>
  until(async () => {
    const st = (await s.api("GET", "/api/canvases/epis0001")).body as CanvasState;
    const v = (st.items.find((i) => i.id === id) as ImageItem).video;
    return v?.hosted === "ready" || v?.hosted === "failed" ? v.hosted : undefined;
  }, 60_000);

describe("F-EPISODE: a podcast episode", () => {
  for (const [what, url] of [["a page that plays it", "/episode"], ["a link to its mp3", "/ep.mp3"]] as const) {
    test(`from ${what}: the episode alone, as a video, with a copy that plays and its length`, async () => {
      const r = await s.api("POST", "/api/canvases/epis0001/sources", { input: base + url, x: 0, y: what.length * 1000 });
      assert.equal(r.status, 200, JSON.stringify(r.body));
      const { image, card } = r.body as { image?: ImageItem; card?: unknown };
      assert.ok(image?.video && !card, "the episode, not a page card");
      assert.equal(image.video!.audio, true, "known as sound only, so the player speaks of an episode");
      if (url === "/episode") assert.equal(image.video!.title, "How voting is like a Klein bottle", "the page's title, without the site's");
      assert.equal(await hosted(image.id), "ready");
      // Its length: from the link, or, when the server doesn't give the file's size, from the copy.
      const st = (await s.api("GET", "/api/canvases/epis0001")).body as CanvasState;
      assert.equal((st.items.find((i) => i.id === image.id) as ImageItem).video!.duration, 10);
      const copy = path.join(env.LIBRARIAN_DATA, "videos", `${image.video!.videoId}.mp4`);
      const streams = execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type", "-of", "csv=p=0", copy]).toString().trim().split("\n").sort();
      assert.deepEqual(streams, ["audio", "video"], "its sound, under a picture");
    });
  }

  test("a page with no sound on it is read as a page", async () => {
    const r = await s.api("POST", "/api/canvases/epis0001/sources", { input: `${base}/words`, x: 3000, y: 0 });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.ok((r.body as { card?: unknown }).card && !(r.body as { image?: unknown }).image);
  });
});
