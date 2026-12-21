// Map it: a page or a PDF spelled in the letters of docs/SHAPES.md. Read the way reliable long-document systems
// read (section by section, writing grounded notes as it goes, then working from the notes): each part of the
// piece is read on its own, side by side, into a notes sheet (the things it's about, each with a short exact
// quote, and the relations it states). The shape and the drawing come from that sheet, not from the whole text
// at once: a reading of the sheet names the letters that carry it, then it's spelled on that skeleton, each box
// with a quote that places it in the source (a bookmark: its page, or its moment in a video). Code checks the drawing (every box joined, no pair joined twice, each letter's quote really in the text), and the
// model mends what fails, once. The same text is spelled once for everyone (data/spellings/).
import { createHash } from "node:crypto";
import { appendFile, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { cleanSpelling, type Letter, type Spelling, spellingText } from "../shared/spelling.ts";
import { paragraphs } from "../shared/canvas.ts";
import { sectionsOf } from "../shared/outline.ts";
import { type CanvasStore, DATA_DIR, newId, onResume } from "./canvas.ts";
import type { OutlineItem } from "../shared/canvas.ts";
import type { Endpoint } from "./config.ts";
import { loadConfig } from "./config.ts";
import { chatJson, chatStream, destringified, type Message } from "./llm.ts";
import { MARKUP_FORM, readMarkup, sketchOf } from "./markup.ts";
import { sourcePassages } from "./outline.ts";
import { clock } from "./video.ts";
import { readPdf } from "./pdftext.ts";
import { language, lettersPrompt, rulesPrompt } from "./language.ts";

// The letters and the language's rules come from the specification (server/language.ts, docs/spec.html).
const LETTERS = lettersPrompt(language());
export const LETTER_MEANINGS = lettersPrompt(language(), false);
export const RULES = rulesPrompt(language());

const CARRY = `Below are notes on a piece of writing, taken part by part: the things each part is about, each with a short
quote, and the relations each part states. Someone lost in the piece needs to see its shape at a glance.

${LETTERS}

Which one or two of these letters carry this piece, its overall shape, the way a radical carries a Chinese character?
Over which of its main things? Name its main things too (3 to 8), each by what it actually says, not by section.
A shape can be stated outright, or only seen across the whole (parts that mirror each other, several things that
together make one); both count. Read across the parts: the carrying shape usually spans them.
Return JSON only:
{"carry":[{"letter":"y","over":["main thing","main thing"],"why":"one sentence"}],"main":[{"name":"2 to 8 words","says":"at most 20 words"}]}`;

const SPELL = (carry: string) => `You'll spell a piece of writing in a small visual language, so that someone lost in it sees what it says and how
it is put together, at a glance. You work from notes taken on it part by part (below): the things each part is about,
with quotes, and the relations each part states.

Its shape has already been found; build on it:
${carry}

Nodes are what the writing is made of, at the size a reader would name them: an event, a claim, a step, a move, an idea.
Not a sentence, not a section. Each holds what it actually says. Never a description of the text. Each narrative
holds 3 to 8.
Math is written in LaTeX between \\( and \\).

${LETTER_MEANINGS}

${RULES}

How to write it:
- Start from the carrying letters above, over the main things; then add only the detail a lost reader needs.
- The same thing named in several parts is one node within a narrative.
- Each letter gets "because": words copied exactly from the notes' quotes that state it (at most 20), or for a shape
  seen across the whole (correspond, versus, y, bus), a few quoted words from each side it joins, separated by " / ".
- Use only the kinds of letter this piece needs.
- A relation no letter says is a hole: say what it is.
- Where the language didn't fit this writing (a rule that got in the way, a relation that wants a letter that isn't
  here), say so in <propose>. Leave it out when everything fit.

${MARKUP_FORM}`;

/** About 150,000 characters (a long paper) is read whole; past that, the opening part. */
const MAX_TEXT = 150_000;
/** Bumped when the way a map is made changes enough that kept maps should be made again. */
const FORMAT = 5;
const DIR = path.join(DATA_DIR, "spellings");
const keyOf = (text: string) => createHash("sha1").update(`${FORMAT}\n${text}`).digest("hex");

async function kept(text: string): Promise<Spelling[] | null> {
  return readFile(path.join(DIR, `${keyOf(text)}.json`), "utf8").then((t) => JSON.parse(t) as Spelling[], () => null);
}
async function keep(text: string, s: Spelling[]): Promise<void> {
  await mkdir(DIR, { recursive: true });
  const f = path.join(DIR, `${keyOf(text)}.json`);
  await writeFile(`${f}.tmp`, JSON.stringify(s));
  await rename(`${f}.tmp`, f);
}

type Carry = { carry?: { letter?: string; over?: string[]; why?: string }[]; main?: unknown[] };

/** The values of one key in JSON still being written: what's been finished of it so far. */
export const valuesOf = (soFar: string, key: string) => [...soFar.matchAll(new RegExp(`"${key}"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"`, "g"))].map((m) => m[1].replace(/\\(.)/g, "$1").trim()).filter(Boolean);

/** The kinds of relation a part's notes can state: the prompt and the answer's schema are both made from this. */
const KINDS: Record<string, string> = {
  "leads to": "causes, then, therefore",
  "part of": "a part or kind of the other",
  "together make": "",
  alternatives: "separate ways to one end",
  "set against": "opposed or contrasted, one versus the other: not just different, and never two things that work together",
  is: "a definition",
  "example of": "",
  "in order": "steps of a procedure",
};
const STR = { type: "string" };
/** The notes' types, held while the model writes them (server/llm.ts, answer()). */
export const NOTES_SCHEMA = {
  type: "object",
  properties: {
    notes: { type: "array", items: { type: "object", properties: { name: STR, says: STR, quote: STR, para: { type: "integer" } }, required: ["name", "says", "quote", "para"] } },
    relations: { type: "array", items: { type: "object", properties: { from: STR, kind: { enum: Object.keys(KINDS) }, to: STR, quote: STR }, required: ["from", "kind", "to", "quote"] } },
  },
  required: ["notes", "relations"],
};
/** What carries a piece: a letter of the language (from the specification), over which of its main things. */
const CARRY_SCHEMA = {
  type: "object",
  properties: {
    carry: { type: "array", items: { type: "object", properties: { letter: { enum: language().letters.map((l) => l.letter) }, over: { type: "array", items: STR }, why: STR }, required: ["letter", "over", "why"] } },
    main: { type: "array", items: { type: "object", properties: { name: STR, says: STR }, required: ["name", "says"] } },
  },
  required: ["carry", "main"],
};

export const NOTES = (whole: string, part: string) => `You're taking notes on one part of a longer piece of writing, so that its overall shape can be drawn
later from the notes alone, without reading it again. The whole is "${whole}"; this part is "${part}".

Note the things this part is about, at the size a reader would name them: a claim, a method, a component, a step, a
finding, an event, a person's role, a definition. Only the 3 to 6 that matter most; be brief.
For each: "name" (2 to 6 words), "says" (what it says here, at most 15 plain words), "quote" (at most 10 words copied
exactly from the text) and "para" (its paragraph number, from the [P] marks).
Then at most 4 relations this part itself states between things, including things from elsewhere in the piece that
it names. Each with "kind": ${Object.entries(KINDS).map(([k, why]) => `"${k}"${why ? ` (${why})` : ""}`).join(" | ")};
and "quote": the words that state it, at most 10, copied exactly.
Math is written in LaTeX between \\( and \\).
Return JSON only:
{"notes":[{"name":"...","says":"...","quote":"...","para":3}],"relations":[{"from":"name","kind":"leads to","to":"name","quote":"..."}]}`;

/** One part of the piece, as read: its title, and its notes. */
export interface PartNotes {
  title: string;
  from: number;
  to: number;
  notes: { name: string; says: string; quote: string; para: number }[];
  relations: { from: string; kind: string; to: string; quote: string }[];
}

/** How far it's got, as it goes: each part's notes as they're written, then the shape, the boxes, the check. */
export interface SpellProgress {
  done: number;
  of: number;
  phase: "notes" | "shape" | "drawing" | "checking";
  parts: { title: string; done: boolean; notes: string[] }[];
  agreed?: string[];
  drawing?: string[];
  /** The first narrative as drawn so far: shown while it's made, redrawn as it grows. */
  sketch?: Spelling;
}

/** The piece cut into parts to read one at a time: its sections (not its back matter), small ones joined. */
export function partsOf(paras: string[], title: string): { title: string; from: number; to: number }[] {
  let secs = sectionsOf(paras, title).filter((s) => s.end >= s.start);
  // The piece itself, not its back matter: from the appendices or references on, what's left is supporting
  // detail, read for a box's explanation, not for the map. (Unless that's most of it, as in a short body.)
  const sizeOf = (x: { start: number; end: number }) => paras.slice(x.start, x.end + 1).reduce((n, p) => n + p.length, 0);
  const back = secs.findIndex((x) => /^(appendix|appendices|references|bibliography|acknowledg|supplementary)/i.test(x.title.trim()));
  if (back > 0) {
    const body = secs.slice(0, back).reduce((n, x) => n + sizeOf(x), 0);
    if (body >= 0.4 * secs.reduce((n, x) => n + sizeOf(x), 0)) secs = secs.slice(0, back);
  }
  const out: { title: string; from: number; to: number; size: number }[] = [];
  for (const s of secs) {
    const size = paras.slice(s.start, s.end + 1).reduce((n, p) => n + p.length, 0);
    const last = out.at(-1);
    if (last && (last.size < 8000 || size < 1500) && last.size + size <= 12000) {
      last.to = s.end;
      last.size += size;
      if (s.title && !last.title.includes(s.title)) last.title = last.title ? `${last.title}; ${s.title}` : s.title;
    } else out.push({ title: s.title, from: s.start, to: s.end, size });
  }
  return out.length ? out.map(({ title: t, from, to }) => ({ title: t || title, from, to })) : [{ title, from: 0, to: paras.length - 1 }];
}

/** The notes sheet, as the later steps read it. */
export function sheetText(parts: PartNotes[]): string {
  return parts
    .map((p, k) =>
      [
        `Part ${k + 1}: ${p.title}`,
        ...p.notes.map((n) => `- ${n.name}: ${n.says}${n.quote ? ` "${n.quote}"` : ""} [P${n.para}]`),
        ...(p.relations.length ? ["Relations it states:", ...p.relations.map((r) => `  ${r.from} --${r.kind}--> ${r.to}${r.quote ? ` "${r.quote}"` : ""}`)] : []),
      ].join("\n"),
    )
    .join("\n\n");
}

const flat = (t: string) => t.toLowerCase().replace(/\\[()[\]]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

type RawLetter = Record<string, unknown> & { letter?: string; because?: string };

/**
 * What's wrong with a drawing, by rule: a box nothing joins, a pair joined by two letters, a letter whose quote
 * isn't in the text. Mechanics only: what the drawing means is the model's.
 */
export function drawingFaults(raw: unknown, text: string): string[] {
  const r = (raw && typeof raw === "object" ? raw : {}) as { nodes?: { id?: string; name?: string }[]; letters?: RawLetter[] };
  const nodes = (r.nodes ?? []).filter((n) => typeof n?.id === "string");
  const letters = (r.letters ?? []).filter((l) => l && typeof l.letter === "string");
  const ids = (v: unknown) => (Array.isArray(v) ? v : [v]).filter((x): x is string => typeof x === "string");
  const pairsOf = (l: RawLetter): [string, string][] => {
    const one = (a: unknown, b: unknown) => ids(a).flatMap((x) => ids(b).map((y) => [x, y] as [string, string]));
    if (l.letter === "story" || l.letter === "return") return one(l.from, l.to);
    if (l.letter === "bus" || l.letter === "fork" || l.letter === "y") return one(l.from, l.to);
    if (l.letter === "describe" || l.letter === "aside") return one(l.of, l.by);
    if (l.letter === "steps") return one(l.of, l.steps);
    if (l.letter === "versus") return one(l.a, l.b);
    if (l.letter === "correspond") return ((Array.isArray(l.pairs) ? l.pairs : []) as unknown[]).flatMap((p) => (ids(p).length === 2 ? [ids(p) as [string, string]] : []));
    return [];
  };
  const one2 = (a: string[], b: string[]) => a.flatMap((x) => b.map((y) => [x, y] as [string, string]));
  const nameOf = new Map(nodes.map((n) => [n.id!, n.name ?? n.id!]));
  const said = (id: string) => `"${nameOf.get(id) ?? id}"`;
  const faults: string[] = [];
  const joined = new Set<string>();
  for (const l of letters) {
    for (const [a, b] of pairsOf(l)) (joined.add(a), joined.add(b));
    if (l.letter === "axis") for (const a of (Array.isArray(l.at) ? l.at : []) as { node?: string }[]) if (a?.node) joined.add(a.node);
    if (l.letter === "correspond") for (const p of (Array.isArray(l.pairs) ? l.pairs : []) as unknown[]) for (const x of ids(p)) joined.add(x);
    if (l.letter === "hole") for (const x of ids(l.between)) joined.add(x);
  }
  for (const n of nodes) if (!joined.has(n.id!)) faults.push(`"${n.name ?? n.id}" (${n.id}) is joined to nothing`);
  const seen = new Map<string, string>();
  letters.forEach((l) => {
    for (const pair of new Set(pairsOf(l).map(([a, b]) => [a, b].sort().join("~")))) {
      const was = seen.get(pair);
      if (was && was !== l.letter) faults.push(`${pair.split("~").map(said).join(" and ")} are joined twice, by ${was} and ${l.letter}`);
      else seen.set(pair, l.letter!);
    }
  });
  // Arrows only go forward. A loop of them (two that lead to each other, or a chain back to its start) can't be
  // drawn; a loop the writing really has closes with a return.
  const next = new Map<string, string[]>();
  for (const l of letters)
    if (["story", "bus", "fork", "y", "steps"].includes(l.letter!))
      for (const [a, b] of pairsOf(l)) if (a !== b) next.set(a, [...(next.get(a) ?? []), b]);
  const loops = new Set<string>();
  const state = new Map<string, 1 | 2>();
  const trail: string[] = [];
  const walk = (id: string) => {
    state.set(id, 1);
    trail.push(id);
    for (const t of next.get(id) ?? []) {
      if (state.get(t) === 1) {
        const loop = [...trail.slice(trail.indexOf(t)), t];
        const key = [...new Set(loop)].sort().join(" ");
        if (!loops.has(key) && loops.size < 4) {
          loops.add(key);
          faults.push(`a loop of arrows: ${loop.map(said).join(" → ")}. Arrows only go forward. If the writing really comes back round, the step that closes it is a return; otherwise drop or turn round the arrow that's wrong`);
        }
      } else if (!state.has(t)) walk(t);
    }
    trail.pop();
    state.set(id, 2);
  };
  for (const n of nodes) if (!state.has(n.id!)) walk(n.id!);
  // A versus stands its two side by side; arrows leading from one down to the other put one above the other.
  // Both can't be drawn, so the model says which the writing means.
  const chain = (a: string, b: string) => {
    const path = new Map<string, string>([[a, a]]);
    const todo = [a];
    while (todo.length) {
      const x = todo.shift()!;
      for (const t of next.get(x) ?? []) {
        if (path.has(t)) continue;
        path.set(t, x);
        if (t === b) {
          const way = [b];
          while (way[0] !== a) way.unshift(path.get(way[0])!);
          return way;
        }
        todo.push(t);
      }
    }
    return null;
  };
  for (const l of letters) {
    if (l.letter !== "versus") continue;
    const [a] = ids(l.a);
    const [b] = ids(l.b);
    if (!a || !b) continue;
    const way = chain(a, b) ?? chain(b, a);
    if (way)
      faults.push(
        `${said(a)} and ${said(b)} are set against each other, and arrows also lead from one to the other: ${way.map(said).join(" → ")}. Within one narrative the same two are related one way: keep the one this narrative is about, and if the other matters too, give it its own narrative`,
      );
  }
  // Decided rules (docs/spec.html): the steps of one steps letter already say their order, so no story arrow
  // runs between two of them; and a box is reached one way, so a story arrow and a y don't both lead into it.
  const stories = letters.filter((l) => l.letter === "story").flatMap((l) => one2(ids(l.from), ids(l.to)));
  const stepPairs = new Set<string>();
  for (const l of letters) {
    if (l.letter !== "steps") continue;
    const steps = new Set(ids(l.steps));
    for (const [a, b] of stories)
      if (steps.has(a) && steps.has(b)) {
        stepPairs.add(`${a}>${b}`);
        faults.push(`a story arrow from ${said(a)} to ${said(b)}, two steps of one steps letter: the steps already say the order, so drop the arrow`);
      }
  }
  // A box is reached one way: two letters leading into it say two things about it in one drawing.
  const into = new Map<string, { letter: string; from: string[] }[]>();
  const reach = (to: string, letter: string, from: string[]) => into.set(to, [...(into.get(to) ?? []), { letter, from }]);
  for (const l of letters) {
    if (l.letter === "story") for (const [a, b] of pairsOf(l)) if (!stepPairs.has(`${a}>${b}`)) reach(b, "a story arrow", [a]);
    if (l.letter === "bus" || l.letter === "fork") for (const t of ids(l.to)) reach(t, `a ${l.letter}`, ids(l.from));
    if (l.letter === "y") for (const t of ids(l.to)) reach(t, "a y", ids(l.from));
    if (l.letter === "steps") for (const t of ids(l.steps)) reach(t, "a steps letter", ids(l.of));
  }
  for (const [to, ways] of into) {
    // Ways of one kind (two story arrows into one box) aren't decided as one or two; two kinds are two ways.
    if (new Set(ways.map((w) => w.letter)).size < 2 || new Set(ways.flatMap((w) => w.from)).size < 2) continue;
    const y = ways.find((w) => w.letter === "a y");
    const story = ways.find((w) => w.letter === "a story arrow");
    if (ways.length === 2 && y && story && !y.from.includes(story.from[0]))
      faults.push(`${said(to)} is reached two ways, by a y and by a story arrow from ${said(story.from[0])}: if ${said(story.from[0])} is also one of what makes it, put it in the y and drop the arrow; otherwise the arrow belongs in another narrative`);
    else
      faults.push(`${said(to)} is reached ${ways.length} ways, by ${ways.map((w) => `${w.letter} from ${w.from.map(said).join(" and ")}`).join(", and ")}: a box is reached one way, so keep the one this narrative is about; the others belong in other narratives, or nowhere`);
  }
  // Two boxes named alike: said here, so the model decides whether they're one thing.
  const alike = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, "").split(/\s+/).filter(Boolean).map((w) => w.replace(/s$/, "")).join(" ");
  const byName = new Map<string, string>();
  for (const n of nodes) {
    const k = alike(n.name ?? "");
    const other = byName.get(k);
    if (k && other) faults.push(`${said(other)} and ${said(n.id!)} have nearly the same name: if they're one thing, make them one box`);
    else if (k) byName.set(k, n.id!);
  }
  for (const l of letters) {
    if (l.letter === "hole" || l.letter === "axis") continue;
    const q = quoted(String(l.because ?? ""), text);
    if (q === "none") faults.push(`the ${l.letter} letter has no quote from the text`);
    else if (q === "not in it") faults.push(`the ${l.letter} letter's quote isn't in the text: "${String(l.because).slice(0, 80)}"`);
  }
  return faults;
}

/** Whether a letter's "because" is words from the text (several bits, " / " between them, each found). */
function quoted(because: string, text: string): "ok" | "none" | "not in it" {
  const bits = because.split(/\s+\/\s+|…|\.\.\./).map(flat).filter((b) => b.split(" ").length >= 2);
  if (!bits.length) return "none";
  const body = flat(text);
  return bits.every((b) => body.includes(b)) ? "ok" : "not in it";
}

/** Spells one text: read in parts into a notes sheet, its shape and drawing from the sheet, then checked and mended. */
export async function spell(llm: Endpoint, title: string, text: string, onProgress: (p: SpellProgress) => Promise<void> = async () => {}): Promise<Spelling[] | null> {
  const paras = paragraphs(text.slice(0, MAX_TEXT));
  const cut = partsOf(paras, title);
  const p: SpellProgress = { done: 0, of: cut.length + 3, phase: "notes", parts: cut.map((c) => ({ title: c.title, done: false, notes: [] })) };
  // Reported as it's written, a couple of seconds apart, and at every step.
  let last = 0;
  const report = (now = false) => {
    if (!now && Date.now() - last < 2000) return;
    last = Date.now();
    void onProgress(structuredClone(p)).catch(() => {});
  };
  report(true);

  // 1. Notes, a part at a time, side by side.
  const parts: PartNotes[] = await Promise.all(
    cut.map(async (c, k) => {
      const lines = paras.slice(c.from, c.to + 1).map((x, i) => `[P${c.from + i}] ${x}`).join("\n\n");
      // A part's notes are kept as they're taken: started again (after a restart), a map reads only the
      // parts it hadn't finished.
      const asked = [
        { role: "system" as const, content: NOTES(title, c.title) },
        { role: "user" as const, content: lines },
      ];
      const keptAt = path.join(DATA_DIR, "spell-parts", `${createHash("sha256").update(JSON.stringify(asked)).digest("hex").slice(0, 32)}.json`);
      // Kept before answers' lists were read out of strings ({"notes": "[...]"}), or kept with nothing in them: read
      // as they'd be read now, and one with no notes is asked again rather than failing the map at once.
      const kept = await readFile(keptAt, "utf8").then((t) => destringified(JSON.parse(t) as { notes?: unknown; relations?: unknown }), () => null);
      const before = kept && Array.isArray(kept.notes) && kept.notes.length ? kept : null;
      const r =
        before ??
        (await chatJson<{ notes?: unknown; relations?: unknown }>(llm, asked, (_n, soFar) => {
          p.parts[k].notes = valuesOf(soFar, "name").slice(0, 12);
          report();
        }, NOTES_SCHEMA).then(
          async (got) => {
            if (Array.isArray(got.notes) && got.notes.length) {
              await mkdir(path.dirname(keptAt), { recursive: true });
              await writeFile(keptAt, JSON.stringify(got)).catch(() => {});
            }
            return got;
          },
          () => ({}) as { notes?: unknown; relations?: unknown },
        ));
      const str = (v: unknown, n: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, n) : "");
      const notes = (Array.isArray(r.notes) ? r.notes : [])
        .map((x: Record<string, unknown>) => ({ name: str(x?.name, 80), says: str(x?.says, 240), quote: str(x?.quote, 160), para: Number(x?.para) || c.from }))
        .filter((x) => x.name);
      const relations = (Array.isArray(r.relations) ? r.relations : [])
        .map((x: Record<string, unknown>) => ({ from: str(x?.from, 80), kind: str(x?.kind, 20), to: str(x?.to, 80), quote: str(x?.quote, 160) }))
        .filter((x) => x.from && x.to && x.kind);
      p.parts[k] = { title: c.title, done: true, notes: notes.map((x) => x.name) };
      p.done++;
      report(true);
      return { title: c.title, from: c.from, to: c.to, notes, relations };
    }),
  );
  if (!parts.some((x) => x.notes.length)) return null;
  const sheet = `${title}\n\n${sheetText(parts)}`;

  // 2. Its shape, from the sheet: the one or two letters that carry it.
  p.phase = "shape";
  report(true);
  const askCarry = () =>
    chatJson<Carry>(llm, [
      { role: "system", content: CARRY },
      { role: "user", content: sheet },
    ], undefined, CARRY_SCHEMA).catch(() => ({}) as Carry);
  // One reading of the sheet: the model answers one request at a time, so a second costs minutes.
  const tries = [await askCarry()].filter((t) => t.carry?.length);
  const carried = (tries[0]?.carry ?? []).filter((c) => typeof c?.letter === "string").slice(0, 2);
  const won = [...new Set(carried.map((c) => String(c.letter)))];
  p.agreed = carried.map((c) => String(c.why ?? "").trim()).filter(Boolean);
  p.done++;

  // 3. The drawing, from the sheet, on that skeleton.
  p.phase = "drawing";
  p.drawing = [];
  report(true);
  const carry = `${JSON.stringify({ carry: carried, main: tries.find((t) => t.main)?.main ?? [] }, null, 1)}${won.length ? `\nEvery one of these carrying letters must appear in the spelling: ${won.join(", ")}.` : ""}`;
  const messages = [
    { role: "system" as const, content: SPELL(carry) },
    { role: "user" as const, content: sheet },
  ];
  // The model writes the map as markup; code checks it (form, then the language's rules) and sends what fails back
  // to be fixed, twice at most, keeping the best. Once valid, the markup becomes the boxes and is thrown away.
  const problemsOf = (reply: string) => {
    const r = readMarkup(reply);
    const rules = (r.raw?.narratives ?? []).flatMap((n, k) => drawingFaults(n, text).map((f) => `in the narrative "${n.purpose || k + 1}": ${f}`));
    return { raw: r.raw, problems: [...r.problems, ...rules] };
  };
  let reply = await chatStream(llm, messages, (soFar) => {
    p.drawing = [...soFar.matchAll(/<box[^>]*\bname="([^"]+)"/g)].map((m) => m[1]).slice(0, 20);
    const first = sketchOf(soFar)[0];
    p.sketch = (first && cleanSpelling({ ...first, glance: "" }, won)) || undefined;
    report();
  });
  p.done++;

  p.phase = "checking";
  report(true);
  let best = problemsOf(reply);
  const first = best.problems.length;
  const asked: Message[] = [...messages];
  for (let round = 0; round < 2 && best.problems.length; round++) {
    asked.push({ role: "assistant" as const, content: reply }, { role: "user" as const, content: `Checking this map found:\n${best.problems.map((f) => `- ${f}`).join("\n")}\nFix exactly these, changing nothing else, and write the whole map again as XML.` });
    reply = await chatStream(llm, asked, () => {}).catch(() => "");
    const next = problemsOf(reply);
    if (next.raw && (!best.raw || next.problems.length < best.problems.length)) best = next;
    // What the fixing changed is drawn as it comes.
    const first = best.raw?.narratives[0];
    p.sketch = (first && cleanSpelling({ ...first, glance: "" }, won)) || p.sketch;
    report(true);
  }
  console.log(`Map "${title.slice(0, 60)}": ${first} problems in the first markup; ${best.problems.length ? `${best.problems.length} left after fixing: ${best.problems.slice(0, 3).join(" | ")}` : "valid"}`);
  const raw = best.raw;
  p.done++;
  report(true);
  if (!raw) return null;
  void keepProposals(title, raw);
  // A card per narrative, each with its purpose; the glance, the whole piece's, goes on the first.
  const out = raw.narratives.flatMap((n, k) => {
    const s = cleanSpelling({ ...n, glance: k ? "" : raw.glance }, won);
    if (s) placeNodes(s, n, parts, paras);
    return s ? [s] : [];
  });
  return out.length ? out : null;
}

/** What the model proposed back about the language, kept for the user to read (data/proposals.jsonl). */
async function keepProposals(title: string, raw: unknown): Promise<void> {
  const list = (raw as { proposals?: unknown })?.proposals;
  const kept = (Array.isArray(list) ? list : [])
    .map((x) => (x && typeof x === "object" ? (x as Record<string, unknown>) : {}))
    .map((x) => ({ about: String(x.about ?? "").slice(0, 200).trim(), says: String(x.says ?? "").slice(0, 1000).trim() }))
    .filter((x) => x.says);
  if (!kept.length) return;
  const line = JSON.stringify({ at: new Date().toISOString(), title, proposals: kept });
  await appendFile(path.join(DATA_DIR, "proposals.jsonl"), `${line}\n`).catch(() => {});
}

/**
 * Where each box is said in the source: the paragraph holding its quote, or else the paragraph of the note it
 * came from (by name). Mechanics: finding words in the text.
 */
export function placeNodes(s: Spelling, raw: unknown, parts: PartNotes[], paras: string[]): void {
  const quotes = new Map<string, string>();
  for (const n of ((raw as { nodes?: { id?: unknown; quote?: unknown }[] })?.nodes ?? [])) if (typeof n?.id === "string" && typeof n.quote === "string") quotes.set(n.id, n.quote);
  const flatParas = paras.map(flat);
  const notes = parts.flatMap((x) => x.notes);
  for (const n of s.nodes) {
    const q = flat(quotes.get(n.id) ?? "");
    let para = q.split(" ").length >= 3 ? flatParas.findIndex((x) => x.includes(q)) : -1;
    if (para < 0) {
      const name = flat(n.name);
      const note = notes.find((x) => flat(x.name) === name) ?? notes.find((x) => name.length > 3 && (flat(x.name).includes(name) || name.includes(flat(x.name))));
      if (note && note.para >= 0 && note.para < paras.length) para = note.para;
    }
    if (para >= 0) n.at = { para };
  }
}

/** Map it, for a linked page or a PDF: spelled, and kept on the map item as it goes. */
export async function spellSource(store: CanvasStore, id: string): Promise<void> {
  // A map that fails keeps no half-drawn sketch.
  const fail = (why: string) => store.update(id, { outlineState: "failed", outlineError: why, spelled: undefined });
  try {
    const item = await store.findItem(id);
    if (item?.kind !== "outline" || item.facetOf) return;
    // Asked for in a conversation: what the model wrote for it is what's mapped.
    if (item.written) return void (await spellText(store, item, item.title, item.written.text));
    const read = await mapSourceText(store, item);
    if (!read) return void (await fail("What this maps isn't on the canvas any more."));
    const { source, pdf, said, text } = read;
    if (!text.trim()) return void (await fail("There's no text here to map."));
    const title = source?.kind === "image" ? (source.doc?.title ?? source.video?.title ?? source.name) : source?.kind === "card" ? (source.origin?.kind === "page" ? source.origin.title : (source.subject ?? "")) : "";
    const already = await kept(text);
    if (already) return void (await settle(store, item, already));
    const llm = (await loadConfig()).llm;
    // As it goes: each part's notes as they're written, the shape it was found to have, the boxes as they're
    // drawn, and the check, so a wait of minutes shows what's being learned about the piece.
    const started = new Date().toISOString();
    const resumed = item.mapProgress?.resumed;
    await store.update(id, { mapProgress: { done: 0, of: 1, at: started, started, words: text.split(/\s+/).length, ...(resumed ? { resumed } : {}) } });
    const s = await spell(llm, title, text, async (p) => {
      const now = await store.findItem(id);
      if (now?.kind !== "outline" || now.outlineState !== "mapping") return;
      await store.update(id, { mapProgress: { ...now.mapProgress, done: p.done, of: p.of, at: new Date().toISOString(), started, phase: p.phase, parts: p.parts, agreed: p.agreed, drawing: p.drawing, ...(resumed ? { resumed } : {}) }, ...(p.sketch ? { spelled: p.sketch } : {}) });
    });
    if (!s) return void (await fail("Couldn't find its shape. Try again?"));
    // Bookmarks: a box's paragraph to its page in a PDF, or its moment in what was said.
    for (const n of s.flatMap((f) => f.nodes)) {
      if (!n.at) continue;
      if (pdf) n.at.page = pdf.pageOf[n.at.para] || pdf.pageOf.slice(0, n.at.para).filter(Boolean).at(-1) || 1;
      if (said) n.at.t = said[n.at.para]?.at;
    }
    await keep(text, s);
    const ids = await settle(store, item, s);
    void placeFacets(llm, store, ids).catch((e) => console.warn("placing a map's facets failed:", (e as Error).message));
    // A box nothing joins hangs there; then, in the background, it's compared with the others and joined if a letter fits.
    void connectLoose(llm, store, ids, s, text, title).catch((e) => console.warn("connecting loose boxes failed:", (e as Error).message));
  } catch (err) {
    await fail(err instanceof Error ? err.message : String(err));
  }
}

/** What a map was drawn from, as text: a PDF's, what was said in a video (each stretch with its time), or a page's. */
export async function mapSourceText(store: CanvasStore, item: OutlineItem) {
  if (item.written) return { source: undefined, pdf: null, said: null, text: item.written.text };
  const source = await store.findItem(item.sourceId);
  const pdf = source?.kind === "image" && source.doc ? await readPdf(source.doc) : null;
  // A video is read from what was said, each stretch with its time, so the map can place things in time.
  const said = source?.kind === "image" && source.video ? (await sourcePassages(source)).passages : null;
  if (!pdf && !said && (source?.kind !== "card" || !source.pageText)) return null;
  const text = pdf ? pdf.text : said ? said.map((p) => `(${clock(p.at)}) ${p.text}`).join("\n\n") : (source as { pageText: string }).pageText;
  return { source, pdf, said, text };
}

/** A map of text with no page behind it (what the model wrote when a map was asked for): spelled the same way. */
async function spellText(store: CanvasStore, item: OutlineItem, title: string, text: string): Promise<void> {
  const fail = (why: string) => store.update(item.id, { outlineState: "failed", outlineError: why, spelled: undefined });
  const already = await kept(text);
  if (already) return void (await settle(store, item, already));
  const llm = (await loadConfig()).llm;
  const started = new Date().toISOString();
  await store.update(item.id, { mapProgress: { done: 0, of: 1, at: started, started, words: text.split(/\s+/).length } });
  const s = await spell(llm, title, text, async (p) => {
    const now = await store.findItem(item.id);
    if (now?.kind !== "outline" || now.outlineState !== "mapping") return;
    await store.update(item.id, { mapProgress: { ...now.mapProgress, done: p.done, of: p.of, at: new Date().toISOString(), started, phase: p.phase, parts: p.parts, agreed: p.agreed, drawing: p.drawing }, ...(p.sketch ? { spelled: p.sketch } : {}) });
  });
  if (!s) return void (await fail("Couldn't find its shape. Try again?"));
  await keep(text, s);
  const ids = await settle(store, item, s);
  void placeFacets(llm, store, ids).catch((e) => console.warn("placing a map's facets failed:", (e as Error).message));
  void connectLoose(llm, store, ids, s, text, title).catch((e) => console.warn("connecting loose boxes failed:", (e as Error).message));
}

/**
 * A map's narratives on the canvas: the first on the map's own card, each other its own card beside it, a facet
 * of the same source (docs/spec.html, "Narratives are facets").
 */
async function settle(store: CanvasStore, item: OutlineItem, facets: Spelling[]): Promise<string[]> {
  const ids = [item.id];
  await store.update(item.id, { spelled: facets[0], outlineState: "done", outlineError: undefined, mapProgress: undefined });
  let x = item.x + Math.max(item.w, 420) + 80;
  for (const f of facets.slice(1)) {
    const card: OutlineItem = {
      kind: "outline",
      id: newId(),
      sourceId: item.sourceId,
      unit: item.unit,
      span: item.span,
      // Named by its purpose: what it's for, not the source's name again.
      title: purposeTitle(f) || item.title,
      facetOf: item.id,
      x,
      y: item.y,
      w: item.w,
      outlineState: "done",
      spelled: f,
      ...(item.author ? { author: item.author } : {}),
      at: new Date().toISOString(),
    };
    await store.add(card);
    ids.push(card.id);
    x += Math.max(item.w, 420) + 80;
  }
  return ids;
}

// ---- Loose boxes, joined later ----

/** The letters a loose box can be joined by: each between two boxes. */
const JOINS = ["story", "bus", "y", "fork", "describe", "aside", "versus", "return"] as const;
const purposeTitle = (f: Spelling) => {
  const p = (f.purpose ?? "").trim();
  return p ? p[0].toUpperCase() + p.slice(1) : "";
};

const OPENS = `A source was mapped as several narratives, each its own card. The first is the map of the whole; each other
one is a facet that says one thing about the source, often by opening up one box of the first. You are shown the
first narrative's boxes and one other narrative. Say which box of the first this narrative opens up: the box whose
idea it is about, taken further. If it opens up none of them in particular, say "none".`;

/**
 * Hangs each facet of a map from the box of the first narrative it opens (the model says which), so a map and its
 * facets are a tree, not a fan of lines from the source.
 */
export async function placeFacets(llm: Endpoint, store: CanvasStore, ids: string[]): Promise<void> {
  const first = await store.findItem(ids[0]);
  if (first?.kind !== "outline" || !first.spelled) return;
  const boxes = first.spelled.nodes;
  for (const id of ids.slice(1)) {
    const f = await store.findItem(id);
    if (f?.kind !== "outline" || !f.spelled || f.facetAt !== undefined) continue;
    const schema = { type: "object", properties: { box: { enum: [...boxes.map((n) => n.id), "none"] } }, required: ["box"] };
    const ask = `The first narrative, "${first.spelled.purpose ?? ""}". Its boxes:\n${boxes.map((n) => `${n.id} = ${n.name}: ${n.says}`).join("\n")}\n\nThe other narrative, "${f.spelled.purpose ?? ""}":\n${spellingText(f.spelled)}`;
    const a = await chatJson<{ box: string }>(llm, [{ role: "system", content: OPENS }, { role: "user", content: ask }], undefined, schema).catch(() => null);
    if (!a) continue;
    await store.update(id, { facetAt: boxes.some((n) => n.id === a.box) ? a.box : "" });
  }
}

const CONNECT = `${LETTER_MEANINGS}

${RULES}

Below is one narrative of a map in these letters, and one box in it that nothing joins yet, with the writing they come
from. Compare that box with each of the other boxes, the way a query is compared with keys: which one does it relate
to, and by which letter? "from" says where the letter starts: the earlier of a story or return, the whole of a bus or
fork, one of what makes it for a y, the thing described for describe or aside. "because": words copied exactly from
the writing that state the relation (at most 20). If none of the letters says how it relates, the letter is "none",
and "propose" says what relation it is and what letter would say it.`;

/** The boxes of a narrative that no letter joins (a hole doesn't join). */
const looseIn = (f: Spelling) => {
  const joined = new Set<string>();
  for (const l of f.letters) {
    if (l.letter === "hole") continue;
    for (const v of Object.values(l)) for (const x of Array.isArray(v) ? v.flat() : [v]) if (typeof x === "string") joined.add(x);
    if (l.letter === "axis") for (const a of l.at) joined.add(a.node);
  }
  return f.nodes.filter((n) => !joined.has(n.id));
};

/**
 * Joins a narrative's loose boxes, one at a time: each is compared with the others by the model, and the letter it
 * names is added only if the checker finds fewer faults with it than without. What fits no letter is proposed back.
 */
export async function connectLoose(llm: Endpoint, store: CanvasStore, ids: string[], facets: Spelling[], text: string, title: string): Promise<void> {
  const paras = paragraphs(text.slice(0, MAX_TEXT));
  let changed = false;
  for (const [k, f] of facets.entries()) {
    for (const loose of looseIn(f)) {
      const others = f.nodes.filter((n) => n.id !== loose.id);
      if (!others.length) continue;
      // The writing around each of its boxes, to quote from.
      const near = [...new Set(f.nodes.flatMap((n) => (n.at ? [n.at.para - 1, n.at.para, n.at.para + 1] : [])))].filter((i) => i >= 0 && i < paras.length).sort((a, b) => a - b);
      const writing = (near.length ? near.map((i) => paras[i]) : paras).join("\n\n").slice(0, 20_000);
      const schema = {
        type: "object",
        properties: { other: { enum: others.map((n) => n.id) }, letter: { enum: [...JOINS, "none"] }, from: { enum: ["this", "other"] }, because: STR, propose: STR },
        required: ["other", "letter", "from", "because", "propose"],
      };
      const ask = `The narrative, "${f.purpose ?? ""}":\n${spellingText(f)}\nIts boxes' ids: ${f.nodes.map((n) => `${n.id} = ${n.name}`).join("; ")}\n\nThe box nothing joins: ${loose.id} = ${loose.name}: ${loose.says}\n\nThe writing:\n${writing}`;
      const a = await chatJson<{ other: string; letter: string; from: string; because: string; propose: string }>(llm, [{ role: "system", content: CONNECT }, { role: "user", content: ask }], undefined, schema).catch(() => null);
      if (!a) continue;
      if (a.letter === "none") {
        if (a.propose) void keepProposals(title, { proposals: [{ about: `joining "${loose.name}" (${f.purpose ?? ""})`, says: a.propose }] });
        continue;
      }
      // Its quote must be in the writing; and the map joined so must break no rule it kept (quotes aside: the kept
      // letters' quotes aren't kept with them).
      if (quoted(a.because, text) !== "ok") continue;
      const next = joinedBy(f.letters, loose.id, a);
      if (!next) continue;
      const rules = (letters: unknown[]) => drawingFaults({ nodes: f.nodes, letters }, text).filter((x) => !/quote/.test(x)).length;
      if (rules(next) >= rules(f.letters)) continue;
      // Joined: a hole that stood for this box's relation is no longer one.
      f.letters = next.map(({ because: _, ...l }) => l as unknown as Letter).filter((l) => !(l.letter === "hole" && l.between.includes(loose.id)));
      changed = true;
      const now = await store.findItem(ids[k]);
      if (now?.kind === "outline" && !now.hidden) await store.update(ids[k], { spelled: f });
    }
  }
  if (changed) await keep(text, facets);
}

/** A narrative's letters with the loose box joined as answered; null when that letter can't join them so. */
function joinedBy(letters: Letter[], loose: string, a: { other: string; letter: string; from: string; because: string }): (Record<string, unknown> & { because?: string })[] | null {
  const [first, second] = a.from === "this" ? [loose, a.other] : [a.other, loose];
  const out: (Record<string, unknown> & { because?: string })[] = letters.map((l) => ({ ...l }));
  const add = (l: Record<string, unknown>) => (out.push({ ...l, because: a.because }), out);
  switch (a.letter) {
    case "story":
    case "return":
      return add({ letter: a.letter, from: first, to: second });
    case "bus":
    case "fork": {
      const had = out.find((l) => l.letter === a.letter && l.from === first);
      if (had) return ((had.to = [...(had.to as string[]), second]), (had.because = a.because), out);
      return add({ letter: a.letter, from: first, to: [second] });
    }
    case "y": {
      // A y makes one thing of several: the loose box joins one that's already there.
      const had = out.find((l) => l.letter === "y" && l.to === second);
      return had ? ((had.from = [...(had.from as string[]), first]), (had.because = a.because), out) : null;
    }
    case "describe":
    case "aside":
      return add({ letter: a.letter, of: first, by: [second] });
    case "versus":
      return add({ letter: "versus", a: first, b: second });
  }
  return null;
}

// A map a restart stopped partway is started again when its canvas is next opened, saying so; the parts it
// had read come from what was kept, so only the rest are read again.
// Facets made before they hung from a box, or named by their purpose: placed and named when the canvas is opened.
onResume((store, items) => {
  for (const m of items) {
    if (m.kind !== "outline" || m.hidden || m.facetOf || m.outlineState !== "done") continue;
    const facets = items.filter((f): f is OutlineItem => f.kind === "outline" && !f.hidden && f.facetOf === m.id);
    if (!facets.length) continue;
    void (async () => {
      for (const f of facets) if (f.spelled && f.title === m.title && purposeTitle(f.spelled)) await store.update(f.id, { title: purposeTitle(f.spelled) });
      if (facets.some((f) => f.facetAt === undefined)) await placeFacets((await loadConfig()).llm, store, [m.id, ...facets.map((f) => f.id)]);
    })().catch((e) => console.warn("placing a map's facets failed:", (e as Error).message));
  }
});

onResume((store, items) => {
  // Tests that show a map mid-way (seeded so) keep it that way.
  if (process.env.LIBRARIAN_RESUME_MAPS === "off") return;
  for (const i of items) {
    if (i.kind !== "outline" || i.hidden || i.outlineState !== "mapping" || i.under) continue;
    void (async () => {
      const now = new Date().toISOString();
      await store.update(i.id, { mapProgress: { ...(i.mapProgress ?? { done: 0, of: 1 }), at: now, resumed: now } });
      await spellSource(store, i.id);
    })().catch((e) => console.warn("resuming a map failed:", (e as Error).message));
  }
});
