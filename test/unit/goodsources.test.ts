// The sources a card lists are the ones the writing judged good, however many: not always the first four found.
import assert from "node:assert/strict";
import { test } from "node:test";
import { keepGood } from "../../server/explain.ts";
import type { FoundSource, Sem } from "../../shared/canvas.ts";

const found = (n: number): FoundSource => ({ n, url: `https://example.org/${n}`, title: `Page ${n}`, snippet: "", searcher: "keenable" });
const sem = (gist: string): Sem => ({ why: [], what: { gist, details: [] }, parts: [], together: "", here: [], name: "" });
const all = [1, 2, 3, 4, 5, 6].map(found);

test("keeps the good ones and the cited ones, numbered again from 1 with their citations", () => {
  const out = keepGood(sem("Zeros on a line [3], as shown [5]."), all, [5, 6]);
  assert.deepEqual(out.sources.map((s) => s.url), ["https://example.org/3", "https://example.org/5", "https://example.org/6"]);
  assert.deepEqual(out.sources.map((s) => s.n), [1, 2, 3]);
  assert.equal(out.sem.what.gist, "Zeros on a line [1], as shown [2].");
});

test("none good and none cited: none listed", () => {
  assert.deepEqual(keepGood(sem("Plain."), all, []).sources, []);
});

test("a reply that didn't judge keeps them all, as before", () => {
  const out = keepGood(sem("See [2]."), all, undefined);
  assert.equal(out.sources.length, 6);
  assert.equal(out.sem.what.gist, "See [2].");
});
