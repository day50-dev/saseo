// A paper's sections, as the outline a reader expects: numbered sections, the subsections in them,
// and the theorems, lemmas and the rest inside those, each proof with what it proves. Worked out
// from the section titles alone; a page whose headings are nested (not numbered) is outlined by how deep each one is.
import { headingOf } from "./canvas.ts";

/** What a statement's title says: "Theorem 1.2." is a Theorem, number 1.2. */
export interface Statement {
  /** As the paper says it: Theorem, Lemma, Definition… */
  word: string;
  /** Short, for a tag: Thm, Lemma, Def… */
  tag: string;
  /** For its color: a result, a definition, an example, or anything else. */
  kind: "result" | "lemma" | "definition" | "example" | "other";
  num: string;
  /** What the title adds after the number, like a citation: "[13], Theorem 5.1". */
  aside?: string;
}

const WORDS: Record<string, [string, Statement["kind"]]> = {
  theorem: ["Thm", "result"],
  proposition: ["Prop", "result"],
  corollary: ["Cor", "result"],
  lemma: ["Lemma", "lemma"],
  claim: ["Claim", "lemma"],
  definition: ["Def", "definition"],
  notation: ["Notation", "definition"],
  construction: ["Construction", "definition"],
  example: ["Ex", "example"],
  exercise: ["Exercise", "example"],
  remark: ["Remark", "other"],
  conjecture: ["Conj", "other"],
  question: ["Question", "other"],
  problem: ["Problem", "other"],
  observation: ["Observation", "other"],
  algorithm: ["Algorithm", "other"],
  fact: ["Fact", "other"],
};

const END_MATTER = /^\s*(acknowledge?ments?|references|bibliography|appendix|appendices|notes|funding|data availability|declarations?|conflicts? of interest)\b/i;

const tidy = (t: string) => t.trim().replace(/[.:]+$/, "").trim();

export function statementOf(title: string): Statement | undefined {
  const m = /^([A-Za-z]+)\s+(\d+(?:\.\d+)*)\.?\s*(.*)$/.exec(title.trim());
  const w = m && WORDS[m[1].toLowerCase()];
  if (!m || !w) return undefined;
  // "([13]*Theorem 5.1)." → "[13], Theorem 5.1"
  const aside = tidy(m[3]).replace(/^\((.*)\)$/, "$1").replace(/\]\*/g, "], ").trim();
  return { word: m[1][0].toUpperCase() + m[1].slice(1).toLowerCase(), tag: w[0], kind: w[1], num: m[2], ...(aside ? { aside } : {}) };
}

/** "2.1. Conventions" is section 2.1, "Conventions". Years ("2020 Mathematics…") aren't sections. */
export function numberedOf(title: string): { num: string; name: string } | undefined {
  const m = /^(\d{1,2}(?:\.\d{1,2})*)\.?\s+(\S.*)$/.exec(title.trim());
  if (!m || statementOf(title)) return undefined;
  return { num: m[1], name: tidy(m[2]) };
}

/** "Proof." proves what came just before it; "Proof of Theorem 1.5." says what it proves. */
export function proofOf(title: string): { of?: string } | undefined {
  const t = tidy(title);
  if (/^proof$/i.test(t)) return {};
  const m = /^proof of (.+)$/i.exec(t);
  return m ? { of: m[1] } : undefined;
}

export type OutlineNode =
  | { kind: "section"; index: number; more: number[]; num: string; name: string; depth: number; children: OutlineNode[] }
  | { kind: "statement"; index: number; more: number[]; statement: Statement; proofs: number[]; provedIn?: string }
  /** A proof of something earlier ("Proof of Theorem 1.5."), where it stands in the paper. */
  | { kind: "proof"; index: number; more: number[]; of: string }
  /** A section with no number, after the first numbered one: Acknowledgements, References. */
  | { kind: "other"; index: number; more: number[]; name: string };

export interface Outline {
  /** What comes before the first numbered section: the title, abstract, key words. */
  front: number[];
  body: OutlineNode[];
}

/**
 * The outline of a page whose headings aren't numbered but are nested (a Wikipedia article: sections,
 * subsections and deeper), by how deep each heading was. Nothing when they're all one level.
 */
function nestedOf(titles: string[], levels: (number | undefined)[]): Outline | undefined {
  const first = levels.findIndex((l) => l !== undefined);
  if (first < 0 || new Set(levels.filter((l) => l !== undefined)).size < 2) return undefined;
  const body: OutlineNode[] = [];
  const open: Extract<OutlineNode, { kind: "section" }>[] = [];
  let last: Extract<OutlineNode, { kind: "section" }> | undefined;
  for (let i = first; i < titles.length; i++) {
    const part = /^(.*\S)\s+\((\d+)\)$/.exec(titles[i].trim());
    if (part && Number(part[2]) > 1 && last && tidy(part[1]) === last.name) {
      last.more.push(i);
      continue;
    }
    const depth = Math.max(1, (levels[i] ?? 2) - 1);
    while (open.length && open[open.length - 1].depth >= depth) open.pop();
    const node = { kind: "section" as const, index: i, more: [] as number[], num: "", name: tidy(titles[i]), depth, children: [] };
    (open.length ? open[open.length - 1].children : body).push(node);
    open.push(node);
    last = node;
  }
  return { front: titles.slice(0, first).map((_, i) => i), body };
}

/** The outline of these titles: a numbered paper's, or a page's nested headings; nothing when neither. */
export function outlineOf(titles: string[], levels: (number | undefined)[] = []): Outline | undefined {
  const first = titles.findIndex((t) => numberedOf(t));
  const tops = titles.filter((t) => numberedOf(t) && !numberedOf(t)!.num.includes(".")).length;
  if (first < 0 || tops < 2) return nestedOf(titles, levels);
  const front = titles.slice(0, first).map((_, i) => i);
  const body: OutlineNode[] = [];
  // The sections open around where we are, outermost first.
  const open: Extract<OutlineNode, { kind: "section" }>[] = [];
  const here = () => (open.length ? open[open.length - 1].children : body);
  const statements = new Map<string, Extract<OutlineNode, { kind: "statement" }>>();
  // A long section is read in parts ("1. Introduction (2)"): each part after the first goes with it.
  let addPart: ((j: number) => void) | undefined;
  let lastTitle = "";
  for (let i = first; i < titles.length; i++) {
    const part = /^(.*\S)\s+\((\d+)\)$/.exec(titles[i].trim());
    if (part && Number(part[2]) > 1 && addPart && part[1] === lastTitle) {
      addPart(i);
      continue;
    }
    const t = part ? part[1] : titles[i];
    lastTitle = t;
    const sec = numberedOf(t);
    if (sec) {
      const depth = sec.num.split(".").length;
      while (open.length && open[open.length - 1].depth >= depth) open.pop();
      const node = { kind: "section" as const, index: i, more: [] as number[], num: sec.num, name: sec.name, depth, children: [] };
      here().push(node);
      open.push(node);
      addPart = (j) => node.more.push(j);
      // "4.1. The proof of Theorem 1.2": where that theorem is proved.
      const proves = /\bproofs? of ([A-Za-z]+)\s+(\d+(?:\.\d+)*)/i.exec(sec.name);
      const of = proves && statements.get(`${proves[1].toLowerCase()} ${proves[2]}`);
      if (of && !of.provedIn) of.provedIn = sec.num;
      continue;
    }
    const st = statementOf(t);
    if (st) {
      const node = { kind: "statement" as const, index: i, more: [] as number[], statement: st, proofs: [] as number[] };
      here().push(node);
      addPart = (j) => node.more.push(j);
      statements.set(`${st.word.toLowerCase()} ${st.num}`, node);
      continue;
    }
    const pr = proofOf(t);
    if (pr) {
      const prev = here()[here().length - 1];
      if (!pr.of && prev?.kind === "statement") {
        prev.proofs.push(i);
        addPart = (j) => prev.proofs.push(j);
        continue;
      }
      const ofKey = pr.of ? /^([A-Za-z]+)\s+(\d+(?:\.\d+)*)/.exec(pr.of) : null;
      const target = ofKey ? statements.get(`${ofKey[1].toLowerCase()} ${ofKey[2]}`) : undefined;
      // Right after what it proves: it's that statement's proof. Elsewhere it stays where the paper put it.
      if (target && prev === target) {
        target.proofs.push(i);
        addPart = (j) => target.proofs.push(j);
      } else {
        if (target && open.length) target.provedIn = open[open.length - 1].num;
        const node = { kind: "proof" as const, index: i, more: [] as number[], of: tidy(pr.of ?? "") };
        here().push(node);
        addPart = (j) => node.more.push(j);
      }
      continue;
    }
    // A section with no number: the end matter stands outside every numbered section; anything else
    // stays where it is.
    if (END_MATTER.test(t)) open.length = 0;
    const node = { kind: "other" as const, index: i, more: [] as number[], name: tidy(t) };
    here().push(node);
    addPart = (j) => node.more.push(j);
  }
  return { front, body };
}

/** Every section index the outline shows, so none is ever lost. */
export function outlineIndexes(o: Outline): number[] {
  const out = [...o.front];
  const walk = (ns: OutlineNode[]) => {
    for (const n of ns) {
      out.push(n.index, ...n.more);
      if (n.kind === "section") walk(n.children);
      if (n.kind === "statement") out.push(...n.proofs);
    }
  };
  walk(o.body);
  return out;
}

/** A heading's line in a table of contents: "2 Data Used in This Study 5", its page number at the end. */
export const CONTENTS_LINE = /^(?:\d{1,2}(?:\.\d{1,2})*|[A-Z])\.?\s+\S.*\D\s+\d{1,3}$/;

/**
 * The paragraphs of a table of contents marked as headings: three or more in a row (other lines of the
 * contents between them) that each end in a page number. They're the contents, not the sections.
 */
export function contentsLines(paras: string[]): Set<number> {
  const out = new Set<number>();
  let run: number[] = [];
  let gap = 0;
  const end = () => {
    if (run.length >= 3) for (const i of run) out.add(i);
    run = [];
    gap = 0;
  };
  paras.forEach((p, i) => {
    const t = (headingOf(p)?.text ?? p).trim();
    if (CONTENTS_LINE.test(t)) {
      if (headingOf(p)) run.push(i);
      gap = 0;
    } else if (++gap > 1) end();
  });
  end();
  return out;
}

export type SectionSpan = { title: string; start: number; end: number; level?: number };

/**
 * A page's sections: the paragraphs from each heading to the next, long ones cut into parts, each
 * with how deep the page put its heading. A heading with nothing of its own before its subsections
 * ("Matrix examples", then "Two-dimensional matrix example") is kept, empty, so they have a parent.
 */
export function sectionsOf(paras: string[], title: string): SectionSpan[] {
  const out: SectionSpan[] = [];
  let cur: SectionSpan = { title, start: 0, end: -1 };
  const contents = contentsLines(paras);
  // "2 Data", then "2.1 Overview": 2.1 is under 2, though a PDF set both at the same size.
  const under = (next: string | undefined) => {
    const a = numberedOf(cur.title)?.num;
    const b = next !== undefined ? numberedOf(next)?.num : undefined;
    return !!a && !!b && b.startsWith(`${a}.`);
  };
  const close = (next?: number, nextTitle?: string) => {
    const level = cur.level !== undefined ? { level: cur.level } : {};
    if (cur.end < cur.start) {
      if (cur.level !== undefined && next !== undefined && (next > cur.level || under(nextTitle))) out.push({ title: cur.title, start: cur.start, end: cur.end, ...level });
      return;
    }
    // Keep each piece of work a size the model can carry whole.
    let size = 0;
    let from = cur.start;
    let part = 1;
    for (let i = cur.start; i <= cur.end; i++) {
      size += paras[i].length;
      if (size > 9000 && i > from) {
        out.push({ title: `${cur.title} (${part++})`, start: from, end: i - 1, ...level });
        from = i;
        size = paras[i].length;
      }
    }
    out.push({ title: part > 1 ? `${cur.title} (${part})` : cur.title, start: from, end: cur.end, ...level });
  };
  paras.forEach((p, i) => {
    const h = contents.has(i) ? undefined : headingOf(p);
    if (h) {
      close(h.level, h.text);
      cur = { title: h.text, start: i + 1, end: i, level: h.level };
    } else cur.end = i;
  });
  close();
  return out;
}
