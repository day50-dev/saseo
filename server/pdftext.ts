// A whole PDF as text, so the librarian can read it like a linked page: paragraphs with "## "
// headings, each paragraph knowing the page it's on (for "p. 7" in what's said about it).
//
// An arXiv paper is read from arXiv's own HTML version when there is one: it has the real section
// headings, and its formulas come through as LaTeX. Any other PDF, or a paper without the HTML, is
// read with pdftotext. Either way the references are left out: they're a list to look things up
// in, not something to restructure. A reading is kept per file, so it's done once.
import { contentsLines } from "../shared/outline.ts";
import { execFile } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { paragraphs } from "../shared/canvas.ts";
import { assetPath, DATA_DIR } from "./canvas.ts";
import { Permanent, readPage } from "./pages.ts";

const run = promisify(execFile);
const DIR = path.join(DATA_DIR, "pdftext");
/** Readings made before PDFs were read with MuPDF (figures' labels left out) and broken arXiv HTML was set aside are read again. */
const VERSION = 6;

export interface PdfText {
  /** Paragraphs separated by blank lines; "## " starts a heading. */
  text: string;
  /** For each paragraph (as `paragraphs(text)` numbers them), its page, from 1; 0 when it couldn't be placed. */
  pageOf: number[];
  /** Where the text came from. */
  from: "arxiv-html" | "mupdf" | "pdftotext";
}

/** Each page's text, as pdftotext reads it. */
async function pagesOf(file: string): Promise<string[]> {
  const out = (await run("pdftotext", ["-q", "-enc", "UTF-8", file, "-"], { maxBuffer: 1 << 26 })).stdout;
  return out.split("\f").slice(0, -1).length ? out.split("\f").filter((_, i, a) => i < a.length - 1 || a[i].trim()) : [out];
}

type MuLine = { y: number; x: number; text: string; font: { size: number }; bbox: { x: number; y: number; w: number; h: number } };
type MuBlock = { type: string; bbox: { x: number; y: number; w: number; h: number }; lines?: MuLine[] };

/**
 * A PDF's pages as MuPDF reads them: text in blocks, each line with its font's size, so a figure's labels (short, and
 * smaller than the body, as "Plan", "Implement" in a diagram) can be told from the paper's own text and left out. A
 * block is kept when its text is at least the body's size (the size most of the document's letters are set in, less
 * a little), or it's 20 words or more (a table, an author list, a footnote), or it's a caption ("Figure 3", "Table 2"). Blocks are paragraphs (a blank line between), a block's lines
 * on lines, the pieces of one line (a heading's number and its title) joined. Null when MuPDF isn't installed.
 */
export async function readingPages(file: string): Promise<string[] | null> {
  const out = await run("mutool", ["convert", "-F", "stext.json", "-o", "/dev/stdout", file], { maxBuffer: 1 << 28 }).catch(() => null);
  if (!out) return null;
  let pages: { blocks: MuBlock[] }[];
  try {
    pages = JSON.parse(out.stdout) as { blocks: MuBlock[] }[];
  } catch {
    return null;
  }
  const texts = pages.flatMap((p) => p.blocks.filter((b) => b.type === "text" && b.lines?.length));
  // The body's size: the one most letters are set in.
  const bySize = new Map<number, number>();
  for (const b of texts) for (const l of b.lines!) bySize.set(Math.round(l.font.size * 2) / 2, (bySize.get(Math.round(l.font.size * 2) / 2) ?? 0) + l.text.length);
  const body = [...bySize].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
  const lineOf = (lines: MuLine[]) => {
    // Pieces in MuPDF's order; one that overlaps the line so far top to bottom (a subscript, a superscript, a
    // citation's number) and comes after it is on that line, so "Fθ maps" stays in that order.
    const rows: MuLine[][] = [];
    for (const l of lines) {
      const row = rows.at(-1);
      const top = row ? Math.min(...row.map((r) => r.bbox.y)) : 0;
      const bottom = row ? Math.max(...row.map((r) => r.bbox.y + r.bbox.h)) : 0;
      const last = row?.at(-1);
      if (row && last && l.bbox.y < bottom && l.bbox.y + l.bbox.h > top && l.bbox.x >= last.bbox.x) row.push(l);
      else rows.push([l]);
    }
    // Raised marks (an author's affiliation "1", a footnote's "*") are smaller and only digits or symbols: left out.
    const mark = (l: MuLine) => l.font.size < body * 0.8 && /^[\d\s,*†‡§¶∗]+$/.test(l.text.trim());
    // Pieces joined as written: no space inside brackets or before punctuation ("[79]", "(Fig. 1)", "word,").
    const join = (parts: string[]) => parts.reduce((a, t) => (!a ? t : /[([{“‘]$/.test(a) || /^[,.;:!?)\]}”’]/.test(t) ? a + t : `${a} ${t}`), "");
    return rows.map((r) => join(r.filter((l) => !mark(l)).map((l) => l.text.trim()).filter(Boolean))).filter(Boolean).join("\n");
  };
  return pages.map((p) =>
    p.blocks
      .filter((b) => b.type === "text" && b.lines?.length)
      .map((b) => ({ size: Math.max(...b.lines!.map((l) => l.font.size)), text: lineOf(b.lines!) }))
      // A figure's labels are short and set small; a table, an author list, a footnote or a caption, though small, is
      // longer, or says what it is.
      .filter((b) => b.text && (b.size >= body - 0.6 || b.text.split(/\s+/).length >= 20 || /^(?:Figure|Fig\.|Table)\s*\d/.test(b.text)))
      .map((b) => b.text)
      .join("\n\n"),
  );
}

// "A Proofs" alone is too like an ordinary title ("A Paper on Folding"); "A.1 Proofs" and "Appendix A" are headings.
const HEADING = /^(?:(?:\d+(?:\.\d+)*|[A-Z](?:\.\d+)+)\.?\s+[A-Z][^.]{1,80}|Abstract|References|Bibliography|Acknowledge?ments?|Appendix(?:\s+[A-Z])?.{0,80})$/;

/** The words a theorem, lemma or the like starts with, and a proof. */
const STATEMENT = "(?:Theorem|Proposition|Corollary|Lemma|Claim|Definition|Notation|Construction|Example|Exercise|Remark|Conjecture|Question|Problem|Observation|Algorithm|Fact)";
/** "Theorem 2.3." or "Lemma 4.1 (Quillen)." starting a line: the statement's own heading. */
const STATEMENT_START = new RegExp(`^(${STATEMENT}\\s+\\d+(?:\\.\\d+)*(?![\\d.]\\d)\\.?(?:\\s*\\([^)]{0,80}\\))?\\.|Proof(?:\\s+of\\s+${STATEMENT}\\s+\\d+(?:\\.\\d+)*)?\\.)\\s*(.*)$`);
/** "1. Introduction" alone on a line: a section's heading, even run on into its first paragraph. */
const NUMBERED_LINE = /^\d{1,2}(?:\.\d{1,2})*\.?\s+[A-Z][^.]{1,80}(?<!:)$/;
/** Mostly words: a heading, not a formula that happens to start with a number ("2 MU∗ [e± s2 (β)"). */
const wordy = (t: string) => (t.match(/[\p{L}\s'’,-]/gu) ?? []).length >= 0.85 * t.length && !/[∗→↦≅⊗]|:$/u.test(t);

/**
 * Lines at the top or bottom of many pages, numbers aside ("2 MARK BEHRENS AND JACK CARLISLE", a
 * journal's name): the running heads and feet, taken off each page.
 */
export function withoutRunningHeads(pages: string[]): string[] {
  const key = (l: string) => l.replace(/\d+/g, "").replace(/\s+/g, " ").trim().toLowerCase();
  const edges = (page: string) => {
    const lines = page.split("\n").map((l) => l.trim()).filter(Boolean);
    return [...lines.slice(0, 3), ...lines.slice(-3)];
  };
  const seen = new Map<string, number>();
  for (const page of pages) for (const k of new Set(edges(page).map(key))) if (k.length >= 4) seen.set(k, (seen.get(k) ?? 0) + 1);
  const least = Math.max(3, Math.ceil(pages.length / 4));
  const running = new Set([...seen].filter(([, n]) => n >= least).map(([k]) => k));
  if (!running.size) return pages;
  return pages.map((page) => {
    const lines = page.split("\n");
    const filled = lines.map((l, i) => (l.trim() ? i : -1)).filter((i) => i >= 0);
    const edge = new Set([...filled.slice(0, 3), ...filled.slice(-3)]);
    return lines.filter((l, i) => !(edge.has(i) && running.has(key(l)))).join("\n");
  });
}

/** A page's text cut into paragraphs: lines rejoined, words split by a hyphen at a line's end mended, headings marked. */
export function pageParagraphs(page: string): string[] {
  // "References" on a line of its own starts the list even with no blank line around it.
  const rough = page
    .split(/\n\s*\n|\n(?=(?:References|Bibliography)\s*\n)|(?<=\n(?:References|Bibliography))\s*\n/)
    .map((b) => b.trim())
    .filter(Boolean);
  // A heading, a statement's start or a proof's, on a line after a finished sentence (or first in its
  // block), starts a block of its own, though no blank line comes before it.
  const blocks: string[] = [];
  for (const b of rough) {
    let cur: string[] = [];
    const lines = b.split("\n");
    lines.forEach((line, i) => {
      const t = line.trim();
      const after = i === 0 || /[.:!?)]$/.test(lines[i - 1].trim());
      const st = after ? STATEMENT_START.exec(t) : null;
      if (after && i < lines.length - 1 + (i > 0 ? 1 : 0) && NUMBERED_LINE.test(t) && wordy(t.replace(/^[\d.]+\s*/, ""))) {
        if (cur.length) blocks.push(cur.join("\n"));
        // A stray symbol from a formula beside it ("3. Equivariant formal group laws ∨") isn't the title's.
        blocks.push(t.replace(/\s+[^\p{L}\p{N})\]]$/u, ""));
        cur = [];
      } else if (st) {
        if (cur.length) blocks.push(cur.join("\n"));
        blocks.push(`\u0000${st[1]}`);
        cur = st[2] ? [st[2]] : [];
      } else cur.push(line);
    });
    if (cur.length) blocks.push(cur.join("\n"));
  }
  const out: string[] = [];
  for (let i = 0; i < blocks.length; i++) {
    let b = blocks[i];
    // A section number on a line of its own, then its title ("1", "Introduction").
    const next = blocks[i + 1];
    if (/^\d+(\.\d+)*$/.test(b) && next && next.length < 80 && !next.includes("\n") && !/^[\d\u0000]/.test(next) && wordy(next)) b = `${b} ${blocks[++i]}`;
    const joined = b.replace(/(\p{L})-\n(\p{Ll})/gu, "$1$2").replace(/\s*\n\s*/g, " ").trim();
    // Page numbers, running heads and arXiv's stamp in the margin carry nothing.
    if (/^\d{1,3}$/.test(joined) || /^arXiv:\d{4}\.\d{4,5}/.test(joined)) continue;
    if (joined.startsWith("\u0000")) out.push(`## ${joined.slice(1)}`);
    else out.push(joined.length < 90 && HEADING.test(joined) && wordy(joined.replace(/^[\d.]+\s*/, "")) ? `## ${joined}` : joined);
  }
  // A table of contents' lines aren't the sections they list.
  const contents = contentsLines(out);
  return out.map((p, i) => (contents.has(i) ? p.replace(/^#+ /, "") : p));
}

/** Leaves out the references: from their heading to the next heading that isn't part of them (an appendix), or the end. */
export function withoutReferences(paras: { text: string; page: number }[]): { text: string; page: number }[] {
  const out: { text: string; page: number }[] = [];
  // Only the last such heading starts them: an earlier one is the table of contents' line for them.
  const refs = /^## (?:\d+\.?\s+)?(References|Bibliography)\b/i;
  // Never in the first tenth of the paper: that's the contents.
  const found = paras.findLastIndex((p) => refs.test(p.text));
  const start = found >= paras.length / 10 ? found : -1;
  let skipping = false;
  for (const [i, p] of paras.entries()) {
    if (i === start) {
      skipping = true;
      continue;
    }
    // The table of contents' line for them is only a line, not a section.
    if (!skipping && refs.test(p.text)) {
      out.push({ ...p, text: p.text.replace(/^## /, "") });
      continue;
    }
    if (skipping && /^## /.test(p.text) && /appendix|^## [A-Z](\.\d+)*\s/i.test(p.text)) skipping = false;
    if (!skipping) out.push(p);
  }
  return out;
}

/** Only the words of three or more letters, lower-cased: citations, numbers and formulas differ between versions of a paper, words don't. */
const plainWords = (s: string) =>
  s
    .normalize("NFKC")
    .replace(/(\p{L})-\s*\n\s*(\p{L})/gu, "$1$2")
    .toLowerCase()
    .split(/[^\p{L}]+/u)
    .filter((w) => w.length >= 3);

/** The page a paragraph (read from elsewhere, such as arXiv's HTML) is on: where a run of its plain words is found. */
export function placeOnPages(paras: string[], pages: string[]): number[] {
  const flat = pages.map((p) => ` ${plainWords(p).join(" ")} `);
  let last = 1;
  const found = paras.map((p) => {
    const words = plainWords(p.replace(/\\\(.*?\\\)|\\\[[\s\S]*?\\\]/g, " "));
    for (const start of [0, Math.floor(words.length / 3), Math.floor((2 * words.length) / 3)]) {
      const run = words.slice(start, start + 5);
      if (run.length < 3) continue;
      const probe = ` ${run.join(" ")} `;
      // From the page the last paragraph was on, onwards first: papers are read in order.
      const order = [...flat.keys()].sort((a, b) => (a + 1 >= last ? 0 : 1) - (b + 1 >= last ? 0 : 1) || a - b);
      const hit = order.find((i) => flat[i].includes(probe));
      if (hit !== undefined) return (last = hit + 1);
    }
    return 0;
  });
  // A paragraph that couldn't be found (a heading, a formula) is on the page of the next one that was, else the one before.
  return found.map((n, i) => n || found.slice(i + 1).find(Boolean) || [...found.slice(0, i)].reverse().find(Boolean) || 0);
}

/** Clean conversions to arXiv's HTML had 0 to 4 failed commands; broken ones, hundreds (2026-12-19). */
const MAX_TEX_ERRORS = 20;

/** The arXiv id in a link to an arXiv PDF, if it is one. */
const arxivIdOf = (url: string) => /arxiv\.org\/(?:pdf|abs)\/([^?#\s]+?)(?:\.pdf)?(?:[?#]|$)/.exec(url)?.[1] ?? "";

/** Reads a PDF on the canvas (its kept file) whole; once per file. */
export async function readPdf(doc: { file: string; url: string; title: string }): Promise<PdfText> {
  const kept = path.join(DIR, `${doc.file}.v${VERSION}.json`);
  try {
    return JSON.parse(await readFile(kept, "utf8")) as PdfText;
  } catch {}
  const found = assetPath(doc.file);
  if (!found) throw new Permanent("That PDF's file is missing.");
  const pages = withoutRunningHeads(await pagesOf(found.file));
  let read: PdfText | null = null;
  const id = arxivIdOf(doc.url);
  if (id) {
    try {
      const html = await readPage(`https://arxiv.org/html/${id}`);
      // A conversion that broke (hundreds of commands it couldn't run, where a clean one has none or a few) isn't
      // trusted: the PDF itself is read instead.
      if ((html.texErrors ?? 0) > MAX_TEX_ERRORS) throw new Error(`arXiv's HTML for ${id} didn't convert cleanly (${html.texErrors} commands failed)`);
      // The HTML's own title line is replaced by the PDF's title, read before.
      const paras = paragraphs(html.text).filter((p, i) => !(i === 0 && p.startsWith("## ")));
      const placed = placeOnPages(paras, pages);
      const kept_ = withoutReferences(paras.map((text, i) => ({ text, page: placed[i] })));
      if (kept_.length > 10) read = { text: kept_.map((p) => p.text).join("\n\n"), pageOf: kept_.map((p) => p.page), from: "arxiv-html" };
    } catch {
      // No HTML version (older papers, or ones that wouldn't convert): the PDF itself is read.
    }
  }
  if (!read) {
    // Read by MuPDF where it's installed (figures' labels left out); pdftotext's pages otherwise.
    const mu = await readingPages(found.file);
    const reading = mu && mu.length === pages.length ? withoutRunningHeads(mu) : pages;
    const paras = withoutReferences(reading.flatMap((page, i) => pageParagraphs(page).map((text) => ({ text, page: i + 1 }))));
    if (!paras.length) throw new Permanent("Couldn't find any text in that PDF (it may be scanned pages).");
    read = { text: paras.map((p) => p.text).join("\n\n"), pageOf: paras.map((p) => p.page), from: mu && mu.length === pages.length ? "mupdf" : "pdftotext" };
  }
  await mkdir(DIR, { recursive: true });
  await writeFile(kept, JSON.stringify(read));
  return read;
}

// ---- The reference list, kept apart ----
// Left out of the reading (it isn't something to restructure), but a reader's "[74]" should say what
// 74 is. Read off the PDF's own text, from its last "References" heading, entry by entry.

/**
 * The numbered entries of a reference list in a PDF's text (its pages apart by form feeds, as pdftotext gives them):
 * n to "Authors. Title. Venue, year." A running header (the paper's short title at the top of most pages) is left out,
 * so it isn't read as part of the entry it falls inside, and the entry after it is seen to start.
 */
export function referencesInText(text: string): Record<number, string> {
  const pages = text.split("\f");
  const tops = new Map<string, number>();
  for (const p of pages) {
    const top = p.split("\n").find((l) => l.trim())?.trim();
    if (top) tops.set(top, (tops.get(top) ?? 0) + 1);
  }
  const running = new Set([...tops].filter(([, k]) => k >= 3 && k >= pages.length / 4).map(([l]) => l));
  const lines = pages.flatMap((p) => p.split("\n")).filter((l) => !running.has(l.trim()));
  // The last heading: an earlier one is the table of contents' line for it; never in the first tenth.
  const at = lines.findLastIndex(isRefHeading);
  if (at < lines.length / 10) return {};
  const out: Record<number, string> = {};
  let n = 0;
  let cur: string[] = [];
  const close = () => {
    if (n && cur.length) {
      const joined = cur
        .join("\n")
        .replace(/(\p{Ll})-\n(\p{Ll})/gu, "$1$2")
        .replace(URL_BREAK, "$1")
        .replace(/\s*\n\s*/g, " ")
        // The pages it's cited on, which some styles add at the end ("… 2026. 2, 3, 6", a supplement's "S6"), and whatever
        // ran on after them.
        .replace(/(\.)\s*S?\d{1,3}(?:,\s*S?\d{1,3})*,?(?:\s+\S[\s\S]*)?$/, "$1")
        .trim()
        // Whole, however many authors (one lists 200): shortened only where it's shown. A cap against a list never ended.
        .slice(0, 8000);
      if (joined) out[n] = joined;
    }
    n = 0;
    cur = [];
  };
  // Two columns come out in their own order, so some entries land before the heading: entries are
  // looked for from a little before it ("[12] Xiaoyi Dong, …"), each starting at a number not seen yet.
  const from = Math.max(Math.floor(lines.length / 10), at - 200);
  for (const [k, line] of lines.slice(from).entries()) {
    const m = /^\s*\[(\d{1,4})\]\s+(\p{Lu}.*)$/u.exec(line);
    if (m && !(Number(m[1]) in out)) {
      close();
      n = Number(m[1]);
      cur = [m[2]];
      continue;
    }
    // A heading ends an entry: "References", an appendix ("Appendix A …", "A Implementation details").
    if (isRefHeading(line)) {
      close();
      continue;
    }
    // An appendix after the list ("Appendix A …", "A Implementation details") ends it. So does a supplement, under the
    // paper's title on a page of its own: that title, a line not ending a sentence, isn't the entry's.
    if (SUPPLEMENT.test(line)) {
      if (cur.length > 1 && !/[.]\s*$/.test(cur[cur.length - 1])) cur.pop();
      close();
      if (from + k > at) break;
      continue;
    }
    if (/^\s*Appendix\b/.test(line) || /^[A-Z](?:\.\d+)?\s+[A-Z][a-z]+(?:\s+[a-z][\w-]*){0,5}\s*$/.test(line)) {
      close();
      if (from + k > at) break;
      continue;
    }
    if (n && line.trim() && !/^\s*\d{1,3}\s*$/.test(line)) cur.push(line);
  }
  close();
  if (Object.keys(out).length) return out;
  // Listed by surname and initials, or by full names: whichever reading tells more entries apart.
  const byInitials = authorYearReferences(lines.slice(at + 1));
  const byNames = authorYearReferences(lines.slice(at + 1), FULL_NAME_START);
  return Object.keys(byNames).length > Object.keys(byInitials).length ? byNames : byInitials;
}

/** A supplement's heading: "Supplementary Material", "Supplemental Materials". */
const SUPPLEMENT = /^\s*Supplement(?:ary|al)\s+Materials?\s*$/i;

/** A URL broken at the end of a line ("…/abs/2607.051" then "55."): joined with no space, so it still leads to its page. */
const URL_BREAK = /(https?:\/\/\S*[^.\s])\n\s*/g;

/** "References" or "Bibliography" on a line of its own, numbered or not; in small capitals pdftotext splits it ("R EFERENCES"). */
const isRefHeading = (l: string) => /^(?:\d+\.?)?(References|Bibliography)$/i.test(l.replace(/\s+/g, ""));

/**
 * A line that starts an entry listed by full names ("Lakshya A Agrawal, Shangyin Tan, …", "Anthropic. Claude Code, …",
 * "ARC Prize Foundation. …"): only capitalized words, up to a comma or a period. A venue ("In International Conference on …",
 * "Advances in Neural …") has a small word in it, so it doesn't start one.
 */
const FULL_NAME_START = /^\s*(?:\p{Lu}[\p{L}.'’-]*\s+){0,4}\p{Lu}[\p{L}'’-]*[,.]\s/u;

/** A line that starts an author-year entry ("Kang, B.; Jie, Z.; …", "Huang, W.-P.; …"). */
const ENTRY_START = /^\s*\p{Lu}[\p{L}'’ -]{0,40}, \p{Lu}[.-]/u;

/**
 * An unnumbered (author-year) reference list, entries in order from 1: an entry starts at a line that opens
 * with a surname and an initial, right after a line that ended the one before ("… PMLR."), and runs to the
 * next. Without numbers, a citation finds its entry by its first author and year (shared/paperrefs.ts).
 */
export function authorYearReferences(lines: string[], start: RegExp = ENTRY_START): Record<number, string> {
  const out: Record<number, string> = {};
  let cur: string[] = [];
  let n = 0;
  let ended = true;
  const close = () => {
    // Its year can come after a long list of authors (52 in one), so it's looked for before the entry is cut short.
    const joined = cur.join("\n").replace(/(\p{Ll})-\n(\p{Ll})/gu, "$1$2").replace(URL_BREAK, "$1").replace(/\s*\n\s*/g, " ").trim();
    if (joined && /\b(?:1[89]|20)\d{2}[a-z]?\./.test(joined)) out[++n] = joined.slice(0, 8000);
    cur = [];
  };
  for (const line of lines) {
    // An appendix after the list ends it: "Appendix A", "A Implementation details", "A. Evaluation Protocol and Scoring",
    // and in small capitals as pdftotext splits them, "A B ENCHMARK C ONSTRUCTION".
    if (SUPPLEMENT.test(line)) {
      if (cur.length > 1 && !/[.]\s*$/.test(cur[cur.length - 1])) cur.pop();
      break;
    }
    if (/^\s*Appendix\b/.test(line) || /^[A-Z](?:\.\d+)?\s+[A-Z][a-z]+(?:\s+[a-z][\w-]*){0,5}\s*$/.test(line) || /^[A-Z]\.\s+[A-Z][a-z]+(?:\s+[A-Za-z][\w-]*){0,6}\s*$/.test(line) || /^(?:[A-Z](?:\.\d+)?\.?\s+)?[A-Z]+ [A-Z][A-Z ]{4,}$/.test(line)) break;
    // Blank lines, page numbers, and an appendix's letter on a line of its own (its title on the next).
    if (!line.trim() || /^\s*\d{1,3}\s*$/.test(line) || /^\s*[A-Z]\s*$/.test(line)) continue;
    if (ended && start.test(line)) close();
    cur.push(line);
    ended = /[.]\s*$/.test(line);
  }
  close();
  return out;
}

/** A PDF's reference list (its kept file's), read once and kept. */
export async function pdfReferences(file: string): Promise<Record<number, string>> {
  const kept = path.join(DIR, `${file}.refs.v6.json`);
  try {
    return JSON.parse(await readFile(kept, "utf8")) as Record<number, string>;
  } catch {}
  const found = assetPath(file);
  if (!found) throw new Permanent("That PDF's file is missing.");
  const refs = referencesInText((await pagesOf(found.file)).join("\f"));
  await mkdir(DIR, { recursive: true });
  await writeFile(kept, JSON.stringify(refs));
  return refs;
}
