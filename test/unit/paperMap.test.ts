import assert from "node:assert/strict";
import { test } from "node:test";
import type { ChunkMap } from "../../shared/canvas.ts";
import { restsOn, shapeTree } from "../../shared/paperMap.ts";
import { cleanRelations, joinSmall, splitLong } from "../../server/chunks.ts";

const chunk = (id: string) => ({ id, title: id, gist: "", kind: "idea", paras: [Number(id.slice(1))], section: "" });
const paper = (links: ChunkMap["links"]): ChunkMap => ({ what: { name: "A paper", words: "" }, chunks: ["c1", "c2", "c3", "c4", "c5", "c6"].map(chunk), links, threads: [], paper: true });

test("each link becomes what a result is built from, or a case of it: a proof and a cause build what they lead to", () => {
  const { parts, cases } = restsOn(
    paper([
      { from: "c2", to: "c3", kind: "depends on", why: "" },
      { from: "c4", to: "c2", kind: "proves", why: "" },
      { from: "c5", to: "c2", kind: "example of", why: "" },
      { from: "c1", to: "c6", kind: "contrasts with", why: "" },
    ]),
  );
  assert.deepEqual(parts.get("c2"), ["c3", "c4"]);
  assert.deepEqual(cases.get("c2"), ["c5"]);
  assert.equal(parts.has("c1") || parts.has("c6"), false, "a contrast builds nothing");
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

test("a paper's map as shapes: a fork into the ways to its main result; each way's parts only once opened", () => {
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
  const closed = shapeTree(map, new Set());
  assert.deepEqual(closed.fork, { main: "T1", ways: map.routes });
  assert.deepEqual(closed.roots, ["T14", "T22"]);
  assert.equal(closed.parts.size, 0);
  assert.equal(closed.folded.get("T14"), 2);
  assert.deepEqual(closed.off, ["L9"]);
  assert.deepEqual(closed.around, ["x1"]);
  const open = shapeTree(map, new Set(["T14", "T22"]));
  assert.deepEqual(open.parts.get("T14"), ["L3", "L10"], "two parts: side by side over a Y");
  assert.deepEqual(open.parts.get("T22"), ["L21"], "one part: a story arrow");
  assert.equal(open.folded.get("T14"), 0);
});

test("a paper with no main result: each linked chunk nothing is built from is a root; what isn't linked is off the map", () => {
  const t = shapeTree(paper([{ from: "c6", to: "c2", kind: "proves", why: "" }, { from: "c5", to: "c2", kind: "example of", why: "" }]), new Set(["c2"]));
  assert.deepEqual(t.roots, ["c2"]);
  assert.deepEqual(t.parts.get("c2"), ["c6"]);
  assert.deepEqual(t.cases.get("c2"), ["c5"]);
  assert.deepEqual(t.off, ["c1", "c3", "c4"]);
});
