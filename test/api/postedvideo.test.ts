// F-POSTED-VIDEO: a link to a post that is a video (a LinkedIn post's) goes on the canvas as the video, played from
// the librarian's own copy, with what's said in it read from its captions, as a YouTube video's are.
import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { fakeLlm } from "../helpers/fakeLlm.ts";
import { testEnv, until } from "../helpers/env.ts";
import { seed } from "../helpers/seed.ts";
import { startServer, type TestServer } from "../helpers/server.ts";
import type { CanvasState, ImageItem } from "../../shared/canvas.ts";

const POST = "https://www.linkedin.com/feed/update/urn:li:activity:7542946199440412672/";

// yt-dlp, standing in: a post with a video, its English captions as WebVTT, and the video itself.
const bin = mkdtempSync(path.join(tmpdir(), "fake-ytdlp-"));
writeFileSync(
  path.join(bin, "yt-dlp"),
  `#!/bin/bash
out=""; prev=""
for a in "$@"; do [ "$prev" = "-o" ] && out="$a"; prev="$a"; done
case " $* " in
  *" --dump-json "*) echo '{"id":"7542946199440412672","title":"Saseo: a better way to unblock yourself. | chris mckenzie","extractor_key":"LinkedIn","thumbnail":"http://127.0.0.1:9/none.jpg","duration":42,"formats":[{"url":"x"}]}' ;;
  *" --write-subs "*) printf 'WEBVTT\\n\\n00:00:00.360 --> 00:00:03.954\\nHave you ever been studying something\\n\\n00:01:05.000 --> 00:01:08.500\\nand run across a part you cannot do?\\n' > "\${out/\\%(ext)s/en.vtt}" ;;
  *) printf 'mp4' > "\${out/\\%(ext)s/mp4}" ;;
esac
`,
);
chmodSync(path.join(bin, "yt-dlp"), 0o755);

const llm = await fakeLlm();
const env = testEnv(llm.url, { PATH: `${bin}:${process.env.PATH}` });
let s: TestServer;
before(async () => {
  seed(env.LIBRARIAN_DATA, [{ id: "post0001", name: "Shared", items: [] }]);
  s = await startServer(env);
});
after(async () => {
  await s?.stop();
  await llm.close();
});

describe("F-POSTED-VIDEO: a LinkedIn post with a video", () => {
  test("goes on the canvas as the video, played from our copy, with its captions", async () => {
    const r = await s.api("POST", "/api/canvases/post0001/sources", { input: POST, x: 0, y: 0 });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const { image } = r.body as { image: ImageItem };
    assert.ok(image?.video, "a video, not a page card");
    assert.match(image.video!.videoId, /^web-[A-Za-z0-9_-]{7}$/);
    assert.equal(image.video!.title, "Saseo: a better way to unblock yourself.", "the post's title, without its author tacked on");
    assert.equal(image.video!.embeddable, false);
    await until(async () => {
      const st = (await s.api("GET", "/api/canvases/post0001")).body as CanvasState;
      return (st.items.find((i) => i.id === image.id) as ImageItem).video?.hosted === "ready";
    });
    const w = await s.api("POST", `/api/canvases/post0001/videos/${image.id}/moments`, { t: 0, x: 700, y: 0, whole: true });
    assert.equal(w.status, 200, JSON.stringify(w.body));
    const card = (w.body as { card: { pageText: string; origin: { url: string; site: string } } }).card;
    assert.match(card.pageText, /^\[0:00\] Have you ever been studying something/);
    assert.match(card.pageText, /\[1:05\] and run across a part you cannot do\?/);
    assert.equal(card.origin.url, POST, "its map links back to the post");
    assert.equal(card.origin.site, "LinkedIn");
  });
});
