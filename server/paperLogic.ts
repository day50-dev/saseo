// A paper's logic, read in passes. A paper writes its own structure down: "Lemma 4.", "Proof of
// Lemma 4", "by Lemma 12", "this establishes Theorem 1". So the skeleton and the candidate links are
// read from the text itself, exactly; the model is only asked small questions it can't get wrong
// often: which way a sentence points, what a statement says in plain words, and which results carry
// the headline. A paper with no numbered statements isn't read this way (it's chunked instead).
import type { Endpoint } from "./config.ts";
import { type Chunk, type ChunkLink, type ChunkMap, headingOf } from "../shared/canvas.ts";
import { chatJson } from "./llm.ts";

const KINDS = "Theorem|Lemma|Corollary|Claim|Proposition|Conjecture";
const STATEMENT = new RegExp(`^(?:[A-Z]?\\d+(?:\\.\\d+)*\\.?\\s+)?(${KINDS})\\s+(\\d+(?:\\.\\d+)*)\\b(?:\\s*\\(([^)]{1,80})\\))?`);
const PROOF = /^(?:[A-Z]?\d+(?:\.\d+)*\.?\s+)?(?:(?:An?|The)\s+)?(?:(Alternat(?:e|ive))\s+)?Proof\b/i;
const MENTION = new RegExp(`\\b(${KINDS})[~\\s]+(\\d+(?:\\.\\d+)*)`, "g");

export interface Statement {
  label: string;
  /** Its name in brackets, when the paper gives one: "Valuation property". */
  name: string;
  /** The paragraphs of the statement itself. */
  paras: number[];
  /** Each proof's paragraphs, and whether the paper calls it an alternative. */
  proofs: { paras: number[]; alt: boolean }[];
}

/** A place where the paper, discussing one statement, names another: with the sentence it's in. */
export interface Mention {
  at: string;
  named: string;
  sentence: string;
}

const LIST = new RegExp(`\\b(${KINDS})s\\s+(\\d+(?:\\.\\d+)*(?:\\s*(?:,\\s*and|,|and)\\s*\\d+(?:\\.\\d+)*)+)`, "g");

/** Every statement a text names, where: "Lemma 4", and each of "Lemmas 11, 12 and 13". */
export function namedIn(t: string): { label: string; index: number }[] {
  const out = [...t.matchAll(MENTION)].map((m) => ({ label: `${m[1]} ${m[2]}`, index: m.index }));
  for (const m of t.matchAll(LIST)) for (const n of m[2].match(/\d+(?:\.\d+)*/g) ?? []) out.push({ label: `${m[1]} ${n}`, index: m.index });
  return out.sort((a, b) => a.index - b.index);
}

/** The text of a paragraph without its heading marks. */
const bare = (p: string) => headingOf(p)?.text ?? p;

/** Pass 1: the paper's numbered statements and their proofs, from where the paper starts each. */
export function statementsOf(paras: string[]): Statement[] {
  const out = new Map<string, Statement>();
  let cur: number[] | null = null;
  let last: Statement | null = null;
  paras.forEach((p, i) => {
    const t = bare(p);
    const head = !!headingOf(p);
    const s = STATEMENT.exec(t);
    // A statement starts a heading, or a paragraph with its label and a stop: "Lemma 3. Let…".
    if (s && (head || /^[^.]{0,120}?\b\d+(?:\.\d+)*\s*(?:\([^)]*\))?\s*[.:]/.test(t))) {
      const label = `${s[1]} ${s[2]}`;
      if (!out.has(label)) {
        last = { label, name: (s[3] ?? "").trim(), paras: [i], proofs: [] };
        out.set(label, last);
        cur = last.paras;
        return;
      }
    }
    // A proof starts a heading, or a paragraph that opens "Proof." or "Proof of …": not "The proof contains…".
    if (head ? PROOF.test(t) && t.length < 400 : /^(?:Alternat(?:e|ive)\s+)?Proof(?:\s+(?:of|that)\b[^.]{0,160})?\s*[.:]/.test(t)) {
      // Its target: "Proof that Lemma 4 implies Lemma 3" proves Lemma 3; else the first it names, else the last statement.
      const line = t.replace(/^[A-Z]?\d+(?:\.\d+)*\.?\s+/, "").split(/[.:]\s/)[0];
      const implies = new RegExp(`(${KINDS})\\s+(\\d+(?:\\.\\d+)*)\\s+implies\\s+(${KINDS})\\s+(\\d+(?:\\.\\d+)*)`).exec(line);
      const named = [...line.matchAll(MENTION)].map((m) => `${m[1]} ${m[2]}`);
      const target = implies ? out.get(`${implies[3]} ${implies[4]}`) : named.length ? out.get(named[0]) : last;
      if (target) {
        const proof = { paras: [i], alt: /alternat/i.test(line) };
        target.proofs.push(proof);
        cur = proof.paras;
        return;
      }
    }
    if (head) {
      cur = null;
      return;
    }
    // A statement is its heading and the paragraph or two under it; what follows is the paper talking again.
    if (cur && last && cur === last.paras && cur.length >= 3) cur = null;
    cur?.push(i);
  });
  return [...out.values()];
}

/** Pass 2: every place a statement or its proof names another statement of the paper (not a cited one). */
export function mentionsOf(statements: Statement[], paras: string[]): Mention[] {
  const known = new Set(statements.map((s) => s.label));
  const seen = new Set<string>();
  const out: Mention[] = [];
  for (const s of statements) {
    for (const i of [...s.paras, ...s.proofs.flatMap((p) => p.paras)]) {
      const t = bare(paras[i]);
      for (const m of namedIn(t)) {
        const named = m.label;
        // "[20], Theorem 1" is another paper's theorem.
        if (!known.has(named) || named === s.label || /\[[^\]]*\]\s*,?\s*$/.test(t.slice(Math.max(0, m.index - 20), m.index))) continue;
        if (seen.has(`${s.label}>${named}`)) continue;
        seen.add(`${s.label}>${named}`);
        const dot = t.lastIndexOf(". ", m.index);
        const from = Math.max(dot < 0 ? 0 : dot + 2, m.index - 220, 0);
        const stop = t.indexOf(". ", m.index);
        out.push({ at: s.label, named, sentence: t.slice(from, stop < 0 ? Math.min(t.length, m.index + 220) : Math.min(stop + 1, m.index + 220)).trim() });
      }
    }
  }
  return out;
}

const DIRECTION = `Each item below is a sentence from a paper, written where the paper discusses statement A, that names
statement B. Say what the sentence tells about how they rest on each other.

Answer with one of:
- "A uses B": A, or its proof, relies on B ("by Lemma 12", "using Theorem 5", "apply Lemma 21").
- "B uses A": B follows from A ("this establishes Theorem 1", "Lemma 4 implies Lemma 3" said of A = Lemma 4).
- "none": B is only named: what remains to prove, a comparison, a remark, a plan for later.

Return JSON only: {"answers": ["A uses B" | "B uses A" | "none", ...]}, one per item, in order.`;

/** Pass 3a: which way each mention points, asked a batch at a time, as links: from what uses to what it uses. */
export async function directions(llm: Endpoint, mentions: Mention[], ask = chatJson): Promise<ChunkLink[]> {
  const links: ChunkLink[] = [];
  for (let i = 0; i < mentions.length; i += 20) {
    const batch = mentions.slice(i, i + 20);
    const r = await ask<{ answers?: unknown[] }>(llm, [
      { role: "system", content: DIRECTION },
      { role: "user", content: batch.map((m, k) => `${k + 1}. A = ${m.at}, B = ${m.named}: “${m.sentence}”`).join("\n") },
    ]).catch(() => ({ answers: [] }));
    batch.forEach((m, k) => {
      const a = String(r.answers?.[k] ?? "").toLowerCase();
      if (a.startsWith("a uses")) links.push({ from: m.at, to: m.named, kind: "depends on", why: m.sentence.slice(0, 90) });
      else if (a.startsWith("b uses")) links.push({ from: m.named, to: m.at, kind: "depends on", why: m.sentence.slice(0, 90) });
    });
  }
  // One line per pair, the first the paper gives.
  const seen = new Set<string>();
  return links.filter((l) => !seen.has(`${l.from}>${l.to}`) && seen.add(`${l.from}>${l.to}`) && !seen.has(`${l.to}>${l.from}`));
}

const GISTS = `Below are numbered statements from a paper, each with its text. For each, say in plain words what it says,
so a newcomer can follow: at most 16 words, nothing the text doesn't say. Start with what it says, not "It says" or
"This lemma". Name things by their words in the paper (simplex, support function, cycle), never "a certain map" or
"the named group"; no symbols a newcomer couldn't read.

Return JSON only: {"gists": ["...", ...]}, one per statement, in order.`;

/** Pass 3b: each statement in plain words, a batch at a time. */
export async function gistsOf(llm: Endpoint, statements: Statement[], paras: string[], ask = chatJson): Promise<string[]> {
  const out: string[] = [];
  for (let i = 0; i < statements.length; i += 10) {
    const batch = statements.slice(i, i + 10);
    const r = await ask<{ gists?: unknown[] }>(llm, [
      { role: "system", content: GISTS },
      { role: "user", content: batch.map((s, k) => `${k + 1}. ${s.label}${s.name ? ` (${s.name})` : ""}: ${s.paras.map((p) => bare(paras[p])).join(" ").slice(0, 700)}`).join("\n\n") },
    ]).catch(() => ({ gists: [] }));
    batch.forEach((_, k) => out.push(typeof r.gists?.[k] === "string" ? (r.gists[k] as string).replace(/\s+/g, " ").trim().slice(0, 200) : ""));
  }
  return out;
}

const SPINE = `Below is a paper's opening, its numbered statements (each with what it says), and its sections. Say
what carries its headline, so a reader sees its spine before its details.

Return JSON only:
{"what": {"name": "2 to 6 words", "words": "at most 16 plain words: what the paper shows"},
 "main": "the label of its main result, as listed",
 "routes": [{"name": "2 to 5 words: the way this gets there", "via": "a label"}],
 "sections": [{"title": "as listed", "gist": "at most 16 plain words: what it's for"}]}
- main: the result the paper is about, usually stated first and proved last.
- routes: the results that each get to the main result on their own, as the paper says (for instance two different
  proofs of it). None when the main result is proved directly. Only labels from the list.
- sections: only the ones listed under "Sections with no statements".`;

/** Pass 3c: the paper's spine (its main result and the routes to it), and what its plain sections are for. */
export async function spineOf(
  llm: Endpoint,
  title: string,
  opening: string,
  statements: { label: string; gist: string }[],
  prose: string[],
  outline: string[],
  ask = chatJson,
): Promise<{ what: { name: string; words: string }; main: string; routes: { name: string; via: string }[]; sections: Map<string, string> }> {
  const r = await ask<Record<string, unknown>>(llm, [
    { role: "system", content: SPINE },
    {
      role: "user",
      content: `Paper: ${title}\n\nOpening:\n${opening.slice(0, 3500)}\n\nStatements:\n${statements.map((s) => `${s.label}: ${s.gist}`).join("\n")}\n\nIts sections, with the statements in each:\n${outline.join("\n")}\n\nSections with no statements:\n${prose.join("\n")}`,
    },
  ]).catch(() => ({}) as Record<string, unknown>);
  const str = (v: unknown, n: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, n) : "");
  const labels = new Set(statements.map((s) => s.label));
  const w = (r.what && typeof r.what === "object" ? r.what : {}) as Record<string, unknown>;
  const main = labels.has(str(r.main, 40)) ? str(r.main, 40) : (statements.find((s) => /^Theorem/.test(s.label))?.label ?? statements[0]?.label ?? "");
  const routes = (Array.isArray(r.routes) ? r.routes : [])
    .map((v) => (v && typeof v === "object" ? (v as Record<string, unknown>) : {}))
    .map((v) => ({ name: str(v.name, 60), via: str(v.via, 40) }))
    .filter((v) => v.name && labels.has(v.via) && v.via !== main)
    .slice(0, 4);
  const sections = new Map<string, string>();
  for (const v of Array.isArray(r.sections) ? r.sections : []) {
    const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
    if (str(o.title, 120)) sections.set(str(o.title, 120), str(o.gist, 200));
  }
  return { what: { name: str(w.name, 80) || title, words: str(w.words, 200) }, main, routes, sections };
}

/** A heading of the paper's text, not a statement's or a proof's. */
const sectionHead = (p: string) => {
  const h = headingOf(p);
  return h && !STATEMENT.test(h.text) && !PROOF.test(h.text) ? h : undefined;
};

/** The paper's sections, each from its heading to the next one, at any level. */
function sectionsOf(paras: string[]): { title: string; level: number; from: number; to: number }[] {
  const out: { title: string; level: number; from: number; to: number }[] = [];
  paras.forEach((p, i) => {
    const h = sectionHead(p);
    if (!h) return;
    if (out.length) out.at(-1)!.to = i;
    out.push({ title: h.text, level: h.level, from: i, to: paras.length });
  });
  return out;
}

/**
 * The prose around the logic: sections with no statement in them (an overview, related work, a remark),
 * each with the subsections under it. The abstract, acknowledgments and references are left out.
 */
export function proseSections(paras: string[], statements: Statement[]): { title: string; from: number; to: number }[] {
  const taken = new Set(statements.flatMap((s) => [...s.paras, ...s.proofs.flatMap((p) => p.paras)]));
  const out: { title: string; level: number; from: number; to: number }[] = [];
  for (const s of sectionsOf(paras)) {
    let has = false;
    for (let i = s.from; i < s.to; i++) if (taken.has(i)) has = true;
    const last = out.at(-1);
    if (has) continue;
    // A subsection of the prose before it is part of it.
    if (last && last.to === s.from && s.level > last.level) last.to = s.to;
    else out.push({ ...s });
  }
  const words = (s: { from: number; to: number }) => paras.slice(s.from + 1, s.to).reduce((n, p) => n + p.length, 0);
  return out
    .filter((s) => !/^(abstract|references|bibliography|acknowledg|appendix)/i.test(s.title.replace(/^[A-Z]?\d+(?:\.\d+)*\.?\s*/, "")) && words(s) >= 300)
    .map(({ title, from, to }) => ({ title, from, to }));
}

/** Each section with the statements in it, as the paper groups them: "Part I A Homological Algebra Proof: Lemma 3, … Theorem 14". */
export function outlineOf(paras: string[], statements: Statement[]): string[] {
  return sectionsOf(paras)
    .filter((s) => s.level <= 3)
    .map((s) => {
      // A section runs until the next of its level or higher.
      const all = sectionsOf(paras);
      const next = all.find((x) => x.from > s.from && x.level <= s.level);
      const to = next ? next.from : paras.length;
      const inside = statements.filter((x) => x.paras[0] > s.from && x.paras[0] < to).map((x) => x.label);
      return `${"  ".repeat(Math.max(0, s.level - 2))}${s.title}${inside.length ? `: ${inside.join(", ")}` : ""}`;
    });
}

/** All the passes: a paper's statements as chunks, linked where the paper says one rests on another. Null when it numbers too few. */
export async function paperLogic(
  llm: Endpoint,
  title: string,
  paras: string[],
  pageOf: (para: number) => number,
  ask = chatJson,
): Promise<ChunkMap | null> {
  const statements = statementsOf(paras);
  if (statements.length < 3) return null;
  const [links, gists] = await Promise.all([directions(llm, mentionsOf(statements, paras), ask), gistsOf(llm, statements, paras, ask)]);
  const prose = proseSections(paras, statements);
  const firstStatement = Math.min(...statements.map((s) => s.paras[0]));
  const opening = paras.slice(0, Math.min(firstStatement, 40)).map(bare).join("\n").slice(0, 3500);
  const spine = await spineOf(
    llm,
    title,
    opening,
    statements.map((s, i) => ({ label: s.label, gist: gists[i] })),
    prose.map((p) => p.title),
    outlineOf(paras, statements),
    ask,
  );
  const routed = new Set(spine.routes.map((r) => r.via));
  const chunks: Chunk[] = statements.map((s, i) => ({
    id: s.label,
    label: s.label,
    title: s.name ? `${s.label}: ${s.name}` : s.label,
    gist: gists[i],
    kind: s.label.split(" ")[0].toLowerCase(),
    role: s.label === spine.main ? "main" : routed.has(s.label) ? "route" : "step",
    paras: [...s.paras, ...s.proofs.flatMap((p) => p.paras)],
    section: "",
    page: pageOf(s.paras[0]),
    proofs: s.proofs.map((p) => pageOf(p.paras[0])),
    words: s.paras.map((p) => bare(paras[p])).filter((p) => p && !(STATEMENT.test(p) && p.length < 60)).slice(0, 4).map((p) => p.slice(0, 1500)),
  }));
  prose.forEach((p, i) =>
    chunks.push({
      id: `x${i + 1}`,
      title: p.title.replace(/^[A-Z]?\d+(\.\d+)*\.?\s*/, ""),
      gist: spine.sections.get(p.title) ?? "",
      kind: "context",
      role: "context",
      paras: Array.from({ length: p.to - p.from }, (_, k) => p.from + k),
      section: p.title,
      page: pageOf(p.from),
      words: paras.slice(p.from + 1, p.to).filter((x) => !headingOf(x)).slice(0, 6).map((x) => x.slice(0, 1500)),
    }),
  );
  // The spine: each route gets to the main result.
  const spineLinks: ChunkLink[] = spine.routes.map((r) => ({ from: spine.main, to: r.via, kind: "depends on", why: r.name }));
  const all = [...spineLinks, ...links.filter((l) => !spineLinks.some((s) => s.from === l.from && s.to === l.to))];
  return { what: spine.what, chunks, links: all, threads: [], paper: true, main: spine.main, routes: spine.routes };
}
