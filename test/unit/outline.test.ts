// A paper's sections as an outline, worked out from their titles.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { numberedOf, type OutlineNode, outlineIndexes, outlineOf, sectionsOf, statementOf } from "../../shared/outline.ts";
import { paragraphs } from "../../shared/canvas.ts";

const PAPER = [
  "arXiv 2609.09534: Lefschetz properties",
  "Abstract.",
  "Key words and phrases:",
  "2020 Mathematics Subject Classification",
  "1. Introduction",
  "Definition 1.1.",
  "Theorem 1.2.",
  "Theorem 1.5.",
  "2. Preliminaries",
  "2.1. Conventions",
  "2.2. Weights and characters",
  "Lemma 2.1.",
  "Proof.",
  "2.3. Cohomology characters and WLP",
  "4. The characterization of WLP",
  "4.1. The proof of Theorem 1.2",
  "Setup",
  "4.2. Socle degrees",
  "Proof of Theorem 1.5.",
  "Theorem 5.4 ([13]*Theorem 5.1).",
  "Proof.",
  "Acknowledgements",
];

describe("F-OUTLINE: a paper's sections as an outline", () => {
  test("titles: numbered sections, statements, and years that aren't sections", () => {
    assert.deepEqual(numberedOf("2.1. Conventions"), { num: "2.1", name: "Conventions" });
    assert.deepEqual(numberedOf("1 Introduction"), { num: "1", name: "Introduction" });
    assert.equal(numberedOf("2020 Mathematics Subject Classification"), undefined);
    assert.equal(numberedOf("Theorem 1.2."), undefined);
    assert.deepEqual(statementOf("Theorem 5.4 ([13]*Theorem 5.1)."), { word: "Theorem", tag: "Thm", kind: "result", num: "5.4", aside: "[13], Theorem 5.1" });
    assert.equal(statementOf("Proof."), undefined);
  });

  test("the front matter, the levels, and each proof with what it proves", () => {
    const o = outlineOf(PAPER)!;
    assert.deepEqual(o.front, [0, 1, 2, 3]);
    const [intro, prelim, four, ack] = o.body;
    assert.equal(intro.kind === "section" && intro.children.length, 3);
    assert.ok(prelim.kind === "section");
    assert.deepEqual(prelim.children.map((c) => c.kind === "section" && c.num), ["2.1", "2.2", "2.3"]);
    const w = prelim.children[1];
    assert.ok(w.kind === "section");
    assert.deepEqual(w.children[0].kind === "statement" && w.children[0].proofs, [12], "Proof. joins Lemma 2.1");
    // A proof far from its theorem stays where the paper has it, and the theorem says where.
    const t15 = intro.kind === "section" ? intro.children[2] : undefined;
    assert.equal(t15?.kind === "statement" && t15.provedIn, "4.2");
    assert.ok(four.kind === "section");
    assert.deepEqual(four.children.map((c) => c.kind === "section" && c.num), ["4.1", "4.2"]);
    assert.deepEqual(four.children[0].kind === "section" && four.children[0].children, [{ kind: "other", index: 16, more: [], name: "Setup" }], "an unnumbered title stays in its section");
    const t12 = intro.kind === "section" ? intro.children[1] : undefined;
    assert.equal(t12?.kind === "statement" && t12.provedIn, "4.1", "a section named as its proof");
    const sub = four.children[1];
    assert.ok(sub.kind === "section");
    assert.deepEqual(sub.children.map((c) => c.kind), ["proof", "statement"]);
    assert.deepEqual(ack, { kind: "other", index: 21, more: [], name: "Acknowledgements" });
    assert.deepEqual(outlineIndexes(o).sort((a, b) => a - b), PAPER.map((_, i) => i), "every section is shown");
  });

  test("a long section read in parts is one section, and a long proof one proof", () => {
    const o = outlineOf(["T", "1. Intro", "1. Intro (2)", "Lemma 1.1.", "Proof.", "Proof. (2)", "2. More"])!;
    const [intro] = o.body;
    assert.ok(intro.kind === "section");
    assert.deepEqual(intro.more, [2]);
    assert.deepEqual(intro.children[0].kind === "statement" && intro.children[0].proofs, [4, 5]);
    assert.deepEqual(outlineIndexes(o).sort((a, b) => a - b), [0, 1, 2, 3, 4, 5, 6]);
  });

  test("a page without numbered sections has no outline", () => {
    assert.equal(outlineOf(["The page", "Overview", "History", "See also"]), undefined);
    assert.equal(outlineOf(["The page", "1. Only one"]), undefined);
  });
});

describe("F-OUTLINE-NESTED: a page's headings nested as the page nests them", () => {
  // An article in the shape of Wikipedia's: a lead, sections, subsections, and a section with
  // nothing of its own before its subsections.
  const text = [
    "The lead.",
    "## History", "It began.",
    "## Matrix examples",
    "### Two-dimensional matrix example", "A 2×2 one.",
    "#### With complex eigenvalues", "Rotations.",
    "### Diagonal matrix example", "Easy.",
    "## Applications", "Many.",
    "### Graphs", "Spectra.",
  ].join("\n\n");
  const secs = sectionsOf(paragraphs(text), "Eigenvalues");
  test("every heading is a section with its level; an empty parent is kept", () => {
    assert.deepEqual(
      secs.map((s) => [s.title, s.level ?? null, s.end - s.start + 1]),
      [["Eigenvalues", null, 1], ["History", 2, 1], ["Matrix examples", 2, 0], ["Two-dimensional matrix example", 3, 1], ["With complex eigenvalues", 4, 1], ["Diagonal matrix example", 3, 1], ["Applications", 2, 1], ["Graphs", 3, 1]],
    );
  });
  test("the outline nests them, the lead in front", () => {
    const o = outlineOf(secs.map((s) => s.title), secs.map((s) => s.level))!;
    assert.deepEqual(o.front, [0]);
    const shape = (ns: OutlineNode[]): unknown => ns.map((n) => (n.kind === "section" ? (n.children.length ? [n.name, shape(n.children)] : n.name) : n.kind));
    assert.deepEqual(shape(o.body), ["History", ["Matrix examples", [["Two-dimensional matrix example", ["With complex eigenvalues"]], "Diagonal matrix example"]], ["Applications", ["Graphs"]]]);
    assert.deepEqual(outlineIndexes(o).sort((a, b) => a - b), secs.map((_, i) => i), "none lost");
  });
  test("headings all at one level stay a plain list", () => {
    assert.equal(outlineOf(["Lead", "A", "B"], [undefined, 2, 2]), undefined);
  });
});
