// A piece of an explanation, rewritten or taken out by its key, and nothing else touched.
import assert from "node:assert/strict";
import { test } from "node:test";
import { editSem, type Sem } from "../../shared/canvas.ts";

const sem: Sem = { why: ["w0", "w1"], what: { gist: "g", details: ["d0", "d1"] }, parts: [{ symbol: "x", meaning: "m", note: "n" }], together: "t", here: ["h0"], name: "nm", sections: [{ title: "T", kind: "list", items: ["a", "b"] }] };

test("rewrites a piece by its key", () => {
  assert.deepEqual(editSem(sem, "why-1", "W").why, ["w0", "W"]);
  assert.equal(editSem(sem, "what-0", "G").what.gist, "G");
  assert.deepEqual(editSem(sem, "what-2", "D").what.details, ["d0", "D"]);
  assert.equal(editSem(sem, "part-0", "N").parts[0].note, "N");
  assert.deepEqual(editSem(sem, "s0-1", "B").sections![0].items, ["a", "B"]);
  assert.equal(editSem(sem, "name", "NM").name, "NM");
});

test("a part's name, meaning and note are each rewritten on their own", () => {
  assert.deepEqual(editSem(sem, "part-0.meaning", "M").parts[0], { symbol: "x", meaning: "M", note: "n" });
  assert.deepEqual(editSem(sem, "part-0.symbol", "y").parts[0], { symbol: "y", meaning: "m", note: "n" });
  assert.deepEqual(editSem(sem, "part-0.note", null).parts[0], { symbol: "x", meaning: "m", note: "" });
  assert.deepEqual(editSem(sem, "part-0.meaning", null).parts[0], { symbol: "x", meaning: "m", note: "n" }, "a part keeps its meaning");
  assert.deepEqual(editSem(sem, "part-0", null).parts, [], "the part as a whole comes out");
});

test("takes a piece out, and leaves the original alone", () => {
  assert.deepEqual(editSem(sem, "here-0", null).here, []);
  assert.deepEqual(editSem(sem, "what-1", null).what.details, ["d1"]);
  assert.deepEqual(sem.here, ["h0"]);
  assert.deepEqual(editSem(sem, "why-9", "x"), sem, "an unknown key changes nothing");
});

test("an explanation as read: the card's headings and words, none of its field names or what's kept behind it", async () => {
  const { semAsRead } = await import("../../shared/canvas.ts");
  const read = semAsRead({ ...sem, terms: ["hidden term"], standIns: [{ phrase: "p", concept: "c" }] });
  assert.match(read, /^T\n- a\n- b\n\nWhy it exists\n- w0\n- w1\n\nWhat it is\n- g\n- d0\n- d1\n\nIts parts\n- x: m: n\n- Put together: t\n\nHow it's used here\n- h0\n\nThe name\n- nm$/);
  assert.doesNotMatch(read, /gist|hidden term|standIns|"/);
  assert.match(semAsRead({ ...sem, sections: [], brief: "short" }), /^The short answer\n- short/);
});
