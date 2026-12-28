// A found page's title with TeX's spacing settings leaked into it is shown without them.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { testEnv, useEnv } from "../helpers/env.ts";

useEnv(testEnv("http://127.0.0.1:9"));
const { withoutTexGlue } = await import("../../server/explain.ts");

describe("F-TITLE-GLUE: a title without LaTeX's spacing junk", () => {
  test("the runs of plus and minus lengths are taken out, the words kept", () => {
    const junk = "[draft] Note 10: Self-Attention & Transformers    selectfont10plus2minus5plus36plus3minus34plus2minus8plus2minus44plus2minus4plus2minus8plus2minus44plus2minusCS 224n: Natural Language Processing with Deep Learning";
    assert.equal(withoutTexGlue(junk), "[draft] Note 10: Self-Attention & Transformers CS 224n: Natural Language Processing with Deep Learning");
  });
  test("an ordinary title is left alone, numbers and all", () => {
    for (const t of ["Lecture 14: Self-attention Mechanism and Transformers", "Plus and minus 2 sigma: errors", "COS 484/584 (Princeton)"]) assert.equal(withoutTexGlue(t), t);
  });
});
