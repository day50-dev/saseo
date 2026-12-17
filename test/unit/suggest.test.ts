// F-SUGGEST: when time on a canvas is enough to look from it, and what the email says.
import assert from "node:assert/strict";
import { test } from "node:test";
import { emailText, spentEnough } from "../../server/suggest.ts";

test("F-SUGGEST: real time spent is several things done over ten minutes or more, not a quick look", () => {
  const at = (mins: number[]) => mins.map((m) => m * 60_000);
  assert.equal(spentEnough(at([0, 1, 2, 3, 4, 5, 6, 12])), true);
  assert.equal(spentEnough(at([0, 1, 2, 3, 4, 5, 6, 7])), false, "eight things in seven minutes is a quick look");
  assert.equal(spentEnough(at([0, 30])), false, "two things, however far apart, isn't time spent");
});

test("F-SUGGEST: the email says what it is, why for them, how it was found, a caveat when there is one, and how to open it", () => {
  const { subject, text } = emailText({ title: "BERT", year: 2019, url: "https://arxiv.org/abs/1810.04805", how: "It cites the paper.", why: "The next step.", way: "cited-by", caveat: "Not quite it" }, "Attention", "abc123");
  assert.equal(subject, "Something to look into next: BERT");
  assert.match(text, /From your canvas "Attention" \(https:\/\/saseo\.app\/c\/abc123\)/);
  assert.match(text, /BERT \(2019\)\nThe next step\./);
  assert.match(text, /How it was found: It cites the paper\./);
  assert.match(text, /A caveat: Not quite it/);
  assert.match(text, /go\?start=https%3A%2F%2Farxiv\.org%2Fabs%2F1810\.04805/);
});
