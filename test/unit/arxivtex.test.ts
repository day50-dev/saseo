import assert from "node:assert/strict";
import { test } from "node:test";
import katex from "katex";
import { ARXIV_ID, katexMacros, tarTexts } from "../../server/arxivtex.ts";

/** A tar archive of the given files, as arXiv sends a paper's source (before gzip). */
function tar(files: Record<string, string>): Buffer {
  const parts: Buffer[] = [];
  for (const [name, text] of Object.entries(files)) {
    const body = Buffer.from(text);
    const head = Buffer.alloc(512);
    head.write(name, 0, "latin1");
    head.write(`${body.length.toString(8).padStart(11, "0")}\0`, 124, "latin1");
    head.write("0", 156, "latin1");
    head.write("ustar", 257, "latin1");
    parts.push(head, body, Buffer.alloc((512 - (body.length % 512)) % 512));
  }
  parts.push(Buffer.alloc(1024));
  return Buffer.concat(parts);
}

const preamble = String.raw`\DeclareMathOperator{\relufn}{ReLU}
\newcommand{\R}{\mathbb{R}}
\newcommand{\maxfn}[1]{\max_{#1}}
\def\eps{\varepsilon}
\newcommand{\loop}{\loop x}`;

test("a paper's commands come from its .tex and .sty files, not its figures or bibliography", () => {
  const text = tarTexts(tar({ "main.tex": preamble, "figures/a.pdf": String.raw`\newcommand{\fig}{no}`, "refs.bib": String.raw`\newcommand{\bib}{no}`, "macros.sty": String.raw`\newcommand{\Z}{\mathbb{Z}}` }));
  assert.match(text, /relufn/);
  assert.match(text, /mathbb\{Z\}/);
  assert.doesNotMatch(text, /\\fig|\\bib/);
});

test("they're handed to KaTeX as macros, so the paper's math draws; one that names itself is left out", () => {
  const m = katexMacros(preamble);
  assert.deepEqual(m, { "\\eps": "\\varepsilon", "\\relufn": "\\operatorname{ReLU}", "\\R": "\\mathbb{R}", "\\maxfn": "\\max_{#1}" });
  assert.throws(() => katex.renderToString(String.raw`\relufn(x)=\max\{0,x\}`, { throwOnError: true }));
  const html = katex.renderToString(String.raw`\relufn(x)=\max\{0,x\} \in \R`, { throwOnError: true, macros: { ...m } });
  assert.match(html, /ReLU/);
});

test("only arXiv ids are asked for", () => {
  for (const id of ["2610.28587", "2610.28587v2", "math/0601001", "0711.0189"]) assert.ok(ARXIV_ID.test(id), id);
  for (const id of ["../etc", "2610.28587/../x", "example.org"]) assert.ok(!ARXIV_ID.test(id), id);
});
