// Map it: a page or a PDF spelled in the letters of docs/SHAPES.md (version 6 of docs/mockups/spelling).
// First, three independent readings name the one or two letters that carry the piece, its shape; a letter
// named by at least two of them carries it. Then the piece is spelled on that skeleton, its own content in
// its own structure, with no slots to fill. The same text is spelled once for everyone (data/spellings/).
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { cleanSpelling, type Spelling } from "../shared/spelling.ts";
import { type CanvasStore, DATA_DIR } from "./canvas.ts";
import type { Endpoint } from "./config.ts";
import { loadConfig } from "./config.ts";
import { chatJson } from "./llm.ts";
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

const CARRY = `Read this piece of writing in full. Someone lost in it needs to see its shape at a glance.

${LETTERS}

Which one or two of these letters carry this piece, its overall shape, the way a radical carries a Chinese character?
Over which of its main things? Name its main things too (3 to 8), each by what it actually says, not by section.
A shape can be stated outright, or only seen across the whole (two passages that mirror each other, a list of things each
read two ways); both count.
Return JSON only:
{"carry":[{"letter":"fork","over":["main thing","main thing"],"why":"one sentence"}],"main":[{"name":"2 to 8 words","says":"at most 20 words"}]}`;

const SPELL = (carry: string) => `You'll spell a piece of writing in a small visual language, so that someone lost in it sees what it says and how
it is put together, at a glance.

Its shape has already been found; build on it:
${carry}

Nodes are what the writing is made of, at the size a reader would name them: an event, a claim, a step, a move, an idea.
Not a sentence, not a section. Each holds what it actually says. Never a description of the text. 6 to 15 nodes.
Math is written in LaTeX between \\( and \\).

${LETTERS}

Rules:
- Start from the carrying letters above, over the main things; then add only the detail a lost reader needs.
- Each letter gets "because": the writing's own words that state it (at most 20, copied exactly), or for a shape seen
  across the whole (correspond, versus, y, bus), a few words from each side it joins.
- story means something happens, follows or causes something in what the writing is about. The order of the text is
  never a story arrow. A chain of more than 5 story arrows means you're retelling, not showing the shape: group it.
- Use only the kinds of letter this piece needs, and never two letters that say the same thing about the same nodes.
- A relation no letter says is a hole: say what it is.

Return JSON only:
{"nodes":[{"id":"n1","name":"2 to 8 words","says":"at most 20 words"}], "letters":[{"letter":"...","because":"..."}], "glance":"one sentence: its shape from far back"}`;

/** About 150,000 characters (a long paper) is read whole; past that, the opening part. */
const MAX_TEXT = 150_000;
const FORMAT = 1;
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

/** Spells one text: three votes on what carries it, then the spelling on that skeleton. */
/** What a reading has found so far, for the map's progress: its main things, and why it has its shape, in words. */
export interface Found {
  main: string[];
  why: string[];
}

/** How far it's got, as it goes: each reading's finds (as they're written), and then the boxes being drawn. */
export interface SpellProgress {
  done: number;
  found: Found[];
  agreed?: string[];
  drawing?: string[];
}

/** The values of one key in JSON still being written: what's been finished of it so far. */
export const valuesOf = (soFar: string, key: string) => [...soFar.matchAll(new RegExp(`"${key}"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"`, "g"))].map((m) => m[1].replace(/\\(.)/g, "$1").trim()).filter(Boolean);

/** Spells one text: three readings for what carries it, then the spelling on that skeleton. */
export async function spell(llm: Endpoint, title: string, text: string, onProgress: (p: SpellProgress) => Promise<void> = async () => {}): Promise<Spelling | null> {
  const body = `${title}\n\n${text.slice(0, MAX_TEXT)}`;
  const p: SpellProgress = { done: 0, found: [{ main: [], why: [] }, { main: [], why: [] }, { main: [], why: [] }] };
  // Reported as it's written, a few seconds apart, and at every step.
  let last = 0;
  const report = (now = false) => {
    if (!now && Date.now() - last < 2000) return;
    last = Date.now();
    void onProgress({ ...p, found: p.found.map((f) => ({ main: [...f.main], why: [...f.why] })), ...(p.drawing ? { drawing: [...p.drawing] } : {}) }).catch(() => {});
  };
  const askCarry = (k: number) =>
    chatJson<Carry>(
      llm,
      [
        { role: "system", content: CARRY },
        { role: "user", content: body },
      ],
      (_n, soFar) => {
        p.found[k] = { main: valuesOf(soFar, "name").slice(0, 8), why: valuesOf(soFar, "why").slice(0, 3) };
        report();
      },
    )
      .catch(() => ({}) as Carry)
      .then((t) => {
        p.done++;
        report(true);
        return t;
      });
  const tries = await Promise.all([askCarry(0), askCarry(1), askCarry(2)]);
  const count = new Map<string, number>();
  for (const t of tries) for (const l of new Set((t.carry ?? []).map((x) => String(x.letter ?? "")).filter(Boolean))) count.set(l, (count.get(l) ?? 0) + 1);
  const won = [...count.entries()].filter(([, n]) => n >= 2).map(([l]) => l);
  const carried = won.map((l) => tries.flatMap((t) => t.carry ?? []).find((x) => x.letter === l)!);
  p.agreed = carried.map((c) => String(c.why ?? "").trim()).filter(Boolean);
  p.drawing = [];
  report(true);
  const carry = `${JSON.stringify({ carry: carried, main: tries.find((t) => t.main)?.main ?? [] }, null, 1)}${won.length ? `\nEvery one of these carrying letters must appear in the spelling: ${won.join(", ")}.` : ""}`;
  const raw = await chatJson<unknown>(
    llm,
    [
      { role: "system", content: SPELL(carry) },
      { role: "user", content: body },
    ],
    (_n, soFar) => {
      p.drawing = valuesOf(soFar, "name").slice(0, 20);
      report();
    },
  );
  p.done++;
  report(true);
  return cleanSpelling(raw, won);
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
    // As it goes: how many readings are done, what each is finding as it's written, what they agreed on,
    // and the boxes as they're drawn, so a wait of minutes shows what's being learned about the piece.
    const started = new Date().toISOString();
    await store.update(id, { mapProgress: { done: 0, of: 4, at: started, started, words: text.split(/\s+/).length } });
    const s = await spell(llm, title, text, async (p) => {
      const now = await store.findItem(id);
      if (now?.kind !== "outline" || now.outlineState !== "mapping") return;
      await store.update(id, { mapProgress: { ...now.mapProgress, done: p.done, of: 4, at: new Date().toISOString(), started, found: p.found, agreed: p.agreed, drawing: p.drawing } });
    });
    if (!s) return void (await fail("Couldn't find its shape. Try again?"));
    await keep(text, s);
    await store.update(id, { spelled: s, outlineState: "done", outlineError: undefined, mapProgress: undefined });
  } catch (err) {
    await fail(err instanceof Error ? err.message : String(err));
  }
}
