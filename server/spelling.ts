// Map it: a page or a PDF spelled in the letters of docs/SHAPES.md. Read the way reliable long-document systems
// read (section by section, writing grounded notes as it goes, then working from the notes): each part of the
// piece is read on its own, side by side, into a notes sheet (the things it's about, each with a short exact
// quote, and the relations it states). The shape and the drawing come from that sheet, not from the whole text
// at once: a reading of the sheet names the letters that carry it, then it's spelled on that skeleton, each box
// with a quote that places it in the source (a bookmark: its page, or its moment in a video). Code checks the drawing (every box joined, no pair joined twice, each letter's quote really in the text), and the
// model mends what fails, once. The same text is spelled once for everyone (data/spellings/).
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { cleanSpelling, type Spelling } from "../shared/spelling.ts";
import { paragraphs } from "../shared/canvas.ts";
import { sectionsOf } from "../shared/outline.ts";
import { type CanvasStore, DATA_DIR, onResume } from "./canvas.ts";
import type { Endpoint } from "./config.ts";
import { loadConfig } from "./config.ts";
import { chatJson, destringified } from "./llm.ts";
import { sourcePassages } from "./outline.ts";
import { clock } from "./video.ts";
import { readPdf } from "./pdftext.ts";

const LETTERS = `The letters (the only ways two things may be joined):
- story: one leads to the next (then, therefore, causes). {"letter":"story","from":"n1","to":"n2"}
- bus: one opens into its parts or kinds (the three types, the five causes, the chapters). {"letter":"bus","from":"n1","to":["n2","n3"]}
- y: several together make one. {"letter":"y","from":["n2","n3"],"to":"n4"}
- fork: one leads two or more separate ways to the same end: alternative routes, methods, or outcomes, never parts or kinds
  (those are a bus). {"letter":"fork","from":"n1","to":["n2","n3"]}
  When the ways arrive at that end, they join with a y into it, never as separate story arrows.
- describe: what a thing is, said in lines under it. {"letter":"describe","of":"n1","by":["n2"]}
- aside: said in passing beside a thing: a remark, an example, a case of it. {"letter":"aside","of":"n1","by":["n2"]}
- steps: do these in this order: a procedure, or the ordered steps of one proof. {"letter":"steps","of":"n1","steps":["n2","n3"]}
- versus: two set against each other; neither leads to the other. {"letter":"versus","a":"n1","b":"n2"}
- axis: placed in time. {"letter":"axis","at":[{"node":"n1","when":"1991"}]}
- return: the content itself loops: a cycle closes, an induction or recursion calls back to the same problem one size
  smaller, an ending restates the opening fact with its meaning changed. Not "relates to something earlier".
  {"letter":"return","from":"n5","to":"n1"}
- correspond: one structure mapped onto another, pair by pair. {"letter":"correspond","pairs":[["n1","n7"],["n2","n8"]]}
- hole: a relation the writing really has that none of these letters says. {"letter":"hole","between":["n1","n2"],"says":"what the relation is"}`;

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
Not a sentence, not a section. Each holds what it actually says. Never a description of the text. 6 to 15 nodes.
Math is written in LaTeX between \\( and \\).

${LETTERS}

Rules:
- Start from the carrying letters above, over the main things; then add only the detail a lost reader needs.
- The same thing named in several parts is one node.
- Each letter gets "because": words copied exactly from the notes' quotes that state it (at most 20), or for a shape
  seen across the whole (correspond, versus, y, bus), a few quoted words from each side it joins, separated by " / ".
- Type each relation by what it is. versus only for things truly opposed or contrasted, one against the other; two
  things that each supply what the other lacks, and together make something, are a y into what they make, never a
  versus. bus is parts or kinds of one thing; fork is alternative ways to one end.
- Every node is joined to the drawing by some letter; a node nothing joins doesn't belong in it.
- A pair of nodes is joined by one letter only. If two things are parts of one thing and one also leads to the other,
  choose the one that matters to a lost reader.
- story means something happens, follows or causes something in what the writing is about. The order of the text is
  never a story arrow. A chain of more than 5 story arrows means you're retelling, not showing the shape: group it.
- Use only the kinds of letter this piece needs, and never two letters that say the same thing about the same nodes.
- A relation no letter says is a hole: say what it is.

Return JSON only:
{"nodes":[{"id":"n1","name":"2 to 8 words","says":"at most 20 words","quote":"at most 10 words copied exactly from the notes' quotes for it"}], "letters":[{"letter":"...","because":"..."}], "glance":"one sentence: its shape from far back"}`;

/** About 150,000 characters (a long paper) is read whole; past that, the opening part. */
const MAX_TEXT = 150_000;
/** Bumped when the way a map is made changes enough that kept maps should be made again. */
const FORMAT = 3;
const DIR = path.join(DATA_DIR, "spellings");
const keyOf = (text: string) => createHash("sha1").update(`${FORMAT}\n${text}`).digest("hex");

async function kept(text: string): Promise<Spelling | null> {
  return readFile(path.join(DIR, `${keyOf(text)}.json`), "utf8").then((t) => JSON.parse(t) as Spelling, () => null);
}
async function keep(text: string, s: Spelling): Promise<void> {
  await mkdir(DIR, { recursive: true });
  const f = path.join(DIR, `${keyOf(text)}.json`);
  await writeFile(`${f}.tmp`, JSON.stringify(s));
  await rename(`${f}.tmp`, f);
}

type Carry = { carry?: { letter?: string; over?: string[]; why?: string }[]; main?: unknown[] };

/** The values of one key in JSON still being written: what's been finished of it so far. */
export const valuesOf = (soFar: string, key: string) => [...soFar.matchAll(new RegExp(`"${key}"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"`, "g"))].map((m) => m[1].replace(/\\(.)/g, "$1").trim()).filter(Boolean);

const NOTES = (whole: string, part: string) => `You're taking notes on one part of a longer piece of writing, so that its overall shape can be drawn
later from the notes alone, without reading it again. The whole is "${whole}"; this part is "${part}".

Note the things this part is about, at the size a reader would name them: a claim, a method, a component, a step, a
finding, an event, a person's role, a definition. Only the 3 to 6 that matter most; be brief.
For each: "name" (2 to 6 words), "says" (what it says here, at most 15 plain words), "quote" (at most 10 words copied
exactly from the text) and "para" (its paragraph number, from the [P] marks).
Then at most 4 relations this part itself states between things, including things from elsewhere in the piece that
it names. Each with "kind": "leads to" (causes, then, therefore) | "part of" (a part or kind of the other) |
"together make" | "alternatives" (separate ways to one end) | "set against" (opposed or contrasted, one versus the
other: not just different, and never two things that work together) | "is" (a definition) | "example of" |
"in order" (steps of a procedure); and "quote": the words that state it, at most 10, copied exactly.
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
        `${said(a)} and ${said(b)} are set against each other, but arrows also lead from one to the other: ${way.map(said).join(" → ")}. A versus stands them side by side and the arrows put one above the other, so only one can be drawn: keep the one the writing is about`,
      );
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
  const body = flat(text);
  for (const l of letters) {
    if (l.letter === "hole" || l.letter === "axis") continue;
    const bits = String(l.because ?? "").split(/\s+\/\s+|…|\.\.\./).map(flat).filter((b) => b.split(" ").length >= 2);
    if (!bits.length) faults.push(`the ${l.letter} letter has no quote from the text`);
    else if (!bits.every((b) => body.includes(b))) faults.push(`the ${l.letter} letter's quote isn't in the text: "${String(l.because).slice(0, 80)}"`);
  }
  return faults;
}

/** Spells one text: read in parts into a notes sheet, its shape and drawing from the sheet, then checked and mended. */
export async function spell(llm: Endpoint, title: string, text: string, onProgress: (p: SpellProgress) => Promise<void> = async () => {}): Promise<Spelling | null> {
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
        }).then(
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
    ]).catch(() => ({}) as Carry);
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
  let raw = await chatJson<unknown>(llm, messages, (_n, soFar) => {
    p.drawing = valuesOf(soFar, "name").slice(0, 20);
    report();
  });
  p.done++;

  // 4. Checked by rule; what fails is mended once, and the mend kept only if it's better.
  p.phase = "checking";
  report(true);
  const faults = drawingFaults(raw, text);
  if (faults.length) {
    const mended = await chatJson<unknown>(llm, [
      ...messages,
      { role: "assistant", content: JSON.stringify(raw) },
      { role: "user", content: `A check of this drawing found:\n${faults.map((f) => `- ${f}`).join("\n")}\nFix exactly these, changing nothing else, and return the whole drawing as JSON in the same shape.` },
    ]).catch(() => null);
    if (mended && drawingFaults(mended, text).length < faults.length) raw = mended;
  }
  p.done++;
  report(true);
  const out = cleanSpelling(raw, won);
  if (out) placeNodes(out, raw, parts, paras);
  return out;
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
  const fail = (why: string) => store.update(id, { outlineState: "failed", outlineError: why });
  try {
    const item = await store.findItem(id);
    if (item?.kind !== "outline") return;
    const source = await store.findItem(item.sourceId);
    const pdf = source?.kind === "image" && source.doc ? await readPdf(source.doc) : null;
    // A video is read from what was said, each stretch with its time, so the map can place things in time.
    const said = source?.kind === "image" && source.video ? (await sourcePassages(source)).passages : null;
    if (!pdf && !said && (source?.kind !== "card" || !source.pageText)) return void (await fail("What this maps isn't on the canvas any more."));
    const text = pdf ? pdf.text : said ? said.map((p) => `(${clock(p.at)}) ${p.text}`).join("\n\n") : (source as { pageText: string }).pageText;
    if (!text.trim()) return void (await fail("There's no text here to map."));
    const title = source?.kind === "image" ? (source.doc?.title ?? source.video?.title ?? source.name) : source?.kind === "card" ? (source.origin?.kind === "page" ? source.origin.title : (source.subject ?? "")) : "";
    const already = await kept(text);
    if (already) return void (await store.update(id, { spelled: already, outlineState: "done", outlineError: undefined, mapProgress: undefined }));
    const llm = (await loadConfig()).llm;
    // As it goes: each part's notes as they're written, the shape it was found to have, the boxes as they're
    // drawn, and the check, so a wait of minutes shows what's being learned about the piece.
    const started = new Date().toISOString();
    const resumed = item.mapProgress?.resumed;
    await store.update(id, { mapProgress: { done: 0, of: 1, at: started, started, words: text.split(/\s+/).length, ...(resumed ? { resumed } : {}) } });
    const s = await spell(llm, title, text, async (p) => {
      const now = await store.findItem(id);
      if (now?.kind !== "outline" || now.outlineState !== "mapping") return;
      await store.update(id, { mapProgress: { ...now.mapProgress, done: p.done, of: p.of, at: new Date().toISOString(), started, phase: p.phase, parts: p.parts, agreed: p.agreed, drawing: p.drawing, ...(resumed ? { resumed } : {}) } });
    });
    if (!s) return void (await fail("Couldn't find its shape. Try again?"));
    // Bookmarks: a box's paragraph to its page in a PDF, or its moment in what was said.
    for (const n of s.nodes) {
      if (!n.at) continue;
      if (pdf) n.at.page = pdf.pageOf[n.at.para] || pdf.pageOf.slice(0, n.at.para).filter(Boolean).at(-1) || 1;
      if (said) n.at.t = said[n.at.para]?.at;
    }
    await keep(text, s);
    await store.update(id, { spelled: s, outlineState: "done", outlineError: undefined, mapProgress: undefined });
  } catch (err) {
    await fail(err instanceof Error ? err.message : String(err));
  }
}

// A map a restart stopped partway is started again when its canvas is next opened, saying so; the parts it
// had read come from what was kept, so only the rest are read again.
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
