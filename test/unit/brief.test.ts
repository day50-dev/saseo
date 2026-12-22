// F-BRIEF: a brief answer held to its length (AXIOMS 32).
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { testEnv, useEnv } from "../helpers/env.ts";

useEnv(testEnv("http://127.0.0.1:9"));
const { cutToWords } = await import("../../server/explain.ts");

describe("F-BRIEF: a brief answer past its length is cut", () => {
  test("at the last sentence that fits", () => {
    const text = "One two three four. Five six seven. Eight nine ten eleven twelve.";
    assert.equal(cutToWords(text, 8), "One two three four. Five six seven.");
  });
  test("at the word, marked, when no sentence ends in time", () => {
    assert.equal(cutToWords("one two three four five six", 4), "one two three four…");
  });
  test("left alone when it fits", () => {
    assert.equal(cutToWords("Short. Enough.", 10), "Short. Enough.");
  });
});
