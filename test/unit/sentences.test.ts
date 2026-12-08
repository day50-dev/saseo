// Splitting a paragraph kept as written into sentences: not at "Fig." or "Sec.", which a paper's sentences run through.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { sentences } from "../../server/explain.ts";

describe("sentences: a paragraph kept as written, a sentence a line", () => {
  test("runs through (Fig. 2) and (Sec. 1); like the paper does", () => {
    const p = "To this end, SDM splits one shared world into two parts (Fig. 2). Interactive simulation is a world state advanced by traffic (Sec. 1); video is rendered from it (Sec. 2), with a cache (Sec. 3). A rendering query asks for a video.";
    assert.deepEqual(sentences(p), [
      "To this end, SDM splits one shared world into two parts (Fig. 2).",
      "Interactive simulation is a world state advanced by traffic (Sec. 1); video is rendered from it (Sec. 2), with a cache (Sec. 3).",
      "A rendering query asks for a video.",
    ]);
  });
  test("and through e.g., et al. and Eq. before a capital", () => {
    assert.deepEqual(sentences("As Smith et al. Showed, Eq. 3 holds, e.g. Here. Next one!"), ["As Smith et al. Showed, Eq. 3 holds, e.g. Here.", "Next one!"]);
  });
  test("a sentence may start with math or a quote", () => {
    assert.deepEqual(sentences("It ends here. \\(x\\) is small. “Quoted” too."), ["It ends here.", "\\(x\\) is small.", "“Quoted” too."]);
  });
});
