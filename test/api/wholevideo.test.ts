// F-WHOLE-VIDEO: the card button pressed before a video starts makes a card for the whole video, as a PDF's card is
// for the whole paper: all of what's said, a paragraph a minute with its time, drawn as shapes section by section.
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { fakeLlm } from "../helpers/fakeLlm.ts";
import { testEnv, until } from "../helpers/env.ts";
import { seed } from "../helpers/seed.ts";
import { startServer, type TestServer } from "../helpers/server.ts";
import type { CanvasState, CardItem, ImageItem } from "../../shared/canvas.ts";

const llm = await fakeLlm();
const env = testEnv(llm.url);
let s: TestServer;
before(async () => {
  const video: ImageItem = { kind: "image", id: "v1", asset: "", name: "Tides", x: 0, y: 0, w: 640, h: 360, naturalW: 320, naturalH: 180, video: { videoId: "Tides00001a", title: "Why there are two tides a day", channel: "Sea", duration: 150, embeddable: true } } as ImageItem;
  seed(env.LIBRARIAN_DATA, [{ id: "wvid0001", name: "A lecture", items: [video] }]);
  mkdirSync(path.join(env.LIBRARIAN_DATA, "videos"), { recursive: true });
  writeFileSync(
    path.join(env.LIBRARIAN_DATA, "videos", "Tides00001a.captions.json"),
    JSON.stringify([
      { t: 0, text: "The moon pulls on the sea." },
      { t: 30, text: "It pulls the near side most." },
      { t: 65, text: "The far side is left behind, a second bulge." },
      { t: 130, text: "So the Earth turns under two bulges a day." },
    ]),
  );
  s = await startServer(env);
});
after(async () => {
  await s?.stop();
  await llm.close();
});

describe("F-WHOLE-VIDEO: the card button before a video starts", () => {
  test("makes one card for all of what's said, hung from the video, and draws it as a PDF's is drawn", async () => {
    const r = await s.api("POST", "/api/canvases/wvid0001/videos/v1/moments", { t: 0, x: 700, y: 0, whole: true });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const { card, image } = r.body as { card: CardItem; image?: ImageItem };
    assert.equal(image, undefined, "no frame: it's not a moment");
    assert.equal(card.subject, "Why there are two tides a day");
    assert.equal(card.parentId, "v1");
    assert.equal(card.origin?.kind, "page");
    assert.equal(card.pageText, "[0:00] The moon pulls on the sea. It pulls the near side most.\n\n[1:05] The far side is left behind, a second bulge.\n\n[2:10] So the Earth turns under two bulges a day.");
    await until(async () => ((((await s.api("GET", "/api/canvases/wvid0001")).body as CanvasState).items.find((i) => i.id === card.id) as CardItem).shaping ? true : null), 5000, "its shapes being drawn");
    // Done over, it reads what's said again, not the YouTube page, which has no text to read.
    const again = await s.api("POST", `/api/canvases/wvid0001/cards/${card.id}/retry`, {});
    assert.equal(again.status, 200, JSON.stringify(again.body));
    const redone = (await until(async () => {
      const c = ((await s.api("GET", "/api/canvases/wvid0001")).body as CanvasState).items.find((i) => i.id === card.id) as CardItem;
      return c.stage === "done" || c.stage === "failed" ? c : null;
    }, 5000, "it being read again")) as CardItem;
    assert.equal(redone.stage, "done", redone.error ?? "");
    assert.equal(redone.pageText, card.pageText);
  });
});
