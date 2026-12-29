// A paper's own pointers: "[74]" to an entry in its reference list, "Fig. 2" to the figure. Read off the
// paper's text, so a reading can make them links: a reference to its DOI or arXiv page (or a search for
// it), a figure to the PDF's page it's on (or, on a web page, its picture).
import { headingOf } from "./canvas.ts";

const REFS_HEAD = /^(references|bibliography|works cited|literature cited)\b/i;

/** The paper's reference list, by number: "[74] Author, Title…" or "74. Author…", or in order when unnumbered. */
export function referencesOf(paras: string[]): Map<number, string> {
  const out = new Map<number, string>();
  const at = paras.findIndex((p) => REFS_HEAD.test(headingOf(p)?.text ?? ""));
  if (at < 0) return out;
  let next = 1;
  for (let i = at + 1; i < paras.length; i++) {
    if (headingOf(paras[i])) break;
    // One paragraph may hold several entries, run together.
    for (const raw of paras[i].split(/\s+(?=\[\d{1,4}\]\s)/)) {
      const e = raw.trim();
      if (!e) continue;
      const m = /^\[(\d{1,4})\]\s*/.exec(e) ?? /^(\d{1,4})\.\s+(?=\S)/.exec(e);
      const n = m ? Number(m[1]) : next;
      out.set(n, (m ? e.slice(m[0].length) : e).trim());
      next = n + 1;
    }
  }
  return out;
}

/**
 * A reference copied out of a PDF has its web addresses broken where its lines wrapped: "proceedings.neurips. cc/paper/
 * …b952a de25c…-Conference. html.". Each is joined up again: a piece after a break that ends in . / - _ = ? & #, or a
 * piece with any of those inside it, carries the address on; after a dot, only a lowercase piece (an ending like
 * "html", "cc"), so the next sentence ("Accessed …") isn't taken in.
 */
export function mendUrls(entry: string): string {
  return entry.replace(/https?:\/\/\S+(?:\s+\S+)*/g, (run) => {
    const parts = run.split(/\s+/);
    let url = parts[0];
    let k = 1;
    for (; k < parts.length; k++) {
      const next = parts[k];
      const inside = /^[\w%~-]*[\/=?&#-][\w\/=?&#%~.,-]*$/.test(next) && !/^[A-Z][a-z]+[.,]?$/.test(next);
      const carries = /[\/\-_=?&#]$/.test(url) ? /^[\w%~]/.test(next) : /\.$/.test(url) ? /^[a-z][a-z0-9]{0,11}[\/.,]?[\w\/.-]*$/.test(next) : false;
      if (!(inside || carries)) break;
      url += next;
    }
    return [url, ...parts.slice(k)].join(" ");
  });
}

/** Where a reference can be read: its DOI, its arXiv page, a link in it, or else a search for it. */
export function referenceHref(raw: string): string {
  const entry = mendUrls(raw);
  const doi = /\b(10\.\d{4,9}\/[^\s,;"<>]+[^\s,;".<>)\]])/.exec(entry);
  if (doi) return `https://doi.org/${doi[1]}`;
  const arxiv = /arxiv(?:\.org\/(?:abs|pdf)\/|:\s*)(\d{4}\.\d{4,5}|[a-z-]+\/\d{7})/i.exec(entry);
  if (arxiv) return `https://arxiv.org/abs/${arxiv[1]}`;
  const url = /https?:\/\/[^\s<>"]+[^\s<>".,;)\]]/.exec(entry);
  if (url) return url[0];
  return `https://scholar.google.com/scholar?q=${encodeURIComponent(shortAuthors(entry).slice(0, 300))}`;
}

/** Past this many authors, an entry is shown with its first few and "et al.": its title then comes right after. */
const MANY_AUTHORS = 8;
const FIRST_AUTHORS = 3;

/**
 * Where an entry's authors end, and who they are. They end at the first period after a whole word (not an initial,
 * "J."), or at "et al."; by surnames and initials ("Kang, B.; Jie, Z.; and Feng, J. 2018. Policy …"), at the year.
 */
function authorSpan(entry: string): { end: number; bySemicolon: boolean; names: string[] } | null {
  let end = -1;
  for (const m of entry.matchAll(/(\p{L}+)\.(?=\s)/gu)) {
    const word = m[1];
    if (word.length > 1 || word === word.toLowerCase()) {
      end = m.index! + word.length;
      break;
    }
  }
  const year = /;[^;]*?\s((?:1[89]|20)\d{2}[a-z]?)\./u.exec(entry);
  const bySemicolon = !!year && (end < 0 || year.index < end);
  if (bySemicolon) end = entry.lastIndexOf(" ", year!.index + year![0].length - year![1].length - 2);
  if (end < 0) return null;
  const names = entry
    .slice(0, end)
    .replace(/\.$/, "")
    .replace(/,?\s*et al$/, "")
    .split(bySemicolon ? /;\s*(?:and\s+)?/ : /,\s*(?:and\s+)?|\s+and\s+/)
    .filter((n) => n.trim());
  return { end, bySemicolon, names };
}

/** Its authors as shown: all of them, or past eight, the first three and "et al.". */
function shownAuthors(entry: string, a: { end: number; bySemicolon: boolean; names: string[] }): string {
  // A full name's period ends the list; an initial's ("Feng, J.") is its own.
  if (a.names.length <= MANY_AUTHORS) return a.bySemicolon ? entry.slice(0, a.end).trim() : entry.slice(0, a.end).replace(/\.$/, "");
  return `${a.names.slice(0, FIRST_AUTHORS).join(a.bySemicolon ? "; " : ", ")}, et al`;
}

/** An entry with a long list of authors ("Pengfei Zhou, Yixing Ma, … and Yang You. AAAWorld: …", 52 of them, or 200) with its first three and "et al." in their place. */
export function shortAuthors(entry: string): string {
  const a = authorSpan(entry);
  if (!a || a.names.length <= MANY_AUTHORS) return entry;
  return `${shownAuthors(entry, a)}.${entry.slice(a.bySemicolon ? a.end : a.end + 1)}`;
}

/**
 * An entry in its parts, so it can be shown alike whatever its style: its title, its authors (shortened past eight), and
 * the rest (where and when: "arXiv preprint arXiv:2609.21293, 2026b."). Null when it can't be told apart; it's shown as written.
 */
export function entryParts(entry: string): { title: string; authors: string; rest: string } | null {
  const a = authorSpan(entry);
  if (!a) return null;
  let after = entry.slice(a.bySemicolon ? a.end : a.end + 1).trim();
  // By surnames and initials, the year comes before the title: kept for the end.
  let year = "";
  const lead = /^((?:1[89]|20)\d{2}[a-z]?)\.\s*/.exec(after);
  if (a.bySemicolon && lead) (year = lead[1]), (after = after.slice(lead[0].length));
  const stop = /[.?!](?=[\s,]|$)/.exec(after);
  if (!stop) return null;
  let title = after.slice(0, stop[0] === "." ? stop.index : stop.index + 1).trim();
  let rest = after.slice(stop.index + 1).replace(/^[\s.,]+/, "").trim();
  // "Claude Code, 2026a." (an organization's page): the year is where and when, not the title.
  const tail = /,\s*((?:1[89]|20)\d{2}[a-z]?)$/.exec(title);
  if (tail) (title = title.slice(0, tail.index)), (rest = `${tail[1]}. ${rest}`.trim());
  if (year) rest = rest ? `${rest.replace(/\.$/, "")}, ${year}.` : `${year}.`;
  // Not told apart when what came out isn't names and a title: "authors" with words in them ("Huzita, H. Axiomatic
  // development of origami geometry"), or a title that's only a year.
  const words = entry.slice(0, a.end).match(/(?<![\p{L}'’-])\p{Ll}[\p{L}'’-]*/gu) ?? [];
  if (words.some((w) => !/^(?:and|et|al|van|von|de|der|den|del|della|da|di|du|la|le|dos|das|bin|ibn)$/.test(w))) return null;
  if (title.length < 3 || /^\d{4}[a-z]?$/.test(title)) return null;
  return { title, authors: shownAuthors(entry, a), rest };
}

const CAPTION = /^(?:\*\*|_)?(?:Figure|Fig\.?)\s*(\d{1,3})\s*[.:|)\-–—]/i;

/** Each figure by number: the PDF page its caption is on, or (on a web page) its picture. */
export function figuresOf(paras: string[], paraPages: number[] = []): Map<number, { page?: number; src?: string }> {
  const out = new Map<number, { page?: number; src?: string }>();
  paras.forEach((p, i) => {
    const img = /^!\[([^\]]*)\]\(([^)\s]+)\)/.exec(p);
    if (img) {
      const m = CAPTION.exec(img[1]);
      if (m && !out.has(Number(m[1]))) out.set(Number(m[1]), { src: img[2] });
      return;
    }
    const m = CAPTION.exec(p);
    if (m && paraPages[i] && !out.has(Number(m[1]))) out.set(Number(m[1]), { page: paraPages[i] });
  });
  return out;
}

export type Pointer = { kind: "ref"; n: number } | { kind: "fig"; n: number } | { kind: "cite"; name: string; year: string };

const YEAR = String.raw`(?:1[89]|20)\d{2}[a-z]?`;
const NAME = String.raw`\p{Lu}[\p{L}'’-]+`;
/** One author-year citation: "Cui et al. 2025", "Kang, Jie, and Feng 2018", "Kim and Rush 2016". */
const ONE_CITE = new RegExp(String.raw`^(?:(?:e\.g\.|i\.e\.|see|cf\.)[,]?\s+)?(${NAME})(?:(?!;).)*?,?\s(${YEAR})$`, "u");

/** Author-year citations in a piece of text, as [start, end, what] spans: each in "(Hao et al. 2025; Xu et al. 2026)" is its own, as is "Cui et al. (2025)". */
export function citationsIn(text: string): [number, number, Pointer][] {
  const out: [number, number, Pointer][] = [];
  for (const m of text.matchAll(new RegExp(String.raw`\(([^()]*?${YEAR})\)`, "gu"))) {
    let at = m.index! + 1;
    for (const part of m[1].split(";")) {
      const lead = part.length - part.trimStart().length;
      const piece = part.trim();
      const c = ONE_CITE.exec(piece);
      if (c) out.push([at + lead, at + lead + piece.length, { kind: "cite", name: c[1], year: c[2] }]);
      at += part.length + 1;
    }
  }
  for (const m of text.matchAll(new RegExp(String.raw`(${NAME})(?: et al\.| and ${NAME})? \((${YEAR})\)`, "gu")))
    out.push([m.index!, m.index! + m[0].length, { kind: "cite", name: m[1], year: m[2] }]);
  return out.sort((a, b) => a[0] - b[0]);
}

/** The reference list's entry an author-year citation is to: its first author's surname, then the year (with its letter, "2026b"). */
export function citedEntry(refs: Map<number, string>, name: string, year: string): string | undefined {
  const who = bare(name);
  // Its first author: "Kang, B. …" starts with the surname; "Lakshya A Agrawal, Shangyin Tan, …" ends its first name with it.
  const mine = [...refs.values()].filter((e) => bare(e).startsWith(`${who} `) || bare(/^[^,.]*/.exec(e)![0]).split(" ").at(-1) === who);
  const exact = new RegExp(String.raw`\b${year}(?![a-z])`);
  return mine.find((e) => exact.test(e)) ?? (/[a-z]$/.test(year) ? undefined : mine.find((e) => new RegExp(String.raw`\b${year}[a-z]?\b`).test(e)));
}

/** The pointers in a piece of text, as [start, end, what] spans: each number in "[3, 7]" is its own. */
export function pointersIn(text: string): [number, number, Pointer][] {
  const out: [number, number, Pointer][] = [];
  for (const m of text.matchAll(/\[(\d{1,4}(?:\s*[,–-]\s*\d{1,4})*)\]/g)) {
    let at = m.index! + 1;
    for (const part of m[1].split(/(\s*[,–-]\s*)/)) {
      if (/^\d+$/.test(part)) out.push([at, at + part.length, { kind: "ref", n: Number(part) }]);
      at += part.length;
    }
  }
  for (const m of text.matchAll(/\b(?:Figure|Figs?\.)\s*(\d{1,3})\b/g)) out.push([m.index!, m.index! + m[0].length, { kind: "fig", n: Number(m[1]) }]);
  for (const c of citationsIn(text)) if (!out.some(([a, b]) => c[0] < b && a < c[1])) out.push(c);
  return out.sort((a, b) => a[0] - b[0]);
}

/** A PDF's address turned to a page: an arXiv abstract becomes its PDF. */
export function pdfAtPage(url: string, page: number): string {
  const u = url.replace(/arxiv\.org\/abs\//i, "arxiv.org/pdf/").replace(/#.*$/, "");
  return `${u}#page=${page}`;
}

/** Words alone, lowercased: a PDF's selected text and its parsed reference list compared despite line breaks and hyphens. */
const bare = (s: string) => s.toLowerCase().replace(/(\p{L})-\s+(\p{L})/gu, "$1$2").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/**
 * Which entries of a reference list some selected words are in, once they're known to be a reference (the
 * decision model says so, server/index.ts), in the order they're selected: the words
 * are a piece of an entry, or take in the start of one (or several), or start with its number ("[12]").
 * None for words that aren't the list's.
 */
export function referencesSelected(selected: string, refs: Record<number, string>): number[] {
  const s = bare(selected);
  if (s.length < 4) return [];
  const found: { n: number; at: number }[] = [];
  for (const [k, entry] of Object.entries(refs)) {
    const n = Number(k);
    const e = bare(entry);
    const head = e.slice(0, 40).trim();
    let at = -1;
    if (s.length >= 12 && e.includes(s)) at = 0;
    else if (head.length >= 12 && s.includes(head)) at = s.indexOf(head);
    else {
      const num = new RegExp(`(?:^|\\s)${n}\\s+${head.slice(0, 12).trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`).exec(s);
      if (num) at = num.index;
    }
    if (at >= 0) found.push({ n, at });
  }
  return found.sort((a, b) => a.at - b.at || a.n - b.n).map((f) => f.n);
}
