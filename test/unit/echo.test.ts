// F-CALL-12 (echo): what the microphone hears of the librarian, or of a video playing on the
// canvas, is taken out of what you said; your own words stay.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { withoutEcho } from "../../src/echo.ts";

describe("withoutEcho", () => {
  test("runs of five or more of the librarian's words are its echo; a short scrap of them is too", () => {
    assert.equal(withoutEcho("here's the first one where he compares the beams wait stop", ["Here's the first one, where he compares the beams."]), "wait stop");
    assert.equal(withoutEcho("compares the beams", ["Here's the first one, where he compares the beams."]), "");
  });

  test("a video's talk: its runs go, but a short command made of common words stays", () => {
    const video = ["Next one up is the reflector, and this one shapes the hotspot into a tight beam for throw."];
    assert.equal(withoutEcho("this one shapes the hotspot into a tight beam next one please", video, false), "next one please");
    assert.equal(withoutEcho("next one", video, false), "next one");
  });
});
