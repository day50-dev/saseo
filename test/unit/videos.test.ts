// F-VIDEOS: found videos are each judged on what they really are (channel, description, captions),
// not on their titles; a complaint on a videos card redoes it with what was wanted.
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { after, beforeEach, describe, test } from "node:test";
import { fakeLlm } from "../helpers/fakeLlm.ts";
import { testEnv, useEnv } from "../helpers/env.ts";
import type { CardItem, Video } from "../../shared/canvas.ts";

const llm = await fakeLlm();
const env = testEnv(llm.url);
useEnv(env);
const { judgeVideos, refineRequest } = await import("../../server/explain.ts");
after(() => llm.close());
beforeEach(() => llm.reset());

// What yt-dlp would have fetched, already cached, so nothing leaves this machine.
const dir = path.join(env.LIBRARIAN_DATA, "videos");
mkdirSync(dir, { recursive: true });
const cached = (id: string, title: string, said: string): Video => {
  writeFileSync(path.join(dir, `${id}.json`), JSON.stringify({ videoId: id, title, channel: "IRIS", duration: 600, description: `About ${title}.`, thumbnail: "", embeddable: true }));
  writeFileSync(path.join(dir, `${id}.captions.json`), JSON.stringify([{ t: 0, text: said }]));
  return { url: `https://www.youtube.com/watch?v=${id}`, videoId: id, title: "x", snippet: "" };
};
const modern = cached("aaaaaaaaaaa", "Earthquake Magnitudes", "The moment magnitude is computed from the seismogram.");
const old = cached("bbbbbbbbbbb", "Seismology before seismographs", "Felt reports from 1755 give a macroseismic intensity map.");

describe("F-VIDEOS: videos judged on what they are", () => {
  test("each video is judged on its own, with its captions, and those that don't fit are left out", async () => {
    llm.on(/asked for videos/, (a) => (a.user.includes("macroseismic") ? { fits: true, score: 8 } : { fits: false, score: 2 }));
    const kept = await judgeVideos([modern, old], "how magnitudes of historical earthquakes are estimated", "Historical earthquakes");
    assert.deepEqual(kept.map((v) => v.videoId), ["bbbbbbbbbbb"]);
    assert.equal(kept[0].title, "Seismology before seismographs", "the real title, from the video");
    assert.equal(kept[0].channel, "IRIS");
    assert.equal(llm.asked.length, 2, "one look per video");
    assert.match(llm.asked[0].user, /Description: About/);
  });

  test("none fitting says so, rather than showing them anyway", async () => {
    llm.on(/asked for videos/, { fits: false, score: 1 });
    await assert.rejects(judgeVideos([modern, old], "historical", "x"), /None of the videos found/);
  });

  test("a judge that can't be reached fails the card, rather than showing everything unchecked", async () => {
    await assert.rejects(judgeVideos([modern, old], "historical", "x"), /Couldn't check/);
  });

  test("a complaint on the card counts as asking for something else", async () => {
    llm.on(/A complaint/, { change: true, request: "videos on how historical earthquake magnitudes are estimated from felt reports" });
    const card = { objectKind: "videos", request: "academic videos on historical earthquake magnitude estimation" } as CardItem;
    const r = await refineRequest(card, "These videos aren't talking about how they are determined historically");
    assert.equal(r, "videos on how historical earthquake magnitudes are estimated from felt reports");
  });
});
