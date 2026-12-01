import assert from "node:assert/strict";
import { test } from "node:test";
import { dollarMath } from "../../src/dollarMath.ts";

test("a single-dollar span of numbers and math signs is math; money stays money", () => {
  // From a real card's working.
  for (const t of ["4", "84", "2", "6", "4 - 84 = -80", "(-2)^2 - 4(3)(7)", "4 \\cdot 3 \\cdot 7", "x^2"]) assert.ok(dollarMath(t), t);
  // What prices look like between two dollar signs: words, or a figure and then more text.
  for (const t of ["5 and ", "10 for the book, and ", "5 or less, about "]) assert.equal(dollarMath(t), false, t);
});
