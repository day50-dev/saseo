import assert from "node:assert/strict";
import { test } from "node:test";
import type { ChunkMap } from "../../shared/canvas.ts";
import { edgeOf, layersOf } from "../../shared/paperMap.ts";
import { cleanRelations, joinSmall, splitLong } from "../../server/chunks.ts";

const chunk = (id: string) => ({ id, title: id, gist: "", kind: "idea", paras: [Number(id.slice(1))], section: "" });
const paper = (links: ChunkMap["links"]): ChunkMap => ({ what: { name: "A paper", words: "" }, chunks: ["c1", "c2", "c3", "c4", "c5", "c6"].map(chunk), links, threads: [], paper: true });

test("a paper's links point from what is needed to what it's needed for, each saying what it is", () => {
  assert.deepEqual(edgeOf({ from: "p", to: "t", kind: "proves", why: "" }), { up: "p", down: "t", word: "proves", why: "", contrast: false });
  assert.deepEqual(edgeOf({ from: "t", to: "l", kind: "depends on", why: "by Lemma 3" }), { up: "l", down: "t", word: "used by", why: "by Lemma 3", contrast: false });
  assert.equal(edgeOf({ from: "case", to: "general", kind: "example of", why: "" }).up, "general");
});

test("what a result rests on sits above it; two proofs of one theorem sit side by side; what the paper ties to nothing is listed apart", () => {
  const { layers, alone } = layersOf(
    paper([
      { from: "c6", to: "c2", kind: "proves", why: "" },
      { from: "c5", to: "c2", kind: "proves", why: "" },
      { from: "c6", to: "c3", kind: "depends on", why: "" },
      { from: "c5", to: "c4", kind: "depends on", why: "" },
    ]),
  );
  assert.deepEqual(layers, [["c3", "c4"], ["c6", "c5"], ["c2"]]);
  assert.deepEqual(alone, ["c1"]);
});

test("a paper's links in a loop still lay out, and a contrast doesn't stack one above the other", () => {
  const { layers } = layersOf(
    paper([
      { from: "c2", to: "c3", kind: "example of", why: "" },
      { from: "c3", to: "c2", kind: "example of", why: "" },
      { from: "c4", to: "c5", kind: "contrasts with", why: "" },
    ]),
  );
  assert.deepEqual(layers.flat().sort(), ["c2", "c3", "c4", "c5"]);
  assert.ok(layers[0].includes("c4") && layers[0].includes("c5"), "a contrast is two at one level");
});

test("a paper's small subsections are read together, up to a size; a long one stays alone", () => {
  const paras = ["## 1", "a".repeat(100), "## 1.1", "b".repeat(100), "## 2", "c".repeat(9000), "## 3", "d"];
  const secs = [
    { title: "1", from: 0, to: 2 },
    { title: "1.1", from: 2, to: 4 },
    { title: "2", from: 4, to: 6 },
    { title: "3", from: 6, to: 8 },
  ];
  assert.deepEqual(joinSmall(secs, paras, 6000), [
    { title: "1", from: 0, to: 4 },
    { title: "2", from: 4, to: 6 },
    { title: "3", from: 6, to: 8 },
  ]);
});

test("a proof proving its theorem is a relation kept from the model", () => {
  const rel = cleanRelations({ links: [{ from: "c1", to: "c2", kind: "proves", why: "Proof of Theorem 1" }] }, [chunk("c1"), chunk("c2")]);
  assert.deepEqual(rel.links, [{ from: "c1", to: "c2", kind: "proves", why: "Proof of Theorem 1" }]);
});

test("a paper's long section is cut at its subheadings, and between paragraphs where it has none", () => {
  const paras = ["## 2 Background", "a".repeat(4000), "### 2.1 Books", "b".repeat(4000), "### 2.2 Flow", "c".repeat(4000), "d".repeat(4000)];
  assert.deepEqual(splitLong([{ title: "2 Background", from: 0, to: 7 }], paras, 6000), [
    { title: "2 Background", from: 0, to: 2 },
    { title: "2.1 Books", from: 2, to: 4 },
    { title: "2.2 Flow", from: 4, to: 6 },
    { title: "2.2 Flow", from: 6, to: 7 },
  ]);
});

test("a paper's spine: its main result, the routes to it, and what each rests on only once opened", async () => {
  const { spineView } = await import("../../shared/paperMap.ts");
  const ids = ["T1", "T14", "T22", "L3", "L10", "L21", "L9", "x1"];
  const map: ChunkMap = {
    what: { name: "", words: "" },
    chunks: ids.map((id) => ({ ...chunk("c0"), id, role: id === "T1" ? "main" : id.startsWith("x") ? "context" : "step" })),
    links: [
      { from: "T1", to: "T14", kind: "depends on", why: "homological" },
      { from: "T1", to: "T22", kind: "depends on", why: "direct" },
      { from: "T14", to: "L3", kind: "depends on", why: "" },
      { from: "T14", to: "L10", kind: "depends on", why: "" },
      { from: "T22", to: "L21", kind: "depends on", why: "" },
    ],
    threads: [],
    paper: true,
    main: "T1",
    routes: [{ name: "Homological proof", via: "T14" }, { name: "Direct proof", via: "T22" }],
  };
  const closed = spineView(map, new Set());
  assert.deepEqual(closed.layers, [["T1"], ["T14", "T22"]]);
  assert.deepEqual(closed.edges.map((e) => `${e.used}>${e.by} ${e.word}`), ["T14>T1 Homological proof", "T22>T1 Direct proof"]);
  assert.equal(closed.folded.get("T14"), 2);
  assert.deepEqual(closed.off, ["L9"]);
  assert.deepEqual(closed.around, ["x1"]);
  const open = spineView(map, new Set(["T14"]));
  assert.deepEqual(open.layers, [["T1"], ["T14", "T22"], ["L3", "L10"]]);
  assert.equal(open.folded.get("T14"), 0);
  assert.ok(open.edges.some((e) => e.used === "L3" && e.by === "T14" && e.word === ""), "a plain use needs no word: the arrow says it");
  assert.deepEqual(open.kids.get("T1"), ["T14", "T22"]);
  assert.deepEqual(open.kids.get("T14"), ["L3", "L10"]);
});
