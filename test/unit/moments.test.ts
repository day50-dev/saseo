// F-MOMENT-HEARD: when YouTube gives no captions, what was said around a stopped moment is heard
// from our own copy of the video: the stretch before and just after it, cut out as audio and
// passed to the speech recogniser.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { after, describe, test } from "node:test";
import { fakeLlm } from "../helpers/fakeLlm.ts";
import { testEnv, useEnv } from "../helpers/env.ts";

const llm = await fakeLlm();
const env = testEnv(llm.url);
useEnv(env);
const { heardAround, hearWhole, heardCaptions } = await import("../../server/video.ts");
after(() => llm.close());

/** Seconds of 16-bit mono audio in a WAV. */
const seconds = (wav: ArrayBuffer) => (wav.byteLength - 44) / (16000 * 2);

describe("F-MOMENT-HEARD: what was said, from our own copy", () => {
  test("hears the stretch before and just after the moment, and says when it was", async () => {
    // A two-minute "lecture": a picture and a tone.
    const dir = path.join(env.LIBRARIAN_DATA, "videos");
    mkdirSync(dir, { recursive: true });
    execFileSync("ffmpeg", ["-loglevel", "error", "-f", "lavfi", "-i", "color=c=gray:s=160x90:d=120", "-f", "lavfi", "-i", "sine=f=220:d=120", "-shortest", "-c:v", "libx264", "-c:a", "aac", "-y", path.join(dir, "lecture0001.mp4")]);
    let got: ArrayBuffer | null = null;
    const said = await heardAround("lecture0001", 80, async (wav) => {
      got = wav;
      return "so pass at k is one minus the chance that all k attempts fail";
    });
    assert.ok(got, "the recogniser was asked");
    assert.ok(Math.abs(seconds(got!) - 55) < 0.5, `45 s before and 10 after: ${seconds(got!)} s`);
    assert.equal(said, "[0:35–1:30] so pass at k is one minus the chance that all k attempts fail");
    // Near the start there's less before it.
    await heardAround("lecture0001", 10, async (wav) => ((got = wav), "x"));
    assert.ok(Math.abs(seconds(got!) - 20) < 0.5, `from the start: ${seconds(got!)} s`);
  });

  test("nothing without a copy, and nothing when nothing is heard", async () => {
    assert.equal(await heardAround("nocopy00001", 30, async () => "words"), "");
    assert.equal(await heardAround("lecture0001", 30, async () => "  "), "");
  });

  test("a whole video is heard once, thirty seconds at a time, and kept", async () => {
    const asked: number[] = [];
    await hearWhole("lecture0001", async (wav) => {
      asked.push(seconds(wav));
      return `piece ${asked.length}`;
    });
    assert.equal(asked.length, 4, "two minutes, in four pieces");
    assert.ok(asked.every((s) => Math.abs(s - 30) < 0.5), `thirty seconds each: ${asked}`);
    assert.deepEqual(await heardCaptions("lecture0001"), [
      { t: 0, text: "piece 1" },
      { t: 30, text: "piece 2" },
      { t: 60, text: "piece 3" },
      { t: 90, text: "piece 4" },
    ]);
    // Already heard: not again, even when asked again.
    let again = 0;
    await hearWhole("lecture0001", async () => String(++again));
    assert.equal(again, 0);
    assert.deepEqual(await heardCaptions("nocopy00001"), [], "nothing for a video never heard");
  });

  test("when the recogniser doesn't answer, it stops there and carries on later: a failure isn't saved as silence", async () => {
    const dir = path.join(env.LIBRARIAN_DATA, "videos");
    copyFileSync(path.join(dir, "lecture0001.mp4"), path.join(dir, "lecture0002.mp4"));
    let n = 0;
    await hearWhole("lecture0002", async () => {
      if (++n === 2) throw new Error("speech recognition: unreachable");
      return `piece ${n}`;
    });
    assert.deepEqual(await heardCaptions("lecture0002"), [{ t: 0, text: "piece 1" }]);
    const later: number[] = [];
    await hearWhole("lecture0002", async (wav) => (later.push(seconds(wav)), `later ${later.length}`));
    assert.equal(later.length, 3, "the three pieces not heard yet");
    assert.deepEqual((await heardCaptions("lecture0002")).map((c) => c.t), [0, 30, 60, 90]);
  });
});
