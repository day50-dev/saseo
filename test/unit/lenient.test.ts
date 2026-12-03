// A model's JSON with quote marks left bare inside a string is still read, not thrown away.
import assert from "node:assert/strict";
import { test } from "node:test";
import { parseLenient } from "../../server/llm.ts";

test("bare quotes inside a string are part of it", () => {
  // As the call's model really wrote it.
  const raw = `{"say": "Like if you squash a rubber ball and one axis gets twice as long, that "twice" is the eigenvalue for that direction. It's the "how much" that pairs with the "which way.""}`;
  assert.equal(parseLenient<{ say: string }>(raw).say, `Like if you squash a rubber ball and one axis gets twice as long, that "twice" is the eigenvalue for that direction. It's the "how much" that pairs with the "which way."`);
  assert.deepEqual(parseLenient(`{"say": "Taking "it" off.", "actions": [{"kind": "remove", "ids": ["a1"]}]}`), { say: `Taking "it" off.`, actions: [{ kind: "remove", ids: ["a1"] }] });
});

test("good JSON and LaTeX read as before", () => {
  assert.deepEqual(parseLenient(`{"a": "x", "b": [1, 2]}`), { a: "x", b: [1, 2] });
  assert.equal(parseLenient<{ t: string }>(`{"t": "\\\\(\\\\frac{a}{b}\\\\)"}`).t, "\\(\\frac{a}{b}\\)");
});
