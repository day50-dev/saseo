import assert from "node:assert/strict";
import { test } from "node:test";
import { type ChunkMap, chunkAt, paragraphs } from "../../shared/canvas.ts";
import { cleanChunks, cleanRelations, pageSections } from "../../server/chunks.ts";

const text = "Gyres are big circles.\n\n## Formation\n\nWind pumps water down.\n\nSverdrup balance.\n\n## Threats\n\nPlastic gathers.\n\n## References\n\nA book.";

test("a page's sections run from one top heading to the next; its opening comes first, references are left out", () => {
  assert.deepEqual(pageSections(paragraphs(text)), [
    { title: "", from: 0, to: 1 },
    { title: "Formation", from: 1, to: 4 },
    { title: "Threats", from: 4, to: 6 },
  ]);
});

test("a chunk keeps only paragraphs inside its section, and one with none is dropped", () => {
  const raw = { chunks: [{ title: "Pumping", gist: "Wind pumps", kind: "mechanism", paras: [2, 3, 9, 2] }, { title: "Elsewhere", paras: [7] }, { gist: "no title", paras: [2] }] };
  const out = cleanChunks(raw, 1, 4, "Formation", 1);
  assert.equal(out.length, 1);
  assert.deepEqual(out[0], { id: "c1", title: "Pumping", gist: "Wind pumps", kind: "mechanism", paras: [2, 3], section: "Formation" });
});

test("links join only chunks there are, of known kinds, once; threads need two chunks, in the page's order", () => {
  const chunks = cleanChunks({ chunks: [{ title: "A", paras: [0] }, { title: "B", paras: [1] }, { title: "C", paras: [2] }] }, 0, 3, "", 1);
  const rel = cleanRelations(
    {
      what: { name: "Gyres", words: "Circles of current" },
      links: [
        { from: "c1", to: "c2", kind: "causes", why: "it says so" },
        { from: "c1", to: "c2", kind: "causes" },
        { from: "c1", to: "c9", kind: "causes" },
        { from: "c2", to: "c3", kind: "follows" },
      ],
      threads: [{ name: "Late", ids: ["c3", "c2"] }, { name: "Alone", ids: ["c1"] }, { name: "Early", ids: ["c1", "c3", "c1"] }],
    },
    chunks,
  );
  assert.deepEqual(rel.links, [{ from: "c1", to: "c2", kind: "causes", why: "it says so" }]);
  assert.deepEqual(rel.threads, [{ name: "Early", ids: ["c1", "c3"] }, { name: "Late", ids: ["c2", "c3"] }]);
  assert.deepEqual(rel.what, { name: "Gyres", words: "Circles of current" });
});

test("a paragraph is in the chunk that holds it, or the nearest one just before", () => {
  const map: ChunkMap = { what: { name: "", words: "" }, links: [], threads: [], chunks: [{ id: "c1", title: "", gist: "", kind: "", paras: [2, 3], section: "" }, { id: "c2", title: "", gist: "", kind: "", paras: [10], section: "" }] };
  assert.equal(chunkAt(map, 3), "c1");
  assert.equal(chunkAt(map, 5), "c1");
  assert.equal(chunkAt(map, 9), null);
  assert.equal(chunkAt(map, 10), "c2");
});
