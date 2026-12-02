// A hover's tooltip can't draw math: LaTeX in a term's meaning reads as plain text there.
import assert from "node:assert/strict";
import { test } from "node:test";
import { texText } from "../../src/texText.ts";

test("LaTeX reads as plain text", () => {
  assert.equal(texText("a choice of \\(r_i\\) with \\(0 \\le r_i \\le \\min(a_i, 2q-1)\\)"), "a choice of r_i with 0 ≤ r_i ≤ min(a_i, 2q-1)");
  assert.equal(texText("\\(\\underline{a} \\in \\mathbb{Z}^n_{\\geq 0}\\)"), "a ∈ ℤ^n_(≥ 0)");
  assert.equal(texText("\\(\\frac{1}{2}\\) of \\(T_1^{1+a_1}\\)"), "(1)/(2) of T_1^(1+a_1)");
  assert.equal(texText("plain words stay"), "plain words stay");
});
