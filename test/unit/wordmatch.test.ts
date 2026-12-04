// A term or plain stand-in is marked only where it stands as whole words: "a function" (standing in
// for the Riemann zeta function) isn't found at the end of "zeta function", which once read
// "The zetRiemann zeta function is one member of that family."
import assert from "node:assert/strict";
import { test } from "node:test";
import { wholeWords } from "../../src/wordMatch.ts";

const parts = (text: string, phrases: string[]) => text.split(wholeWords(phrases)).filter((_, i) => i % 2);

test("a phrase isn't found inside a longer word", () => {
  assert.deepEqual(parts("The zeta function is one member of that family.", ["a function"]), []);
  assert.deepEqual(parts("It is a function of s.", ["a function"]), ["a function"]);
});

test("whole words at either end, by any case, the longest first", () => {
  assert.deepEqual(parts("Field lines of a magnetic field.", ["field", "magnetic field"]), ["Field", "magnetic field"]);
  assert.deepEqual(parts("zeros, non-trivial zeros", ["zeros", "non-trivial zeros"]), ["zeros", "non-trivial zeros"]);
});

test("letters beyond English count as letters", () => {
  assert.deepEqual(parts("Gödel's proof", ["del"]), []);
  assert.deepEqual(parts("L-functions (Dirichlet)", ["Dirichlet"]), ["Dirichlet"]);
});

test("a term is found by name, to keep its stand-in from repeating it", () => {
  const s = "The Riemann zeta function is a single function; the Generalized Riemann Hypothesis is a conjecture about zeros.";
  assert.ok(wholeWords(["Generalized Riemann Hypothesis"]).test(s));
  assert.ok(!wholeWords(["critical line"]).test(s));
});
