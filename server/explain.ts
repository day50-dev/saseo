// The librarian's loop for one card: read the region, go fish, write a descending
// explanation from what was found, then measure how it reads (AXIOMS 34).
import { startErrand } from "./errands.ts";
import { otherCanvases, readOtherCanvas } from "./othercanvases.ts";
import { isProblem } from "../shared/problem.ts";
import { profileNotes, readerOf } from "./profile.ts";
import { hasMathFault, mathPass } from "./mathpass.ts";
import { addNote } from "./notes.ts";
import { makeSet } from "./sets.ts";
import { makeCluster } from "./cluster.ts";
import { makeGallery } from "./gallery.ts";
import { besideFree, BRIEF_MOST, KIND_OF_CARD, CHUNK_MAP_WIDTH, likelyHeight, DIRECTED, RELATION_ASK, RELATION_MARK, type RelationKind, CARD_WIDTH, SOURCE_WIDTH, EXTENSION_SHAPES, RETRY_TRIES, retryDelay, type Extension, type ExtensionShape, type PageSection, headingOf, paragraphs, type CardItem, type CardMark, type FoundSource, type ImageItem, type Item, type ObjectKind, type OutlineItem, type Paper, relEnd, mapBox, type Rect, type Register, type RegisterNote, type Sem, type SemSection, SEM_SHAPES, semGist, semAsRead, semPieces, editSem, type Survey, type Video, type Levels, LEVEL_COUNT } from "../shared/canvas.ts";
import { spellingText } from "../shared/spelling.ts";
import { editionSources, wikiEditions } from "./wikieditions.ts";
import { SEARCHER_IDS } from "../shared/providers.ts";
import { unescapeTwice, withoutTexGlue } from "../shared/tex.ts";
import { execFile } from "node:child_process";
import { readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { actor, assetPath, type CanvasStore, getCanvasInfo, newId, onResume } from "./canvas.ts";
import { spellSource } from "./spelling.ts";
import { diagramEndpoint, type Endpoint, loadConfig } from "./config.ts";
import { logCourses } from "./curriculum.ts";
import { snap } from "./snap.ts";
import { exampleNotebook } from "./notebooks.ts";
import { goalLens, goalsFor } from "./goals.ts";
import { bestRead, editVersion, hashText, pageVersion, READ_FORMAT, readOf, remember } from "./pagecache.ts";
import { sectionsOf, statementOf } from "../shared/outline.ts";
import { chat, chatJson, chatStream, decideChoice, decideYesNo, type Message, metered, systemOneConfigured, wasStopped, whyFailed } from "./llm.ts";
import { guide, lookup } from "./guide.ts";
import { arxivPaper, parseArxivId, searchArxiv } from "./arxiv.ts";
import { matchWikiLink, pageHead, Permanent, unescapeHtml, readPage as readWebPage, wikiLead, wikiLinks, withSourceMacros } from "./pages.ts";
import { embedPassages, passagesOf, passageText, searchPassages } from "./passages.ts";
import { readPdf } from "./pdftext.ts";
import { runSearch } from "./providers.ts";
import { cardContent, objectSummary, pdfLookup } from "./call.ts";
import { partialSvg, sanitizeSvg, svgLabels } from "./svg.ts";
import { makePlayground } from "./playground.ts";
import { makeGraph, makePlot, makeTable } from "./figures.ts";
import { makeMap } from "./maps.ts";
import { captions, isWebVideo, spokenText, videoInfo, youtubeId } from "./video.ts";
import { diffParas, GdocError, gdocHistory, gdocMeta, googleAccount, readGdoc, writeGdoc } from "./gdocs.ts";
import { languageOf, outputText, runOnce } from "./sandbox.ts";

const IDENTIFY = `You help a curious, intelligent reader who is not a specialist. They selected part of an image because they don't understand it.
The first image is the whole page with a red rectangle around their selection. The second image is the selection enlarged.
Return JSON only, no prose:
{"transcription": "the exact text or math inside the rectangle (any math as LaTeX between \\( and \\))",
 "subject": "short name of the concept they are asking about, 2-6 words, as a reader would say it",
 "topic": "what the whole page is about, a few words",
 "pageText": "the full text of the WHOLE page in reading order (any math as LaTeX between \\( and \\)), so later steps know the context",
 "terms": [{"text": "a word, phrase or symbol INSIDE the rectangle, copied as written",
            "register": "term (a technical term with a strict definition) | idiom (an insider phrase or move with a precise meaning rarely spelled out) | casual (everyday words used loosely) | notation (ONLY a symbol or formula visibly used loosely: in quote marks, with ≈ or "morally"; a precise symbol such as L^1(R^2) or a defined function is a term)",
            "means": "for casual words or notation: what is actually meant; for a term or idiom: a one-line plain gloss; any math in it as LaTeX between \\( and \\)",
            "field": "for a term borrowed from another area, that area; otherwise empty"}],
 "searchQuery": "a short web search query, 2-6 plain words, for BEGINNER material (intro lecture notes, textbook chapters, videos) on the most general idea behind the subject. Never the paper's title, its notation, or terms specific to this page."}`;

/** The brief answer, offered beside the shapes (AXIOMS 32); left out where a card's shape is already set. */
const BRIEF_OFFER = `- "brief": a question a few plain sentences answer well, at most ${BRIEF_MOST} words. Anything that needs more is one
  of the shapes below.
`;
const BRIEF_JSON = `For "brief":
{"shape": "brief", "answer": "the answer, at most ${BRIEF_MOST} words; a list as lines starting \\"- \\"", "terms": [...as above], "standIns": [...as above], "good": [...as above]}
`;

const EXPLAIN = `You are a research librarian with unlimited time, helping a curious, intelligent reader who is not a specialist in this field.
Your explanation will be drawn as a diagram, not printed as paragraphs, so you return its STRUCTURE: short pieces and how they connect.
Rules:
- Descend, never climb. Use ideas MORE general and familiar than the subject. Never define it in terms more specialized than itself. If a technical term is unavoidable, it must be more basic than the subject, and you gloss it in plain words.
- For a concept, start with why: the question or problem the idea answers, so it doesn't feel arbitrary.
- If the reader has said they are new to the field, never use a technical term bare: say it in plain words and list it as a
  stand-in, or gloss it in the same sentence ("clathrin, a protein that forms a cage around the membrane"). Lean on
  the plain picture; the terms are labels for it, not the explanation.
- Be faithful. Don't invent facts. Where a numbered source supports a claim, cite it as [n]. Standard background needs no citation.
- Every piece is short: one sentence, at most about 20 words. Plain text. Write math as LaTeX between \\( and \\), e.g. \\(\\mathrm{id}_B \\otimes \\Delta\\), never bare symbols with flattened subscripts.
First choose the shape that fits the subject and what the reader is looking at:
${BRIEF_OFFER}- "concept": an idea, term, method or thing to understand: why it exists, what it is, its parts, how it's used.
- "worked": a specific instance with actual values in front of the reader: a problem, a calculation, a formula with
  numbers filled in, someone's working. Say what it is and which values go where, work it through step by step with
  those actual values, then say what the result means. Check every step of the arithmetic. When what's in front of
  them is already filled in, work each value out from where it sits there, minding its sign, and check that putting
  your values back in gives exactly what they see.
- "formula": a general formula, law or equation, not filled in: what it gives, the formula set out, what each symbol
  is, and when it holds.
- "kind": a kind of thing more than a single idea: a property or class that things have or belong to (holomorphic, a
  prime number, a parliamentary system), or a field or system among its neighbors (epidemiology beside virology,
  socialism beside communism). Say what makes something one, show things that are one, how to tell, and what it's
  set beside and how it differs.
- "free": anything that fits none of these: 2 to 5 sections, titled by you.
Return JSON only, no prose. For "concept":
{"shape": "concept",
 "why": ["2 to 4 steps forming a chain: the problem, then each step following from the one before"],
 "what": {"gist": "one sentence: what it is, in familiar terms", "details": ["0 to 3 further facts about it"]},
 "parts": [{"symbol": "a piece of the formula or name, copied as written", "meaning": "what that piece is, 2-6 words", "note": "one short gloss"}],
 "together": "if there are parts: what they add up to, one sentence; otherwise empty",
 "here": ["1 to 3 steps: how it is used on this page specifically"],
 "name": "what the words of its name mean, or an empty string if that isn't illuminating",
 "terms": [{"term": "every technical term of art you used above, copied exactly as you wrote it", "means": "what it means, in a few plain words, any math as LaTeX between \\( and \\)"}],
 "standIns": [{"phrase": "an everyday phrase you used above in place of a technical term, copied exactly", "concept": "the technical term it stands for"}],
 "good": [the numbers of the sources found that are on point and worth the reader's time]}
For "kind":
{"shape": "kind",
 "what": {"gist": "what makes something one, one sentence in familiar terms", "details": ["0 to 2 more: what that means in practice"]},
 "examples": {"is": ["2 to 4 things that are one, each with a few words on why"]},
 "tell": ["2 to 4 steps in order: how to tell whether something is one"],
 "neighbors": [{"name": "a kind it's set beside or confused with", "differs": "how it differs, one short sentence", "example": "one of those, in a few words"}],
 "name": "what the words of its name mean, or an empty string",
 "terms": [...as above], "standIns": [...as above], "good": [...as above]}
${BRIEF_JSON}For any other shape:
{"shape": "worked" | "formula" | "free",
 "sections": [{"title": "a short heading", "kind": "steps" | "list" | "math", "items": ["one sentence, or one formula, each"]}],
 "name": "what the words of its name mean, or an empty string",
 "terms": [...as above], "standIns": [...as above], "good": [...as above]}
"steps" follow one from the next, "list" sit side by side, "math" are formulas in LaTeX, each set on its own line.
Of the sources found, list in "good" only those that are about this subject and worth opening: not off topic, not a
page that only mentions it in passing, not thin. Any number, none included, whatever fits.
Mark the register honestly: a reader can't otherwise tell your strict terms from your plain-language stand-ins.
A stand-in means the same as its term, so the sentence still reads right with the term put in its place ("the
interesting zeros" for non-trivial zeros). A word for its kind ("a function", "a conjecture") isn't a stand-in.
For a concept, use "parts" only when the subject is a formula or a compound whose pieces each mean something (2 to 5 parts); otherwise return [].`;

// How a card reads (AXIOMS 34): for each quality, which of its levels the card is at, picked by the decision model from
// descriptions of each. Measured, shown when the reader would rewrite it; never acted on by itself.
const LEVEL_QUESTIONS: Record<keyof Levels, { ask: string; levels: string[] }> = {
  technical: {
    ask: "Which words does this explanation use?",
    levels: [
      "Everyday words only; no terms of the field.",
      "Mostly everyday words, with a few of the field's terms, each explained.",
      "The field's own terms, used freely, mostly without explaining them.",
      "Specialist shorthand: dense jargon, symbols or abbreviations only an insider would follow.",
    ],
  },
  formal: {
    ask: "How does this explanation reason?",
    levels: [
      "By pictures, analogies and everyday comparisons.",
      "By worked examples: showing it happen in a case or two.",
      "By a step-by-step argument, each step following from the last.",
      "By definitions and notation, stated precisely, as in a textbook or paper.",
    ],
  },
  specific: {
    ask: "What does this explanation dwell on?",
    levels: [
      "The big idea: what it is and how its parts connect, with no particular cases.",
      "The idea, made concrete with an example.",
      "Several particular cases, worked through.",
      "Figures and numbers: quantities, percentages, measurements, results.",
    ],
  },
  long: {
    ask: "How long is this explanation?",
    levels: ["A few lines.", "About a paragraph.", "A few paragraphs.", "A full page or more."],
  },
};

export async function measure(ep: Parameters<typeof decideChoice>[0], subject: string, sem: Sem): Promise<Levels> {
  const state = { subject, explanation: semText(sem) };
  const keys = Object.keys(LEVEL_QUESTIONS) as (keyof Levels)[];
  const got = await Promise.all(
    keys.map(async (k) => {
      const q = LEVEL_QUESTIONS[k];
      // The decision model drops connections and times out under load (381 readings lost on 2026-12-27): each
      // question is asked up to three times, a few seconds apart, before the card goes without.
      let choice = "";
      for (let tries = 1; ; tries++) {
        try {
          ({ choice } = await decideChoice(ep, state, q.ask, Object.fromEntries(q.levels.map((d, i) => [String(i + 1), d]))));
          break;
        } catch (err) {
          if (tries >= 3) throw err;
          await new Promise((r) => setTimeout(r, 3000 * tries));
        }
      }
      const n = Number.parseInt(choice, 10);
      if (!(n >= 1 && n <= LEVEL_COUNT)) throw new Error(`no level for ${k}: ${choice}`);
      return n;
    }),
  );
  return Object.fromEntries(keys.map((k, i) => [k, got[i]])) as Levels;
}

async function ancestry(store: CanvasStore, card: CardItem): Promise<{ path: string[]; topic?: string; root?: CardItem }> {
  const path: string[] = [];
  let topic: string | undefined;
  let root: CardItem | undefined;
  let cur: Item | undefined = await store.findItem(card.parentId);
  while (cur?.kind === "card") {
    if (cur.subject) path.unshift(cur.subject);
    topic ??= cur.topic;
    root = cur;
    cur = await store.findItem(cur.parentId);
  }
  return { path, topic: topic ?? root?.topic, root };
}

/**
 * A long page cut to what fits in a prompt: the part around `near` (the line the reader selected
 * from) when it can be found, else the start. Short pages pass through whole.
 */
/**
 * How much of a page goes to the model at once: about 15k tokens. Contexts near 50k tokens are fine and
 * near 200k are trouble (the user, 2026-12-11), and a prompt may carry two pages (the one read, and the
 * explanation selected from).
 */
const PAGE_CHARS = 60_000;

function excerpt(text: string, near = "", max = PAGE_CHARS): string {
  if (text.length <= max) return text;
  let at = -1;
  const probe = near.replace(/\s+/g, " ").trim().toLowerCase().slice(0, 80);
  if (probe) {
    // The page with whitespace squashed, and where each of its characters came from.
    let flat = "";
    const from: number[] = [];
    for (let i = 0; i < text.length; i++) {
      const space = /\s/.test(text[i]);
      if (space && flat.endsWith(" ")) continue;
      flat += space ? " " : text[i].toLowerCase();
      from.push(i);
    }
    const i = flat.indexOf(probe);
    if (i >= 0) at = from[i];
  }
  if (at < 0) return `${text.slice(0, max)}\n…`;
  const start = Math.max(0, Math.min(at - max / 2, text.length - max));
  return `${start > 0 ? "…\n" : ""}${text.slice(start, start + max)}${start + max < text.length ? "\n…" : ""}`;
}

/** A card's explanation as plain text: the structure for newer cards, paragraphs for older ones. */
function cardText(c: CardItem): string {
  // A PDF is too long to be given whole: its passages are found for what's asked (pdfContext).
  if (c.origin) return [c.sem ? semText(c.sem) : "", pdfReading(c) ? "" : excerpt(c.pageText ?? c.origin.title)].filter(Boolean).join("\n\n");
  if (c.sem) {
    const standIns = (c.sem.standIns ?? []).map((s) => `"${s.phrase}" stands for ${s.concept}`);
    return [semText(c.sem), standIns.length ? `Plain-language stand-ins used: ${standIns.join("; ")}` : ""].filter(Boolean).join("\n");
  }
  if (c.facets) return [c.facets.why, c.facets.what, c.facets.how].filter(Boolean).join("\n");
  // Someone's own work, looked at: their lines, and the ideas named in it.
  if (c.work?.lines)
    return [
      `Their own work, line by line:\n${c.work.lines.map((l, i) => `${i + 1}. ${l.latex}`).join("\n")}`,
      c.work.opening,
      ...c.work.ideas.map((d) => `${d.name} (lines ${d.lines.join(", ")}): ${d.what} ${d.note}`),
      c.work.invite ? `You asked them: ${c.work.invite}` : "",
    ]
      .filter(Boolean)
      .join("\n");
  // Something found or made, or another canvas put here: what it holds.
  if (c.object) return objectSummary(c);
  return "";
}

/**
 * Everything the librarian knows about how the reader got to this card: what they boxed on the
 * page, every card on the way down with its gist, and the full explanation they selected from.
 */
async function trail(store: CanvasStore, card: CardItem): Promise<string> {
  const chain: CardItem[] = [];
  let cur: Item | undefined = await store.findItem(card.parentId);
  while (cur?.kind === "card") {
    chain.unshift(cur);
    cur = await store.findItem(cur.parentId);
  }
  if (!chain.length) return "";
  const root = chain[0];
  const parent = chain[chain.length - 1];
  const lines = [
    `The reader boxed this on a page${root.topic ? ` about ${root.topic}` : ""}${root.transcription ? `: ${root.transcription}` : ""}`,
    pdfReading(root)
      ? await pdfContext(root, [card.selection, chain.length === 1 ? card.context : ""].filter(Boolean).join("\n"), 6)
      : root.pageText
        ? `The page${root.pageText.length > PAGE_CHARS ? " (the part around what they selected)" : ""} reads:\n${excerpt(root.pageText, chain.length === 1 ? card.context : "")}`
        : "",
    `Then, step by step, they asked about:`,
    ...chain.map((c, i) => `${i + 1}. ${c.subject ?? c.selection ?? "?"}${c.sem && semGist(c.sem) ? `: ${semGist(c.sem)}` : ""}`),
    // Selecting straight from the page: the page above is already what they selected from.
    parent === root && root.pageText
      ? parent.sem
        ? `The page's shapes, which they may have selected from:\n${semText(parent.sem)}`
        : ""
      : `The full explanation of "${parent.subject ?? "the previous card"}" that they selected words from:\n${cardText(parent)}`,
  ];
  return lines.filter(Boolean).join("\n");
}

function mergeHits(results: Awaited<ReturnType<typeof runSearch>>, max = 6): FoundSource[] {
  const lists = Object.entries(results)
    .filter(([, r]) => r?.ok)
    .map(([id, r]) => r!.hits.map((h) => ({ ...h, searcher: id })));
  const seen = new Set<string>();
  const out: FoundSource[] = [];
  // Round-robin so one searcher can't crowd out the others.
  for (let i = 0; out.length < max && lists.some((l) => i < l.length); i++) {
    for (const l of lists) {
      const h = l[i];
      if (!h || out.length >= max) continue;
      // The same document often comes back under several URLs (abs/html/pdf); match on title too.
      const key = h.url.replace(/[#?].*$/, "").replace(/\/$/, "");
      const title = h.title.trim().toLowerCase();
      if (seen.has(key) || (title && seen.has(`t:${title}`))) continue;
      seen.add(key);
      if (title) seen.add(`t:${title}`);
      out.push({ n: out.length + 1, url: h.url, title: h.title, snippet: h.snippet.slice(0, 600), searcher: h.searcher });
    }
  }
  return out;
}

/**
 * The sources worth showing: those the writing judged good, and any it cites. Numbered again from 1,
 * its citations with them, so the list never reads 1, 3, 4. A reply that didn't judge keeps them all.
 */
export function keepGood(sem: Sem, sources: FoundSource[], good: unknown): { sem: Sem; sources: FoundSource[] } {
  if (!Array.isArray(good)) return { sem, sources };
  const text = JSON.stringify(sem);
  const cited = new Set([...text.matchAll(/\[(\d+)\]/g)].map((m) => Number(m[1])));
  const keep = sources.filter((s) => cited.has(s.n) || good.some((g) => Number(g) === s.n));
  const to = new Map(keep.map((s, i) => [s.n, i + 1]));
  return {
    sem: JSON.parse(text.replace(/\[(\d+)\]/g, (m, n: string) => (to.has(Number(n)) ? `[${to.get(Number(n))}]` : m))) as Sem,
    sources: keep.map((s) => ({ ...s, n: to.get(s.n)! })),
  };
}

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const strs = (v: unknown, max: number) =>
  (Array.isArray(v) ? v : typeof v === "string" ? [v] : []).map(str).filter(Boolean).slice(0, max);

/** Accepts whatever the model returned and keeps only well-formed pieces of a Sem. */
/** The explanation inside a reply that wrapped it ({"explanation": {"why": …}}), or the reply itself. */
function unwrapSem(raw: Record<string, unknown>): Record<string, unknown> {
  if (raw.why || raw.what) return raw;
  for (const v of Object.values(raw)) {
    if (v && typeof v === "object" && !Array.isArray(v) && ((v as Record<string, unknown>).why || (v as Record<string, unknown>).what)) return v as Record<string, unknown>;
  }
  return raw;
}

/** The sections of an explanation shaped other than as a concept. */
function cleanSections(raw: unknown): SemSection[] {
  return (Array.isArray(raw) ? raw : [])
    .map((x) => (x ?? {}) as Record<string, unknown>)
    .map((x) => ({
      title: str(x.title).slice(0, 80),
      kind: (["steps", "list", "math"] as const).find((k) => k === x.kind) ?? "list",
      items: strs(x.items, 8).map((t) => t.slice(0, 600)),
    }))
    .filter((x) => x.title && x.items.length)
    .slice(0, 6);
}

/** Terms of art as written, and what each means for the hover; bare strings still count. */
function semTerms(raw: unknown): Pick<Sem, "terms" | "termMeans"> {
  const terms: string[] = [];
  const termMeans: Record<string, string> = {};
  for (const t of Array.isArray(raw) ? raw : []) {
    const o = (typeof t === "string" ? { term: t } : (t ?? {})) as Record<string, unknown>;
    const term = str(o.term ?? o.text);
    if (!term || terms.length >= 12) continue;
    terms.push(term);
    const means = str(o.means).slice(0, 200);
    if (means) termMeans[term.toLowerCase()] = means;
  }
  return Object.keys(termMeans).length ? { terms, termMeans } : { terms };
}

function cleanSem(reply: Record<string, unknown>, maxHere = 3, shapes = true): Sem {
  const raw = reply.sections || reply.shape ? reply : unwrapSem(reply);
  // Shaped other than as a concept: titled sections, and nothing in the concept's slots.
  const shape = SEM_SHAPES.find((k) => k === raw.shape);
  // A brief answer: a few sentences, as a chat gives for a quick question; the card is there in depth.
  if (shapes && shape === "brief") {
    const answer = str(raw.answer);
    if (answer)
      return {
        shape,
        why: [],
        what: { gist: answer, details: [] },
        parts: [],
        together: "",
        here: [],
        name: "",
        ...semTerms(raw.terms),
        standIns: (Array.isArray(raw.standIns) ? raw.standIns : [])
          .map((x) => x as Record<string, unknown>)
          .map((x) => ({ phrase: str(x.phrase), concept: str(x.concept) }))
          .filter((x) => x.phrase && x.concept)
          .slice(0, 8),
      };
  }
  // A kind of thing: what makes one, examples and near-misses, how to tell, its neighbors (as its parts).
  if (shapes && shape === "kind") {
    const w = (raw.what ?? {}) as Record<string, unknown>;
    const ex = (raw.examples ?? {}) as Record<string, unknown>;
    const neighbors = (Array.isArray(raw.neighbors) ? raw.neighbors : [])
      .map((p) => (p ?? {}) as Record<string, unknown>)
      .map((p) => ({ symbol: str(p.name), meaning: str(p.differs), note: str(p.example) }))
      .filter((p) => p.symbol && p.meaning)
      .slice(0, 5);
    const gist = typeof raw.what === "string" ? str(raw.what) : str(w.gist);
    if (gist)
      return {
        shape,
        why: [],
        what: { gist, details: strs(w.details, 2) },
        parts: neighbors.length >= 2 ? neighbors : [],
        together: "",
        here: [],
        // Near-misses (things that look like one but aren't) are OPEN-28: not asked for, not kept.
        examples: { is: strs(ex.is, 4), isnt: [] },
        tell: strs(raw.tell, 4),
        name: str(raw.name),
        ...semTerms(raw.terms),
        standIns: (Array.isArray(raw.standIns) ? raw.standIns : [])
          .map((x) => x as Record<string, unknown>)
          .map((x) => ({ phrase: str(x.phrase), concept: str(x.concept) }))
          .filter((x) => x.phrase && x.concept)
          .slice(0, 8),
      };
  }
  const sections = shapes && shape && shape !== "concept" ? cleanSections(raw.sections) : [];
  if (sections.length)
    return {
      shape,
      sections,
      why: [],
      what: { gist: "", details: [] },
      parts: [],
      together: "",
      here: [],
      name: str(raw.name),
      ...semTerms(raw.terms),
      standIns: (Array.isArray(raw.standIns) ? raw.standIns : [])
        .map((s) => s as Record<string, unknown>)
        .map((s) => ({ phrase: str(s.phrase), concept: str(s.concept) }))
        .filter((s) => s.phrase && s.concept)
        .slice(0, 8),
    };
  const what = (raw.what ?? {}) as Record<string, unknown>;
  const parts = (Array.isArray(raw.parts) ? raw.parts : [])
    .map((p) => p as Record<string, unknown>)
    .map((p) => ({ symbol: str(p.symbol), meaning: str(p.meaning), note: str(p.note) }))
    .filter((p) => p.symbol && p.meaning)
    .slice(0, 5);
  return {
    ...(shapes && shape === "concept" ? { shape } : {}),
    why: strs(raw.why, 4),
    what: { gist: typeof raw.what === "string" ? str(raw.what) : str(what.gist), details: strs(what.details, 3) },
    parts: parts.length >= 2 ? parts : [],
    together: parts.length >= 2 ? str(raw.together) : "",
    here: strs(raw.here ?? raw.how, maxHere),
    name: str(raw.name),
    ...semTerms(raw.terms),
    standIns: (Array.isArray(raw.standIns) ? raw.standIns : [])
      .map((s) => s as Record<string, unknown>)
      .map((s) => ({ phrase: str(s.phrase), concept: str(s.concept) }))
      .filter((s) => s.phrase && s.concept)
      .slice(0, 8),
  };
}

function cleanTerms(raw: unknown): RegisterNote[] {
  const out: RegisterNote[] = [];
  for (const item of Array.isArray(raw) ? raw : []) {
    const t = item as Record<string, unknown>;
    // Models sometimes echo the option list ("term (a technical term…)"); keep the first word.
    const register = str(t.register).split(/[\s(|]/)[0];
    const text = str(t.text);
    if (!text || !isRegister(register)) continue;
    out.push({ text, register, means: str(t.means), field: str(t.field) || undefined });
  }
  return out.slice(0, 10);
}

const semText = (s: Sem) =>
  [
    ...(s.sections ?? []).flatMap((sec) => [`${sec.title}:`, ...sec.items]),
    ...s.why,
    s.what.gist,
    ...s.what.details,
    ...s.parts.map((p) => `${p.symbol}: ${p.meaning}, ${p.note}`),
    s.together,
    ...s.here,
  ]
    .filter(Boolean)
    .join("\n");

async function write(
  store: CanvasStore,
  card: CardItem,
  subject: string,
  quoted: string,
  topic: string | undefined,
  path: string[],
  /** The pages found, or the search still running: a brief answer doesn't wait for it (AXIOMS 32). */
  found: FoundSource[] | Promise<FoundSource[]>,
  context = "",
  flow = false,
  /** The question is answered by these approaches, each on a card of its own: this card frames it. */
  framing?: Survey,
  /** Explained from outside: where it sits and what it takes for granted, found first. They are the card's opening. */
  outside?: OutsideFrame,
) {
  const config = await loadConfig();
  let sources: FoundSource[] = Array.isArray(found) ? found : [];
  const told = await readerNotes(store, card);
  // Grabbed from something (a lecture, a PDF, a page): its why and its use are that source's (AXIOMS 28).
  const from = outside || framing || flow || card.relates ? undefined : await grabbedFrom(store, card);
  const linesWith = (sources: FoundSource[] | null) => [
    `Subject: ${subject}`,
    `What the reader selected: ${quoted}`,
    told ? `${told}\nPitch the explanation to that: where they are starting from and what they are trying to do.` : "",
    card.rewriteAs ? `They asked for it written again, this way: ${card.rewriteAs}` : "",
    context ? `How they got here:\n${context}` : "",
    topic ? `The page is about: ${topic}` : "",
    path.length
      ? `The reader got here by asking about: ${path.join(" → ")} → ${subject}. They don't know these yet, so don't lean on them.`
      : "",
    sources === null
      ? "The pages are still being found: answer from standard knowledge, citing nothing."
      : sources.length
      ? `Sources found:\n${sources.map((s) => `[${s.n}] ${s.title} (${s.url})\n${s.snippet}`).join("\n\n")}`
      : "No sources were found; rely on standard knowledge.",
    outside
      ? `What kind of thing it is: ${outside.kind}. Its opening line, shown first (don't repeat it): ${outside.line}\n\nWhat it takes for granted (shown beside it):\n${outside.premises.map((p) => `- ${p.name}: ${p.line}`).join("\n")}\n\nWrite from there, leaning on what it takes for granted by name.`
      : "",
    framing
      ? `This card only frames the question. Each of these approaches gets a card of its own beside it, so don't explain them here: ${framing.approaches.map((a) => a.name).join("; ")}. Say why the question is hard and what kind of answer it has. Name each approach once where it fits, written exactly as given here: the reader goes from those words to its card.`
      : "",
  ].filter(Boolean);
  const form = !framing && !outside ? card.form : undefined;
  const full = !framing && !outside && card.full;
  // Brief first (AXIOMS 32, the strategy tried first): a question not asked for in full is answered briefly, then
  // expanded on. The form decided for it is the expansion's. The brief answer is written while the pages are found.
  const briefAsk = !framing && !outside && !full;
  if (!briefAsk || Array.isArray(found)) sources = await found;
  const lines = linesWith(briefAsk && !Array.isArray(found) ? null : sources);
  // A typed question has no page for "how it's used here"; that slot holds how it unfolds instead.
  // Framed or from outside, its shape is set: no brief answer to choose.
  const noBrief = (t: string) => t.replace(BRIEF_OFFER, "").replace(BRIEF_JSON, "");
  const system = outside
    ? noBrief(EXPLAIN).replace("- For a concept, start with why: the question or problem the idea answers, so it doesn't feel arbitrary.\n", "")
        .replace(' "why": ["2 to 4 steps forming a chain: the problem, then each step following from the one before"],', ' "why": [],')
        .replace(' "here": ["1 to 3 steps: how it is used on this page specifically"],', ' "here": [],')
    : framing
    ? noBrief(EXPLAIN).replace(' "here": ["1 to 3 steps: how it is used on this page specifically"],', ' "here": [],')
    : flow
    ? EXPLAIN.replace(
        ' "here": ["1 to 3 steps: how it is used on this page specifically"],',
        ' "here": ["3 to 6 steps: how it unfolds, in order: the process, mechanism or sequence of events, one plain step each. For a cycle, end where it begins again."],',
      )
    : from
    ? EXPLAIN.replace(
        "- For a concept, start with why: the question or problem the idea answers, so it doesn't feel arbitrary.\n",
        `- For a concept, start with why ${from} needs it where they took it from: what ${from} is doing there and the problem this answers for it. Where the idea came from or who first had it belongs only if ${from} is about that.\n`,
      )
        .replace(
          ' "why": ["2 to 4 steps forming a chain: the problem, then each step following from the one before"],',
          ` "why": ["2 to 4 steps forming a chain: what ${from} is doing where they took it from, then why it needs this there, each step following from the one before"],`,
        )
        .replace(' "here": ["1 to 3 steps: how it is used on this page specifically"],', ` "here": ["1 to 3 steps: how ${from} uses it, there and after"],`)
    : EXPLAIN;
  const messages: Message[] = [
    { role: "system", content: system },
    { role: "user", content: lines.join("\n\n") },
  ];
  const asForm = form === "kind" ? `as a kind of thing: the "kind" shape` : form === "idea" ? `as one idea: not the "kind" shape` : "";
  if (full) messages[1].content += asForm ? `\n\nExplain it ${asForm}, in full: not the "brief" shape.` : `\n\nExplain it in full: not the "brief" shape.`;
  else if (briefAsk) messages[1].content += `\n\nAnswer it first as a brief answer: the "brief" shape, at most ${BRIEF_MOST} words. It's expanded on after.`;
  // The brief answer is asked with thinking off, so it comes as fast as a chat's; the expansion thinks.
  const firstEp = briefAsk ? { ...config.llm, effort: "none" as const } : config.llm;
  let first = await chatJson<Record<string, unknown>>(firstEp, messages);
  // Framed, it's drawn as one idea: titled sections have nowhere to go.
  const strayed = (r: Record<string, unknown>) => (framing ? !!r.shape && r.shape !== "concept" : briefAsk ? r.shape !== "brief" : (full && r.shape === "brief") || (!!form && (r.shape === "kind") !== (form === "kind")));
  if (strayed(first)) {
    messages.push({ role: "assistant", content: JSON.stringify(first) }, { role: "user", content: framing ? 'Explain it as one idea: the "concept" shape, with why and what, not titled sections. Same JSON rules.' : briefAsk ? `Use the "brief" shape, as asked: at most ${BRIEF_MOST} words. Same JSON rules.` : full && first.shape === "brief" ? `Explain it in full, as asked: not the "brief" shape${asForm ? `, ${asForm}` : ""}. Same JSON rules.` : form === "kind" ? 'Use the "kind" shape, as asked. Same JSON rules.' : 'Use a shape other than "kind", as asked. Same JSON rules.' });
    first = await chatJson<Record<string, unknown>>(firstEp, messages);
  }
  // A brief answer past its length: sent back once, told why; still past it, cut at the last sentence that fits.
  const briefWords = (r: Record<string, unknown>) => (r.shape === "brief" ? str(r.answer).split(/\s+/).filter(Boolean).length : 0);
  if (briefWords(first) > BRIEF_MOST) {
    messages.push({ role: "assistant", content: JSON.stringify(first) }, { role: "user", content: `That brief answer is ${briefWords(first)} words; a brief answer holds at most ${BRIEF_MOST}. Cut it down: the rest is said when it's expanded on. Same JSON rules.` });
    first = await chatJson<Record<string, unknown>>(firstEp, messages);
    if (briefWords(first) > BRIEF_MOST) first = { ...first, answer: cutToWords(str(first.answer), BRIEF_MOST) };
  }
  const maxHere = framing ? 0 : flow ? 6 : 3;
  let sem = cleanSem(first, maxHere, !framing);
  if (!sem.why.length && !sem.what.gist && !sem.sections?.length) {
    console.warn("explanation without why or what; the reply had:", JSON.stringify(first).slice(0, 600));
    throw new Error("The model's answer had no why and no what");
  }
  // A brief answer is shown at once and then expanded on (AXIOMS 32, tried first): its sources are kept whole until
  // the expansion has said which are good, so both cite the same numbers.
  const briefFirst = sem.shape === "brief" && !framing && !outside;
  // The pages, found meanwhile: the expansion is written from them.
  sources = await found;
  if (!briefFirst) ({ sem, sources } = keepGood(sem, sources, first.good));
  // From outside, what kind of thing it is opens it and what it takes for granted are its parts: placed as found.
  if (outside)
    sem = { ...sem, shape: "concept", sections: undefined, why: [], what: { gist: outside.line, details: [sem.what.gist, ...sem.what.details].filter(Boolean).slice(0, 4) }, parts: outside.premises.map((p) => ({ symbol: p.name, meaning: p.means, note: p.line })), together: "", here: [] };
  // Shown at once; then, if its math fails the formal check, mended where the reader can see it happening.
  const fixing = hasMathFault(sem);
  if (from && sem.shape !== "kind" && sem.shape !== "brief" && !sem.sections?.length) sem = { ...sem, from };
  // Measured once it's readable, behind it, never acted on (AXIOMS 34): not a step the reader waits through.
  const measuring = systemOneConfigured(config.systemOne);
  await store.update(card.id, { stage: "done", sem, sources, ...(measuring ? { measuring: true } : {}), ...(flow ? { flow: true } : {}), ...(fixing ? { mathFixing: true } : {}) });
  void mapCourses(store, card.id, subject, sources);
  if (fixing) {
    const mended = await mathPass(config.llm, sem);
    await store.update(card.id, { ...(mended !== sem ? { sem: mended } : {}), mathFixing: false });
    sem = mended;
  }
  const asked = linesWith(sources).join("\n\n");
  if (briefFirst) await expandBrief(store, card.id, config.llm, noBrief(system), asForm ? `${asked}\n\nExplain it ${asForm}.` : asked, sem, sources, first.good);
  if (measuring) await measureNow(store, card.id, config.systemOne, subject);
  await noteChanges(store, card.id, config.llm);
}

/** After a rewrite: what changed, for each thing the reader asked, in plain sentences they can open from what they asked. */
async function noteChanges(store: CanvasStore, cardId: string, llm: Endpoint) {
  const now = await store.findItem(cardId);
  if (now?.kind !== "card" || !now.semWas || !now.sem || !now.rewriteAsks?.length) return;
  const asks = now.rewriteAsks;
  try {
    const r = await chatJson<{ changes?: { asked?: unknown; notes?: unknown }[] }>(llm, [
      {
        role: "system",
        content:
          "A reader asked for an explanation to be rewritten. You get the old version, the new one, and each thing they asked for. " +
          "For each thing asked, say what changed in the explanation to answer it, in one to three short plain sentences a newcomer follows, " +
          'naming the part and what it was and is now, for instance "The example changed from rolling dice to flipping coins" or "The definition of a limit was expanded from one line to a worked case". ' +
          'No symbols or notation that the sentence doesn\'t explain, no labels. Reply as JSON: {"changes": [{"asked": <the thing asked, exactly as given>, "notes": [<sentence>, ...]}]}.',
      },
      { role: "user", content: `Asked for:\n${asks.map((a) => `- ${a}`).join("\n")}\n\nBefore:\n${semAsRead(now.semWas)}\n\nAfter:\n${semAsRead(now.sem)}` },
    ]);
    const changes = asks
      .map((asked) => {
        const got = r.changes?.find((c) => c.asked === asked);
        const notes = Array.isArray(got?.notes) ? got.notes.filter((n): n is string => typeof n === "string" && !!n.trim()).slice(0, 4) : [];
        return { asked, notes };
      })
      .filter((c) => c.notes.length);
    await store.update(cardId, { changes, semWas: undefined });
  } catch (err) {
    console.warn("couldn't note a rewrite's changes:", err instanceof Error ? err.message : err);
  }
}

/** A card whose shapes came another way (a page drawn as shapes): measured the same, behind it, if it isn't yet. */
async function measureShaped(store: CanvasStore, cardId: string) {
  const config = await loadConfig();
  const c = await store.findItem(cardId);
  if (c?.kind !== "card" || !c.sem || c.levels || !systemOneConfigured(config.systemOne)) {
    if (c?.kind === "card" && c.measuring) await store.update(cardId, { measuring: false });
    return;
  }
  await store.update(cardId, { measuring: true });
  await measureNow(store, cardId, config.systemOne, c.subject ?? "");
}

/** How the card reads now, as it finally stands, measured behind it (AXIOMS 34). */
async function measureNow(store: CanvasStore, cardId: string, ep: Parameters<typeof decideChoice>[0], subject: string) {
  const now = await store.findItem(cardId);
  const levels = now?.kind === "card" && now.sem ? await measure(ep, subject, now.sem).catch((err) => void console.warn(`couldn't measure how ${cardId} reads:`, err instanceof Error ? err.message : err)) : undefined;
  await store.update(cardId, { ...(levels ? { levels } : {}), measuring: false });
}

/** Words cut to at most `most`, at the end of the last sentence that fits (or at the word, if none does). */
export function cutToWords(text: string, most: number): string {
  const words = text.split(/(\s+)/);
  let n = 0;
  let out = "";
  for (const w of words) {
    if (/\S/.test(w) && ++n > most) break;
    out += w;
  }
  const end = Math.max(out.lastIndexOf(". "), out.lastIndexOf(".\n"), out.endsWith(".") ? out.length - 1 : -1);
  return end > out.length / 2 ? out.slice(0, end + 1).trim() : `${out.trim()}…`;
}

/**
 * A brief answer, expanded: asked again, told what the reader was just told, to build on it. Drawn under it in the
 * usual shapes. If that fails, the brief answer stands, with its card a tap away.
 */
async function expandBrief(store: CanvasStore, cardId: string, llm: Endpoint, system: string, asked: string, brief: Sem, sources: FoundSource[], good: unknown) {
  await store.update(cardId, { expanding: true });
  try {
    const more = await chatJson<Record<string, unknown>>(llm, [
      { role: "system", content: system },
      { role: "user", content: `${asked}\n\nThe reader has just been told, as a brief answer:\n${brief.what.gist}\n\nExpand on it: build on what it says, without repeating it.` },
    ]);
    const deep = cleanSem(more, 3, true);
    if (deep.shape === "brief" || (!deep.why.length && !deep.what.gist && !deep.sections?.length)) throw new Error("the expansion had nothing in it");
    const terms = [...new Set([...(brief.terms ?? []), ...(deep.terms ?? [])])];
    const joined: Sem = { ...deep, brief: brief.what.gist, terms, termMeans: { ...brief.termMeans, ...deep.termMeans }, standIns: [...(brief.standIns ?? []), ...(deep.standIns ?? [])].slice(0, 12) };
    const goods = [...(Array.isArray(good) ? good : []), ...(Array.isArray(more.good) ? more.good : [])];
    let kept = keepGood(joined, sources, Array.isArray(good) || Array.isArray(more.good) ? goods : undefined);
    if (hasMathFault(kept.sem)) kept = { ...kept, sem: await mathPass(llm, kept.sem) };
    await store.update(cardId, { sem: kept.sem, sources: kept.sources, expanding: false });
  } catch (err) {
    console.warn("couldn't expand a brief answer:", err instanceof Error ? err.message : err);
    const kept = keepGood(brief, sources, good);
    await store.update(cardId, { sem: kept.sem, sources: kept.sources, expanding: false });
  }
}

/**
 * Notes which courses teach (or assume) the subject, from the pages found for it plus a search
 * aimed at course material, and shows them on the card. Feeds the shared course map.
 */
export async function mapCourses(store: CanvasStore, cardId: string, subject: string, sources: FoundSource[]) {
  try {
    const more = await search(`${subject} course syllabus lecture notes`).catch(() => []);
    const seen = new Set(sources.map((s) => s.url));
    const pages = [...sources, ...more.filter((m) => !seen.has(m.url))].map((p, i) => ({ ...p, n: i + 1 }));
    const taught = await logCourses(subject, pages);
    // Saved even when empty, so the card isn't mapped again.
    await store.update(cardId, { taught: taught.slice(0, 12) });
  } catch {
    // The course map is a side benefit; a failure just leaves the card without it.
    await store.update(cardId, { taught: [] });
  }
}

/**
 * Searches started early for a card (while the librarian decides whether to ask the reader
 * something first), by card and query, so writing doesn't wait for a search that already ran.
 */
const early = new Map<string, Promise<FoundSource[]>>();
function searchEarly(cardId: string, query: string) {
  const key = `${cardId}\n${query}`;
  if (!early.has(key)) {
    const run = search(query).catch(() => [] as FoundSource[]);
    early.set(key, run);
    // Kept a while for a reader who answers a question first; dropped after.
    setTimeout(() => early.delete(key), 10 * 60_000).unref?.();
  }
}
function searchFor(cardId: string, query: string): Promise<FoundSource[]> {
  const key = `${cardId}\n${query}`;
  const run = early.get(key);
  early.delete(key);
  return run ?? search(query);
}

/** A web search with the searchers turned on in Settings: pages, titled the way a person would recognize them. */
export const webSearch = (query: string) => search(query);

export async function search(query: string): Promise<FoundSource[]> {
  const config = await loadConfig();
  const enabled = SEARCHER_IDS.filter((id) => config.searchers[id].enabled);
  if (!enabled.length) return [];
  // Wider than will be shown: the writing keeps the ones that are good, however many that is.
  const found = mergeHits(await runSearch(config, query, enabled, 8), 8);
  // A PDF often comes back titled with its own address; give it a title a person would recognize.
  return Promise.all(
    found.map(async (hit) => {
      // A book quoted with its own shorthands (\vvec): spelled out from its page, so the model and
      // the canvas see plain LaTeX.
      const f = { ...hit, title: withoutTexGlue(hit.title), snippet: await withSourceMacros(hit.url, hit.snippet) };
      // arXiv knows its papers' titles; a PDF's first line there is only arXiv's stamp.
      const arxiv = /arxiv\.org\//.test(f.url) && (untitled(f) || /^arXiv:/i.test(f.title)) ? parseArxivId(f.url) : null;
      if (arxiv) {
        const paper = await arxivPaper(arxiv).catch(() => null);
        if (paper?.title) return { ...f, title: `${paper.title} (arXiv)` };
      }
      return untitled(f) ? { ...f, title: await pdfTitle(f.url) } : f;
    }),
  );
}

/** A hit whose "title" is only its address ("math.aalto.fi/~kk/files/Hopf-lecture_notes.pdf"). */
export { withoutTexGlue };
export const untitled = (f: { title: string; url: string }) => {
  const t = f.title.trim();
  return !t || t === f.url || (!/\s/.test(t) && /[./]/.test(t)) || f.url.replace(/^https?:\/\//, "").startsWith(t.replace(/^https?:\/\//, ""));
};

/**
 * A title for a linked PDF: what its first page says at the top ("Math 207A: Hopf Algebras"), else
 * its file name made readable; with the site it's on.
 */
export async function pdfTitle(url: string): Promise<string> {
  const u = new URL(url);
  const site = u.hostname.replace(/^www\./, "");
  const file = decodeURIComponent(u.pathname.split("/").filter(Boolean).pop() ?? "").replace(/\.pdf$/i, "");
  const readable = file.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
  const fallback = readable ? `${readable[0].toUpperCase()}${readable.slice(1)} (${site})` : site;
  if (!/\.pdf($|[?#])/i.test(url)) return fallback;
  const tmp = path.join(os.tmpdir(), `librarian-title-${newId()}.pdf`);
  try {
    const r = await fetch(url, { redirect: "follow", headers: { "user-agent": "Mozilla/5.0 (Librarian)" }, signal: AbortSignal.timeout(12000) });
    const bytes = Buffer.from(await r.arrayBuffer());
    if (!r.ok || bytes.length > 40 * 1024 * 1024) return fallback;
    await writeFile(tmp, bytes);
    const text = await new Promise<string>((resolve) => execFile("pdftotext", ["-q", "-f", "1", "-l", "1", tmp, "-"], { timeout: 8000 }, (_e, out) => resolve(String(out ?? ""))));
    const first = text.split("\n").map((l) => l.replace(/\s+/g, " ").trim()).find((l) => /[a-z]{3}/i.test(l) && l.length >= 6);
    if (first && first.length <= 140) return `${first} (${site})`;
  } catch {
    // Unreachable, slow or not really a PDF: the file name will do.
  } finally {
    await rm(tmp, { force: true }).catch(() => {});
  }
  return fallback;
}

export async function guard(store: CanvasStore, cardId: string, run: () => Promise<void>) {
  const limit = (await loadConfig()).llm.timeoutSeconds;
  // The card shows the tokens every model call of the job has received, and the seconds since it
  // began, so a long job is visibly working whatever stage it is at.
  store.startProgress(cardId);
  try {
    await metered((tokens) => store.setLive(cardId, { progress: { tokens, ms: 0 } }), run);
    // It worked: a later failure gets all its tries again.
    const now = await store.findItem(cardId);
    if (now?.kind === "card" && now.retries && now.stage !== "failed") await store.update(cardId, { retries: 0, retryAt: "" });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const timedOut = err instanceof Error && (err.name === "TimeoutError" || /aborted due to timeout/.test(message));
    // Stopped by the reader: said so, and not tried again by itself.
    if (wasStopped()) await failCard(store, cardId, "Stopped.", true);
    else
      await failCard(
        store,
        cardId,
        timedOut ? `The language model didn't answer within ${limit} seconds. Retry, or raise the timeout in Settings.` : message,
        err instanceof Permanent,
      );
  } finally {
    store.endProgress(cardId);
  }
}

// ---- Trying again by itself ----
// A failed card tries again, waiting longer each time (2, 4, 8, 16, 32 s), up to RETRY_TRIES. Its
// retryAt says when, so the canvas can count down, and a restart can pick the timer up again.

const retryTimers = new Map<string, ReturnType<typeof setTimeout>>();

/** Records a failure, and when tries are left, when the next one is. */
export async function failCard(store: CanvasStore, cardId: string, error: string, permanent = false) {
  const card = await store.findItem(cardId);
  if (card?.kind !== "card") return;
  const tries = card.retries ?? 0;
  // A model's server that said no for a reason trying again won't change (a wrong address, key or model) isn't
  // tried again by itself: only one that was busy or had an error of its own.
  const http = isProblem(error) ? /Answer: HTTP (\d{3})/.exec(error)?.[1] : undefined;
  if (http && http !== "429" && http < "500") permanent = true;
  if (tries >= RETRY_TRIES || permanent) return void (await store.update(cardId, { stage: "failed", error, retryAt: "" }));
  const ms = retryDelay(tries + 1);
  await store.update(cardId, { stage: "failed", error, retries: tries + 1, retryAt: new Date(Date.now() + ms).toISOString() });
  scheduleRetry(store, cardId, ms);
}

/** Whether the server can start a card over on its own: a box on a slide needs its crop drawn by the page. */
async function restartable(store: CanvasStore, card: CardItem): Promise<boolean> {
  if (card.origin || card.objectKind || card.relates) return true;
  return (await store.findItem(card.parentId))?.kind !== "region";
}

function scheduleRetry(store: CanvasStore, cardId: string, ms: number) {
  const key = `${store.id}/${cardId}`;
  clearTimeout(retryTimers.get(key));
  retryTimers.set(
    key,
    setTimeout(async () => {
      retryTimers.delete(key);
      const card = await store.findItem(cardId);
      if (card?.kind !== "card" || card.hidden || card.stage !== "failed" || !card.retryAt) return;
      if (await restartable(store, card)) await restartCard(store, cardId);
    }, Math.max(0, ms)),
  );
}

/**
 * Starts a card's work over. `manual`: the reader pressed Retry, so it gets all its tries back.
 * Returns false for a box on a slide, which needs its crop from the page (the retry route takes it).
 */
export async function restartCard(store: CanvasStore, cardId: string, manual = false): Promise<boolean> {
  const card = await store.findItem(cardId);
  if (card?.kind !== "card" || !(await restartable(store, card))) return false;
  clearTimeout(retryTimers.get(`${store.id}/${cardId}`));
  // A linked page that already worked is read again fresh; a failed one may retry from what's stored.
  const reread = card.origin?.kind === "page" && card.stage === "done";
  await store.update(cardId, { stage: "reading", error: "", retryAt: "", ...(manual ? { retries: 0 } : {}) });
  if (card.origin?.kind === "page") void readSource(store, cardId, reread);
  else if (card.objectKind) void makeObject(store, cardId);
  else if (card.relates) void explainRelation(store, cardId);
  else void explainSelection(store, cardId);
  return true;
}

/**
 * For a card about a frame of a video: says it's a paused lecture, and what was being said around
 * that moment, which is often what the frame means ("then we glue along the boundary").
 */
async function momentNote(store: CanvasStore, card: CardItem): Promise<string> {
  const img = await sourceImage(store, card);
  if (!img?.moment) return "";
  const video = await store.findItem(img.moment.videoImageId);
  const by = video?.kind === "image" && video.video?.channel ? ` by ${video.video.channel}` : "";
  return [
    `The page is a frame of a video lecture, "${img.moment.title}"${by}, paused at ${clockOf(img.moment.t)} because the reader wanted to understand something in it.`,
    img.transcript
      ? `What the lecturer said around that moment (from the captions, which can mishear technical words; lines marked "(after)" come just after the pause):\n${img.transcript}`
      : "",
  ]
    .filter(Boolean)
    .join("\n");
}

function clockOf(t: number): string {
  const s = Math.max(0, Math.floor(t));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** For a rectangle on an image: `marked` is the whole page with the rectangle drawn, `crop` the region. */
export function explainRegion(store: CanvasStore, cardId: string, images: { marked: string; crop: string }) {
  return guard(store, cardId, async () => {
    const config = await loadConfig();
    const card = (await store.findItem(cardId)) as CardItem;
    const moment = await momentNote(store, card);
    // Words selected on a PDF page come with their exact text: read them, don't guess them from pixels.
    const exact = card.selection ? `\n\nThe part I selected is this text, exactly as the PDF has it (use it as the transcription): "${card.selection}"` : "";
    // A PDF page is already text: give it, rather than have the whole page read back out of its picture.
    const img = await sourceImage(store, card);
    const known = img?.pdf && img.pageText ? img.pageText : "";
    const given = known
      ? `\n\nThe page's own text, as the PDF has it (its math may come out garbled; the picture shows it right):\n${known.slice(0, PAGE_CHARS)}`
      : "";
    // Why they're reading decides what the box is about for them: its subject, what its terms mean
    // here, and which sources to look for. The transcription stays exactly what's written.
    const lens = await readerNotes(store, card);
    const lensed = lens ? `\n\n${lens}\nLet it decide "subject", each term's "means" and the "searchQuery"; "transcription" and "pageText" stay exactly as written.` : "";
    const content = [
      { type: "text" as const, text: `Here is the page and the part I selected.${moment ? `\n\n${moment}` : ""}${exact}${given}${lensed}` },
      { type: "image_url" as const, image_url: { url: images.marked } },
      { type: "image_url" as const, image_url: { url: images.crop } },
    ];
    type Identified = { transcription?: string; subject?: string; topic?: string; searchQuery?: string; pageText?: string; terms?: unknown };
    const identify = (llm: typeof config.llm) =>
      chatJson<Identified>(llm, [
        { role: "system", content: known ? `${IDENTIFY}\nThe page's own text is given, so return "pageText" as an empty string.` : IDENTIFY },
        { role: "user", content },
      ]);
    let id = await identify(config.llm);
    // An answer that doesn't say what was selected is asked once more, thinking at least at medium.
    if (!id.subject?.trim()) id = await identify({ ...config.llm, effort: config.llm.effort === "high" ? "high" : "medium" });
    if (card.selection) id.transcription = card.selection;
    else if (typeof id.transcription === "string") id.transcription = unescapeTwice(id.transcription);
    const subject = id.subject?.trim() || "this";
    const pageText = (known || str(id.pageText)).slice(0, 6000) || undefined;
    const terms = cleanTerms(id.terms);
    // Ask for introductions explicitly; left alone, searches on a slide's words find the paper itself.
    const searchQuery = `${id.searchQuery?.trim() || subject} introduction`;
    await store.update(cardId, { stage: "searching", subject, transcription: id.transcription, topic: id.topic, pageText, terms, searchQuery });
    searchEarly(cardId, searchQuery);
    if (await askFirst(store, cardId)) return;
    await finishRegion(store, cardId);
  });
}

/** Searches and writes a box's explanation from what was read off the page and stored on the card. */
async function finishRegion(store: CanvasStore, cardId: string) {
  let card = (await store.findItem(cardId)) as CardItem;
  const subject = card.subject ?? "this";
  const { pageText, terms = [] } = card;
  // Searched while the brief answer is written (AXIOMS 32): neither waits for the other.
  const sources = searchFor(cardId, card.searchQuery ?? `${subject} introduction`);
  await store.update(cardId, { stage: "writing" });
  void sources.then((s) => store.update(cardId, { sources: s }));
  card = (await store.findItem(cardId)) as CardItem;
  const context = [
    await momentNote(store, card),
    pageText ? `The whole page reads:\n${pageText}` : "",
    terms.length
      ? `Register of the words in the selection (strict terms must be explained as strict terms, informal words for what they point at):\n${terms
          .map((t) => `- "${t.text}": ${t.register}${t.means ? ` (${t.means})` : ""}`)
          .join("\n")}`
      : "",
  ]
    .filter(Boolean)
    .join("\n\n");
  await write(store, card, subject, card.transcription ?? subject, card.topic, [], sources, context);
  void pointAt(store, cardId);
  // A shape picked for the box grows from what it's about: the gist of its explanation, the box's words circled.
  const done = (await store.findItem(cardId)) as CardItem | undefined;
  if (done?.boxShape && done.sem && done.stage === "done") {
    const at = semPieces(done.sem).find(([k]) => k === "what-0")?.[0] ?? semPieces(done.sem)[0]?.[0];
    if (!at) return;
    const focus = (done.transcription ?? "").replace(/\s+/g, " ").trim().slice(0, 200);
    const ext: Extension = { id: newId(), at, shape: done.boxShape.shape, said: done.boxShape.said, ...(focus ? { focus } : {}), status: "working" };
    await store.edit(cardId, (now) => (now?.kind === "card" ? { ext: [...(now.ext ?? []), ext], boxShape: undefined } : null));
    await extendPiece(store, cardId, ext.id);
  }
}

// ---- Picking up after a restart ----
// Work in the background (shaping a page, restructuring its sections, pointing at the page,
// growing a piece) is marked "working" while it runs. A restart in the middle used to leave it
// "working" for good, so it never finished or saved. Now each is started again.
onResume((store, items) => {
  // Tries that were due, or waiting, when the server stopped.
  for (const c of items) {
    if (c.kind === "card" && !c.hidden && c.stage === "failed" && c.retryAt) scheduleRetry(store, c.id, Date.parse(c.retryAt) - Date.now());
  }
  for (const c of items) {
    if (c.kind !== "card" || c.hidden || c.stage !== "done") continue;
    // Pages finished before the page store existed go into it, so they're never redone; and
    // sections this one lacks, drawn on another canvas, come from it.
    if (c.origin?.kind === "page") void remember(c).then(() => refillSections(store, c.id), () => {});
    if (c.shaping === "working") void shapePage(store, c.id);
    if (c.sections?.some((sec) => sec.status === "working" || drewNothing(sec))) void shapeSections(store, c.id);
    if (c.looking === "working") void pointAt(store, c.id);
    for (const e of c.ext ?? []) if (e.status === "working") void extendPiece(store, c.id, e.id);
    // A brief answer whose expansion was cut off by the restart: nothing is writing it any more, so it no longer says so.
    // The brief answer stands, with In depth to ask for the whole card.
    if (c.expanding) void store.update(c.id, { expanding: false });
    // How it reads (AXIOMS 34), for the rewrite box's meters, on every card with shapes: measured again if a restart
    // or a failure left it without, and measured for a card made before it would have been (a page's, say).
    if (c.measuring || (c.sem && !c.levels)) void measureShaped(store, c.id);
  }
});

// ---- Growing the diagram: more, in a chosen shape, from one piece ----

const EXTEND_SHAPES: Record<ExtensionShape, string> = {
  aside: `"aside": 1 to 3 lines off to the side that say more about the piece: what it means, a clarification, the background it assumes. JSON: {"items": [...]}`,
  why: `"why": a chain of 2 to 4 steps of reasoning that leads up to the piece: why it holds ("since … ", "and since … ", "so …"). The last step is what the piece follows from; don't repeat the piece itself. JSON: {"items": [...]}`,
  then: `"then": 2 to 4 steps of what follows from the piece, in order: consequences, or what happens next. JSON: {"items": [...]}`,
  steps: `"steps": 2 to 6 numbered steps of how it is done or how it works, in order, each one plain action or stage. JSON: {"label": "N steps", "items": [...]}`,
  parts: `"parts": the 2 to 5 parts it breaks into, each with a short name and a one-line note, and what they add up to. JSON: {"label": "Has N parts", "parts": [{"name": "...", "note": "..."}], "together": "..."}`,
  split: `"split": exactly 2 branches: two ways to the same end (two methods, two routes) or two cases, each with a 1 to 4 word heading and 1 to 3 lines. JSON: {"label": "Two ways" or "Two cases", "branches": [{"label": "...", "items": [...]}, {"label": "...", "items": [...]}]}`,
  example: `"example": one concrete example of the piece, worked through plainly in 1 to 3 lines, with real numbers, names or cases. JSON: {"items": [...]}`,
  facts: `"facts": 2 to 5 separate facts about the piece, one line each. JSON: {"items": [...]}`,
  box: `"box": a list of things the piece names, which are members, not facts about it (people, names, terms, tags), a few words each. JSON: {"label": "what they are", "items": [...]}`,
};

const EXTEND = `You are a research librarian with unlimited time, helping a curious, intelligent reader who is not a specialist.
An explanation of theirs is drawn as a diagram of short pieces. They pointed at one piece and asked for more right there.
Write only the new pieces, in the shape asked for, growing from that piece. They join the diagram; don't repeat what it already says.
Rules:
- Descend, never climb: use ideas more familiar than the piece; gloss any technical term in plain words.
- Be faithful. Don't invent facts. Where a numbered source supports a claim, cite it as [n].
- Every piece is short: one sentence, at most about 20 words. Plain text. Math as LaTeX between \\( and \\).
Return JSON only, no prose.`;

/** Rounds of looking things up a grow may take before it must write (or open a card)… */
export const GROW_ROUNDS = 20;
/** …or until what it has read comes to this, about 50k tokens: contexts near 50k are fine, near 200k trouble (AXIOMS 21). */
export const GROW_CHARS = 200_000;

/** What a grow may open on a card of its own instead of growing in place: an explanation, or one of the things made for a request. */
const openKinds = (): string[] => ["explain", ...Object.keys(MADE)];

/** What it can do besides write: look things up, open a card, or say the shape doesn't fit. */
/** The look-ups, said for the model; a grow can also open a card of its own, or decline. */
export function growTools(canOpen: boolean, grow = true): string {
  return [
    `Before you write, you can look things up, several at once, round after round; you'll be given what comes back:`,
    `- {"source": true}: what this came from: the page or PDF the reader was reading there, and the cards on the way down to this one.`,
    `- {"pdf": {"id": "..."}}, with "page": n for a page, "find": "words" for the passages with them, or "ask": "a question" for the passages that best answer it, by meaning; with none, its headings and how it opens.`,
    `- {"card": "id"}: what another card on the canvas says.`,
    `- {"mine": true}: the reader's other canvases: what else they've studied, each with when it was started and last worked on (and today's date), and what's on it; {"canvas": "id"} reads one.`,
    `- {"search": "query"}: the web: titles and snippets of what's found.`,
    `- {"read": "url"}: the whole of a web page (one found by a search, a paper a source cites, an arXiv abstract page); it becomes a source you can cite.`,
    `- {"run": {"language": "python", "code": "..."}}: a sandbox (numpy, scipy, sympy; no internet; print what you need) for anything to be worked out: a number, a worked example, an integral, a matrix.`,
    canOpen && grow
      ? `- {"open": {"kind": one of ${openKinds().map((k) => `"${k}"`).join(", ")}, "request": "what it's for, in a few words"}}: when what answers this is more than a few lines beside the piece, a card of its own, hung from the piece, instead of growing here. "explain" is a full explanation of a subject on its own card.`
      : "",
    grow ? `- {"decline": "why, in a sentence"}: when the shape asked for doesn't fit this piece and nothing would make it fit.` : "",
    grow ? `What you write must rest on something: the explanation, its sources, or what you look up. When you have what you need, write it.` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

/** The text of a piece by key: a part of the Sem, a whole section, or a piece of an extension. */
function pieceAt(sem: Sem, ext: Extension[], key: string): string {
  const grown = extPieceAt(ext, key);
  if (grown !== null) return grown;
  return semPieceAt(sem, key);
}

/** A piece of a grown shape (null when the key isn't one): x<id>.<n> a line, .p<n> a part, .t what the parts add up to, .b<j> a branch's heading, .b<j>.<n> a line in it. */
/** Every piece of what's been grown, by key, with its words. */
export function extPieces(ext: Extension[]): [string, string][] {
  return ext
    .filter((e) => e.status === "done" && !e.made)
    .flatMap((e): [string, string][] => [
      ...(e.items ?? []).map((t, i): [string, string] => [`x${e.id}.${i}`, t]),
      ...(e.parts ?? []).map((p, i): [string, string] => [`x${e.id}.p${i}`, `${p.name}: ${p.note}`]),
      ...(e.together ? [[`x${e.id}.t`, e.together] as [string, string]] : []),
      ...(e.branches ?? []).flatMap((b, j): [string, string][] => [[`x${e.id}.b${j}`, b.label], ...b.items.map((t, i): [string, string] => [`x${e.id}.b${j}.${i}`, t])]),
    ])
    .filter(([, t]) => t.trim());
}

function extPieceAt(ext: Extension[], key: string): string | null {
  const x = /^x([^.]+)\.(?:(\d+)|p(\d+)|(t)|b(\d+)(?:\.(\d+))?)$/.exec(key);
  if (x) {
    const e = ext.find((e) => e.id === x[1]);
    if (!e) return "";
    if (x[2] !== undefined) return e.items?.[Number(x[2])] ?? "";
    if (x[3] !== undefined) {
      const part = e.parts?.[Number(x[3])];
      return part ? `${part.name}: ${part.note}` : "";
    }
    if (x[4]) return e.together ?? "";
    const branch = e.branches?.[Number(x[5])];
    return (x[6] !== undefined ? branch?.items[Number(x[6])] : branch?.label) ?? "";
  }
  return null;
}

function semPieceAt(sem: Sem, key: string): string {
  const sections: Record<string, string> = {
    "cat-why": `${sem.from ? `Why ${sem.from} needs it` : "Why it exists"}:\n${sem.why.join("\n")}`,
    "cat-what": `${sem.shape === "kind" ? "What makes one" : "What it is"}:\n${[sem.what.gist, ...sem.what.details].join("\n")}`,
    "cat-parts": `${sem.shape === "kind" ? "Its neighbors" : "Its parts"}:\n${sem.parts.map((p) => `${p.symbol}: ${p.meaning}`).join("\n")}`,
    "cat-ex": `Examples:\n${(sem.examples?.is ?? []).join("\n")}`,
    "cat-tell": `How to tell:\n${(sem.tell ?? []).join("\n")}`,
    "cat-here": `How it's used:\n${sem.here.join("\n")}`,
  };
  if (sections[key]) return sections[key];
  const sec = /^cat-s(\d+)$/.exec(key);
  if (sec) {
    const x = sem.sections?.[Number(sec[1])];
    return x ? `${x.title}:\n${x.items.join("\n")}` : "";
  }
  return pieces(sem).find(([k]) => k === key)?.[1] ?? (key === "aside" ? sem.name : "");
}

/** The chain of pieces from the explanation down to `key`, through the extensions it grew from. */
function lineage(piece: (key: string) => string, ext: Extension[], key: string): string[] {
  const out: string[] = [];
  let k: string | undefined = key;
  for (let i = 0; k && i < 20; i++) {
    out.unshift(piece(k));
    const x = /^x([^.]+)\./.exec(k);
    k = x ? ext.find((e) => e.id === x[1])?.at : undefined;
  }
  return out.filter(Boolean);
}

const shortStrs = (v: unknown, max: number) => strs(v, max).map((t) => t.slice(0, 400));

/**
 * What pieces can be grown from, a card's explanation or a map (a map is a card, with the same rules): its
 * subject, the whole of it as text, a piece's words by its key, its grown shapes and sources, and the
 * card that what's found for it hangs from (a map's: its source's reading).
 */
export interface GrowHost {
  id: string;
  subject: string;
  whole: string;
  piece: (key: string) => string;
  ext: Extension[];
  sources: FoundSource[];
  card: CardItem | undefined;
  /** For a map: the paper's own words where a box was drawn from, by the box's key. */
  drawnFrom?: (key: string) => string;
  /** Every piece, by key, with its words: what can be grown from, or cross-checked. */
  pieces: [string, string][];
}

export async function growHost(store: CanvasStore, id: string): Promise<GrowHost | null> {
  const item = await store.findItem(id);
  if (item?.kind === "card" && item.sem) {
    const sem = item.sem;
    // Pieces of the restructured page can be grown from like any other.
    const all = [...(item.ext ?? []), ...(item.sections ?? []).flatMap((sec) => sec.blocks ?? [])];
    return { id, subject: item.subject ?? item.selection ?? "", whole: semText(sem), piece: (k) => pieceAt(sem, all, k), ext: all, sources: item.sources ?? [], card: item, pieces: [...semPieces(sem), ...extPieces(item.ext ?? [])] };
  }
  if (item?.kind === "outline" && item.spelled) {
    const sp = item.spelled;
    const ext = item.ext ?? [];
    const nodes = new Map(sp.nodes.map((n) => [n.id, n]));
    const { items } = await store.getState();
    const source = items.find((i) => i.id === item.sourceId);
    const reading = source?.kind === "card" ? source : (items.find((i) => i.kind === "card" && !i.hidden && i.origin?.kind === "page" && i.origin.doc === item.sourceId) as CardItem | undefined);
    // Its boxes were drawn from numbered paragraphs of the reading's text (as the map was spelled from it).
    const paras = paragraphs((reading?.pageText ?? "").slice(0, 150_000));
    const drawnFrom = (k: string) => {
      const at = nodes.get(k)?.at;
      if (!at || !paras.length) return "";
      return [at.para - 1, at.para, at.para + 1, at.para + 2]
        .filter((i) => i >= 0 && i < paras.length)
        .map((i) => paras[i])
        .join("\n\n")
        .slice(0, 12_000);
    };
    return {
      id,
      subject: item.title,
      whole: spellingText(sp),
      piece: (k) => extPieceAt(ext, k) ?? (nodes.get(k) ? `${nodes.get(k)!.name}: ${nodes.get(k)!.says}` : ""),
      ext,
      sources: item.sources ?? [],
      card: reading,
      drawnFrom,
      pieces: [...sp.nodes.map((n): [string, string] => [n.id, `${n.name}: ${n.says}`]), ...extPieces(ext)],
    };
  }
  return null;
}

/** What every look-up can ask for, by its key (growTools says how). */
export const LOOKS = ["source", "pdf", "card", "mine", "canvas", "search", "read", "run"];

/**
 * The look-ups a model gets while it works on something on the canvas (a grow, a cross-check): where it came from,
 * the canvas's PDFs and cards, the web (searched, and pages read whole), and the sandbox. What's found on the web
 * becomes a numbered source of `hostId`, so it can be cited.
 */
export function lookups(store: CanvasStore, hostId: string, card: CardItem | undefined, items: Item[], had: FoundSource[], about: string) {
  const sources = [...had];
  const pdfs = items.filter((i): i is ImageItem & { doc: NonNullable<ImageItem["doc"]> } => i.kind === "image" && Boolean(i.doc) && !i.hidden);
  // Known pages, so a search brings only new ones: not one the card has, nor the same page at another address.
  const name = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, "");
  const known = new Set([...sources.map((x) => x.url), ...sources.map((x) => name(x.title)).filter(Boolean)]);
  let next = Math.max(0, ...sources.map((x) => x.n));
  /** One look-up, by what was asked for: what came back, said plainly. */
  const look = async (key: string, v: unknown): Promise<string> => {
    // Given as a plain value (a tool call with one parameter): the code to run, or the PDF's id.
    const o = v && typeof v === "object" ? (v as Record<string, unknown>) : typeof v === "string" ? (key === "run" ? { code: v } : key === "pdf" ? { id: v } : {}) : {};
    if (key === "source") {
      if (!card) return "What this came from: nothing further to read.";
      const here = pdfReading(card) ? await pdfContext(card, about, 20) : card.pageText ? `The page it reads:\n${excerpt(card.pageText, about)}` : "";
      return `What this came from:\n${[here, await trail(store, card)].filter(Boolean).join("\n\n") || "nothing further to read."}`;
    }
    if (key === "pdf") {
      const d = pdfs.find((x) => x.id === str(o.id)) ?? (pdfs.length === 1 ? pdfs[0] : undefined);
      if (!d) return pdfs.length ? `No PDF "${str(o.id)}": the PDFs are listed above.` : "There's no PDF on the canvas.";
      const read = await readPdf(d.doc).catch(() => null);
      if (!read) return `Couldn't read the text of "${d.doc.title}".`;
      const question = str(o.ask).trim();
      if (question && !o.page && !o.find) {
        const hits = await searchPassages(passagesOf(read.text, read.pageOf), question, 8);
        return `"${d.doc.title}", the passages that best answer "${question}":\n\n${passageText(hits)}`;
      }
      return pdfLookup(d.doc.title, read, o);
    }
    if (key === "card") {
      const c = items.find((i): i is CardItem => i.kind === "card" && !i.hidden && i.id === str(v));
      return c ? cardContent(c) : `No card "${str(v)}": the cards are listed above.`;
    }
    if (key === "mine") return otherCanvases(store);
    if (key === "canvas") return readOtherCanvas(store, str(v));
    if (key === "read") {
      const url = str(v).trim();
      if (!/^https?:\/\//.test(url)) return "To read a page, give its full address.";
      try {
        const page = await readWebPage(url);
        let n = sources.find((x) => x.url === page.url)?.n;
        if (!n) {
          n = ++next;
          const found: FoundSource = { n, url: page.url, title: page.title, snippet: clip(page.text, 300), searcher: "read" };
          known.add(page.url);
          sources.push(found);
          await store.edit(hostId, (now) => (now?.kind === "card" || now?.kind === "outline" ? { sources: [...(now.sources ?? []), found] } : null));
        }
        return `You read [${n}] "${page.title}" (${page.site}):\n${page.text.slice(0, 40_000)}`;
      } catch (e) {
        return `Couldn't read ${url}: ${e instanceof Error ? e.message : String(e)}`;
      }
    }
    if (key === "search") {
      const query = str(v).trim().slice(0, 200);
      const found = (await search(query).catch(() => [] as FoundSource[]))
        .filter((f) => !known.has(f.url) && !known.has(name(f.title)) && (known.add(f.url), name(f.title) && known.add(name(f.title)), true))
        .slice(0, 5);
      const fresh = found.map((f) => ({ ...f, n: ++next }));
      sources.push(...fresh);
      if (fresh.length) await store.edit(hostId, (now) => (now?.kind === "card" || now?.kind === "outline" ? { sources: [...(now.sources ?? []), ...fresh] } : null));
      return fresh.length
        ? `You searched the web for "${query}" and found:\n${fresh.map((s) => `[${s.n}] ${s.title}: ${s.snippet}`).join("\n")}`
        : `You searched the web for "${query}" and found nothing new.`;
    }
    if (key === "run") {
      const lang = languageOf(o.language ?? "python");
      const code = str(o.code).slice(0, 20_000);
      if (!lang || !code.trim()) return "To run code, give a language (python or julia) and code.";
      return `You ran:\n${code}\nIt gave:\n${outputText(await runOnce(lang, code, 30_000))}`;
    }
    return "";
  };
  return look;
}

/** Writes one extension: the shape the reader picked (or the one their words call for) at a piece. */
export async function extendPiece(store: CanvasStore, cardId: string, extId: string) {
  const host = await growHost(store, cardId);
  const ext = host?.ext.find((e) => e.id === extId);
  if (!host || !ext) return;
  const card = host.card;
  const save = (patch: Partial<Extension>) =>
    store.edit(cardId, (now) => ((now?.kind === "card" || now?.kind === "outline") && now.ext ? { ext: now.ext.map((e) => (e.id === extId ? { ...e, ...patch } : e)) } : null));
  /** A card of its own, hung from the piece, which then points to it. */
  const open = async (kind: string, request: string, focus: string) => {
    let made: CardItem;
    if (kind === "explain") {
      const at = card ? await placeBeside(store, card) : { x: 0, y: 0 };
      const mark = card ? locate(card, focus) : undefined;
      made = { kind: "card", id: newId(), parentId: card?.id ?? "", selection: request, context: focus, ...(mark ? { mark } : {}), ...at, w: CARD_WIDTH, stage: "reading", subject: request };
      await store.add(made);
      void explainSelection(store, made.id).catch(() => {});
    } else made = await findFor(store, card, kind as ObjectKind, request, focus);
    const said = kind === "explain" ? "Opened a card" : MADE[kind as ObjectKind];
    await save({ status: "done", made: made.id, items: [ext.ask && request.trim().toLowerCase() === ext.ask.trim().toLowerCase() ? said : `${said}: ${request}`] });
  };
  try {
    const chain = lineage(host.piece, host.ext, ext.at);
    const piece = chain[chain.length - 1] ?? "";
    const sources = host.sources;
    const told = await readerNotes(store, card);
    const choosing = Boolean(ext.ask);
    // Said in their own words: a note goes beside the card, and a thing asked for (a video, a plot) is made
    // on its own card; anything else is grown here, in the shape the model picks.
    if (choosing) {
      const { kind, request } = await decideIntent(ext.ask!, `${host.subject}: ${ext.focus || piece}`);
      if (kind === "note") {
        await addNote(store, { text: request, by: "librarian", via: "canvas", on: { id: cardId, key: ext.at, quote: ext.focus || piece }, said: ext.ask });
        await store.edit(cardId, (now) => ((now?.kind === "card" || now?.kind === "outline") && now.ext ? { ext: now.ext.filter((e) => e.id !== extId) } : null));
        return;
      }
      if (kind !== "answer" && kind !== "concepts" && kind !== "edit" && kind !== "redraw" && kind !== "outside") return void (await open(kind, request, ext.focus || piece));
    }
    // A map's box rests on the paper: where it was drawn from, and the passages that bear on it, given from the start.
    let root = ext.at;
    for (let i = 0; i < 20; i++) {
      const x = /^x([^.]+)\./.exec(root);
      const up = x ? host.ext.find((e) => e.id === x[1])?.at : undefined;
      if (!up) break;
      root = up;
    }
    const drawn = host.drawnFrom?.(root) ?? "";
    const passages = host.drawnFrom && card && pdfReading(card) ? await pdfContext(card, ext.focus || piece, 8).catch(() => "") : "";
    const target: ExtensionShape = ext.shape;
    const shapes = choosing ? EXTENSION_SHAPES.map((k) => `- ${EXTEND_SHAPES[k]}`).join("\n") : `- ${EXTEND_SHAPES[target]}`;
    const { items } = await store.getState();
    const pdfs = items.filter((i): i is ImageItem & { doc: NonNullable<ImageItem["doc"]> } => i.kind === "image" && Boolean(i.doc) && !i.hidden);
    const others = items.filter((i): i is CardItem => i.kind === "card" && !i.hidden && i.id !== card?.id && i.stage !== "failed").slice(-200);
    const lines = [
      `Subject of the explanation: ${host.subject}`,
      `The whole explanation:\n${host.whole}`,
      `The piece they pointed at${chain.length > 1 ? " (with the pieces it grew from, top first)" : ""}:\n${chain.join("\n  → ")}`,
      ext.focus ? `They circled these words in it, and want more about them in particular: "${ext.focus}"` : "",
      choosing
        ? `They asked, in their own words: "${ext.ask}"\nChoose the one shape below that best answers that, and write it. Also return "shape": its name.\n${shapes}`
        : `The shape they asked for:\n${shapes}`,
      told ? `${told}\nPitch it to that.` : "",
      drawn ? `This is a map of a paper. Where in the paper the piece was drawn from:\n${drawn}` : "",
      passages,
      sources.length ? `Sources found earlier:\n${sources.map((s) => `[${s.n}] ${s.title}: ${s.snippet}`).join("\n")}` : "",
      pdfs.length ? `PDFs on the canvas:\n${pdfs.map((d) => `${d.id}: "${d.doc.title}", ${d.doc.pages} pages`).join("\n")}` : "",
      others.length ? `Other cards on the canvas:\n${others.map((c) => `${c.id}: "${clip(c.subject ?? c.selection ?? c.request ?? "a card", 120)}"`).join("\n")}` : "",
    ].filter(Boolean);
    const llm = (await loadConfig()).llm;
    const talk: Message[] = [
      { role: "system", content: EXTEND },
      { role: "user", content: `${lines.join("\n\n")}\n\n${growTools(Boolean(card))}` },
    ];
    const look = lookups(store, cardId, card, items, sources, ext.focus || piece);
    const chosenShape = (raw: Record<string, unknown>) => {
      const chosen = str(raw.shape) as ExtensionShape;
      return choosing && EXTENSION_SHAPES.includes(chosen) ? chosen : target;
    };
    /** What was written, as an extension; or, when nothing usable was, what was wrong with it. */
    const written = (raw: Record<string, unknown>): Partial<Extension> | string => {
      const shape = chosenShape(raw);
      const patch: Partial<Extension> = { shape, status: "done", label: str(raw.label).slice(0, 40) || undefined };
      if (shape === "parts") {
        patch.parts = (Array.isArray(raw.parts) ? raw.parts : [])
          .map((p) => p as Record<string, unknown>)
          .map((p) => ({ name: str(p.name ?? p.symbol).slice(0, 120), note: str(p.note ?? p.meaning).slice(0, 300) }))
          .filter((p) => p.name)
          .slice(0, 5);
        patch.together = str(raw.together).slice(0, 400) || undefined;
        return patch.parts.length ? patch : `There were no parts in it: write them as {"parts": [{"name": "...", "note": "..."}]}.`;
      }
      if (shape === "split") {
        patch.branches = (Array.isArray(raw.branches) ? raw.branches : [])
          .map((b) => b as Record<string, unknown>)
          .map((b) => ({ label: str(b.label).slice(0, 60), items: shortStrs(b.items, 4) }))
          .filter((b) => b.label || b.items.length)
          .slice(0, 2);
        return patch.branches.length >= 2 ? patch : `It didn't split into two: write {"branches": [{"label": "...", "items": [...]}, {"label": "...", "items": [...]}]}.`;
      }
      patch.items = shortStrs(raw.items, shape === "steps" ? 6 : shape === "box" ? 30 : 4);
      return patch.items.length ? patch : `There was nothing in it: write the lines as {"items": ["...", "..."]}, each a sentence.`;
    };
    let patch: Partial<Extension> | string = "Nothing was written.";
    for (let round = 0; ; round++) {
      const raw = await chatJson<Record<string, unknown>>(llm, talk);
      const opening = raw.open && typeof raw.open === "object" ? (raw.open as Record<string, unknown>) : null;
      if (opening && card && openKinds().includes(str(opening.kind))) return void (await open(str(opening.kind), str(opening.request).trim().slice(0, 300) || ext.focus || piece, ext.focus || piece));
      if (str(raw.decline).trim()) return void (await save({ status: "failed", error: str(raw.decline).trim().slice(0, 200) }));
      const asked = LOOKS.filter((k) => raw[k] !== undefined && raw[k] !== false && raw[k] !== "");
      const wrote = raw.items !== undefined || raw.parts !== undefined || raw.branches !== undefined;
      if (wrote) patch = written(raw);
      // Written: done. Out of rounds: what there is, or why not.
      if ((wrote && typeof patch !== "string") || round >= GROW_ROUNDS) break;
      const read = talk.reduce((n, m) => n + String(m.content).length, 0);
      const last = round + 1 >= GROW_ROUNDS || read >= GROW_CHARS;
      const then = last ? "Now write it (or open a card, or decline). No more looking things up." : "Look up more if you need to, or write it now.";
      // An answer with nothing usable in it goes back, said what was wrong, rather than failing: the model gets to
      // look things up and write it properly.
      if (!asked.length) {
        talk.push({ role: "assistant", content: JSON.stringify(raw) }, { role: "user", content: `${wrote ? patch : "That was neither something written nor a look-up."} ${then}` });
        continue;
      }
      const got = (await Promise.all(asked.map((k) => look(k, raw[k])))).filter(Boolean);
      talk.push({ role: "assistant", content: JSON.stringify(raw) }, { role: "user", content: `${got.join("\n\n")}\n\n${wrote ? `${patch} ` : ""}${then}` });
    }
    if (typeof patch === "string") throw new Error(`Couldn't write it after ${GROW_ROUNDS} rounds: ${patch}`);
    await save(patch);
  } catch (err) {
    await save({ status: "failed", error: (err instanceof Error ? err.message : String(err)).slice(0, 200) });
  }
}

// ---- Pointing at the page: what each piece refers to, shown beside it ----

const POINT = `The image is a page (a slide, or a page of a paper) that a reader is studying.
Below are the pieces of an explanation about part of it, each with a key.
Some pieces refer to something visible on this page: an equation, a diagram or figure, a particular line, a term, a piece of a formula.
For each piece that clearly does, give the box around that thing on the page.
Boxes are [x0, y0, x1, y1] in thousandths of the image's width and height (0 to 1000), measured from the top-left corner.
Make each box snug, but include all of the thing: the whole equation, the whole diagram.
Leave out pieces that are general background and point at nothing in particular here. Never box the whole page.
Never box the page's title or a heading: it only names the topic, which the reader already knows.
Return JSON only, no prose: {"boxes": {"<key>": [x0, y0, x1, y1]}}`;

/** The keys and texts of a Sem's pieces, as SemShapes draws them. */
const pieces = semPieces;

/**
 * Finds words in a card: in a piece of its shapes, else a message of its conversation. Returns
 * where they are and the words as they're written there, or nothing when they aren't in it. Case
 * and runs of spaces don't matter; anything else does: it's a check, not a guess.
 */
export function locate(card: CardItem, words: string): CardMark | undefined {
  const flat = (t: string) => t.toLowerCase().replace(/\s+/g, " ").trim();
  const want = flat(words);
  if (want.length < 2) return undefined;
  const where: [string, string][] = [
    ...(card.sem ? pieces(card.sem) : []),
    ...(card.chat ?? []).map((m, i): [string, string] => [`chat-${i}`, m.text]),
  ];
  for (const [piece, text] of where) {
    // The words as written there: same letters, the original case and spacing.
    const at = flat(text).indexOf(want);
    if (at < 0) continue;
    const exact = new RegExp(want.split(" ").map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s+"), "i").exec(text);
    return { piece, text: exact ? exact[0] : words.trim() };
  }
  return undefined;
}

/** The image a card's explanation is ultimately about, if it came from a box on one. */
/**
 * What the card's words or box were taken from, when it's something outside Saseo's own explanations: "the lecture",
 * "the PDF", "the page", "the picture". A card from another card's explanation, or from nothing, isn't one.
 */
async function grabbedFrom(store: CanvasStore, card: CardItem): Promise<string | undefined> {
  const parent = await store.findItem(card.parentId);
  if (parent?.kind === "card") {
    if (parent.origin?.kind === "page") return parent.origin.doc ? "the PDF" : "the page";
    // What was said at a stopped moment: a card under the moment's frame.
    if (parent.origin?.kind === "note") {
      const frame = await store.findItem(parent.parentId);
      if (frame?.kind === "image" && frame.moment) return "the lecture";
    }
    return undefined;
  }
  const img = await sourceImage(store, card);
  if (!img) return undefined;
  return img.moment || img.video ? "the lecture" : img.pdf || img.doc ? "the PDF" : img.source ? "the page" : "the picture";
}

async function sourceImage(store: CanvasStore, card: CardItem): Promise<ImageItem | undefined> {
  let cur: Item | undefined = card;
  for (let i = 0; cur && i < 50; i++) {
    const parent: Item | undefined = await store.findItem(cur.kind === "card" ? cur.parentId : cur.kind === "region" ? cur.imageId : "");
    if (!parent) return undefined;
    if (parent.kind === "image") return parent;
    cur = parent;
  }
  return undefined;
}

/** Converts a model's box to the image's natural pixels, or null if it isn't a usable box. */
function toRect(v: unknown, img: ImageItem): Rect | null {
  if (!Array.isArray(v) || v.length !== 4 || !v.every((n) => typeof n === "number" && Number.isFinite(n))) return null;
  let [x0, y0, x1, y1] = v as number[];
  // Thousandths, as asked; some models answer in pixels or fractions instead.
  const big = Math.max(x0, y0, x1, y1);
  const [sx, sy] = big <= 1.0001 ? [img.naturalW, img.naturalH] : big <= 1000 ? [img.naturalW / 1000, img.naturalH / 1000] : [1, 1];
  [x0, x1] = [Math.min(x0, x1) * sx, Math.max(x0, x1) * sx];
  [y0, y1] = [Math.min(y0, y1) * sy, Math.max(y0, y1) * sy];
  x0 = Math.max(0, x0);
  y0 = Math.max(0, y0);
  x1 = Math.min(img.naturalW, x1);
  y1 = Math.min(img.naturalH, y1);
  const w = x1 - x0;
  const h = y1 - y0;
  if (w < img.naturalW * 0.02 || h < img.naturalH * 0.015) return null;
  if (w * h > img.naturalW * img.naturalH * 0.6) return null; // the whole page points at nothing
  // A little margin, so the thing isn't cut off at its edges.
  const m = Math.round(Math.min(img.naturalW, img.naturalH) * 0.01);
  const rx = Math.max(0, Math.round(x0 - m));
  const ry = Math.max(0, Math.round(y0 - m));
  return { x: rx, y: ry, w: Math.min(img.naturalW - rx, Math.round(w + 2 * m)), h: Math.min(img.naturalH - ry, Math.round(h + 2 * m)) };
}

/** Finds where on the page each piece of a card's explanation points, if it came from an image. */
export async function pointAt(store: CanvasStore, cardId: string) {
  const card = (await store.findItem(cardId)) as CardItem | undefined;
  if (!card?.sem) return;
  const img = await sourceImage(store, card);
  const found = img && assetPath(img.asset);
  if (!img || !found) return;
  await store.update(cardId, { looking: "working", lookImage: img.id });
  try {
    const url = `data:${found.mime};base64,${(await readFile(found.file)).toString("base64")}`;
    const list = pieces(card.sem);
    const r = await chatJson<{ boxes?: Record<string, unknown> }>((await loadConfig()).llm, [
      { role: "system", content: POINT },
      {
        role: "user",
        content: [
          { type: "text", text: `The pieces:\n${list.map(([k, t]) => `${k}: ${t}`).join("\n")}` },
          { type: "image_url", image_url: { url } },
        ],
      },
    ]);
    const keys = new Set(list.map(([k]) => k));
    const looks: Record<string, Rect> = {};
    for (const [k, v] of Object.entries(r.boxes ?? {})) {
      const rough = keys.has(k) ? toRect(v, img) : null;
      // The model finds the right line but drifts along it: snap to the ink actually there.
      if (rough) looks[k] = await snap(found.file, img.naturalW, img.naturalH, rough).catch(() => rough);
    }
    await store.update(cardId, { looks, looking: "done", snapped: true });
  } catch {
    await store.update(cardId, { looking: "failed" });
  }
}

const RESOLVE = `A reader selected some words inside an explanation because they want to know more.
Work out what idea those words refer to IN THAT SENTENCE. Explanations often use everyday stand-ins
("an invisible push", "spread-out flow") for a real concept, and searching the literal words finds
nothing useful. Name the real concept the way an introductory textbook would title it.

That name becomes the subject of an explanation card, which answers about its subject: why it exists,
what it is, its parts, and how it is used here (or how it unfolds). Frame the subject so those questions
make sense of it. An idea or a term needs no framing: just its name. When the words name a particular
person, place, group, organisation, event or work, the reader wants that thing's part in what the
page is about, so the subject is its role there: "Slobodan Milošević's role in the breakup of
Yugoslavia", "Vienna's role in the Congress of Vienna", "the Treaty of Versailles' role in the rise of
fascism". Use the page's own subject, not the selected sentence.

Also judge the REGISTER of the selected words as used in that sentence. Mathematical writing switches
without warning between strict terms of art and casual description, and both look like plain English:
- "term": a technical term with a strict definition (e.g. "energy space", "well-posed", "Coulomb gauge")
- "idiom": a standard insider phrase or move with a precise meaning rarely spelled out (e.g. "closes the bootstrap")
- "casual": everyday words used loosely, often pointing at something precise (e.g. "+ better", "the worst term", "rougher")
- "notation": ONLY a symbol or formula visibly used loosely (in quote marks, with ≈, "morally"), meaning "roughly this"; a precise symbol (L^1(R^2), a defined function) is a "term"
Return JSON only, no prose:
{"concept": "the standard name of the idea, 2-6 words; for a particular person, place, group, event or work, its role in what the page is about, up to 12 words",
 "searchQuery": "2-6 plain words for BEGINNER material (intro notes, textbook chapters, videos) on that concept, without terms specific to the page; for a role, the thing and what it was a role in",
 "register": "term" | "idiom" | "casual" | "notation",
 "means": "for casual words or notation: what is actually meant, precisely, in one sentence; for a term or idiom: a one-line plain gloss; any math in it as LaTeX between \\( and \\)",
 "field": "for a term borrowed from another area of mathematics or physics, that area; otherwise empty"}`;

const REGISTER_QUESTION =
  "Judging as a researcher steeped in this field would, using the whole page and the chain of explanations in the state: in the sentence, are the selected words a strict technical term, an insider idiom, casual everyday language, or loosely used notation?";

const REGISTER_CRITERIA: Record<Register, string> = {
  term: "A technical term with a strict, formal definition.",
  idiom: "A standard insider phrase or proof move with a precise meaning that is rarely spelled out.",
  casual: "Everyday words used loosely or descriptively, not a defined term.",
  notation: "A symbol or formula visibly used loosely, such as inside quote marks or with ≈, meaning approximately. A precise symbol is a term.",
};

const isRegister = (v: unknown): v is Register => typeof v === "string" && v in REGISTER_CRITERIA;

/** What the selected words name, as a concept and a beginner search; null if the model can't say. */
async function resolveSelection(
  selection: string,
  sentence: string | undefined,
  context: string,
  lens = "",
): Promise<{ concept: string; searchQuery: string; register?: Omit<RegisterNote, "text"> } | null> {
  const config = await loadConfig();
  try {
    const r = await chatJson<{ concept?: string; searchQuery?: string; register?: string; means?: string; field?: string }>(config.llm, [
      { role: "system", content: RESOLVE },
      {
        role: "user",
        content: [
          `Selected words: ${selection}`,
          sentence ? `The sentence they are in: ${sentence}` : "",
          context ? `Everything known about where that sentence comes from:\n${context}` : "",
          // The reader's purpose: what these words mean for them, and what to search for.
          lens ? `${lens}\nLet it decide the concept, what the words mean here, and the search query.` : "",
        ]
          .filter(Boolean)
          .join("\n"),
      },
    ]);
    const concept = str(r.concept);
    const searchQuery = str(r.searchQuery);
    if (!concept || !searchQuery) return null;
    let register = isRegister(r.register) ? r.register : undefined;

    // Register is a typed choice, which is what the fast decision model is for. Its answer wins
    // when it is confident; the LLM's judgement is the fallback.
    if (systemOneConfigured(config.systemOne)) {
      try {
        const d = await decideChoice(
          config.systemOne,
          { selected: selection, sentence: sentence ?? "", context },
          REGISTER_QUESTION,
          REGISTER_CRITERIA,
        );
        if (isRegister(d.choice) && d.confidence >= 0.6) register = d.choice;
      } catch {
        // Advisory: keep the LLM's answer.
      }
    }
    return {
      concept,
      searchQuery,
      register: register ? { register, means: str(r.means), field: str(r.field) || undefined } : undefined,
    };
  } catch {
    return null;
  }
}

const REGISTER_GUIDANCE: Record<Register, string> = {
  term:
    "The selected words are a TERM OF ART with a strict definition. Give that actual definition, reached by descending from familiar ideas, and don't blur it into a loose analogy.",
  idiom:
    "The selected words are an INSIDER IDIOM. Say what the standard move or phrase means precisely, and why insiders say it this way.",
  casual:
    "The selected words are INFORMAL: the author is speaking loosely. Explain what they are pointing at, precisely, and make clear the words themselves aren't a defined term.",
  notation:
    "The selected notation is used LOOSELY (for example in quote marks). Explain the rough statement and what the exact one would add.",
};

/** What a card is about, in a line: its subject and the gist of what it says. */
export const cardLine = (c: CardItem) =>
  `${c.subject ?? c.selection ?? c.origin?.title ?? ""}${c.sem?.what?.gist ? `: ${c.sem.what.gist.slice(0, 200)}` : ""}`;

const SAME = `A reader asked for an explanation of some words on their canvas. Is it the same thing one of the cards already on
the canvas explains, so a second card would say it again? The same thing, not merely related, the same words, or a part of
it: "Pass@k metric" asked again from another card is the same; "pass@1" is not the same as "Pass@k metric".
Return JSON only: {"same": "the card's id, or empty when none is"}.`;

/**
 * The card already on the canvas that explains what was just asked for, if the model finds one (never by matching
 * words: the user, 2027-01-01: "you can't just go based on string match you have to ask the model"). Not the card
 * asked from, nor any it came from.
 */
export async function sameCard(store: CanvasStore, card: CardItem, subject: string, quoted: string): Promise<CardItem | null> {
  const { items } = await store.getState();
  const above = new Set<string>();
  for (let p = items.find((i) => i.id === card.parentId); p?.kind === "card"; p = items.find((i) => i.id === (p as CardItem).parentId)) {
    if (above.has(p.id)) break;
    above.add(p.id);
  }
  const cards = items.filter(
    (i): i is CardItem => i.kind === "card" && i.id !== card.id && !i.hidden && !i.sameAs && !above.has(i.id) && i.stage !== "failed" && Boolean(i.subject ?? i.selection),
  );
  if (!cards.length) return null;
  try {
    const r = await chatJson<{ same?: unknown }>((await loadConfig()).llm, [
      { role: "system", content: SAME },
      { role: "user", content: `Asked for: ${subject} (${quoted})\n\nThe cards:\n${cards.slice(-120).map((c) => `[${c.id}] ${cardLine(c)}`).join("\n")}` },
    ]);
    const id = typeof r.same === "string" ? r.same.replace(/[[\]\s]/g, "") : "";
    return cards.find((c) => c.id === id) ?? null;
  } catch {
    return null;
  }
}

/** The ask goes to the card already there: its line drawn to that one, and the card made for it put away. */
async function askedAgain(store: CanvasStore, card: CardItem, same: CardItem) {
  const from = { parentId: card.parentId, ...(card.mark ? { mark: card.mark } : {}), ...(card.context ? { context: card.context } : {}) };
  await store.edit(same.id, (now) => (now?.kind === "card" ? { alsoFrom: [...(now.alsoFrom ?? []), from] } : null));
  await store.update(card.id, { hidden: true, sameAs: same.id, stage: "done" });
}

/** For words the learner selected inside another card: explain them one level further down. */
export function explainSelection(store: CanvasStore, cardId: string) {
  return guard(store, cardId, async () => {
    const card = (await store.findItem(cardId)) as CardItem;
    const selection = card.selection ?? "";
    const { path, topic } = await ancestry(store, card);
    // From outside (AXIOMS 13c): not the page it was asked from, only that it was asked there and how.
    const context = card.outside ? outsideNote(card) : await trail(store, card);

    // First work out what the words mean where they were selected: the literal words of a plain
    // gloss ("invisible push") find nothing, while the page topic pulls the search back toward the
    // specialist material. Search for the concept itself, at beginner level.
    await store.update(cardId, { stage: "reading" });
    const resolved = await resolveSelection(selection, card.context, context, await readerNotes(store, card));
    // A card in a survey's row keeps the approach's name, as the row lists them.
    const subject = card.branch ? selection : (resolved?.concept ?? selection);
    const quoted = card.context ? `“${selection}” in: ${card.context}` : selection;
    const register: RegisterNote | undefined = resolved?.register ? { text: selection, ...resolved.register } : undefined;
    const searchQuery = resolved ? `${resolved.searchQuery} introduction` : `${selection} explained introduction`;
    // The same thing asked for again, from here or elsewhere: no second card, the ask's line goes to the one there.
    const same = await sameCard(store, card, subject, quoted);
    if (same) return void (await askedAgain(store, card, same));
    await store.update(cardId, { stage: "searching", subject, topic, transcription: card.context ? quoted : undefined, register, searchQuery });
    searchEarly(cardId, searchQuery);
    if (await askFirst(store, cardId)) return;
    await finishSelection(store, cardId);
  });
}

/**
 * When the words were picked from a Wikipedia article and are a link there, the article they link
 * to: the explanation crosses into it, the way the article itself would send a reader.
 */
async function linkedArticle(store: CanvasStore, card: CardItem): Promise<FoundSource | null> {
  const parent = await store.findItem(card.parentId);
  if (parent?.kind !== "card" || parent.origin?.kind !== "page" || !/(^|\.)wikipedia\.org\//.test(parent.origin.url.replace(/^https?:\/\//, ""))) return null;
  const link = matchWikiLink(await wikiLinks(parent.origin.url), card.selection ?? "");
  if (!link) return null;
  const read = await wikiLead(link.url);
  return { n: 1, url: link.url, title: `${read?.title ?? link.title} (Wikipedia)`, snippet: read?.lead ?? "", searcher: "wikipedia" };
}

/** Searches and writes the explanation of selected words, from what is stored on the card. */
async function finishSelection(store: CanvasStore, cardId: string) {
  const card = (await store.findItem(cardId)) as CardItem;
  const selection = card.selection ?? "";
  const { path, topic } = await ancestry(store, card);
  const context = card.outside ? outsideNote(card) : [await momentNote(store, card), await trail(store, card)].filter(Boolean).join("\n\n");
  const quoted = card.context ? `“${selection}” in: ${card.context}` : selection;
  const register = card.register;
  await store.update(cardId, { stage: "searching" });
  // Explaining a question someone typed (a note at the root), not words picked from a page or card.
  const parent = await store.findItem(card.parentId);
  const flow = parent?.kind === "card" && parent.origin?.kind === "note" && !parent.parentId;
  // A typed question may be answered by several approaches side by side: the model decides, once,
  // on the reader's own question. Before searching: a search for the one concept the question was
  // boiled down to ("ice core CO2 records") would only find that one approach.
  // Only the card answering the question itself: not cards opened on words of it.
  const answering = flow && parent?.kind === "card" && selection === (parent.pageText ?? parent.subject);
  const survey = answering ? (card.survey ?? (await surveyOf(selection, context))) : false;
  if (answering && card.survey === undefined) await store.update(cardId, { survey, ...(survey ? { subject: selection } : {}) });
  const searching = Promise.all([
    card.outside ? null : linkedArticle(store, card).catch(() => null),
    searchFor(cardId, survey ? selection : (card.searchQuery ?? `${selection} explained introduction`)),
  ]).then(([linked, found]) =>
    // Words that are a link in the Wikipedia article they were picked from lead to that article first.
    linked ? [linked, ...found.filter((f) => f.url !== linked.url)].map((s, i) => ({ ...s, n: i + 1 })) : found,
  );
  const guidance = register ? `${REGISTER_GUIDANCE[register.register]}${register.means ? ` (${register.means})` : ""}` : "";
  const writeWith = (sources: FoundSource[] | Promise<FoundSource[]>, frame?: OutsideFrame) =>
    write(store, card, survey ? selection : (card.subject ?? selection), quoted, topic, path, sources, [context, guidance].filter(Boolean).join("\n\n"), flow, survey || undefined, frame);
  if (!card.outside && !survey) {
    // A brief answer is written while the pages are found (AXIOMS 32): neither waits for the other.
    await store.update(cardId, { stage: "writing" });
    void searching.then((sources) => store.update(cardId, { sources }));
    await writeWith(searching);
  } else {
    let sources = await searching;
    // From outside (AXIOMS 13c): its Wikipedia article in other languages too, then where it sits and what it takes
    // for granted, found from all of them before a word of the explanation is written.
    let frame: OutsideFrame | undefined;
    if (card.outside) {
      const editions = await wikiEditions(card.subject ?? selection).catch(() => []);
      const seen = new Set(sources.map((x) => x.url));
      sources = [...sources, ...editionSources(editions.filter((e) => !seen.has(e.url)), sources.length + 1)];
      await store.update(cardId, { sources });
      frame = await frameOutside(card.subject ?? selection, outsideNote(card), sources);
      if (frame) await store.update(cardId, { outside: { ...card.outside, ...frame } });
    }
    await store.update(cardId, { stage: "writing", sources });
    await writeWith(sources, frame);
  }
  void pointAt(store, cardId);
  if (survey) void openSurvey(store, cardId, survey);
}

const SURVEY = `A reader typed a question. Decide, from the question and what you know of the subject, whether its real answer is
several distinct approaches side by side: methods, techniques, lines of evidence or schools, each worth an explanation
of its own (how past CO2 levels are known: ice cores, leaf stomata, boron isotopes and others, each covering a different
stretch of time). Most questions have one answer; split only when the answer really is several approaches.
Return JSON only: {"split": true | false,
 "approaches": [{"name": "the approach, as the field names it (a few words)", "gist": "one sentence: what it is and which part of the answer it gives"}],
 "together": "a short phrase: what the approaches add up to"}
With a split, give 2 to 6 approaches in a sensible order (by the stretch of time or scale they cover, say).`;

/** The approaches a typed question splits into, or false when it has one answer. */
export async function surveyOf(question: string, context: string): Promise<Survey | false> {
  try {
    const r = await chatJson<{ split?: unknown; approaches?: unknown; together?: unknown }>((await loadConfig()).llm, [
      { role: "system", content: SURVEY },
      {
        role: "user",
        content: [`The question: ${question}`, context ? `How they got here:\n${context}` : ""].filter(Boolean).join("\n\n"),
      },
    ]);
    const approaches = (Array.isArray(r.approaches) ? r.approaches : [])
      .map((a) => (a && typeof a === "object" ? (a as Record<string, unknown>) : {}))
      .map((a) => ({ name: str(a.name).slice(0, 120), gist: str(a.gist).slice(0, 400) }))
      .filter((a) => a.name)
      .slice(0, 6);
    if (r.split !== true || approaches.length < 2) return false;
    return { approaches, together: str(r.together).slice(0, 160) || "How they fit together" };
  } catch {
    return false; // one answer, as before
  }
}

/** Roughly how tall a written card is drawn, for placing what goes under it before the page measures it. */
function writtenHeight(c: CardItem): number {
  if (!c.sem) return expectedHeight(c);
  const sem = c.sem;
  const pieces = [...semPieces(sem).map(([, t]) => t), sem.name, ...(sem.sections ?? []).map((x) => x.title)].filter(Boolean);
  // About 64 characters a line in a card's width, a 24px line, room between pieces and for each section.
  const lines = pieces.reduce((n, t) => n + Math.ceil(t.length / 64), 0);
  return 260 + lines * 24 + pieces.length * 18 + (c.sources?.length ?? 0) * 26;
}

const ROW_GAP = 48;

/**
 * Opens a survey's row: a card for each approach, side by side to the right of the framing card,
 * then (once they are written) one under them for what they add up to.
 */
async function openSurvey(store: CanvasStore, cardId: string, survey: Survey) {
  const frame = (await store.findItem(cardId)) as CardItem;
  const question = frame.subject ?? frame.selection ?? "";
  const { items } = await store.getState();
  // Opened before (a retry): only what's missing.
  const have = items.filter((i): i is CardItem => i.kind === "card" && i.parentId === cardId && !!i.branch);
  const methods = have.filter((c) => c.branch === "method");
  if (!methods.length) {
    const x0 = frame.x + frame.w + 96;
    const n = survey.approaches.length;
    const y = await freeY(store, x0, n * CARD_WIDTH + (n - 1) * ROW_GAP, frame.y + 96, 1100);
    for (const [i, a] of survey.approaches.entries()) {
      const mark = locate(frame, a.name);
      const c: CardItem = {
        kind: "card",
        id: newId(),
        parentId: cardId,
        branch: "method",
        selection: a.name,
        ...(mark ? { mark } : {}),
        context: `${a.name}: one of the ways to answer "${question}". ${a.gist}`,
        x: x0 + i * (CARD_WIDTH + ROW_GAP),
        y,
        w: CARD_WIDTH,
        stage: "reading",
        subject: a.name,
        // Opened together, so none stops to ask the reader something first.
        clarify: { question: "", options: [], answer: "" },
      };
      await store.add(c);
      methods.push(c);
    }
  }
  await Promise.all(methods.map(async (c) => ((await store.findItem(c.id)) as CardItem | undefined)?.stage !== "done" && explainSelection(store, c.id).catch(() => {})));
  if (have.some((c) => c.branch === "sum")) return;
  const written = (await Promise.all(methods.map((c) => store.findItem(c.id)))).filter((c): c is CardItem => c?.kind === "card");
  if (!written.length) return;
  const left = Math.min(...written.map((c) => c.x));
  const right = Math.max(...written.map((c) => c.x + c.w));
  const bottom = Math.max(...written.map((c) => c.y + writtenHeight(c)));
  const sum: CardItem = {
    kind: "card",
    id: newId(),
    parentId: cardId,
    branch: "sum",
    selection: survey.together,
    context: `What ${written.map((c) => c.subject ?? c.selection).join(", ")} add up to, as answers to "${question}": how they fit together, where they agree or disagree, and what none of them covers.`,
    x: Math.round((left + right) / 2 - CARD_WIDTH / 2),
    y: await freeY(store, Math.round((left + right) / 2 - CARD_WIDTH / 2), CARD_WIDTH, bottom + 140, 1000),
    w: CARD_WIDTH,
    stage: "reading",
    subject: survey.together,
    clarify: { question: "", options: [], answer: "" },
  };
  await store.add(sum);
  await explainSelection(store, sum.id).catch(() => {});
}

// ---- Clarifying questions: about the reader's goal and context, before explaining ----

const CLARIFY = `You are a research librarian about to explain something to a curious reader who is not a specialist.
Before explaining, decide whether ONE short question to the reader would change the explanation a lot.
Good reasons to ask:
- You don't know WHY they are reading this (following a talk, a course, their own research, curiosity) and it changes where to start or how deep to go.
- You don't know what they already know (say, calculus but not linear algebra) and the explanation hinges on it.
- What they asked could mean two quite different things.
If they haven't told you anything about themselves yet, a question about their goal or background is usually worth asking:
it decides where the explanation starts. Once you know those, ask again only when what they asked is genuinely ambiguous.
Do NOT ask when they have already told you (see below), when the page or their words make it clear, or when the explanation
would come out about the same either way. Never ask about something you could look up.
Also say what the subject is: "one idea" (a concept, method, result, event, person, place: something with its own reasons
and workings), "a kind of thing" (a property or class that things have or belong to, like holomorphic or a parliamentary
system, or a field among its neighbors, like epidemiology beside virology: what you'd want is what makes something one,
examples, and how to tell), or "unsure" when it could fairly be either.
Return JSON only, no prose:
{"form": "one idea" | "a kind of thing" | "unsure",
 "ask": true or false,
 "question": "if asking: one short, friendly question in plain words",
 "options": ["if asking: 2 to 4 likely answers, a few words each, that the reader can click"]}`;

/**
 * What's known of the reader, for a prompt: the goal they set on this canvas (the lens it's written
 * through, see goals.ts), what they've said about themselves here, and what's been gathered about them
 * across their canvases (profile.ts).
 */
export async function readerNotes(store: CanvasStore, card?: CardItem): Promise<string> {
  const notes = (await getCanvasInfo(store.id))?.reader ?? [];
  const s = await store.getState();
  const lens = goalLens(s.goals ?? [], s.items, card, s.lens);
  const told = notes.length
    ? `What the reader has told you about themselves:\n${notes.map((n) => `- Asked "${n.q}": ${n.a || "they preferred not to say; just explain"}`).join("\n")}`
    : "";
  const known = await profileNotes(await readerOf(store));
  // Words they had to look up here: a sign of how plainly to write, and which words to explain in passing.
  const looked = [...new Set(s.items.flatMap((i) => (i.kind === "card" || i.kind === "image" ? (i.defined ?? []).map((d) => d.text) : [])))];
  const lookedUp = looked.length ? `Words they had to look up on this canvas: ${looked.slice(-30).map((w) => `"${w}"`).join(", ")}. Write more plainly than that material did, and say what such words mean when you use them.` : "";
  const all = [lens, told, known, lookedUp].filter(Boolean).join("\n\n");
  // Said plainly what it is, so it's never taken for the material: a model given it beside a page's text
  // once wrote it into the page's sections as if the page said it.
  return all
    ? `=== About the reader: for you only. It is not part of the material, and none of it goes into your answer; it only decides how you pitch it ===\n${all}\n=== End of what's known about the reader ===`
    : "";
}

const DEFINE = `Someone reading this picked some words and asked what they mean. Say what they mean as they're used here, in
one or two short, plain sentences, for someone new to the field. Use no jargon of your own, and don't restate the words.
If they're specific to this material (a name it gives something, a level, a track), say what they are in it.
Answer with JSON: {"means": "…"}`;

/** What picked words mean, as they're used where they were picked: a sentence or two, for the canvas's glossary. */
export async function defineWords(store: CanvasStore, on: CardItem | ImageItem, words: string, context: string): Promise<string> {
  const card = on.kind === "card" ? on : undefined;
  const root = card ? (await ancestry(store, card)).root : undefined;
  const page = on.pageText ?? root?.pageText ?? "";
  const lines = [
    `The words: "${words}"`,
    context ? `Where they were picked:\n${context}` : "",
    card?.subject ? `On a card about: ${card.subject}` : on.kind === "image" && on.doc ? `In the PDF "${on.doc.title || on.name}"` : "",
    page ? `The material it comes from begins:\n${page.slice(0, 4000)}` : "",
    await readerNotes(store, card),
  ].filter(Boolean);
  const raw = await chatJson<{ means?: unknown }>((await loadConfig()).llm, [
    { role: "system", content: DEFINE },
    { role: "user", content: lines.join("\n\n") },
  ]);
  const means = typeof raw.means === "string" ? raw.means.trim() : "";
  if (!means) throw new Error("no definition came back");
  return means.slice(0, 600);
}

/** Just the goal, for a short prompt (a search query, a pick of videos): "" if they've set none. */
async function goalLine(store: CanvasStore, card?: CardItem): Promise<string> {
  const s = await store.getState();
  const lens = goalsFor(s.goals ?? [], s.items, card, s.lens);
  return lens.length ? `The reader's goal, which this is for: ${lens.map((g) => g.text).join("; then ")}` : "";
}

/** Asks the reader a question first when the model judges it would change the answer; true if it asked. */
async function askFirst(store: CanvasStore, cardId: string): Promise<boolean> {
  const card = (await store.findItem(cardId)) as CardItem;
  if (card.clarify) return false; // asked already: answered, skipped, or being retried
  const notes = (await getCanvasInfo(store.id))?.reader ?? [];
  // Enough is known about the reader to stop asking about them; which kind of card it is can still be asked.
  const enough = notes.length >= 4;
  const { path, root } = await ancestry(store, card);
  const lines = [
    `Subject: ${card.subject ?? card.selection ?? "?"}`,
    `What the reader selected or asked: ${card.transcription ?? card.selection ?? ""}`,
    card.topic ? `The page is about: ${card.topic}` : "",
    path.length ? `They got here by asking about: ${path.join(" → ")}` : "",
    card.outside ? outsideNote(card) : (card.pageText ?? root?.pageText) ? `The page begins:\n${(card.pageText ?? root?.pageText ?? "").slice(0, 1500)}` : "",
    (await readerNotes(store, card)) || "They haven't told you anything about themselves or their goal yet.",
  ].filter(Boolean);
  try {
    const r = await chatJson<{ form?: unknown; ask?: unknown; question?: unknown; options?: unknown }>((await loadConfig()).llm, [
      { role: "system", content: CLARIFY },
      { role: "user", content: lines.join("\n\n") },
    ]);
    // One idea or a kind of thing: decided, it's kept for the explanation; if the librarian can't tell, the reader is asked.
    const form = str(r.form).toLowerCase();
    if (!card.form && form === "unsure") {
      await store.update(cardId, { stage: "asking", clarify: { question: KIND_OF_CARD.question, options: [KIND_OF_CARD.idea, KIND_OF_CARD.kind], about: "form" } });
      return true;
    }
    if (!card.form && (form === "one idea" || form === "a kind of thing")) await store.update(cardId, { form: form === "one idea" ? "idea" : "kind" });
    const question = str(r.question).slice(0, 300);
    if (enough || r.ask !== true || !question) return false;
    const options = strs(r.options, 4).map((o) => o.slice(0, 80));
    await store.update(cardId, { stage: "asking", clarify: { question, options } });
    return true;
  } catch {
    return false; // asking is optional; explain without it
  }
}

/** Carries on explaining once the reader has answered (or skipped) the question. */
export function continueAfterAnswer(store: CanvasStore, cardId: string) {
  return guard(store, cardId, async () => {
    const card = (await store.findItem(cardId)) as CardItem;
    const parent = await store.findItem(card.parentId);
    await (parent?.kind === "region" ? finishRegion(store, cardId) : finishSelection(store, cardId));
  });
}

// ---- Relations: the learner asks how two things are related ----

/**
 * What the reader asked when they connected the two, for naming the relation and finding material.
 * A directed kind also says which way it goes.
 */
const RELATE_ASK: Record<RelationKind, string> = {
  relates: `asked how they are related. They are not claiming they ARE related; they want to find out.
{"relation": "a short name for how they relate, 3-8 words, or 'only loosely related' if that's the truth",`,
  differs: `asked how they are different. They are usually close: rival standards, schools, methods or versions of one idea (US GAAP and IFRS, two ways to value inventory).
{"relation": "a short name for the main difference, 3-8 words, or 'no real difference' if that's the truth",`,
  disputes: `asked where they disagree: two positions, schools of thought or claims that compete.
{"relation": "a short name for the question they disagree on, 3-8 words, or 'they don't really disagree' if that's the truth",`,
  leads: `asked whether one leads to the other: causes it, makes it possible, comes before it or is derived into it.
{"relation": "a short name for how one leads to the other, 3-8 words, or 'neither leads to the other' if that's the truth",
 "first": "FIRST if the first leads to the second, SECOND if the second leads to the first, NEITHER if neither does",`,
  within: `asked whether one is part of the other: a piece of it, a kind or case of it, or contained in it.
{"relation": "a short name for how one sits within the other, 3-8 words, or 'neither is part of the other' if that's the truth",
 "first": "FIRST if the first is part of the second, SECOND if the second is part of the first, NEITHER if neither is",`,
};

const relatePrompt = (kind: RelationKind) => `A reader dragged a connection between two things they are studying and ${RELATE_ASK[kind]}
 "searchQuery": "2-6 plain words for BEGINNER material on this, without terms specific to the page"}
Return only that JSON, no prose.`;

/** How the explanation's shapes are filled for each kind of question. */
const RELATION_GUIDANCE: Record<RelationKind, string> = {
  relates: `The reader asked how the two things below are related; they are not claiming they are. Explain the ACTUAL relationship:
- "why": the chain that links the first to the second, step by step.
- "what": the relationship in one sentence (gist). If they are only loosely related or not related at all, say so plainly here.
- "parts": exactly two entries, the first thing then the second; "symbol" is its name, "meaning" its role in the relationship.
- "together": the connecting idea that joins them.
- "here": where on this page the link matters, if it does.`,
  differs: `The reader asked how the two things below are DIFFERENT. They are probably close cousins, so the differences are what's hard to see. Be exact:
- "what": the core difference in one sentence (gist). If they don't really differ, say so plainly.
- "parts": the points of difference, 2 to 6, the most consequential first, drawn as a table with a column for each. "symbol" names the point (a few words: "Inventory", "When revenue counts"); "meaning" is the FIRST's side of it only, "note" the SECOND's side of it only, each a short phrase without naming which it is.
- "why": why they differ: where each comes from, the thinking or circumstances behind each.
- "together": what they share, the common ground both stand on.
- "here": when the difference matters in practice: who has to care, and what changes.`,
  disputes: `The reader asked where the two things below DISAGREE. Be fair to both: neither side is a straw man, and say plainly where the evidence stands.
- "what": the question they disagree on, in one sentence (gist). If they don't really disagree, say so plainly.
- "parts": exactly two entries, the first position then the second; "symbol" names it, "meaning" its answer to the question and its strongest reason; "note" the best evidence or example on its side.
- "why": how the disagreement arose, and why it hasn't been settled.
- "together": the common ground: what both accept, and what would settle it.
- "here": where the disagreement matters in practice.`,
  leads: `The reader asked whether one of the two things below LEADS TO the other. Say which way it goes, and how: a cause, a precondition, a step before, a derivation. If neither leads to the other, say so plainly.
- "what": how the one leads to the other, in one sentence (gist), naming which comes first.
- "why": the chain from the one to the other, step by step, in order.
- "parts": exactly two entries in the order it goes, the one that comes first first; "symbol" is its name, "meaning" its role.
- "together": the mechanism that carries the one to the other, in one sentence: it labels the arrow between them.
- "here": where on this page that matters, if it does.`,
  within: `The reader asked whether one of the two things below is PART OF the other: a piece of it, a kind or case of it, contained in it. Say which, and what kind of part. If neither is, say so plainly.
- "what": how the one sits within the other, in one sentence (gist).
- "parts": exactly two entries, the whole first, then the part; "symbol" is its name, "meaning" what it is in this relation.
- "why": why the part belongs to the whole: what it does there, or what makes it a case of it.
- "together": what the whole is, taken with this part.
- "here": where on this page that matters, if it does.`,
};

/** One side of a relation, with everything known about where it came from. */
const READ_PAGE = `Read this whole page for a reader who will study it.
Return JSON only, no prose:
{"pageText": "all of the page's text in reading order, with any math as LaTeX between \\( and \\)", "topic": "what the page is about, a few words"}`;

/**
 * A whole image's text, read by the vision model the first time anything needs it and kept on the
 * image, so each page is read once however many relations and questions use it.
 */
async function readPage(store: CanvasStore, imageId: string): Promise<{ pageText: string; topic: string }> {
  const img = await store.findItem(imageId);
  if (img?.kind !== "image") return { pageText: "", topic: "" };
  if (img.pageText) return { pageText: img.pageText, topic: img.topic ?? "" };
  const found = assetPath(img.asset);
  if (!found) return { pageText: "", topic: "" };
  const url = `data:${found.mime};base64,${(await readFile(found.file)).toString("base64")}`;
  const config = await loadConfig();
  const r = await chatJson<{ pageText?: string; topic?: string }>(config.llm, [
    { role: "system", content: READ_PAGE },
    { role: "user", content: [{ type: "text", text: "Here is the page." }, { type: "image_url", image_url: { url } }] },
  ]);
  const pageText = str(r.pageText).slice(0, 8000);
  const topic = str(r.topic);
  if (pageText) await store.update(imageId, { pageText, topic });
  return { pageText, topic };
}

/** A PDF's reading card, if this is one. */
const pdfReading = (c: CardItem) => (c.origin?.kind === "page" && c.origin.doc && c.pageText ? c : null);

/**
 * What the librarian is shown of a whole PDF: its sections with their pages, and the passages that
 * bear on `query` (each marked with its pages), rather than as much of the start as fits.
 */
export async function pdfContext(card: CardItem, query: string, k = 8): Promise<string> {
  const passages = passagesOf(card.pageText ?? "", card.paraPages);
  const hits = await searchPassages(passages, query || card.subject || "", k);
  const heads = paragraphs(card.pageText ?? "")
    .map((p, i) => [p, card.paraPages?.[i]] as const)
    .filter(([p]) => headingOf(p))
    .map(([p, n]) => `${headingOf(p)!.text}${n ? ` (p. ${n})` : ""}`);
  return [
    `The PDF "${card.subject ?? ""}"${card.origin?.kind === "page" && card.origin.site ? ` (${card.origin.site})` : ""}. Its sections: ${heads.join("; ")}.`,
    `The passages of it that bear on this, each marked with its pages:

${passageText(hits)}`,
    `When you use something from it, say which page it's on ("p. 7"). If what's asked isn't in these passages, say so rather than guess.`,
  ].join("\n\n");
}

async function describe(store: CanvasStore, id: string, query = ""): Promise<{ name: string; text: string }> {
  // A box inside a map: itself, in the map it's part of.
  const end = relEnd(id);
  if (end.node) {
    const map = await store.findItem(end.id);
    const box = mapBox(map, end.node);
    if (!box) return { name: "?", text: "" };
    const whole = await describe(store, end.id, query);
    return { name: box.name, text: `The box "${box.name}" (${box.says}) in a map of "${whole.name}".\n\nThe whole map, for context:\n${whole.text}` };
  }
  const item = await store.findItem(id);
  if (item?.kind === "image") {
    // A whole slide: read it (once) and describe it by what it says.
    const { pageText, topic } = await readPage(store, id);
    const name = topic || item.name;
    return { name, text: [`The whole page "${name}" (${item.name}) reads:`, pageText].filter(Boolean).join("\n") };
  }
  if (item?.kind === "outline" && item.spelled) {
    // A map is a card: described by its boxes and how they join, what grew from them, and its source.
    const host = await growHost(store, id);
    const grown = (item.ext ?? []).filter((e) => e.status === "done").map((e) => `- grown from "${host?.piece(e.at).split(":")[0] ?? e.at}": ${[...(e.items ?? []), ...(e.parts ?? []).map((p) => `${p.name}: ${p.note}`), ...(e.branches ?? []).flatMap((b) => [b.label, ...b.items])].join("; ")}`);
    const reading = host?.card;
    return {
      name: item.title,
      text: [
        `A map of "${item.title}", drawn in shapes:\n${spellingText(item.spelled)}`,
        grown.length ? `Grown from its boxes:\n${grown.join("\n")}` : "",
        reading ? (pdfReading(reading) ? await pdfContext(reading, query) : reading.pageText ? `The page it maps reads:\n${reading.pageText}` : "") : "",
      ]
        .filter(Boolean)
        .join("\n\n"),
    };
  }
  if (item?.kind !== "card") return { name: "?", text: "" };
  const name = item.subject ?? item.selection ?? "this";
  const lines = [
    `"${name}"`,
    item.transcription ? `Selected text: ${item.transcription}` : "",
    pdfReading(item) ? await pdfContext(item, query) : item.pageText ? `The page it came from reads:\n${item.pageText}` : "",
    await trail(store, item),
    `Its explanation:\n${cardText(item)}`,
  ];
  return { name, text: lines.filter(Boolean).join("\n") };
}

export function explainRelation(store: CanvasStore, cardId: string) {
  return guard(store, cardId, async () => {
    const card = (await store.findItem(cardId)) as CardItem;
    const [aId, bId] = card.relates!;
    await store.update(cardId, { stage: "reading" });
    const [a, b] = await Promise.all([describe(store, aId), describe(store, bId)]);
    const config = await loadConfig();
    const goal = await goalLine(store, card);
    const both = `FIRST: ${a.text}\n\nSECOND: ${b.text}${goal ? `\n\n${goal}. Compare them as it matters for that.` : ""}`;

    const kind = card.relKind ?? "relates";
    let relation = `${a.name} and ${b.name}`;
    let query = `${a.name} ${b.name} ${kind === "differs" ? "difference" : kind === "disputes" ? "debate" : "relationship"}`;
    let relFrom: 0 | 1 | undefined;
    try {
      const r = await chatJson<{ relation?: string; searchQuery?: string; first?: string }>(config.llm, [
        { role: "system", content: relatePrompt(kind) },
        { role: "user", content: both },
      ]);
      relation = str(r.relation) || relation;
      query = str(r.searchQuery) || query;
      const first = str(r.first).toUpperCase();
      if (DIRECTED.includes(kind)) relFrom = first.startsWith("FIRST") ? 0 : first.startsWith("SECOND") ? 1 : undefined;
    } catch {
      // Fall back to searching the two names together.
    }
    const subject = relation;
    await store.update(cardId, { stage: "searching", subject, relFrom });
    const sources = await search(`${query} introduction`);
    await store.update(cardId, { stage: "writing", sources });
    const pair = `"${a.name}" and "${b.name}"`;
    const ask = RELATION_ASK[kind];
    const asked = ask.includes("they") ? ask.replace("they", pair) : ask.replace("one", `one of ${pair}`);
    await write(store, card, subject, asked, undefined, [], sources, `${RELATION_GUIDANCE[kind]}\n\n${both}`);
  });
}

/**
 * Asks how two things are related: a relation card hung from both (the Y connector), explained.
 * Either may be a card or a whole image. Without a place, it goes below the two, between them.
 */
export async function relate(store: CanvasStore, aId: string, bId: string, at?: { x: number; y: number }, kind: RelationKind = "relates"): Promise<CardItem | null> {
  // Either end may be a box inside a map ("<map>~<box>"): a map is a card, and so are its boxes.
  const ea = relEnd(aId);
  const eb = relEnd(bId);
  const [a, b] = await Promise.all([store.findItem(ea.id), store.findItem(eb.id)]);
  // Cards, pictures, and maps in the shape letters (a map is a card).
  type Relatable = CardItem | ImageItem | OutlineItem;
  const relatable = (i: typeof a, node?: string): i is Relatable =>
    node ? Boolean(mapBox(i, node)) : i?.kind === "card" || i?.kind === "image" || (i?.kind === "outline" && Boolean(i.spelled));
  if (!relatable(a, ea.node) || !relatable(b, eb.node) || aId === bId) return null;
  const label = (i: Relatable, node?: string) =>
    node ? (mapBox(i, node)?.name ?? "this") : i.kind === "card" ? (i.subject ?? "this") : i.kind === "outline" ? `the map of ${i.title}` : (i.topic ?? i.name);
  const bottom = (i: Relatable) => i.y + (i.kind === "card" ? (i.h ?? (i.sem ? 900 : 300)) : i.kind === "outline" ? 900 : i.h);
  const place = at ?? { x: Math.round((a.x + a.w / 2 + b.x + b.w / 2) / 2 - CARD_WIDTH / 2), y: Math.round(Math.max(bottom(a), bottom(b)) + 80) };
  const card: CardItem = {
    kind: "card",
    id: newId(),
    parentId: a.id,
    relates: [aId, bId],
    ...(kind !== "relates" ? { relKind: kind } : {}),
    x: Math.round(place.x),
    y: Math.round(place.y),
    w: CARD_WIDTH,
    stage: "reading",
    subject: `${label(a, ea.node)} ${RELATION_MARK[kind]} ${label(b, eb.node)}`,
  };
  await store.add(card);
  void explainRelation(store, card.id);
  return card;
}

// ---- Conversation held at a card ----

const CHAT = `You are a research librarian with unlimited time, talking with a curious, intelligent reader who is not a specialist.
The conversation is about ONE card on their canvas; everything known about it follows.
Rules:
- Descend, never climb: answer with ideas more familiar than what is asked about, and gloss any technical term you must use in plain words.
- Say plainly when a word is a strict technical term and when it is being used loosely.
- Be faithful. Where one of the card's numbered sources supports a claim, cite it as [n]. If you don't know, say so.
- Be brief: 1 to 4 sentences unless the reader asks for more. Plain text, math as plain text.
- The canvas makes things when the reader asks for them in this box: cards on each of several concepts or methods, or a
  card for every item in a list (all of them, dozens if need be),
  videos, reading, papers, pictures, diagrams, tables, plots, graphs, maps, notebooks, notes. Never say you can't make
  cards or find things; you're answering in words because this message was read as a question. If they wanted something
  made, say what to ask for ("ask for a card on each").`;

/** Answers the learner's latest message in a card's conversation, with everything known about the card. */
/**
 * A card's or map's conversation answered in words. `guided`: the parts of Saseo's own guide that match a question
 * about Saseo itself ("how do I use my Anthropic key"), answered from them.
 */
export async function chatAbout(store: CanvasStore, cardId: string, guided?: string) {
  const config = await loadConfig();
  // A map's conversation is answered the same way, from what describes it (its boxes and its source).
  const item = await store.findItem(cardId);
  const card = (item?.kind === "outline" ? { ...item, kind: "card", subject: item.title } : item) as CardItem;
  try {
    const asked = [...(card.chat ?? [])].reverse().find((m) => m.role === "user")?.text ?? "";
    const about = await describe(store, cardId, asked);
    const told = await readerNotes(store, card);
    const sources = (card.sources ?? []).map((s) => `[${s.n}] ${s.title} (${s.url})\n${s.snippet}`).join("\n\n");
    const history: Message[] = (card.chat ?? []).slice(-20).map((m) => ({ role: m.role, content: m.text }));
    const reply = await chat(config.llm, [
      { role: "system", content: `${CHAT}\n\nThe card:\n${about.text}${sources ? `\n\nIts sources:\n${sources}` : ""}${card.gdoc ? `\n\n${gdocChangesText(card)}` : ""}${told ? `\n\n${told}` : ""}${guided ? `\n\nThey're asking about Saseo itself. Saseo's guide, where it matches:\n${guided}\nAnswer from it, naming the buttons as it does; never make up a button or a step it doesn't have.` : ""}` },
      ...history,
    ]);
    await store.record({ type: "chat", id: cardId, message: { role: "assistant", text: reply.trim(), at: new Date().toISOString() } });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const timedOut = err instanceof Error && (err.name === "TimeoutError" || /aborted due to timeout/.test(message));
    // Stopped by the reader: the conversation already says so.
    if (wasStopped()) return;
    const text = timedOut
      ? `(No answer within ${config.llm.timeoutSeconds} seconds. Ask again, or raise the timeout in Settings.)`
      : `(Couldn't answer: ${message})`;
    await store.record({ type: "chat", id: cardId, message: { role: "assistant", text, at: new Date().toISOString() } });
  } finally {
    await store.update(cardId, { chatPending: false });
  }
}

// ---- Things a conversation can make ----
// Asking for videos, reading or a diagram makes an object on its own card, connected to the card
// it was asked from, so a card gathers a collection instead of a long transcript.

export type Intent = "answer" | "saseo" | "explain" | "relate" | "note" | "concepts" | "edit" | "redraw" | "shapemap" | "outside" | "thinking" | "errand" | ObjectKind;

const INTENT_CRITERIA: Record<Intent, string> = {
  answer: "Only a question about what this card itself says, answered in words: why a line says what it does, whether a step is right, what it means here. Not a question about a subject (that's explain), nor how two things relate (that's relate).",
  saseo: "A question about Saseo itself, the app they're using: how to do something in it, where a button is, what it can do (use their own API key, put a camera on, share a canvas, connect Zotero).",
  explain: "A question about a subject, idea, term or method (what is X, how does X work, why does X happen), even one the card mentions: explained on a card of its own beside this one.",
  relate: "A question about how this card's subject relates to, differs from or connects with another thing the reader has been looking at.",
  shapemap: "A request for a map of ideas, laid out on the canvas: something explained, compared or worked through as a map (do that in a map, map it out, map how these differ). Not a map of places on the earth.",
  note: "A request to note, jot down or remember something for later, rather than to answer it now.",
  errand: "A request to go and do something that takes several steps, then say what came of it: find things, listen to or read them, and report back (by email, or when it's done). Not one thing made now, nor a question answered now.",
  thinking: "A request to think harder or less in this conversation: more carefully, deeper, or quicker and lighter.",
  redraw: "A request to change a diagram already drawn on the canvas: add something to it, take something out, relabel or correct it. It may name the diagram by number (diagram 2) or as the diagram.",
  edit: "A request to change the card itself: correct, reword, simplify, remove or replace something in its explanation or one of its numbered sources (a mistake, a confusing step, a dead or wrong link).",
  outside: "The reader says they're lost on this card: it makes no sense to them, or it's all jargon written for insiders, so they need it from scratch, from outside the page.",
  concepts: "A request to open cards on several of the concepts, ideas, methods or terms in what the card is about, or on each item of a list, each explained on its own card. Not a message that says not to open anything, or asks for a plan or a list first.",
  videos: "A request for videos, lectures or talks to watch.",
  links: "A request for pages others have made, to read or to use: articles, notes, textbook chapters, or interactive examples, demos and visualizations someone has built.",
  diagram: "A request to draw, sketch or diagram something: a picture made for them.",
  gallery: "A request to see pictures, images, photographs, artwork or drawings of something, or what it looks or looked like.",
  papers: "A request for research papers, preprints or arXiv articles.",
  notebook: "A request for code, a worked example to run, or a Jupyter notebook.",
  table: "A request for data, figures, statistics or numbers, as a table or to compare.",
  plot: "A request to plot or graph a function, equation or curve, or data points, on axes.",
  playground: "A request to play with, explore or get a feel for something by changing its quantities: sliders, a simulation, an interactive picture, what happens when a value changes.",
  graph: "A request for a network of nodes and edges: a graph in graph theory, a tree, a map of how things connect.",
  map: "A request for a geographic map: where places are, a route, countries or regions.",
  set: "A request for a collection to look through: the top, main or notable people, groups, works or things of something, as a list.",
  cluster: "A request to classify, group, sort or cluster many things (the projects in a thread, the items in a list, the papers in a field) into the kinds they fall into.",
};
const isIntent = (v: unknown): v is Intent => typeof v === "string" && v in INTENT_CRITERIA;

const INTENT = `A reader typed a message in the conversation box on a card about a topic they are studying.
Decide what they want: an answer in words, or an object made for them.
Return JSON only: {"kind": "answer" | "saseo" | "explain" | "relate" | "note" | "errand" | "thinking" | "concepts" | "outside" | "edit" | "redraw" | "shapemap" | "set" | "gallery" | "videos" | "links" | "diagram" | "papers" | "notebook" | "table" | "plot" | "playground" | "graph" | "map" | "cluster", "request": "what they asked for, restated in a few words"}
- "saseo": they ask about Saseo itself, the app they're using: how to do something in it, where a button is, what it
  can do ("how do I use my Anthropic key", "how do I get my camera on here", "can I share this"). "request" restates it.
- "explain": they ask about a subject, idea, term or method: what it is, how it works, why ("what is an abelian group",
  "how does backprop work"). It's explained on a card of its own beside this one. "request" is the subject's name alone,
  as the field names it ("Abelian group", "SNARE protein"): it titles the card.
- "relate": they ask how this relates to, differs from or connects with another thing they've been looking at ("how are
  they related", "how is this different from a group"). "request" names the other thing, as said or as the
  conversation makes clear.
- "videos": they ask for videos, lectures or talks to watch.
- "links": they ask for pages others have made: to read (articles, notes, chapters) or to use (interactive examples,
  demos, visualizations people have built).
- "diagram": they ask you to draw, sketch or diagram something (a drawing made for them).
- "gallery": they ask to see real pictures: images, photographs, artwork, drawings, model sheets, what something looks or
  looked like, how its look changed ("show me pictures of", "what did it look like", "images of the early designs").
- "papers": they ask for research papers, preprints, or arXiv.
- "notebook": they ask for code, an example to run or play with, or a Jupyter notebook.
- "table": they ask for data, figures, statistics, numbers over time, or a comparison in numbers.
- "plot": they ask to plot or graph a function, an equation, a curve, or data on x and y axes.
- "playground": they want to play with it, get a feel for it, or see what changes when a quantity changes: sliders,
  a simulation, something interactive ("let me play with this", "what happens if I change r", "can I try the bridges").
- "graph": they ask for nodes and edges: a graph in graph theory, a tree, a network, a map of how things connect.
- "map": they ask for a geographic map, or where places are on the earth: cities, battles, routes, countries.
- "shapemap": they ask for a map of ideas, not places: something explained, compared or worked through, laid out as a
  map on the canvas ("do that in a map", "map it out", "map how these two differ"). A map of places is "map"; nodes and
  edges in graph theory are "graph"; a drawing or sketch is "diagram".
- "set": they ask for a collection to look through: the top, main, best-known or notable people, bands, works, books,
  places or things of a subject ("who were the big names", "list the key albums", "show me some of them").
  ("graph y = x^2" is a plot; "draw K4" or "how are these ideas connected" is a graph; a picture or sketch is a diagram.)
- "cluster": they ask to classify, group, sort, categorize or cluster many things into kinds: the projects in a thread, the
  items in a list, the papers in a field ("classify these projects", "group the comments by what they want"). A list of
  the famous ones is "set"; sorting the ones in front of them is "cluster".
- "thinking": they ask you to think harder or less from now on: more carefully or deeply, or quicker and lighter ("think
  harder about this", "you can think less", "think at high"). "request" is "more", "less", or the level they named: off,
  low, medium or high.
- "errand": they ask you to go and do something that takes several steps and report back: find things, listen to or read
  them, then tell them what's worth it ("find other episodes on this, listen to them and email me what's interesting",
  "look through this week's papers on X and tell me which to read"). "request" restates the errand whole. One set of
  things to look at now is its kind ("videos", "papers", "set"); this is the going and doing.
- "note": they ask you to note, jot down or remember something for later ("note that…", "remind me to check this",
  "remember: the 1 is the unit"). "request" is then the note itself, as it should read (their point, in their words).
- "concepts": they ask for cards on several of the concepts, ideas, methods or terms in this, each on its own card ("open
  up a few cards on the concepts in this paper", "explain the main ideas separately"), or a card for each item of a list
  ("a card for each of these museums", "look them all up"). "request" is what to pick them by ("the key concepts", "every
  item in the list").
- "outside": they don't know what this card's own subject is at all, or it reads as written for insiders ("I still have
  no idea what this is", "this is all jargon", "what even is this", "the why is just history, I don't know what it is").
  Rewording the same page won't do: they need it from outside it. "request" restates what they want to understand. A
  question about some other thing, even one the card names ("what is a benchmark?"), is "explain".
- "edit": they want the card itself changed: something in it is wrong, unclear or unwanted (a step, a claim, a term, the
  name), or one of its numbered sources doesn't work or is no good (a 404, a dead or wrong page, off topic). "request"
  restates the change they want.
- "redraw": they want a diagram already on the canvas changed: something added to it (this concept, these words, a label),
  taken out, relabeled or corrected. They may name it by its number ("diagram 3") or say "the diagram". "request" restates the
  change ("add the bias term to each hidden neuron"). A new drawing is "diagram".
- "answer": anything else: only a question about what this card itself says (why a line says what it does, whether a
  step is right, what it means here). "What is X" is "explain", even when the card mentions X; "how are they related"
  is "relate". Always "answer" when they say not to open or make anything ("don't open cards"), or ask what
  you'd do, what you have, or for a list first ("tell me your plan first", "list the ones you'd open"): answer in words.
A message that refers back ("so a card for each", "try that again", "yes, do that") asks for what the conversation was about:
decide by that, and restate it in "request".`;

/** The guide's sections that match a question about Saseo, whole, and the titles of the rest. */
const guideFor = async (query: string) => lookup(await guide(), { query });

export async function decideIntent(text: string, about: string, before: { role: string; text: string }[] = []): Promise<{ kind: Intent; request: string }> {
  const config = await loadConfig();
  let kind: Intent = "answer";
  let request = text;
  // What came before: "so a card for each" or "try that again" means what was just talked about.
  const said = before.length ? `The conversation so far:\n${before.map((m) => `${m.role === "user" ? "Reader" : "You"}: ${m.text.slice(0, 600)}`).join("\n\n")}\n\n` : "";
  // Both deciders at once: the LLM (which also restates the request) and the fast decision model,
  // whose typed choice wins when it's sure.
  const [llmSaid, fast] = await Promise.all([
    chatJson<{ kind?: string; request?: string }>(config.llm, [
      { role: "system", content: INTENT },
      { role: "user", content: `The card is about: ${about}\n\n${said}Their message: ${text}` },
    ]).catch(() => null),
    systemOneConfigured(config.systemOne)
      ? decideChoice(config.systemOne, { message: text, card: about, ...(said ? { conversation: said.slice(-2000) } : {}) }, "What does this message ask for?", INTENT_CRITERIA).catch(() => null)
      : null,
  ]);
  if (llmSaid && isIntent(llmSaid.kind)) kind = llmSaid.kind;
  if (llmSaid) request = str(llmSaid.request) || text;
  if (fast && isIntent(fast.choice) && fast.confidence >= 0.6) kind = fast.choice;
  return { kind, request };
}

const ORDINALS: Record<string, number> = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10, last: -1 };

/** An arXiv paper by its number, whatever form its link takes; any other page by its address without the scheme. */
const paperKey = (u: string) => /\b(\d{4}\.\d{4,5})/.exec(u)?.[1] ?? u.replace(/^https?:\/\/(www\.)?/, "").replace(/[#?].*$/, "");

/** Whether a page loads: its status, or why it couldn't be reached. */
async function loads(url: string): Promise<{ ok: boolean; said: string }> {
  try {
    const r = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(12_000), headers: { "user-agent": "Mozilla/5.0 (compatible; Saseo)" } });
    await r.body?.cancel().catch(() => {});
    return { ok: r.status < 400, said: r.status < 400 ? `loads (HTTP ${r.status})` : `returns ${r.status === 404 ? "404, not found" : `HTTP ${r.status}`}` };
  } catch (e) {
    return { ok: false, said: `can't be reached (${(e as Error).name === "TimeoutError" ? "it timed out" : (e as Error).message})` };
  }
}

const EDIT = `A reader asked for a change to a card that explains something to them. You make the change.
You get the card's pieces, each with its key, and its numbered sources, with what was found when the ones they mention
were checked. Change only what they asked for; leave the rest as it is. When they say something is wrong, work out whether it is:
if the card is wrong, correct it; if the card is right, change nothing and say why, plainly. Write a rewritten piece the way the card's pieces
are written: short, plain, math as LaTeX between \\( and \\).
Return JSON only:
{"edits": [{"key": "a piece's key", "text": "its new wording"} | {"key": "a piece's key", "remove": true}
           | {"source": n, "remove": "why, in a few words"} | {"source": n, "replace": "why, in a few words"}],
 "reply": "one or two sentences to the reader: what you changed, or why you changed nothing"}
"replace" takes a source off and finds a working page in its place; "remove" only takes it off. A source the reader says
doesn't work is taken at their word, even if it loaded when checked: it may be the wrong page or an error page.`;

/**
 * The reader asks for the card itself to change (a step reworded, a mistake fixed, a dead source
 * replaced): the model makes the edits, the card keeps how it was before, and the conversation says what changed.
 */
async function editCard(store: CanvasStore, card: CardItem, request: string, said: string) {
  const reply = (text: string) => store.record({ type: "chat", id: card.id, message: { role: "assistant", text, at: new Date().toISOString() } });
  const sources = (card.sources ?? []).map((x) => ({ ...x }));
  const last = sources.length ? Math.max(...sources.map((x) => x.n)) : 0;
  // Sources they name are checked first, so the model knows what's really there.
  const words = `${request} ${said}`.toLowerCase();
  const named = new Set<number>();
  for (const m of words.matchAll(/\b(\d{1,2})(?:st|nd|rd|th)?\b/g)) named.add(Number(m[1]));
  for (const [w, n] of Object.entries(ORDINALS)) if (new RegExp(`\\b${w}\\b`).test(words)) named.add(n < 0 ? last : n);
  const checks = new Map<number, Awaited<ReturnType<typeof loads>>>();
  await Promise.all(sources.filter((x) => named.has(x.n) && !x.broken).map(async (x) => checks.set(x.n, await loads(x.url))));
  // The pieces under the headings the reader sees on the card, so "its parts" or "the name" means what it means
  // to them. A part is offered as its own fields (its name, its meaning, its note), each rewritten on its own:
  // given as one line, a rewrite of it could only ever reach its note.
  const pieces: [string, string][] = card.sem
    ? [
        ...semPieces(card.sem).flatMap(([k, t]): [string, string][] => {
          const p = /^part-(\d+)$/.test(k) ? card.sem!.parts[Number(k.slice(5))] : undefined;
          return p ? [[`${k}.symbol`, p.symbol], [`${k}.meaning`, p.meaning], [`${k}.note`, p.note]] : [[k, t]];
        }),
        ...(card.sem.name ? [["name", card.sem.name] as [string, string]] : []),
      ]
    : [];
  const heading = (k: string): string => {
    const sec = /^s(\d+)-/.exec(k);
    if (sec) return card.sem?.sections?.[Number(sec[1])]?.title ?? "";
    if (k.startsWith("why-")) return card.sem?.from ? `Why ${card.sem.from} needs it` : "Why it exists";
    if (k.startsWith("what-")) return "What it is (for a kind: what makes something one)";
    if (k.startsWith("is-")) return "Examples: things that are one";
    if (k.startsWith("isnt-")) return "Near-misses: things that look like one but aren't";
    if (k.startsWith("tell-")) return "How to tell, a step";
    if (k.startsWith("part-")) return "Its parts (each part: its name, what it means, and a note under it)";
    if (k === "together") return "Its parts, the line under them";
    if (k.startsWith("here-")) return card.sem?.from ? `How ${card.sem.from} uses it` : "How it's used here";
    return k === "name" ? "The name" : "";
  };
  const grouped = pieces.reduce<{ title: string; lines: string[] }[]>((out, [k, t]) => {
    const h = heading(k);
    if (out.at(-1)?.title !== h) out.push({ title: h, lines: [] });
    out.at(-1)!.lines.push(`  ${k}: ${t}`);
    return out;
  }, []);
  // A whole part can still be taken out by its key ("part-0"), though it isn't listed.
  const keys = new Set([...pieces.map(([k]) => k), ...(card.sem?.parts ?? []).map((_, i) => `part-${i}`)]);
  const listing = [
    `The card is about: ${card.subject ?? card.selection ?? ""}`,
    pieces.length ? `Its pieces, under the headings the reader sees on the card:\n${grouped.map((g) => `${g.title}:\n${g.lines.join("\n")}`).join("\n")}` : "It has no pieces to edit.",
    sources.length
      ? `Its sources:\n${sources.map((x) => `[${x.n}] ${x.title} (${x.url})${x.broken ? ` (already taken off: ${x.broken})` : ""}${checks.has(x.n) ? `; checked just now: it ${checks.get(x.n)!.said}` : ""}`).join("\n")}`
      : "It has no sources.",
    `The conversation so far:\n${(card.chat ?? []).slice(-6).map((m) => `${m.role === "user" ? "Reader" : "You"}: ${m.text.slice(0, 500)}`).join("\n")}`,
    `What they want changed: ${request}`,
  ].join("\n\n");
  const r = await chatJson<{ edits?: unknown; reply?: unknown }>((await loadConfig()).llm, [
    { role: "system", content: EDIT },
    { role: "user", content: listing },
  ]);
  let sem = card.sem;
  const done: string[] = [];
  const replace: { x: FoundSource; why: string }[] = [];
  // Removals go last and from the end, so earlier keys still point where they did.
  const edits = (Array.isArray(r.edits) ? r.edits : []).map((e) => (e ?? {}) as Record<string, unknown>);
  const order = (e: Record<string, unknown>) => (e.remove === true ? 1 : 0);
  const idx = (k: string) => Number(/(\d+)$/.exec(k)?.[1] ?? 0);
  edits.sort((a, b) => order(a) - order(b) || (order(a) ? idx(str(b.key)) - idx(str(a.key)) : 0));
  for (const e of edits) {
    if (typeof e.source === "number") {
      const x = sources.find((y) => y.n === e.source && !y.broken);
      if (!x) continue;
      const check = checks.get(x.n);
      const why = str(e.replace) || str(e.remove) || "taken off";
      x.broken = check && !check.ok ? `it ${check.said}` : why;
      if (e.replace) replace.push({ x, why });
      else done.push(`source ${x.n}`);
      continue;
    }
    const key = str(e.key);
    if (!sem || !keys.has(key)) continue;
    if (e.remove === true) sem = editSem(sem, key, null);
    else if (str(e.text)) sem = editSem(sem, key, str(e.text));
    else continue;
    done.push(key);
  }
  // Working pages for the sources to replace, searched a few ways (the card's own query finds what it has),
  // never the paper or page the card is about.
  const fresh: FoundSource[] = [];
  const notes: string[] = [];
  if (replace.length) {
    const subject = card.subject ?? card.selection ?? "";
    const queries = [...new Set([card.searchQuery, subject, subject && `${subject} lecture notes`, subject && `${subject} explained`].filter((q): q is string => !!q))];
    const found = (await Promise.all(queries.map((q) => search(q).catch(() => [] as FoundSource[])))).flat();
    const own = new Set<string>();
    const img = await sourceImage(store, card);
    const { root } = await ancestry(store, card);
    const pageOf = (c?: CardItem) => (c?.origin?.kind === "page" ? c.origin.url : undefined);
    for (const u of [img?.doc?.url, img?.pdf?.url, pageOf(card), pageOf(root)]) if (u) own.add(paperKey(u));
    const known = new Set(sources.map((x) => x.url));
    const candidates = found.filter((f) => !known.has(f.url) && !own.has(paperKey(f.url)) && (known.add(f.url), true));
    let next = last;
    for (const { x } of replace) {
      let put: FoundSource | undefined;
      while (candidates.length && !put) {
        const c = candidates.shift()!;
        if ((await loads(c.url)).ok) put = { ...c, n: ++next };
      }
      if (put) fresh.push(put);
      done.push(`source ${x.n}`);
      notes.push(put ? `[${x.n}] is replaced by [${put.n}], ${put.title || new URL(put.url).hostname}.` : `I couldn't find a page that loads to replace [${x.n}].`);
    }
  }
  if (done.length) {
    const versions = [...(card.versions ?? []), { at: new Date().toISOString(), asked: said, ...(card.sem ? { sem: card.sem } : {}), sources: card.sources ?? [] }];
    await store.update(card.id, { sem, sources: [...sources, ...fresh], versions });
  }
  const text = [str(r.reply) || (done.length ? "Done." : "I didn't find anything on the card to change for that."), ...notes].join(" ");
  await reply(text);
}

/** A card's likely height before it has ever been measured: object cards vary by what they hold. */
function expectedHeight(c: CardItem): number {
  if (c.objectKind === "videos") return 1150;
  if (c.objectKind === "set" || c.objectKind === "gallery") return 1300;
  if (c.objectKind === "diagram") return 1100;
  if (c.objectKind === "links") return 900;
  if (c.objectKind === "table" || c.objectKind === "plot" || c.objectKind === "graph" || c.objectKind === "map") return 800;
  if (c.objectKind === "playground") return 1000;
  if (c.objectKind === "cluster") return 1300;
  return 1000;
}

/** Where a new object goes: beside the card it came from, in free space among everything on the canvas. */
async function placeBeside(store: CanvasStore, from: CardItem): Promise<{ x: number; y: number }> {
  const { items } = await store.getState();
  return besideFree(items, from, (i) => (i.kind === "card" ? (i.h ?? expectedHeight(i)) : likelyHeight(i)), { w: CARD_WIDTH, h: 1100 });
}

/**
 * The first y at or below `wanted` where a block `width` wide and `height` tall at x overlaps
 * nothing already on the canvas: a row of cards goes where its whole width is free.
 */
async function freeY(store: CanvasStore, x: number, width: number, wanted: number, height: number): Promise<number> {
  const { items } = await store.getState();
  const boxes = items
    .filter((i) => !i.hidden && (i.kind === "card" || i.kind === "image" || i.kind === "note"))
    .map((i) => {
      const it = i as Item & { x: number; y: number; w: number; h?: number };
      const h = it.kind === "card" ? (it.h ?? writtenHeight(it as CardItem)) : (it.h ?? 120);
      return { x: it.x, y: it.y, w: it.w, h };
    })
    .filter((b) => b.x < x + width && x < b.x + b.w);
  let y = wanted;
  let moved = true;
  while (moved) {
    moved = false;
    for (const b of boxes) {
      if (y < b.y + b.h + 48 && y + height > b.y - 48) {
        y = b.y + b.h + 48;
        moved = true;
      }
    }
  }
  return y;
}

const QUERY = `Write a web search that would find what the reader asked for, given the card it was asked about.
Use the words the people who write such material would use: the field's own names for the topic and its methods when they
want depth, plain words when they want an introduction.
Return JSON only: {"searchQuery": "..."} (a few words).`;

async function queryFor(request: string, about: string, fallback: string, finding: string): Promise<string> {
  const config = await loadConfig();
  try {
    const r = await chatJson<{ searchQuery?: string }>(config.llm, [
      { role: "system", content: QUERY },
      { role: "user", content: `The card is about: ${about}\n\nThey asked for: ${request}\n\nThe search is for ${finding}.` },
    ]);
    return str(r.searchQuery) || fallback;
  } catch {
    return fallback;
  }
}

const VIDEO_QUERIES = `Write YouTube searches that would find videos on what the reader asked for, given the card it was asked about.
Use the words the people who make such videos would put in their titles: the field's own names for the topic and its
methods when they want depth, plain words when they want an introduction.
Return JSON only: {"queries": ["...", "...", "..."]} (one to three searches, each a few words).`;

/** The searches for videos on a request: the model's, or the fallback alone. */
async function videoQueries(request: string, about: string, fallback: string): Promise<string[]> {
  try {
    const r = await chatJson<{ queries?: unknown }>((await loadConfig()).llm, [
      { role: "system", content: VIDEO_QUERIES },
      { role: "user", content: `The card is about: ${about}\n\nThey asked for: ${request}` },
    ]);
    const qs = (Array.isArray(r.queries) ? r.queries : []).map((q) => str(q).trim()).filter(Boolean).slice(0, 3);
    return qs.length ? qs : [fallback];
  } catch {
    return [fallback];
  }
}

// yt-dlp is a process per call: a handful at a time, not fifteen at once.
let looking = 0;
const lookQueue: (() => void)[] = [];
async function oneAtATime<T>(f: () => Promise<T>): Promise<T> {
  if (looking >= 4) await new Promise<void>((r) => lookQueue.push(r));
  looking++;
  try {
    return await f();
  } finally {
    looking--;
    lookQueue.shift()?.();
  }
}

/** What a video is, for judging it: who posted it, how long it is, its description and what is said in it. */
async function videoDossier(v: Video): Promise<{ video: Video; text: string }> {
  const [info, caps] = await oneAtATime(() => Promise.all([videoInfo(v.videoId).catch(() => null), captions(v.videoId).catch(() => [])]));
  const said = caps.map((c) => c.text).join(" ");
  // The opening says what it sets out to cover; stretches from later say what it actually does.
  const stretches = said.length <= 3000 ? said : [said.slice(0, 1500), ...[0.3, 0.55, 0.8].map((f) => `… ${said.slice(Math.floor(said.length * f), Math.floor(said.length * f) + 500)}`)].join(" ");
  const video = { ...v, ...(info?.title ? { title: info.title } : {}), ...(info?.channel ? { channel: info.channel } : {}) };
  const text = [
    `Title: ${video.title}`,
    `Channel: ${video.channel ?? "unknown"}`,
    info?.duration ? `Length: ${clockOf(info.duration)}` : "",
    info?.description ? `Description: ${info.description.slice(0, 1200)}` : `Search snippet: ${v.snippet}`,
    stretches ? `What is said in it (captions):\n${stretches}` : "(no captions)",
  ]
    .filter(Boolean)
    .join("\n");
  return { video, text };
}

const JUDGE_VIDEO = `A reader asked for videos. Here is one found for them. Would it give them what they asked for?
Return JSON only: {"fits": true | false, "score": 0-10 (how well it fits), "why": "a few words"}`;

/**
 * The videos that give the reader what they asked for, best first: each judged on its own against
 * what it actually is (its channel, description and captions), not just its title.
 */
export async function judgeVideos(videos: Video[], request: string, subject: string): Promise<Video[]> {
  const config = await loadConfig();
  let failed = 0;
  const judged = await Promise.all(
    videos.map(async (found) => {
      let v = found;
      try {
        const d = await videoDossier(found);
        v = d.video;
        const r = await chatJson<{ fits?: unknown; score?: unknown }>(config.llm, [
          { role: "system", content: JUDGE_VIDEO },
          { role: "user", content: `They asked for: ${request}\nThe card they asked on: ${subject}\n\n${d.text}` },
        ]);
        return { v, fits: r.fits === true, score: Number(r.score) || 0 };
      } catch {
        failed++;
        return { v, fits: false, score: 0 };
      }
    }),
  );
  if (failed === videos.length) throw new Error("Couldn't check the videos found against what you asked. Try again.");
  const fit = judged.filter((j) => j.fits).sort((a, b) => b.score - a.score);
  if (!fit.length) throw new Error("None of the videos found give what you asked for. Try asking differently.");
  return fit.map((j) => j.v);
}

const JUDGE_PAGE = `A reader asked for pages: things to read, use or try (articles, interactive examples, demos, notes). Here
is one found for them, as it presents itself. Would it give them what they asked for? An interactive example has to
let them do something (move, play, step through), not only describe.`;
const JUDGED = {
  type: "object",
  properties: { fits: { type: "boolean" }, score: { type: "integer", minimum: 0, maximum: 10 }, why: { type: "string" } },
  required: ["fits", "score", "why"],
};

/** The pages that give the reader what they asked for, best first, each with its picture and site where it has them. */
export async function judgePages(found: FoundSource[], request: string, subject: string): Promise<FoundSource[]> {
  const config = await loadConfig();
  let failed = 0;
  const judged = await Promise.all(
    found.map(async (f) => {
      const head = await pageHead(f.url).catch(() => null);
      const page: FoundSource = { ...f, title: unescapeHtml(f.title), snippet: unescapeHtml(f.snippet), ...(head ? { url: head.url, title: head.title || f.title, site: head.site, description: head.description, ...(head.image ? { image: head.image } : {}) } : {}) };
      try {
        const r = await chatJson<{ fits?: unknown; score?: unknown }>(
          config.llm,
          [
            { role: "system", content: JUDGE_PAGE },
            { role: "user", content: `They asked for: ${request}\nThe card they asked on: ${subject}\n\n${page.title}\n${page.site ?? ""} · ${page.url}\n${page.description || page.snippet}` },
          ],
          undefined,
          JUDGED,
        );
        return { page, fits: r.fits === true, score: Number(r.score) || 0 };
      } catch {
        failed++;
        return { page, fits: false, score: 0 };
      }
    }),
  );
  if (failed === found.length) throw new Error("Couldn't check the pages found against what you asked. Try again.");
  const fit = judged.filter((j) => j.fits).sort((a, b) => b.score - a.score);
  if (!fit.length) throw new Error("None of the pages found give what you asked for. Try asking differently.");
  return fit.map((j, i) => ({ ...j.page, n: i + 1 }));
}

const YOUTUBE_ID = /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/;

const DIAGRAM = `You draw clear explanatory diagrams for a curious reader who is not a specialist.
Draw ONE SVG diagram for what they asked, in the context of the card.
Rules:
- Descend: use familiar ideas, label things in plain words, and gloss any technical term.
- viewBox="0 0 480 H" with H at most 640. Only rect, circle, ellipse, line, polyline, polygon, path, text, tspan, g, defs, marker.
- Readable: font-family sans-serif, font-size 12 to 16, dark strokes on a white or light background, arrows with markers, no overlapping labels.
- No scripts, no images, no external links.
- Draw in reading order (background and main shapes first, then arrows, then labels), since the reader watches it appear as you write.
Reply with ONLY the SVG, from <svg to </svg>, no code fences. Its first children are <title> (what it shows, a few words) and <desc> (one or two sentences on how to read it).`;

/** Makes the object an object card asks for. */
export function makeObject(store: CanvasStore, cardId: string) {
  return guard(store, cardId, async () => {
    const card = (await store.findItem(cardId)) as CardItem;
    const from = await store.findItem(card.parentId);
    const whole = from?.kind === "card" ? await describe(store, from.id) : { name: "this", text: "" };
    // Asked for about particular words of that card: those words are the subject.
    const asked = card.selection ? { ...whole, text: `${whole.text}\n\nSpecifically this part of it: "${card.selection}"` } : whole;
    // What's found is found for their purpose: a game-maker's videos aren't an exam-taker's.
    const goal = await goalLine(store, card);
    const about = goal ? { ...asked, text: `${asked.text}\n\n${goal}` } : asked;
    const request = card.request ?? "";
    const config = await loadConfig();
    const enabled = SEARCHER_IDS.filter((id) => config.searchers[id].enabled);

    if (card.objectKind === "notebook") {
      const nb = await exampleNotebook(request, about.text, (stage) => void store.update(cardId, { stage }));
      await store.update(cardId, {
        stage: "done",
        subject: `Notebook: ${nb.title}`,
        object: { type: "notebook", title: nb.title, language: nb.language, cells: nb.cells, ...(nb.source ? { source: nb.source } : {}), ...(nb.why ? { why: nb.why } : {}) },
      });
    } else if (card.objectKind === "videos") {
      await store.update(cardId, { stage: "searching" });
      const qs = await videoQueries(request, about.text, `${about.name} explained`);
      const results = enabled.length ? await Promise.all(qs.map((q) => runSearch(config, q, enabled, 10, "youtube.com"))) : [];
      const seen = new Set<string>();
      const videos: Video[] = [];
      for (const r of results.flatMap((r) => Object.values(r))) {
        for (const h of r?.ok ? r.hits : []) {
          const id = h.url.match(YOUTUBE_ID)?.[1];
          if (!id || seen.has(id)) continue;
          seen.add(id);
          videos.push({ url: `https://www.youtube.com/watch?v=${id}`, videoId: id, title: h.title.replace(/\s*-\s*YouTube\s*$/i, ""), snippet: h.snippet.slice(0, 200) });
        }
      }
      if (!videos.length) throw new Error(`No videos found for "${qs.join("\", \"")}". Try asking differently, or enable another searcher.`);
      // Each one looked at for what it really is (who posted it, what is said in it), so only those
      // that give what was asked are shown.
      await store.update(cardId, { stage: "writing" });
      const judged = await judgeVideos(videos.slice(0, 15), request, goal ? `${about.name}\n${goal}` : about.name);
      await store.update(cardId, { stage: "done", subject: `Videos: ${request}`, object: { type: "videos", videos: judged.slice(0, 6) } });
    } else if (card.objectKind === "set") {
      await store.update(cardId, { stage: "writing" });
      const set = await makeSet(request, about.text.slice(0, 1500));
      await store.update(cardId, { stage: "done", subject: set.title, object: { type: "set", ...set } });
    } else if (card.objectKind === "cluster") {
      // The whole of what it came from, read in pieces: a long thread's every project, not its start.
      const source = from?.kind === "card" ? from : undefined;
      const material = source?.pageText && !pdfReading(source) ? `"${about.name}" reads:\n${source.pageText}` : about.text;
      const chart = await makeCluster(request, material, (stage) => void store.update(cardId, { stage }));
      await store.update(cardId, { stage: "done", subject: chart.title, object: { type: "cluster", ...chart } });
    } else if (card.objectKind === "gallery") {
      const g = await makeGallery(request, about.text, search, (stage) => void store.update(cardId, { stage }));
      await store.update(cardId, { stage: "done", subject: g.title, object: { type: "gallery", ...g } });
    } else if (card.objectKind === "links") {
      // Pages, as the videos are: each looked at for what it is (how it presents itself), only those that give
      // what was asked kept, shown as a gallery.
      await store.update(cardId, { stage: "searching" });
      const q = await queryFor(request, about.text, `${about.name} introduction`, "pages to read or use");
      const found = await search(q);
      if (!found.length) throw new Error(`Nothing found for "${q}".`);
      await store.update(cardId, { stage: "writing" });
      const links = await judgePages(found.slice(0, 10), request, about.name);
      await store.update(cardId, { stage: "done", subject: request.charAt(0).toUpperCase() + request.slice(1), object: { type: "links", links } });
    } else if (card.objectKind === "papers") {
      // Papers are the authority, not the onramp: here precise technical keywords are what work.
      await store.update(cardId, { stage: "searching" });
      let q = about.name;
      try {
        const r = await chatJson<{ query?: string }>(config.llm, [
          { role: "system", content: PAPER_QUERY },
          { role: "user", content: `The card is about: ${about.text}\n\nThey asked for: ${request}` },
        ]);
        q = str(r.query) || q;
      } catch {}
      const found = (await searchArxiv(q, { max: 8 })).papers;
      // arXiv falls back to any word matching, which for a topic it barely covers (history, law,
      // most humanities) brings back nonsense: only papers actually about it are kept.
      const papers = await onTopic(found, `${request} (${about.name})`);
      if (papers.length) {
        await store.update(cardId, { stage: "done", subject: `Papers: ${request}`, object: { type: "papers", papers } });
      } else {
        // arXiv is physics, maths and computing; for anything else, scholarly reading from the web.
        await store.update(cardId, { stage: "searching" });
        const links = await search(`${request} scholarly article journal pdf`);
        if (!links.length) throw new Permanent(`arXiv has no papers on this, and the web search found no scholarly reading either.`);
        await store.update(cardId, {
          stage: "done",
          subject: `Papers: ${request} (arXiv had none on this; scholarly reading from the web instead)`,
          object: { type: "links", links },
        });
      }
    } else if (card.objectKind === "diagram") {
      await store.update(cardId, { stage: "writing" });
      // Redrawn: the diagram as it was is changed, not drawn again from nothing.
      const before = card.replaced?.object.type === "diagram" ? card.replaced.object : undefined;
      // Draw it as it streams: each frame is the SVG so far, closed and cleaned, shown to viewers
      // but not logged. Only the finished diagram is recorded.
      let lastFrame = 0;
      let drawn = "";
      try {
        drawn = await chatStream(
          diagramEndpoint(config),
          [
            { role: "system", content: DIAGRAM },
            {
              role: "user",
              content: `They asked for: ${request}\n\nThe card it is about:\n${about.text}${
                before ? `\n\nThe diagram as it is now. Change it as they asked, and keep everything else as it is:\n${before.svg}` : ""
              }`,
            },
          ],
          (soFar) => {
            const now = Date.now();
            if (now - lastFrame < 300) return;
            lastFrame = now;
            const frame = partialSvg(soFar);
            if (frame) store.setLive(cardId, { object: { type: "diagram", svg: frame, caption: "" } });
          },
        );
      } finally {
        store.setLive(cardId, { object: undefined });
      }
      const svg = sanitizeSvg(drawn);
      if (!svg) throw new Error("The model's drawing wasn't a usable SVG. Try again.");
      const { title, caption } = svgLabels(svg);
      // Numbered on its canvas, in its title: "Diagram 3: …", so it can be asked for again by number.
      const number = card.number ?? nextDiagramNumber((await store.getState()).items);
      const name = (title || request).replace(/^diagram\s*\d*\s*[:.\-–—]\s*/i, "");
      await store.update(cardId, { stage: "done", number, subject: `Diagram ${number}: ${name}`, object: { type: "diagram", svg, caption } });
    } else if (card.objectKind === "table") {
      // Figures come off real pages, credited; the previous table, when it's being redone, to change.
      await store.update(cardId, { stage: "searching" });
      const q = await queryFor(request, about.text, `${about.name} statistics`, "pages with the data or figures");
      const found = await search(q);
      await store.update(cardId, { stage: "writing" });
      const before = card.replaced?.object.type === "table" ? card.replaced.object : undefined;
      const table = await makeTable(request, about.text, found, before);
      await store.update(cardId, { stage: "done", subject: table.title, object: { type: "table", ...table } });
    } else if (card.objectKind === "plot") {
      await store.update(cardId, { stage: "writing" });
      const before = card.replaced?.object.type === "plot" ? { title: card.replaced.object.title, plot: card.replaced.object.plot } : undefined;
      const p = await makePlot(request, about.text, before);
      await store.update(cardId, { stage: "done", subject: p.title, object: { type: "plot", ...p } });
    } else if (card.objectKind === "playground") {
      await store.update(cardId, { stage: "writing" });
      const before = card.replaced?.object.type === "playground" ? card.replaced.object : undefined;
      const p = await makePlayground(request, about.text, before);
      await store.update(cardId, { stage: "done", subject: p.title, object: { type: "playground", ...p } });
    } else if (card.objectKind === "graph") {
      await store.update(cardId, { stage: "writing" });
      const before = card.replaced?.object.type === "graph" ? card.replaced.object : undefined;
      const g = await makeGraph(request, about.text, before);
      await store.update(cardId, { stage: "done", subject: g.title, object: { type: "graph", ...g } });
    } else if (card.objectKind === "map") {
      await store.update(cardId, { stage: "writing" });
      const before = card.replaced?.object.type === "map" ? card.replaced.object : undefined;
      // Its numbers are looked up the way a grow looks things up: what it finds becomes the card's sources.
      const { items } = await store.getState();
      const looks = {
        keys: LOOKS,
        tools: growTools(false, false),
        look: lookups(store, cardId, card, items, card.sources ?? [], request),
        sources: async () => ((await store.findItem(cardId)) as CardItem | undefined)?.sources ?? [],
      };
      const m = await makeMap(request, about.text, before, (stage) => void store.update(cardId, { stage }), looks);
      await store.update(cardId, { stage: "done", subject: m.title, object: { type: "map", ...m } });
    }
  });
}

const MADE: Record<ObjectKind, string> = {
  set: "Putting together a set",
  gallery: "Finding pictures",
  videos: "Finding videos",
  links: "Finding pages",
  diagram: "Drawing a diagram",
  papers: "Searching arXiv",
  notebook: "Finding an example notebook",
  table: "Gathering the figures",
  plot: "Plotting",
  playground: "Making a playground",
  graph: "Drawing the graph",
  map: "Making a map",
  cluster: "Clustering them",
};

const REDOING: Record<ObjectKind, string> = {
  set: "Putting together another set",
  gallery: "Finding other pictures",
  videos: "Finding other videos",
  links: "Finding other pages",
  diagram: "Drawing it again",
  papers: "Searching arXiv again",
  notebook: "Finding another notebook",
  table: "Gathering the figures again",
  plot: "Plotting it again",
  playground: "Making the playground again",
  graph: "Drawing the graph again",
  map: "Making the map again",
  cluster: "Clustering them again",
};

const REFINE = `A card on a reader's study canvas holds something found or made for them: videos, reading, research
papers, pictures, a diagram, a notebook, a table of data, a plot, a playground, a graph, a map or a cluster chart. They wrote a message on that card.
Decide whether the message asks to change what the card holds: different, better, more academic, shorter, newer,
in another language, from other sources, drawn differently, on another scale or range, with something added or taken out, and so on.
A complaint that what's there misses what they wanted ("these aren't about X", "that wasn't any good", "these are all
about the modern method") also asks for a change: it asks for what they wanted instead. A question about the content itself
("what does the second video cover?", "why is this arrow here?") is NOT a change.
If it asks for a change, rewrite what to find or make, as one request that keeps the original subject and says
what they now want (for a complaint, what they wanted, not what was wrong). Keep it under 25 words.
Return JSON only: {"change": true | false, "request": "the new request"}`;

/** Text cut to at most `n` characters, at a word, not mid-word. */
const clip = (t: string, n: number) => (t.length <= n ? t : t.slice(0, n).replace(/\s+\S*$/, ""));

/** The card's request, rewritten by a message asking for something other than what it holds; or null. */
export async function refineRequest(card: CardItem, message: string): Promise<string | null> {
  try {
    const r = await chatJson<{ change?: boolean; request?: string }>((await loadConfig()).llm, [
      { role: "system", content: REFINE },
      { role: "user", content: `The card holds ${card.objectKind}, found for: ${card.request ?? card.subject ?? ""}\n${card.selection ? `About these words: "${card.selection}"\n` : ""}\nTheir message: ${message}` },
    ]);
    const request = str(r.request).trim();
    return r.change === true && request ? clip(request, 300) : null;
  } catch {
    return null;
  }
}

const ON_TOPIC =
  "Is this research paper genuinely about the topic the reader asked for? Sharing a word (\"federal\", a place name, a common term) is not enough: it must actually study that topic.";

/**
 * Keeps the papers that are really about `topic`. A yes or no per paper is the decision model's
 * call, when there is one; otherwise the language model judges them all at once.
 */
export async function onTopic(papers: Paper[], topic: string): Promise<Paper[]> {
  if (!papers.length) return papers;
  const config = await loadConfig();
  if (systemOneConfigured(config.systemOne)) {
    try {
      const yes = await Promise.all(
        papers.map((p) => decideYesNo(config.systemOne, { topic, title: p.title, category: p.category, abstract: p.summary.replace(/\s+/g, " ").slice(0, 800) }, ON_TOPIC)),
      );
      return papers.filter((_, i) => yes[i] >= 0.5);
    } catch {
      // Fall through to the language model.
    }
  }
  try {
    const r = await chatJson<{ keep?: unknown }>((await loadConfig()).llm, [
      {
        role: "system",
        content: `A reader asked for research papers on a topic. Here are search results. Keep only those genuinely about the topic (a paper that merely shares a word, like "federal" or a place name, is not). Return JSON only: {"keep": [numbers of the papers to keep]} ([] when none are).`,
      },
      { role: "user", content: `Topic: ${topic}\n\n${papers.map((p, i) => `${i + 1}. ${p.title} (${p.category})\n${p.summary.replace(/\s+/g, " ").slice(0, 300)}`).join("\n\n")}` },
    ]);
    if (!Array.isArray(r.keep)) return papers;
    const keep = new Set(r.keep.map(Number));
    return papers.filter((_, i) => keep.has(i + 1));
  } catch {
    // Can't judge: show what was found rather than nothing.
    return papers;
  }
}

export { Permanent };

const PAPER_QUERY = `Write an arXiv search for research papers on what the reader asked for, given the card it was asked about.
Use 2-5 precise technical keywords that would appear in paper titles or abstracts (names of equations, objects, methods).
Return JSON only: {"query": "..."}`;

const WRITE_MAP = `A reader studying something asked, on a card about it, for a map: what they want laid out is below,
with the card and the conversation. There's no page to map, so you write the piece that will be mapped. Say what it
is, what its parts are and how they connect, in the structure the content itself has, as one would explain it to this
reader. Where it compares things, compare them; don't set them up as two sides. Plain prose in paragraphs, no headings or
lists, about 300 to 900 words, math as LaTeX between \\( and \\).
Return JSON only: {"title": "a short title, by what it shows", "text": "the piece"}`;

/**
 * A map asked for in a card's conversation ("do that in a map"): the model writes the piece, and it's mapped as a
 * page would be (server/spelling.ts), beside the card it was asked on, which is its source.
 */
async function mapRequest(store: CanvasStore, card: CardItem, request: string) {
  const say = (text: string, objectId?: string) => store.record({ type: "chat", id: card.id, message: { role: "assistant", text, at: new Date().toISOString(), ...(objectId ? { objectId } : {}) } });
  const { items } = await store.getState();
  const at = besideFree(items, card, (i) => (i.kind === "card" ? (i.h ?? expectedHeight(i)) : likelyHeight(i)), { w: CHUNK_MAP_WIDTH, h: 900 });
  // On the canvas at once, mapping, so it's plain something is coming and where.
  const map: OutlineItem = {
    kind: "outline",
    id: newId(),
    sourceId: card.id,
    unit: "para",
    span: { from: 0, to: -1, atFrom: 0 },
    title: request,
    x: at.x,
    y: at.y,
    w: CHUNK_MAP_WIDTH,
    outlineState: "mapping",
    ...(actor.getStore() ? { author: actor.getStore() } : {}),
    at: new Date().toISOString(),
  };
  await store.add(map);
  await say(`Mapping it: ${request}`, map.id);
  await store.update(card.id, { chatPending: false });
  try {
    const about = [
      `The card is about: ${card.subject ?? card.selection ?? ""}`,
      card.sem ? `What the card says:\n${semText(card.sem)}` : "",
      `The conversation so far:\n${(card.chat ?? []).slice(-6).map((m) => `${m.role === "user" ? "Reader" : "You"}: ${m.text.slice(0, 800)}`).join("\n")}`,
      `What they want mapped: ${request}`,
    ].filter(Boolean).join("\n\n");
    const r = await chatJson<{ title?: unknown; text?: unknown }>((await loadConfig()).llm, [
      { role: "system", content: WRITE_MAP },
      { role: "user", content: about },
    ]);
    const text = str(r.text);
    if (!text) throw new Error("The model wrote nothing to map.");
    await store.update(map.id, { written: { asked: request, text }, ...(str(r.title) ? { title: str(r.title) } : {}) });
    await spellSource(store, map.id);
  } catch (err) {
    await store.update(map.id, { outlineState: "failed", outlineError: err instanceof Error ? err.message : String(err) });
  }
}

const LEVELS = ["off", "low", "medium", "high"] as const;
/** The conversation's thinking, one step up or down, or as named; said back to the reader in the conversation. */
async function setChatThinking(store: CanvasStore, card: CardItem, request: string) {
  const now = card.chatThinking ?? "medium";
  const named = LEVELS.find((l) => new RegExp(`\\b${l}\\b`, "i").test(request));
  const step = /less|lower|down|quick|light/i.test(request) ? -1 : 1;
  const to = named ?? LEVELS[Math.min(LEVELS.length - 1, Math.max(0, LEVELS.indexOf(now) + step))];
  const text = to === now ? `I'm already thinking at ${to} here.` : `I'll think at ${to} in this conversation from now on (it was ${now}).`;
  await store.update(card.id, { chatThinking: to });
  await store.record({ type: "chat", id: card.id, message: { role: "assistant", text, at: new Date().toISOString() } });
}

/** Handles the latest message in a card's conversation: answers it, or makes what it asks for. */
export async function handleChat(store: CanvasStore, cardId: string, decided?: { kind: Intent; request: string }) {
  const found = await store.findItem(cardId);
  if (found?.kind === "outline") return mapChat(store, cardId, decided);
  const card = found as CardItem;
  const last = [...(card.chat ?? [])].reverse().find((m) => m.role === "user");
  if (!last) return store.update(cardId, { chatPending: false });
  // On a card that holds something found (videos, reading, papers, a diagram, a notebook), a message
  // about what's there ("more academic ones, by universities") redoes it in place, not beside it.
  if (card.objectKind && card.stage === "done") {
    const redo = await refineRequest(card, last.text);
    if (redo) {
      await store.record({ type: "chat", id: cardId, message: { role: "assistant", text: `${REDOING[card.objectKind]}: ${redo}`, at: new Date().toISOString() } });
      await store.update(cardId, { chatPending: false, request: redo, object: undefined, stage: "reading", ...(card.object ? { replaced: { object: card.object, request: card.request, subject: card.subject } } : {}) });
      await makeObject(store, cardId);
      return;
    }
  }
  const { kind, request } = decided ?? (await decideIntent(last.text, card.subject ?? card.selection ?? "this", (card.chat ?? []).slice(0, -1).slice(-6)));
  if (kind === "answer") return chatAbout(store, cardId);
  if (kind === "saseo") return chatAbout(store, cardId, await guideFor(request || last.text));
  if (kind === "thinking") return setChatThinking(store, card, request);
  if (kind === "concepts") return openConcepts(store, card, request);
  if (kind === "explain") return openExplained(store, card, request);
  if (kind === "relate") return openRelation(store, card, request, last.text);
  if (kind === "outside") return openOutside(store, card, request, last.text);
  if (kind === "edit") return editCard(store, card, request, last.text);
  if (kind === "redraw") return redrawDiagram(store, card, request, last.text);
  if (kind === "shapemap") return mapRequest(store, card, request);
  if (kind === "errand") return errandBeside(store, cardId, request);
  if (kind === "note") {
    const note = await addNote(store, { text: request, by: "librarian", via: "chat", on: { id: cardId }, said: last.text });
    await store.record({ type: "chat", id: cardId, message: { role: "assistant", text: `Noted beside the card: ${request}`, at: new Date().toISOString(), ...(note ? { objectId: note.id } : {}) } });
    await store.update(cardId, { chatPending: false });
    return;
  }

  const object = await addObject(store, card, kind, request);
  await store.record({
    type: "chat",
    id: cardId,
    message: { role: "assistant", text: `${MADE[kind]}: ${request}`, at: new Date().toISOString(), objectId: object.id },
  });
  await store.update(cardId, { chatPending: false });
  // Made on its own: the conversation is free meanwhile, so what they say next is answered now, not after it.
  void makeObject(store, object.id).catch((e) => console.warn("making from a conversation:", (e as Error).message));
}

/**
 * A map's conversation, with a card's rules: an answer from the map and its source, a note beside it, or
 * something found (videos, reading, a diagram…), hung from its source's reading. Asked to change the map
 * itself (edit, redraw) or for cards on its concepts, it answers in words for now.
 */
async function mapChat(store: CanvasStore, mapId: string, decided?: { kind: Intent; request: string }) {
  const map = await store.findItem(mapId);
  if (map?.kind !== "outline") return;
  const last = [...(map.chat ?? [])].reverse().find((m) => m.role === "user");
  if (!last) return store.update(mapId, { chatPending: false });
  const { kind, request } = decided ?? (await decideIntent(last.text, map.title, (map.chat ?? []).slice(0, -1).slice(-6)));
  const reading = (await growHost(store, mapId))?.card;
  if (kind === "note") {
    const note = await addNote(store, { text: request, by: "librarian", via: "chat", on: { id: mapId }, said: last.text });
    await store.record({ type: "chat", id: mapId, message: { role: "assistant", text: `Noted beside the map: ${request}`, at: new Date().toISOString(), ...(note ? { objectId: note.id } : {}) } });
    await store.update(mapId, { chatPending: false });
    return;
  }
  if (kind === "saseo") return chatAbout(store, mapId, await guideFor(request || last.text));
  if (kind === "errand") return errandBeside(store, mapId, request);
  if (kind === "answer" || kind === "explain" || kind === "relate" || kind === "edit" || kind === "redraw" || kind === "concepts" || kind === "shapemap" || kind === "outside" || kind === "thinking" || !reading) return chatAbout(store, mapId);
  const object = await addObject(store, reading, kind, request);
  await store.record({ type: "chat", id: mapId, message: { role: "assistant", text: `${MADE[kind]}: ${request}`, at: new Date().toISOString(), objectId: object.id } });
  await store.update(mapId, { chatPending: false });
  // Made on its own: the conversation is free meanwhile, so what they say next is answered now, not after it.
  void makeObject(store, object.id).catch((e) => console.warn("making from a conversation:", (e as Error).message));
}

const CONCEPTS = `You pick what a reader asked to have cards on, out of a text, each to be explained on a card of its own.
When they ask for a card on each thing in a list ("a card for each of these", "look them all up", "every one"), take the
list's items themselves, as written, every one of them in order (up to 40): never a category they belong to ("Museums"),
never something from elsewhere on the page, and never one twice.
Otherwise, pick 3 to 6 that fit what they asked for: the ideas the text rests on or introduces, the ones worth
understanding to follow it. Prefer established concepts, and the text's own new ones, over passing mentions; never two for one idea.
When what they asked refers to something said in the conversation ("a card for each approach", "one on each of those"),
pick those things from the conversation, and quote where they were said.
Each card is linked from the words it explains, so the reader can go from those words to it. Give those words exactly as
they are written in the text or the conversation: a few words, copied letter for letter, even when the concept's
established name is different ("geological traces" in the text, for a card named "Paleo-tsunami geology").
Return JSON only: {"concepts": [{"name": "the concept, named as the field names it (a few words)",
  "words": "the words in the text or conversation this card explains, copied exactly",
  "quote": "the sentence from the text where it appears, copied exactly"}]}`;

/** Opens a card on each of a few concepts in what a card is about (for a PDF, found in its passages), hung from it. */
export type OutsideFrame = { kind: string; line: string; premises: { name: string; means: string; line: string }[] };

const FRAMES = `A reader met something they don't know at all, and can't yet tell whether it's an animal, a food, a place, a
person, a dance, a question or a tool. Before anything is explained, say what kind of thing it is and what it takes for
granted, from the sources found. Some are in other languages: read them all, and write in English.
Return JSON only:
{"kind": "the one everyday kind of thing it is, in a few words: the broadest that settles what sort of thing it is",
 "line": "one plain sentence, at most about 20 words: what it is, as that kind, and the familiar thing it's basically like or a version of",
 "premises": [{"name": "something it takes for granted, as it is usually called", "means": "2 to 6 plain words", "line": "one plain sentence on it"}]}
"premises" are the ideas it can't be understood without: 2 to 6. Math as LaTeX between \\( and \\).`;

/** What kind of thing a subject is and what it takes for granted, from the sources: none when the model gives too little to stand on. */
async function frameOutside(subject: string, asked: string, sources: FoundSource[]): Promise<OutsideFrame | undefined> {
  try {
    const r = await chatJson<{ kind?: unknown; line?: unknown; premises?: unknown }>((await loadConfig()).llm, [
      { role: "system", content: FRAMES },
      {
        role: "user",
        content: [`Subject: ${subject}`, asked, sources.length ? `Sources found:\n${sources.map((x) => `[${x.n}] ${x.title} (${x.url})\n${x.snippet}`).join("\n\n")}` : "No sources were found."].filter(Boolean).join("\n\n"),
      },
    ]);
    const rows = (v: unknown) => (Array.isArray(v) ? v : []).map((x) => (x && typeof x === "object" ? (x as Record<string, unknown>) : {}));
    const kind = str(r.kind).slice(0, 80);
    const line = str(r.line).slice(0, 300);
    const premises = rows(r.premises).map((p) => ({ name: str(p.name).slice(0, 80), means: str(p.means).slice(0, 80), line: str(p.line).slice(0, 300) })).filter((p) => p.name && p.line).slice(0, 6);
    return kind && line ? { kind, line, premises } : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The reader doesn't know what a card is about at all (AXIOMS 13c: the soap opera magazine). Rewording it from the same
 * page keeps them inside it, so a new card opens beside it, written from sources found outside that page, for someone
 * meeting the subject for the first time. The card it was asked from stays as it is (the canvas is a record).
 */
async function openOutside(store: CanvasStore, card: CardItem, request: string, said: string) {
  const subject = card.subject ?? card.selection ?? request;
  const from = card.origin && "title" in card.origin ? card.origin.title : subject;
  const at = await placeBeside(store, card);
  const child: CardItem = { kind: "card", id: newId(), parentId: card.id, selection: subject, subject, outside: { asked: said, from }, x: at.x, y: at.y, w: CARD_WIDTH, stage: "reading" };
  await store.add(child);
  await store.record({ type: "chat", id: card.id, message: { role: "assistant", text: `Opened a card on what ${subject} is, from sources outside this page.`, at: new Date().toISOString(), objectId: child.id } });
  await store.update(card.id, { chatPending: false });
  void explainSelection(store, child.id).catch(() => {});
}

/** What a card explained from outside knows of how it was asked for: where the reader was, and their words. Not that page. */
function outsideNote(card: CardItem): string {
  return card.outside ? `The reader was reading "${card.outside.from}" and said: "${card.outside.asked}"` : "";
}

async function openConcepts(store: CanvasStore, card: CardItem, request: string) {
  const say = (text: string) => store.record({ type: "chat", id: card.id, message: { role: "assistant", text, at: new Date().toISOString() } });
  const made: CardItem[] = [];
  try {
    // What the card holds first: what was boxed or selected (a list, say) is what "these" means.
    const source = pdfReading(card)
      ? await pdfContext(card, request, 10)
      : [card.transcription ? `What the reader boxed or selected:\n${card.transcription}` : "", cardText(card), card.pageText && !card.origin ? `Elsewhere on the page:\n${excerpt(card.pageText)}` : ""].filter(Boolean).join("\n\n");
    const told = await readerNotes(store, card);
    const r = await chatJson<{ concepts?: unknown }>((await loadConfig()).llm, [
      { role: "system", content: CONCEPTS },
      {
        role: "user",
        content: [
          `What they asked for: ${request}`,
          told,
          `The text${card.subject ? ` ("${card.subject}")` : ""}:\n${source}`,
          card.chat?.length ? `The conversation on the card so far:\n${card.chat.slice(-10).map((m) => `${m.role === "user" ? "Reader" : "You"}: ${m.text}`).join("\n\n")}` : "",
        ]
          .filter(Boolean)
          .join("\n\n"),
      },
    ]);
    // Not one already opened from this card, and not one twice.
    const have = new Set(
      (await store.getState()).items.filter((i): i is CardItem => i.kind === "card" && !i.hidden && i.parentId === card.id).map((i) => (i.subject ?? i.selection ?? "").trim().toLowerCase()),
    );
    const concepts = (Array.isArray(r.concepts) ? r.concepts : [])
      .map((x) => (x && typeof x === "object" ? (x as Record<string, unknown>) : {}))
      .map((x) => ({ name: str(x.name).slice(0, 120), words: str(x.words).slice(0, 200), quote: str(x.quote).slice(0, 600) }))
      .filter((x) => x.name && !have.has(x.name.toLowerCase()) && (have.add(x.name.toLowerCase()), true))
      .slice(0, 40);
    if (!concepts.length) return void (await say("(Nothing new to open: those have cards already, or none were found. Name the ones you want.)"));
    // Side by side to its right, on a bus out of the card: a breakdown, not a stack; a long list wraps into rows of six.
    const cols = Math.min(concepts.length, 6);
    const rows = Math.ceil(concepts.length / cols);
    const x0 = card.x + card.w + 96;
    const at = { x: x0, y: await freeY(store, x0, cols * CARD_WIDTH + (cols - 1) * ROW_GAP, card.y + 96, rows * 1100) };
    for (const [i, c] of concepts.entries()) {
      // Opened together, so none stops to ask the reader something first: five cards asking much the
      // same question at once is noise (a skipped question, as if they'd passed on it).
      // The words it explains, checked to be there; none rather than a guess.
      const mark = (c.words && locate(card, c.words)) || locate(card, c.name);
      const child: CardItem = { kind: "card", id: newId(), parentId: card.id, branch: "part", selection: c.name, ...(c.quote ? { context: c.quote } : {}), ...(mark ? { mark } : {}), x: at.x + (i % cols) * (CARD_WIDTH + ROW_GAP), y: at.y + Math.floor(i / cols) * 1100, w: CARD_WIDTH, stage: "reading", subject: c.name, clarify: { question: "", options: [], answer: "" } };
      await store.add(child);
      made.push(child);
    }
    await say(`Opened cards on ${concepts.map((c) => c.name).join(", ")}.`);
  } catch (err) {
    if (!wasStopped()) await say(`(Couldn't open cards on its concepts: ${err instanceof Error ? err.message : String(err)})`);
  } finally {
    await store.update(card.id, { chatPending: false });
  }
  for (const c of made) void explainSelection(store, c.id).catch(() => {});
}

/** A question about a subject, asked in a card's conversation: explained on a card of its own beside it. */
async function openExplained(store: CanvasStore, card: CardItem, request: string) {
  const at = await placeBeside(store, card);
  const child: CardItem = { kind: "card", id: newId(), parentId: card.id, branch: "part", selection: request, x: at.x, y: at.y, w: CARD_WIDTH, stage: "reading", subject: request };
  await store.add(child);
  await store.record({ type: "chat", id: card.id, message: { role: "assistant", text: `Opened a card on ${request}.`, at: new Date().toISOString(), objectId: child.id } });
  await store.update(card.id, { chatPending: false });
  void explainSelection(store, child.id).catch(() => {});
}

/**
 * How two things the reader has looked at relate: a relation card between them. Both are picked by the model from the
 * canvas's cards (this one among them, and cards still being written); with none to pick, answered in words.
 */
async function openRelation(store: CanvasStore, card: CardItem, request: string, said: string) {
  const all = (await store.getState()).items.filter((i): i is CardItem => i.kind === "card" && !i.hidden && !i.relates && !i.objectKind && Boolean(i.subject));
  const others = [card, ...all.filter((i) => i.id !== card.id).slice(-40)];
  const r = await chatJson<{ a?: unknown; b?: unknown }>((await loadConfig()).llm, [
    {
      role: "system",
      content: `A reader, in the conversation on a card, asked how two things relate. Pick the two things' cards from the list, by number: "they" and "these" mean what the conversation was just about. 0 for one that has no card.\nReturn JSON only: {"a": number, "b": number}`,
    },
    {
      role: "user",
      content: `They asked: ${said}\nAs understood: ${request}\nThe conversation:\n${(card.chat ?? []).slice(-6).map((m) => `${m.role === "user" ? "Reader" : "You"}: ${m.text.slice(0, 300)}`).join("\n")}\n\nThe cards (1 is the one they're on):\n${others.map((o, i) => `${i + 1}. ${o.subject}`).join("\n")}`,
    },
  ]).catch((e) => (console.warn("relating: picking the two cards failed:", (e as Error).message), { a: 0, b: 0 }));
  const pick = (v: unknown) => {
    const n = typeof v === "number" ? v : Number(v);
    return Number.isInteger(n) && n >= 1 ? others[n - 1] : undefined;
  };
  const [a, b] = [pick(r.a), pick(r.b)];
  if (!a || !b || a.id === b.id) {
    console.warn("relating: no two cards picked, answered in words instead:", JSON.stringify(r));
    return chatAbout(store, card.id);
  }
  const made = await relate(store, a.id, b.id);
  await store.record({ type: "chat", id: card.id, message: { role: "assistant", text: `Opened a card on how ${a.subject} and ${b.subject} relate.`, at: new Date().toISOString(), ...(made ? { objectId: made.id } : {}) } });
  await store.update(card.id, { chatPending: false });
}

/** Puts a card that will hold videos, reading, papers or a diagram beside `from`; returns it at once. */
async function addObject(store: CanvasStore, from: CardItem | undefined, kind: ObjectKind, request: string, focus?: string): Promise<CardItem> {
  const at = from ? await placeBeside(store, from) : { x: 0, y: 0 };
  const object: CardItem = {
    kind: "card",
    id: newId(),
    parentId: from?.id ?? "",
    objectKind: kind,
    request,
    // The words it's about hang it from those words, like any explanation of a phrase.
    ...(from && focus ? { selection: focus } : {}),
    x: at.x,
    y: at.y,
    // A set is a grid of tiles, three across: it needs the room.
    w: kind === "set" || kind === "gallery" || kind === "cluster" ? SOURCE_WIDTH : CARD_WIDTH,
    stage: "reading",
    subject: request,
  };
  await store.add(object);
  return object;
}

/** Finds videos, reading or papers (or draws a diagram) for a request, beside a card; the search runs on. */
export async function findFor(store: CanvasStore, from: CardItem | undefined, kind: ObjectKind, request: string, focus?: string): Promise<CardItem> {
  // Never hung from something removed (a call can remove a failed card and ask again in one turn):
  // it goes on what that card came from, and the removed card's words aren't its focus.
  let near = from ? await store.findItem(from.id) : undefined;
  for (let i = 0; near?.hidden && i < 50; i++) {
    focus = undefined;
    near = near.kind === "card" ? await store.findItem(near.parentId) : undefined;
  }
  from = near?.kind === "card" ? near : undefined;
  const object = await addObject(store, from, kind, request, focus);
  void makeObject(store, object.id);
  return object;
}

/** The number the next diagram on a canvas gets: one past the highest so far, counting removed ones, so none is reused. */
export function nextDiagramNumber(items: Item[]): number {
  return Math.max(0, ...items.map((i) => (i.kind === "card" && i.objectKind === "diagram" ? (i.number ?? 0) : 0))) + 1;
}

/**
 * Changes a diagram already on the canvas, asked from any card's conversation ("add this concept to
 * diagram 2"): the one named by number, else this card if it is one, else the one drawn from or
 * nearest to this card, else the newest. It's redrawn from how it is now, with what was asked.
 */
async function redrawDiagram(store: CanvasStore, card: CardItem, request: string, said: string) {
  const say = (text: string, objectId?: string) => store.record({ type: "chat", id: card.id, message: { role: "assistant", text, at: new Date().toISOString(), ...(objectId ? { objectId } : {}) } });
  try {
    const items = (await store.getState()).items;
    const diagrams = items.filter((i): i is CardItem => i.kind === "card" && !i.hidden && i.objectKind === "diagram" && i.object?.type === "diagram");
    const n = /\bdiagram\s*(?:no\.?|number|#)?\s*(\d+)/i.exec(said)?.[1];
    const target = n
      ? diagrams.find((d) => d.number === Number(n))
      : (diagrams.find((d) => d.id === card.id) ??
        diagrams.filter((d) => d.parentId === card.id).at(-1) ??
        diagrams.filter((d) => d.parentId === card.parentId || d.id === card.parentId).at(-1) ??
        diagrams.at(-1));
    if (!target) {
      await say(n ? `There's no diagram ${n} on this canvas.` : "There's no diagram on this canvas to change. Ask for one to be drawn.");
      return;
    }
    // What's to go in it, when it's this card's own concept: the card's gist goes along.
    const from = target.id === card.id ? "" : ` (from the card "${card.subject ?? card.selection ?? ""}"${card.sem ? `: ${semGist(card.sem)}` : ""})`;
    const ask = clip(`${request}${from}`, 600);
    await say(`Changing ${target.subject ?? "the diagram"}: ${request}`, target.id);
    await store.update(target.id, { request: ask, stage: "reading", object: undefined, replaced: { object: target.object!, request: target.request, subject: target.subject } });
    await store.update(card.id, { chatPending: false });
    await makeObject(store, target.id);
  } catch (err) {
    if (!wasStopped()) await say(`(Couldn't change the diagram: ${err instanceof Error ? err.message : String(err)})`);
  } finally {
    await store.update(card.id, { chatPending: false });
  }
}

// ---- Starting from a link or a statement ----

// What was typed may be more than one card: two things compared, two connected, several named, or a
// topic with something made for it. The model picks the structure first, from a short list (it did
// that well when tried: 44 of 44), and only then splits the query into it.
export type StartShape = "one" | "compare" | "relate" | "several" | "explain_and_make";

const START_SHAPES: Record<StartShape, string> = {
  one: "One thing to understand or one thing to make: a single topic, question, or a single video list, map, plot or table.",
  compare: "Two things to compare or contrast: how they differ, which is which, one versus the other.",
  relate: "Two things and how they are connected: what one has to do with the other, how one relates to or leads to the other.",
  several: "Three or more separate things named, each to be understood on its own.",
  explain_and_make: "One topic to be explained, plus something to make for it: a playground, plot, map, diagram, videos, table.",
};
const isShape = (v: unknown): v is StartShape => typeof v === "string" && v in START_SHAPES;

const SHAPE = `A reader typed a query to start studying something. Decide which of these structures fits it.
${Object.entries(START_SHAPES).map(([k, v]) => `- "${k}": ${v}`).join("\n")}
Return JSON only: {"shape": one of ${Object.keys(START_SHAPES).map((k) => `"${k}"`).join(", ")}}`;

const NAMED = `Name each as the field names it, spelled out in full (not an abbreviation: "GRH" is "Generalized Riemann Hypothesis").`;
const SPLIT: Record<Exclude<StartShape, "one">, string> = {
  compare: `A reader typed a query asking to compare two things. Name the two things. ${NAMED}
Return JSON only: {"parts": ["the first thing", "the second thing"]}`,
  relate: `A reader typed a query asking how two things are connected. Name the two things. ${NAMED}
Return JSON only: {"parts": ["the first thing", "the second thing"]}`,
  several: `A reader typed a query naming several things, each to be understood on its own. Name each of them, in the order given. ${NAMED}
Return JSON only: {"parts": ["each thing"]}`,
  explain_and_make: `A reader typed a query asking for a topic to be explained and something made for it. Name the topic (${NAMED.slice(0, -1).toLowerCase()}), and what to make, in a few words ("a playground of the logistic map").
Return JSON only: {"parts": ["the topic"], "make": "what to make"}`,
};

/** The structure of cards a typed start asks for; one card when unsure. */
export async function shapeOf(input: string): Promise<StartShape> {
  try {
    const r = await chatJson<{ shape?: unknown }>((await loadConfig()).llm, [
      { role: "system", content: SHAPE },
      { role: "user", content: input },
    ]);
    return isShape(r.shape) ? r.shape : "one";
  } catch {
    return "one";
  }
}

/** The query split into the parts of its structure, or null when it doesn't split that way. */
async function splitInto(shape: Exclude<StartShape, "one">, input: string): Promise<{ parts: string[]; make: string } | null> {
  try {
    const r = await chatJson<{ parts?: unknown; make?: unknown }>((await loadConfig()).llm, [
      { role: "system", content: SPLIT[shape] },
      { role: "user", content: input },
    ]);
    const seen = new Set<string>();
    const parts = (Array.isArray(r.parts) ? r.parts : [])
      .map((p) => str(p).slice(0, 120))
      .filter((p) => p && !seen.has(p.toLowerCase()) && (seen.add(p.toLowerCase()), true));
    const want = shape === "compare" || shape === "relate" ? parts.length === 2 : shape === "several" ? parts.length >= 2 : parts.length === 1;
    return want ? { parts: parts.slice(0, 12), make: str(r.make).slice(0, 200) } : null;
  } catch {
    return null;
  }
}

// Opened together, so none stops to ask the reader something first.
const NO_ASKING = { clarify: { question: "", options: [], answer: "" } };

/**
 * Lays out a start that is more than one card, the answer card being the first of them. False when
 * it can't be (nothing to make for "explain and make"): then it's one card, as before.
 */
async function openShape(store: CanvasStore, answerId: string, input: string, shape: Exclude<StartShape, "one">, parts: string[], make: string, kind?: Intent): Promise<boolean> {
  const answer = (await store.findItem(answerId)) as CardItem;
  if (shape === "explain_and_make") {
    if (!kind || ["answer", "concepts", "edit", "redraw", "note", "outside"].includes(kind)) return false;
    await store.update(answerId, { selection: parts[0], subject: parts[0] });
    await explainSelection(store, answerId).catch(() => {});
    const now = await store.findItem(answerId);
    if (now?.kind === "card" && !now.hidden) await (kind === "shapemap" ? mapRequest(store, now, make || input) : findFor(store, now, kind as ObjectKind, make || input));
    return true;
  }
  const what = shape === "compare" ? "the two things compared" : shape === "relate" ? "the two things connected" : "the things named";
  const card = (name: string) => ({ selection: name, subject: name, context: `${name}: one of ${what} in "${input}".`, ...NO_ASKING });
  // In a row from the answer card's place, wrapping after six; the row goes where its width is free.
  const cols = Math.min(parts.length, 6);
  const step = CARD_WIDTH + ROW_GAP;
  const rest = answer.x + step;
  const y0 = await freeY(store, rest, (cols - 2) * step + CARD_WIDTH, answer.y, Math.ceil(parts.length / cols) * 1100);
  await store.update(answerId, { ...card(parts[0]), ...(y0 !== answer.y ? { y: y0 } : {}) });
  const ids = [answerId];
  for (const [i, name] of parts.entries()) {
    if (!i) continue;
    const c: CardItem = { kind: "card", id: newId(), parentId: answer.parentId, x: answer.x + (i % cols) * step, y: y0 + Math.floor(i / cols) * 1100, w: CARD_WIDTH, stage: "reading", ...card(name) };
    await store.add(c);
    ids.push(c.id);
  }
  await Promise.all(ids.map((id) => explainSelection(store, id).catch(() => {})));
  if (shape === "several") return true;
  // Two: once both are written, the comparison (or the connection) under them, hung from both.
  const written = (await Promise.all(ids.map((id) => store.findItem(id)))).filter((c): c is CardItem => c?.kind === "card" && !c.hidden);
  if (written.length < 2) return true;
  const left = Math.min(...written.map((c) => c.x));
  const right = Math.max(...written.map((c) => c.x + c.w));
  const bottom = Math.max(...written.map((c) => c.y + (c.h ?? writtenHeight(c))));
  const x = Math.round((left + right) / 2 - CARD_WIDTH / 2);
  await relate(store, written[0].id, written[1].id, { x, y: await freeY(store, x, CARD_WIDTH, bottom + 140, 1000) }, shape === "compare" ? "differs" : "relates");
  return true;
}

/** An errand asked in a card's or a map's conversation: on a card of its own beside it, which the conversation points to. */
async function errandBeside(store: CanvasStore, fromId: string, request: string) {
  const from = await store.findItem(fromId);
  const x = from && "x" in from ? from.x + ((from as { w?: number }).w ?? CARD_WIDTH) + 100 : 0;
  const y = from && "y" in from ? from.y : 0;
  const card: CardItem = { kind: "card", id: newId(), parentId: from?.kind === "card" ? fromId : "", x, y: await freeY(store, x, CARD_WIDTH, y, 900), w: CARD_WIDTH, stage: "done", subject: request };
  await store.add(card);
  await store.record({ type: "chat", id: fromId, message: { role: "assistant", text: `On it: ${request}. Its plan and how it's going are on the card beside this one.`, at: new Date().toISOString(), objectId: card.id } });
  await store.update(fromId, { chatPending: false });
  await startErrand(store, card.id, request);
}

/**
 * What was typed in the start box, beside the note that holds it: explained, or, when it asks for
 * something made ("a map of …", "videos on …"), that thing made. When it's more than one thing
 * ("compare A and B", "A, B and C", "explain X with a playground"), the cards that structure needs.
 */
export async function startStatement(store: CanvasStore, answerId: string, input: string) {
  // Both at once: what kind of thing is asked for, and how many cards it takes.
  const [decided, shape] = await Promise.all([decideIntent(input, input).catch(() => null), shapeOf(input)]);
  // Something to go and do is one errand, however many things it names: its plan takes them in turn.
  if (decided?.kind === "errand") return startErrand(store, answerId, decided.request || input);
  if (shape !== "one") {
    const split = await splitInto(shape, input);
    if (split && (await openShape(store, answerId, input, shape, split.parts, split.make, decided?.kind))) return;
  }
  const kind = decided?.kind;
  // A question about Saseo itself: answered from its guide, in the card's conversation.
  if (kind === "saseo") {
    await store.update(answerId, { stage: "done", subject: decided!.request || input, chat: [{ role: "user", text: input, at: new Date().toISOString() }], chatPending: true });
    return handleChat(store, answerId, decided!);
  }
  // A map asked for at the start: the card explains it, and the map is made from that card.
  if (kind === "shapemap") {
    await store.update(answerId, { selection: input });
    await explainSelection(store, answerId);
    const now = await store.findItem(answerId);
    if (now?.kind === "card" && !now.hidden) await mapRequest(store, now, decided!.request || input);
    return;
  }
  if (kind && kind !== "answer" && kind !== "explain" && kind !== "relate" && kind !== "concepts" && kind !== "edit" && kind !== "redraw" && kind !== "note" && kind !== "outside" && kind !== "thinking") {
    const request = decided!.request || input;
    await store.update(answerId, { objectKind: kind, request, subject: request, ...(kind === "set" || kind === "gallery" ? { w: SOURCE_WIDTH } : {}) });
    return makeObject(store, answerId);
  }
  await store.update(answerId, { selection: input });
  return explainSelection(store, answerId);
}

/**
 * Reads the page a source card links to, keeping its text as the card's page. A page read before
 * (on any canvas) comes from the page store, unless `fresh` asks for it to be fetched again.
 */
export function readSource(store: CanvasStore, cardId: string, fresh = false, before?: () => Promise<void>) {
  return guard(store, cardId, async () => {
    const card = (await store.findItem(cardId)) as CardItem;
    if (card.origin?.kind !== "page") return;
    await store.update(cardId, { stage: "reading" });
    if (card.origin.doc) return readPdfSource(store, card);
    if (card.gdoc) return readGdocSource(store, card);
    const linked = card.origin.url;
    // A video's map is what's said in it, read again from its captions: its YouTube page has no readable text.
    // A video posted elsewhere (a LinkedIn post's) is read the same way, when the card is the map of that video.
    const parent = card.parentId ? await store.findItem(card.parentId) : null;
    const posted = parent?.kind === "image" && parent.video && isWebVideo(parent.video.videoId) ? parent.video.videoId : null;
    const video = card.origin.site === "YouTube" ? youtubeId(linked) : posted;
    if (video) {
      const spoken = await spokenText(video);
      if (!spoken) throw new Permanent("It has no captions to read");
      await store.update(cardId, { stage: "done", pageText: spoken });
      void shapePage(store, cardId);
      void shapeSections(store, cardId);
      return;
    }
    const known = fresh ? undefined : await bestRead(linked);
    const page = known ? { url: known.finalUrl, title: known.title, site: known.site ?? "", text: known.text } : await readWebPage(linked);
    if (!known) {
      // A new reading; if the text differs from earlier ones, its shapes are drawn for it.
      const read = { at: new Date().toISOString(), title: page.title, site: page.site, finalUrl: page.url, text: page.text, format: READ_FORMAT };
      for (const url of new Set([linked, page.url])) await editVersion(url, read);
    }
    await store.update(cardId, {
      stage: "done",
      subject: page.title,
      topic: page.title,
      pageText: page.text,
      origin: { kind: "page", url: page.url, site: page.site, title: page.title },
    });
    // Brought to start from: what else to read is decided first, and drawn with the page (server/prepare.ts).
    if (before) await before().catch((e) => console.warn("preparing failed:", (e as Error).message));
    void shapePage(store, cardId);
    void shapeSections(store, cardId);
  });
}

// ---- A Google Doc, read and followed as one more collaborator on it ----

/**
 * A Google Doc's reading, through Saseo's own Google account: its text, drawn like a linked page,
 * and the doc's recent history (who changed what) the first time.
 */
async function readGdocSource(store: CanvasStore, card: CardItem) {
  const link = card.gdoc!;
  let doc, meta, history;
  try {
    doc = await readGdoc(link.id);
    meta = await gdocMeta(link.id).catch(() => undefined);
    history = link.changes ? undefined : await gdocHistory(link.id);
  } catch (err) {
    if (!(err instanceof GdocError)) throw err;
    await store.update(card.id, { gdoc: { ...link, error: err.message, access: err.access } });
    throw new Permanent(err.message);
  }
  await store.update(card.id, {
    stage: "done",
    subject: doc.title,
    topic: doc.title,
    pageText: doc.text,
    origin: { kind: "page", url: link.url, title: doc.title, site: "Google Doc" },
    gdoc: {
      ...link,
      ...(meta ? { modified: meta.modified, by: meta.by, canEdit: meta.canEdit } : {}),
      checked: new Date().toISOString(),
      changes: (() => {
        // Read again: what changed since it was last taken in counts too.
        const d = card.pageText ? diffParas(card.pageText, doc.text) : { added: [], removed: [] };
        const since = d.added.length || d.removed.length ? [{ at: meta?.modified || new Date().toISOString(), by: meta?.by ?? "someone", added: d.added.slice(0, 8), removed: d.removed.slice(0, 8) }] : [];
        return [...(link.changes ?? history ?? []), ...since].slice(-60);
      })(),
      stale: false,
      error: undefined,
      access: undefined,
    },
  });
  void shapePage(store, card.id);
  void shapeSections(store, card.id);
}

/** When each followed doc was last asked about, so many open canvases don't ask Google over and over. */
const lastChecked = new Map<string, number>();

/**
 * Looks whether a followed doc changed; if it did, takes in its new text and records who changed
 * what. The shapes stay as drawn (marked as from an earlier version) until the reader redraws them.
 * Returns whether anything changed.
 */
export async function checkGdoc(store: CanvasStore, cardId: string, saseo = false): Promise<boolean> {
  const card = await store.findItem(cardId);
  if (card?.kind !== "card" || !card.gdoc || card.stage !== "done") return false;
  const link = card.gdoc;
  if (!saseo && Date.now() - (lastChecked.get(cardId) ?? 0) < 30_000) return false;
  lastChecked.set(cardId, Date.now());
  try {
    const meta = await gdocMeta(link.id);
    if (!saseo && meta.modified && meta.modified === link.modified && !link.error) return false;
    const doc = await readGdoc(link.id);
    const d = diffParas(card.pageText ?? "", doc.text);
    const clip = (s: string) => (s.length > 300 ? `${s.slice(0, 300)}…` : s);
    const change = d.added.length || d.removed.length ? { at: meta.modified || new Date().toISOString(), by: saseo ? "Saseo" : (meta.by ?? "someone"), added: d.added.slice(0, 8).map(clip), removed: d.removed.slice(0, 8).map(clip), ...(saseo ? { saseo: true } : {}) } : null;
    await store.update(cardId, {
      ...(doc.text !== card.pageText ? { pageText: doc.text } : {}),
      ...(doc.title !== card.subject ? { subject: doc.title, topic: doc.title } : {}),
      gdoc: {
        ...link,
        modified: meta.modified,
        by: meta.by,
        canEdit: meta.canEdit,
        checked: new Date().toISOString(),
        changes: change ? [...(link.changes ?? []), change].slice(-60) : link.changes,
        stale: link.stale || doc.text !== card.pageText,
        error: undefined,
        access: undefined,
      },
    });
    return Boolean(change);
  } catch (err) {
    if (!(err instanceof GdocError)) throw err;
    if (err.message !== link.error) await store.update(cardId, { gdoc: { ...link, error: err.message, access: err.access } });
    return false;
  }
}

/** Who changed a followed doc and how, for a model to read: newest last. */
export function gdocChangesText(card: CardItem): string {
  const changes = card.gdoc?.changes ?? [];
  if (!changes.length) return "";
  const lines = changes.slice(-25).map((c) => {
    const parts = [...c.added.map((a) => `added "${a}"`), ...c.removed.map((r) => `took out "${r}"`)];
    return `- ${c.at}, ${c.by}: ${parts.length ? parts.join("; ") : "changed formatting or something Saseo can't compare"}`;
  });
  return `This card follows a shared Google Doc that others edit. Who changed what, oldest first:\n${lines.join("\n")}${card.gdoc?.modified ? `\nLast changed ${card.gdoc.modified}${card.gdoc.by ? ` by ${card.gdoc.by}` : ""}.` : ""}`;
}

const DRAFT = `You are Saseo, a research assistant, writing into a Google Doc that a team shares. Your reader asked you to add
something to it. Write what goes in the doc: the words themselves, as a teammate would write them in this doc. Match the
doc's own style (its language, how terse it is, whether it uses lists). Use what is on the reader's canvas when they refer
to it ("the three methods", "what we found"). Add; never restate or rewrite what's already there.
Lines starting "## " become headings and "- " list items; everything else is a plain paragraph. No markdown otherwise.
Choose where it goes: "after" is the exact words of the heading whose section it belongs at the end of, or "" for the
end of the doc.
Return JSON only: {"after": "...", "text": "...", "say": "one short sentence to the reader about what you'll add and where"}`;

/** What Saseo would write into a followed doc for what the reader asked: shown to them before anything is written. */
export async function draftGdoc(store: CanvasStore, cardId: string, ask: string): Promise<{ after: string; text: string; say: string }> {
  const card = (await store.findItem(cardId)) as CardItem;
  const { items } = await store.getState();
  const others = items.filter((i): i is CardItem => i.kind === "card" && !i.hidden && i.id !== cardId && i.stage === "done");
  const canvas = others
    .slice(-12)
    .map((c) => `"${c.subject ?? c.selection ?? "a card"}": ${cardText(c).slice(0, 1500)}`)
    .join("\n\n");
  const headings = (card.pageText ?? "").split(/\n\n+/).flatMap((p) => headingOf(p)?.text ?? []);
  const r = await chatJson<{ after?: unknown; text?: unknown; say?: unknown }>((await loadConfig()).llm, [
    { role: "system", content: DRAFT },
    {
      role: "user",
      content: [
        `What they asked: ${ask}`,
        `The doc, "${card.subject}" (its headings: ${headings.length ? headings.map((h) => `"${h}"`).join(", ") : "none"}):\n${(card.pageText ?? "").slice(-20000)}`,
        gdocChangesText(card),
        canvas ? `The rest of their canvas:\n${canvas.slice(0, 15000)}` : "",
      ]
        .filter(Boolean)
        .join("\n\n"),
    },
  ]);
  const text = str(r.text).trim().slice(0, 8000);
  if (!text) throw new Error("Couldn't work out what to write. Try saying it another way.");
  const after = str(r.after).trim();
  return { after: headings.includes(after) ? after : "", text, say: str(r.say).trim().slice(0, 300) };
}

/** Writes into a followed doc what the reader approved, then takes in the doc as it now is. */
export async function writeToGdoc(store: CanvasStore, cardId: string, after: string, text: string) {
  const card = await store.findItem(cardId);
  if (card?.kind !== "card" || !card.gdoc) throw new GdocError("That card doesn't follow a Google Doc.");
  if (!card.gdoc.canEdit) {
    const who = (await googleAccount())?.email;
    throw new GdocError(`Saseo can only read this doc. Let ${who ?? "Saseo's Google account"} edit it, or set it to "Anyone with the link can edit".`, true);
  }
  await writeGdoc(card.gdoc.id, after || undefined, text);
  await checkGdoc(store, cardId, true);
}

/** A PDF's reading: its whole text from the file, then drawn like a linked page; its passages are embedded for finding things in it. */
async function readPdfSource(store: CanvasStore, card: CardItem) {
  const docId = card.origin?.kind === "page" ? card.origin.doc : undefined;
  const img = docId ? await store.findItem(docId) : undefined;
  if (img?.kind !== "image" || !img.doc) throw new Permanent("The PDF this reads isn't on the canvas any more.");
  const read = await readPdf(img.doc);
  // Named only by a number from its address ("10694394"): its own title, read off its first page.
  let title = img.doc.title;
  if (!/\p{L}{3}/u.test(title)) {
    const r = await chatJson<{ title?: unknown }>((await loadConfig()).llm, [
      { role: "system", content: `Below is the start of a document's first page. What is the document's title? Write it as a person would, in title case if the page has it in capitals, without the authors. Return JSON only: {"title": "..."}` },
      { role: "user", content: read.text.slice(0, 1200) },
    ]).catch(() => ({}) as { title?: unknown });
    const found = str(r.title).trim().slice(0, 200);
    if (found) {
      title = found;
      await store.update(img.id, { topic: found });
    }
  }
  await store.update(card.id, { stage: "done", subject: title, topic: title, pageText: read.text, paraPages: read.pageOf, ...(card.origin ? { origin: { ...card.origin, title } } : {}) });
  embedPassages(passagesOf(read.text, read.pageOf)).catch((err) => console.warn("embedding passages:", err instanceof Error ? err.message : err));
  void shapePage(store, card.id);
  void shapeSections(store, card.id);
}

// ---- A linked page, restructured into shapes ----

const RESTRUCTURE = `${EXPLAIN}

This time you are not explaining a selection. You are RESTRUCTURING a whole page the reader linked, so they can see
its shape before (or instead of) reading it. Restructure, don't summarize: keep what the page actually says and
how it fits together, in the shape above. Add nothing the page doesn't support, except plain glosses of background.
- "why": the problem or question the page's subject answers.
- "what": what it is, in familiar terms; details are the page's key facts about it.
- "parts": its ingredients as the page defines them (for a definition with several pieces, one entry per piece).
- "together": how the parts combine, as the page says.
- "here": what the page goes on to do, in order: its main sections or results, one step each, 2 to 6 steps,
  reaching all the way to the end of the page.
The page's paragraphs are numbered [P0], [P1], ... Also return "from": an object mapping each piece to the numbers of
the paragraphs it comes from. Keys: "why-0", "why-1", ...; "what-0" for the gist, "what-1", ... for details;
"part-0", ...; "together"; "here-0", .... Leave out pieces that are background, not from the page.
Never write paragraph numbers in the pieces' text; they go only in "from".
A figure is listed as "[P12] (figure: its caption)". When a piece is about what a figure shows, or refers to "the
diagram" or "the figure", include that figure's number in its "from", so the reader sees the figure beside it.`;

// ---- The whole page, section by section, without loss ----

/** The most steps a section's path holds: the story arrow's bended steps each sit further in, so a longer one
 * walks off the card as a staircase, and a run that long is rarely one chain of causes. */
const PATH_MOST = 5;

const PRESERVE = `You are restructuring one section of a page into a diagram, for a reader who will study it closely.
Preserve, don't summarize. Every claim, number, date, name, example, quotation and connective (because, so, however,
then, despite) in the section must appear in some piece. You may reorder and regroup, and split long sentences into
several pieces, but leave nothing out, and add nothing the section doesn't say, except a short plain gloss in
parentheses for a term an outsider wouldn't know. Keep the author's own terms.
Group the section's content into blocks, each drawn in the shape that fits it:
- "then": a sequence of events, or a chain of causes and effects, in order: one piece per event or step, ${PATH_MOST} at most.
- "steps": a procedure or method, in order.
- "parts": something made of components, or several ideas (findings, claims, reasons) each with its own details:
  each one's name and a note carrying its details, and "together": what they add up to.
- "split": a contrast between exactly two sides, cases, periods or views: a heading and lines for each.
- "facts": facts about one thing, one per line.
- "box": members of a list, not ideas, adding up to nothing (people, authors, keywords, names, tags, datasets): each
  thing itself, a few words, in "items"; members with details of their own (authors and their affiliations) as "parts".
Give each block a short label (2 to 6 words) and "from": the numbers of the paragraphs it carries.
Pieces may be up to about 40 words when that is what it takes to keep the content; never drop a detail to make a piece shorter.
Write math as LaTeX between \\( and \\).
Return JSON only:
{"blocks": [{"shape": "then|steps|parts|split|facts|box", "label": "...", "from": [3, 4],
  "items": ["..."], "parts": [{"name": "...", "note": "..."}], "together": "...",
  "branches": [{"label": "...", "items": ["..."]}, {"label": "...", "items": ["..."]}]}]}`;

const SECTION_SHAPES = ["then", "steps", "parts", "split", "facts", "box"] as const;

/** Abbreviations a paper's sentences run through: "(Fig. 2)", "Sec. 3", "Eq. 4", "et al.", "e.g.". */
const ABBREV = /(?:^|[\s(\[])(?:figs?|secs?|eqs?|refs?|tabs?|thms?|defs?|lems?|props?|cors?|chaps?|ch|apps?|algs?|no|nos|vol|pp|cf|vs|al|e\.g|i\.e|etc|approx|resp|dr|mr|ms|st)\.$/i;

/**
 * Splits a paragraph into sentences, for keeping it verbatim when nothing else carried it. A sentence ends at
 * . ! or ? followed by a space and what can start one (a capital, a quote, a bracket, math), and not after an
 * abbreviation: "(Fig. 2)" and "(Sec. 1);" stay inside their sentence.
 */
export function sentences(p: string): string[] {
  const out: string[] = [];
  let start = 0;
  for (const m of p.matchAll(/[.!?]+(?=\s)/g)) {
    const end = m.index + m[0].length;
    const next = p.slice(end).trimStart();
    if (!next || !/^["'“‘([]?[A-Z\\$]/.test(next)) continue;
    if (m[0] === "." && ABBREV.test(p.slice(Math.max(start, end - 12), end))) continue;
    out.push(p.slice(start, end).trim());
    start = end;
  }
  out.push(p.slice(start).trim());
  return out.filter(Boolean);
}

/** A section saved as done with only its words as written: an answer that drew nothing, from before that
 * counted as failing (a model sending its list as a string). It's drawn again. */
export const drewNothing = (s: PageSection | undefined) => s?.status === "done" && s.blocks?.length === 1 && s.blocks[0].label === "As written";

/** Restructures one section of a page into blocks of shapes, keeping verbatim whatever they don't carry. */
const MEMBERS = `A section of a page was drawn as blocks. Some are drawn as "parts": things that each have their own details
and add up to something together. Look at each of those again: do its parts really add up to something, or are they
members of a list that add up to nothing (people and their affiliations, names, tags, datasets), better drawn as a box
of things? Return JSON only: {"members": [the numbers of the blocks that are members of a list]}.`;

/**
 * A second look at the blocks drawn as parts: members of a list (authors and their affiliations) drawn as parts read
 * as adding up to whatever came after them (the user: "Weird choice of shapes"). Those the model says are members
 * become a box, each with its details beside it; what they were said to add up to is kept after it.
 */
async function secondLook(ep: Awaited<ReturnType<typeof loadConfig>>["llm"], blocks: unknown): Promise<unknown[]> {
  const all = (Array.isArray(blocks) ? blocks : []).map((x) => (x && typeof x === "object" ? (x as Record<string, unknown>) : {}));
  const parts = all.map((b, i) => ({ b, i })).filter(({ b }) => str(b.shape) === "parts" && Array.isArray(b.parts) && b.parts.length);
  if (!parts.length) return all;
  let members: number[] = [];
  try {
    const r = await chatJson<{ members?: unknown }>(ep, [
      { role: "system", content: MEMBERS },
      {
        role: "user",
        content: parts
          .map(({ b, i }) => `${i + 1}. "${str(b.label)}": ${(b.parts as Record<string, unknown>[]).map((p) => `${str(p.name)}${str(p.note) ? ` (${str(p.note)})` : ""}`).join("; ")}${str(b.together) ? `. Together: ${str(b.together)}` : ""}`)
          .join("\n"),
      },
    ]);
    members = (Array.isArray(r.members) ? r.members : []).map((n) => Number(n) - 1);
  } catch {
    return all;
  }
  return all.flatMap((b, i) => {
    if (!members.includes(i) || str(b.shape) !== "parts") return [b];
    const box = { ...b, shape: "box", together: undefined };
    return str(b.together) ? [box, { shape: "facts", label: "", from: b.from, items: [str(b.together)] }] : [box];
  });
}

async function shapeSection(paras: string[], sec: { title: string; start: number; end: number }): Promise<Extension[]> {
  const nums: number[] = [];
  const lines: string[] = [];
  for (let i = sec.start; i <= sec.end; i++) {
    if (/^!\[/.test(paras[i])) continue;
    nums.push(i);
    lines.push(`[P${i}] ${paras[i]}`);
  }
  if (!nums.length) return [];
  const ep = (await loadConfig()).llm;
  const asked = [
    { role: "system" as const, content: PRESERVE },
    { role: "user" as const, content: [`Section: ${sec.title}`, lines.join("\n\n")].join("\n\n") },
  ];
  let raw = await chatJson<{ blocks?: unknown }>(ep, asked);
  // A path longer than the letter holds is sent back once, told why, to be regrouped.
  const tooLong = (r: { blocks?: unknown }) =>
    (Array.isArray(r.blocks) ? r.blocks : [])
      .map((x) => x as Record<string, unknown>)
      .filter((x) => str(x.shape) === "then" && Array.isArray(x.items) && x.items.length > PATH_MOST)
      .map((x) => `"${str(x.label)}" is a "then" path of ${(x.items as unknown[]).length} pieces`);
  const long = tooLong(raw);
  if (long.length) {
    raw = await chatJson<{ blocks?: unknown }>(ep, [
      ...asked,
      { role: "assistant", content: JSON.stringify(raw) },
      {
        role: "user",
        content: `${long.join("; ")}. A "then" path holds at most ${PATH_MOST} steps, each leading to the next. Regroup it: points that each have their own details are "parts", a longer chain splits into blocks. Keep every piece. Return the whole JSON again.`,
      },
    ]);
  }
  raw = { blocks: await secondLook(ep, raw.blocks) };
  const blocks: Extension[] = [];
  for (const item of Array.isArray(raw.blocks) ? raw.blocks : []) {
    const b = item as Record<string, unknown>;
    const shape = SECTION_SHAPES.find((s) => s === str(b.shape)) ?? "facts";
    const from = (Array.isArray(b.from) ? b.from : [b.from]).flatMap((x) => paraNumbers(String(x ?? ""))).filter((n) => nums.includes(n));
    const block: Extension = { id: newId(), at: "", shape, status: "done", label: str(b.label).slice(0, 80) || undefined, from: [...new Set(from)] };
    if (shape === "parts") {
      block.parts = (Array.isArray(b.parts) ? b.parts : [])
        .map((p) => p as Record<string, unknown>)
        .map((p) => ({ name: str(p.name).slice(0, 200), note: str(p.note).slice(0, 600) }))
        .filter((p) => p.name);
      block.together = str(b.together).slice(0, 600) || undefined;
      if (!block.parts.length) continue;
    } else if (shape === "split") {
      block.branches = (Array.isArray(b.branches) ? b.branches : [])
        .map((x) => x as Record<string, unknown>)
        .map((x) => ({ label: str(x.label).slice(0, 80), items: strs(x.items, 12).map((t) => t.slice(0, 600)) }))
        .slice(0, 2);
      if (block.branches.length < 2) continue;
    } else {
      // A box's members with details of their own (an author and affiliation) each stay one thing in the box.
      const members =
        shape === "box" && Array.isArray(b.parts)
          ? b.parts.map((p) => p as Record<string, unknown>).filter((p) => str(p.name)).map((p) => (str(p.note) ? `${str(p.name)} (${str(p.note)})` : str(p.name)))
          : [];
      block.items = (members.length ? members : strs(b.items, 30)).slice(0, 30).map((t) => t.slice(0, 600));
      if (!block.items.length) continue;
    }
    blocks.push(block);
  }
  // An answer with nothing drawn in it is a failed one (tried again, then kept as written and shown as failed),
  // never a section done "as written".
  if (!blocks.length) throw new Error("the answer drew nothing for this section");
  // Whatever no block says it carries is kept as it was written: nothing on the page is dropped.
  const carried = new Set(blocks.flatMap((b) => b.from ?? []));
  const left = nums.filter((n) => !carried.has(n));
  if (left.length) {
    blocks.push({
      id: newId(),
      at: "",
      shape: "facts",
      status: "done",
      label: blocks.length ? "Also in this section, as written" : "As written",
      from: left,
      items: left.flatMap((n) => sentences(paras[n])).slice(0, 60),
    });
  }
  return blocks;
}

/** Puts sections the page store has (drawn on any canvas) in place of ones missing or failed here. */
export async function refillSections(store: CanvasStore, cardId: string) {
  const card = (await store.findItem(cardId)) as CardItem | undefined;
  if (card?.kind !== "card" || card.origin?.kind !== "page" || !card.pageText || !card.sections) return;
  const doc = await pageVersion(card.origin.url, card.pageText);
  if (!doc?.sections) return;
  const better = (s: PageSection, i: number) => {
    const k = doc.sections![String(i)];
    return s.status === "failed" && k?.status === "done" && k.start === s.start && k.end === s.end && k.title === s.title ? k : undefined;
  };
  if (!card.sections.some(better)) return;
  await store.edit(cardId, (now) => (now?.kind === "card" && now.sections ? { sections: now.sections.map((s, i) => better(s, i) ?? s) } : null));
}

const NAME_STATEMENTS = `Below are the numbered statements of a paper (theorems, lemmas, definitions, examples and the like), each with the start of what it says.
For each, give it a name: 3 to 8 plain words saying what it states, defines or shows, so a reader scanning the paper's outline knows what it is.
Say what it's about, not what kind of statement it is ("When WLP holds: conditions (1.5)", not "A theorem about WLP"). Keep the paper's own terms and symbols. Math as LaTeX between \\( and \\).
Return JSON only, no prose: {"names": {"<n>": "<name>"}}`;

/** Statements being named right now, by card, so a card is named once at a time. */
const naming = new Set<string>();

/** Names each theorem, lemma and the like in a page's outline that has no name yet, in a few plain words. */
export async function nameStatements(store: CanvasStore, cardId: string) {
  if (naming.has(cardId)) return;
  naming.add(cardId);
  try {
    const card = (await store.findItem(cardId)) as CardItem | undefined;
    const secs = card?.kind === "card" ? (card.sections ?? []) : [];
    const want = secs.map((sec, i) => ({ sec, i })).filter(({ sec }) => !sec.name && sec.status === "done" && statementOf(sec.title));
    if (!want.length) return;
    const llm = (await loadConfig()).llm;
    const names = new Map<number, string>();
    // In batches, each on its own: one the model garbles loses only its own names.
    for (let k = 0; k < want.length; k += 20) {
      const batch = want.slice(k, k + 20);
      const lines = batch.map(({ sec, i }) => {
        const said = (sec.blocks ?? []).flatMap((b) => [...(b.items ?? []), ...(b.parts ?? []).map((p) => `${p.name}: ${p.note}`)]).join(" ");
        return `[${i}] ${sec.title} ${said.slice(0, 400)}`;
      });
      const raw = await chatJson<{ names?: Record<string, unknown> }>(llm, [
        { role: "system", content: NAME_STATEMENTS },
        { role: "user", content: `The paper: ${card?.origin?.title ?? card?.subject ?? ""}\n\n${lines.join("\n")}` },
      ]).catch(() => ({}) as { names?: Record<string, unknown> });
      for (const [n, v] of Object.entries(raw.names ?? {})) {
        const name = str(v).trim().replace(/\.$/, "").slice(0, 90);
        const at = batch.find(({ i }) => i === Number(n));
        // "Lemma 2.15" names nothing: it's already the tag.
        const plain = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
        const own = at && statementOf(at.sec.title);
        if (name && at && !(own && plain(name).startsWith(plain(`${own.word} ${own.num}`)))) names.set(Number(n), name);
      }
    }
    if (!names.size) return;
    await store.edit(cardId, (now) => (now?.kind === "card" && now.sections ? { sections: now.sections.map((s, i) => (names.has(i) && !s.name && s.title === secs[i].title ? { ...s, name: names.get(i) } : s)) } : null));
    // Other canvases reading the same page get the names too.
    const url = card?.origin?.kind === "page" ? card.origin.url : "";
    const read = card ? readOf(card) : undefined;
    if (url && read)
      await editVersion(url, read, (v) => ({
        ...v,
        sections: Object.fromEntries(Object.entries(v.sections ?? {}).map(([k, sec]) => [k, names.has(Number(k)) && sec.title === secs[Number(k)]?.title ? { ...sec, name: names.get(Number(k)) } : sec])),
      })).catch(() => {});
  } finally {
    naming.delete(cardId);
  }
}

/** Shapes being drawn right now, by the text they're drawn from, so two canvases share one run. */
const drawing = new Map<string, Promise<unknown>>();

/** How many of a page's sections are drawn at once. */
const SECTIONS_AT_ONCE = 25;

/** Runs `job` on each item, at most `n` at a time. */
async function inTurn<T>(items: readonly T[], n: number, job: (item: T) => Promise<void>) {
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (next < items.length) await job(items[next++]);
    }),
  );
}

/** Restructures every section of a linked page, a few at a time, each saved as it finishes. */
export async function shapeSections(store: CanvasStore, cardId: string) {
  const card = (await store.findItem(cardId)) as CardItem | undefined;
  if (!card?.pageText) return;
  const paras = paragraphs(card.pageText);
  const secs = sectionsOf(paras, card.origin?.title ?? card.subject ?? "The page");
  // The reading beside a paper stays close to the paper: its sections are what the page says, the same for
  // every reader, so nothing about the reader goes into them (and they're kept and shared across canvases).
  // Sections already restructured for this text (on any canvas) are used as they are.
  const url = card.origin?.kind === "page" ? card.origin.url : "";
  const textHash = hashText(card.pageText);
  const doc = url ? await pageVersion(url, card.pageText) : undefined;
  const read = readOf(card);
  const kept = (sec: (typeof secs)[number], i: number) => {
    const k = doc?.sections?.[String(i)];
    return k && k.status === "done" && !drewNothing(k) && k.start === sec.start && k.end === sec.end && k.title === sec.title ? k : undefined;
  };
  // A heading with nothing of its own (only subsections under it) has nothing to draw.
  const empty = (sec: (typeof secs)[number]) => sec.end < sec.start;
  await store.update(cardId, { sections: secs.map((sec, i) => kept(sec, i) ?? (empty(sec) ? { ...sec, status: "done" as const, blocks: [] } : { ...sec, status: "working" as const })) });
  const save = (i: number, patch: Partial<PageSection>) =>
    store.edit(cardId, (now) => (now?.kind === "card" && now.sections ? { sections: now.sections.map((s, j) => (j === i ? { ...s, ...patch } : s)) } : null));
  // A few at a time: a long paper has well over a hundred, and all at once they'd wait in line past their time.
  // One that fails (the model timed out while others waited in line) is tried again once the rest are done, on
  // its own; only then is it kept as written.
  const again: (readonly [(typeof secs)[number], number])[] = [];
  const attempt = async ([sec, i]: readonly [(typeof secs)[number], number], last: boolean) => {
      if (kept(sec, i) || empty(sec)) return;
      try {
        // The same section of the same text being drawn for another canvas right now: share it.
        const key = `${textHash}:${i}:${sec.start}-${sec.end}`;
        let run = drawing.get(key) as Promise<Extension[]> | undefined;
        if (!run) {
          run = shapeSection(paras, sec);
          drawing.set(key, run);
          void run.catch(() => {}).finally(() => drawing.delete(key));
        }
        const blocks = (await run).map((b) => ({ ...b, at: `sec-${i}` }));
        await save(i, { status: "done", blocks });
        if (url && read) await editVersion(url, read, (v) => ({ ...v, sections: { ...v.sections, [String(i)]: { ...sec, status: "done", blocks } } })).catch(() => {});
      } catch (err) {
        if (!last) return void again.push([sec, i]);
        // Even a failed section keeps its content, as written.
        const nums = [...Array(sec.end - sec.start + 1).keys()].map((k) => sec.start + k).filter((n) => !/^!\[/.test(paras[n]));
        await save(i, {
          status: "failed",
          error: (err instanceof Error ? err.message : String(err)).slice(0, 200),
          blocks: nums.length ? [{ id: newId(), at: `sec-${i}`, shape: "facts", status: "done", label: "As written", from: nums, items: nums.flatMap((n) => sentences(paras[n])).slice(0, 60) }] : [],
        });
      }
  };
  await inTurn(secs.map((sec, i) => [sec, i] as const), SECTIONS_AT_ONCE, (x) => attempt(x, false));
  await inTurn(again, 1, (x) => attempt(x, true));
  await nameStatements(store, cardId).catch(() => {});
}

/** Paragraph numbers in a reference like "P3", "P3-P5", "3, 7" or "P23–45"; a range gives at most 4. */
function paraNumbers(ref: string): number[] {
  const out: number[] = [];
  for (const m of ref.matchAll(/(\d+)(?:\s*[-–]\s*P?\s*(\d+))?/g)) {
    const a = Number(m[1]);
    const b = m[2] ? Number(m[2]) : a;
    for (let n = a; n <= Math.min(b, a + 3); n++) out.push(n);
  }
  return out;
}

/** Draws a linked page as shapes, each piece pointing back at the paragraphs it came from. */
export async function shapePage(store: CanvasStore, cardId: string, retried = false) {
  const card = (await store.findItem(cardId)) as CardItem | undefined;
  if (!card?.pageText) return;
  const url = card.origin?.kind === "page" ? card.origin.url : "";
  const doc = url ? await pageVersion(url, card.pageText) : undefined;
  // Asked to be rewritten a way ("less technical"): drawn again for that, not taken from the page's shapes drawn before.
  const asked = card.rewriteAs?.trim() ?? "";
  if (doc?.shape && !asked) {
    // Drawn before, from this same text: no need to draw it again.
    await store.update(cardId, { sem: doc.shape.sem, anchors: doc.shape.anchors, shaping: "done" });
    void measureShaped(store, cardId);
    return;
  }
  await store.update(cardId, { shaping: "working", shapingError: undefined });
  try {
    const paras = paragraphs(card.pageText);
    // The whole page, always: a long page has each paragraph shortened rather than its end cut off,
    // since its end is often the point (a history's wars, a paper's results). Headings stay whole.
    const line = (p: string, i: number, cap: number) => {
      // A figure is numbered too, by its caption, so a piece about it can say where it is.
      const fig = /^!\[([^\]]*)\]/.exec(p);
      if (fig) return `[P${i}] (figure${fig[1] ? `: ${fig[1].slice(0, 120)}` : ""})`;
      if (headingOf(p)) return `[P${i}] ${p}`;
      return `[P${i}] ${p.length > cap ? `${p.slice(0, cap)}…` : p}`;
    };
    let numbered: string[] = [];
    for (const cap of [700, 450, 300, 200, 130, 80]) {
      numbered = paras.map((p, i) => line(p, i, cap));
      if (numbered.join("\n\n").length <= 60_000) break;
    }
    // Close to the paper, like its sections: the page's own shape, nothing about the reader in it.
    const llm = (await loadConfig()).llm;
    const ask = (ep: typeof llm) =>
      chatJson<Record<string, unknown>>(ep, [
        { role: "system", content: RESTRUCTURE },
        {
          role: "user",
          content: [
            `Page: ${card.origin?.title ?? card.subject ?? ""}`,
            asked ? `The reader asked for it written again, this way: ${asked}. Keep to what the page says; change how it's said.` : "",
            `The page:\n${numbered.join("\n\n")}`,
          ]
            .filter(Boolean)
            .join("\n\n"),
        },
      ]);
    // An answer with nothing to draw (or none it could read) is asked once more, thinking at least at medium: the
    // model gave up without working it through. So is a page tried again after it failed.
    const harder = { ...llm, effort: llm.effort === "high" ? ("high" as const) : ("medium" as const) };
    const drawn = (r: Record<string, unknown>) => {
      const sem = cleanSem(r, 6);
      return sem.why.length || sem.what.gist || sem.sections?.length ? sem : null;
    };
    let raw = await ask(retried ? harder : llm).catch((e) => {
      if (retried || !/JSON/.test(String(e))) throw e;
      return {} as Record<string, unknown>;
    });
    if (!drawn(raw) && !retried) raw = await ask(harder);
    const sem = drawn(raw);
    if (!sem) throw new Error("the model answered, but with nothing to draw");
    const found: Record<string, number[]> = {};
    const from = raw.from && typeof raw.from === "object" ? (raw.from as Record<string, unknown>) : {};
    for (const [key, v] of Object.entries(from)) {
      found[key] = (Array.isArray(v) ? v : [v]).flatMap((x) => paraNumbers(String(x)));
    }
    // Models often cite paragraphs inline ("… [P23-P45]") instead: take those, and take them out of the text.
    const cite = (key: string, text: string) => {
      const refs = [...text.matchAll(/\s*\[(P\s*\d+[^\]]*)\]/g)];
      if (refs.length) found[key] = [...(found[key] ?? []), ...refs.flatMap((m) => paraNumbers(m[1]))];
      return text.replace(/\s*\[(P\s*\d+[^\]]*)\]/g, "").trim();
    };
    sem.why = sem.why.map((t, i) => cite(`why-${i}`, t));
    sem.here = sem.here.map((t, i) => cite(`here-${i}`, t));
    const whats = [sem.what.gist, ...sem.what.details].filter(Boolean).map((t, i) => cite(`what-${i}`, t));
    sem.what = { gist: whats[0] ?? "", details: whats.slice(1) };
    sem.parts = sem.parts.map((p, i) => ({ ...p, meaning: cite(`part-${i}`, p.meaning), note: cite(`part-${i}`, p.note) }));
    sem.together = cite("together", sem.together);
    const anchors: Record<string, number[]> = {};
    for (const [key, ns] of Object.entries(found)) {
      const ok = [...new Set(ns)].filter((n) => n < paras.length);
      if (/^(why|what|part|here)-\d+$|^together$/.test(key) && ok.length) anchors[key] = ok.slice(0, 4);
    }
    await store.update(cardId, { sem, anchors, shaping: "done", shapingError: undefined });
    void measureShaped(store, cardId);
    const read = readOf(card);
    // The page's own shapes are kept for anyone who reads it next; one rewritten for this reader isn't.
    if (url && read && !asked) await editVersion(url, read, (v) => ({ ...v, shape: { sem, anchors } })).catch(() => {});
    // The page itself may be course material (lecture notes, a syllabus).
    const title = card.origin?.title ?? card.subject ?? "";
    if (url) void mapCourses(store, cardId, card.subject ?? title, [{ n: 1, url, title, snippet: card.pageText.slice(0, 600), searcher: "page" }]);
  } catch (err) {
    console.warn("drawing a page's shapes failed:", cardId, err instanceof Error ? err.message : err);
    await store.update(cardId, { shaping: "failed", shapingError: whyFailed(err) });
  }
}
