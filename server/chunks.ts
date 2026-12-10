// A linked page read as chunks along threads. A long page (a Wikipedia article that goes on and on)
// is cut, section by section, into chunks that each stand on their own, as the page's own
// paragraphs; then the chunks are related, only where the page itself joins them, and gathered
// into threads a reader could follow across the sections. Kept per text, so the same page is
// chunked once for everyone.
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { CHUNK_LINKS, type Chunk, type ChunkLink, type ChunkMap, type ChunkThread, headingOf, paragraphs } from "../shared/canvas.ts";
import { type CanvasStore, DATA_DIR } from "./canvas.ts";
import { loadConfig } from "./config.ts";
import { chatJson } from "./llm.ts";
import { paperLogic } from "./paperLogic.ts";
import { readPdf } from "./pdftext.ts";

const DIR = path.join(DATA_DIR, "chunks");
/** Bumped when chunking changes enough that kept maps should be made again. */
const FORMAT = 2;

/** A page's top-level sections, as paragraph ranges; what comes before the first is its lead. */
export function pageSections(paras: string[]): { title: string; from: number; to: number }[] {
  const out: { title: string; from: number; to: number }[] = [];
  paras.forEach((p, i) => {
    const h = headingOf(p);
    if (h?.level !== 2) return;
    if (out.length) out.at(-1)!.to = i;
    else if (i > 0) out.push({ title: "", from: 0, to: i });
    out.push({ title: h.text, from: i, to: paras.length });
  });
  if (!out.length) out.push({ title: "", from: 0, to: paras.length });
  return out.filter((s) => !/^(see also|references|citations|sources|notes|further reading|external links|bibliography)\b/i.test(s.title));
}

/** Pictures and captions aren't what a page says: they go along with the chunk they sit in. */
const isPicture = (p: string) => /^!\[[^\]]*\]\(/.test(p);

const CHUNK = `You cut one section of a long page into chunks a reader can take one at a time.
A chunk is one thing that stands on its own: an idea, a mechanism, an example, a finding, an event, a person's part
in it. Not a paragraph: a chunk may be part of a paragraph or span several. Make about one chunk for every 1,500
characters of text, and never split one thing in two to make more: a short section may be a single chunk.
Pictures and their captions are never chunks of their own.

Return JSON only:
{"chunks": [{"title": "2 to 6 words", "gist": "at most 20 plain words: what it says",
  "kind": "context" | "idea" | "mechanism" | "example" | "finding" | "event" | "actor" | "result",
  "when": "a year or range if the text gives one, else \\"\\"",
  "paras": [paragraph numbers it comes from]}]}
Use only what the text says.`;

const RELATE = `Below are the chunks of one long page, each with an id. Say how they relate, so a reader can see the
page as connected pieces instead of a long scroll.

Return JSON only:
{"what": {"name": "2 to 6 words", "words": "at most 16 plain words: what the page is about"},
 "links": [{"from": "id", "to": "id", "kind": "causes" | "part of" | "example of" | "depends on" | "contrasts with",
  "why": "at most 10 words"}],
 "threads": [{"name": "2 to 5 words", "ids": ["id", ...]}]}
- links: only relations the page itself states, in its own words ("because", "drives", "is an example of", "led to",
  "unlike"). Coming next on the page is not a relation: the reading order is already shown, so never link two chunks
  just because one follows the other. Fewer good links beat many guessed ones; most chunks have none.
  "causes" is cause to effect; "part of" is a piece of something larger; "depends on" is needs-to-understand-first.
- threads: 3 to 7 lines a reader could follow through the page (a place, a person, a process, a theme),
  each a few chunks in their order. A chunk may be in more than one thread.`;

// A paper is read for its logic: what each result rests on, what proves what. Its kinds are a paper's own.
const PAPER_CHUNK = `${CHUNK.replace(/"kind": [^\n]*\n/, `"kind": "context" | "definition" | "construction" | "theorem" | "lemma" | "proof" | "example" | "result",\n`)}
This is a paper: a definition, a theorem or lemma, and each proof are chunks of their own, named as the paper names
them ("Theorem 1", "Lemma 3.2", "Proof of Theorem 1") when it numbers them.`;

const PAPER_RELATE = `Below are the chunks of one paper, each with an id. Say what rests on what, so a reader can see its logic
instead of its page order.

Return JSON only:
{"what": {"name": "2 to 6 words", "words": "at most 16 plain words: what the paper shows"},
 "links": [{"from": "id", "to": "id", "kind": "proves" | "depends on" | "example of" | "part of" | "contrasts with",
  "why": "at most 10 words, in the paper's terms"}]}
- links: only what the paper itself states. "proves": from a proof to the result it proves; two proofs of one
  theorem each prove it, and aren't linked to each other. "depends on": from a result, proof or construction to a
  definition, lemma or result it uses ("by Lemma 3", "using the construction of Section 2"). "example of": from a
  special case to the general statement. "contrasts with": two approaches the paper sets against each other.
- Coming next in the paper is not a relation: never link two chunks just because one follows the other. A chunk the
  paper doesn't tie to any other gets no link; that's fine, and most background has none.`;

const str = (v: unknown, n: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, n) : "");

/** The model's chunks for one section made sound: named, from paragraphs inside the section. */
export function cleanChunks(raw: unknown, from: number, to: number, section: string, startId: number): Chunk[] {
  const list = raw && typeof raw === "object" && Array.isArray((raw as { chunks?: unknown }).chunks) ? (raw as { chunks: unknown[] }).chunks : [];
  const out: Chunk[] = [];
  for (const v of list.slice(0, 30)) {
    const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
    const title = str(o.title, 80);
    const paras = [...new Set((Array.isArray(o.paras) ? o.paras : []).map(Number).filter((n) => Number.isInteger(n) && n >= from && n < to))].sort((a, b) => a - b);
    if (!title || !paras.length) continue;
    const when = str(o.when, 40);
    out.push({ id: `c${startId + out.length}`, title, gist: str(o.gist, 200), kind: str(o.kind, 20) || "idea", ...(when ? { when } : {}), paras, section });
  }
  return out;
}

/** Links and threads made sound: only between chunks there are, of the known kinds; threads of two or more. */
export function cleanRelations(raw: unknown, chunks: Chunk[]): Pick<ChunkMap, "what" | "links" | "threads"> {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const ids = new Set(chunks.map((c) => c.id));
  const seen = new Set<string>();
  const links: ChunkLink[] = [];
  for (const v of Array.isArray(r.links) ? r.links : []) {
    const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
    const from = str(o.from, 20);
    const to = str(o.to, 20);
    const kind = str(o.kind, 20) as ChunkLink["kind"];
    if (!ids.has(from) || !ids.has(to) || from === to || !CHUNK_LINKS.includes(kind) || seen.has(`${from} ${to}`)) continue;
    seen.add(`${from} ${to}`);
    links.push({ from, to, kind, why: str(o.why, 90) });
  }
  const order = new Map(chunks.map((c, i) => [c.id, i]));
  const threads: ChunkThread[] = [];
  for (const v of Array.isArray(r.threads) ? r.threads : []) {
    const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
    const name = str(o.name, 60);
    const its = [...new Set((Array.isArray(o.ids) ? o.ids : []).map((x) => str(x, 20)).filter((x) => ids.has(x)))].sort((a, b) => order.get(a)! - order.get(b)!);
    if (name && its.length >= 2) threads.push({ name, ids: its });
  }
  // Threads in the order the page starts them.
  threads.sort((a, b) => order.get(a.ids[0])! - order.get(b.ids[0])!);
  const w = (r.what && typeof r.what === "object" ? r.what : {}) as Record<string, unknown>;
  return { what: { name: str(w.name, 80), words: str(w.words, 200) }, links: links.slice(0, Math.ceil(chunks.length * 1.5)), threads: threads.slice(0, 8) };
}

const keyOf = (text: string) => createHash("sha1").update(`${FORMAT}\n${text}`).digest("hex");

async function kept(text: string): Promise<ChunkMap | null> {
  try {
    return JSON.parse(await readFile(path.join(DIR, `${keyOf(text)}.json`), "utf8")) as ChunkMap;
  } catch {
    return null;
  }
}

async function keep(text: string, map: ChunkMap): Promise<void> {
  await mkdir(DIR, { recursive: true });
  const file = path.join(DIR, `${keyOf(text)}.json`);
  await writeFile(`${file}.tmp`, JSON.stringify(map));
  await rename(`${file}.tmp`, file);
}

/** Four sections at a time: quicker, without crowding a shared model. */
const AT_ONCE = 4;

/** A paper's sections run small (2.1, 2.2…): neighbors are read together up to about this many characters. */
const PAPER_SECTION = 6000;

/**
 * A section longer than `size` cut into pieces: at its own subheadings where it has them, else between
 * paragraphs. A paper puts a whole chapter under one top heading; read at once, it's too much for one ask.
 */
export function splitLong(sections: { title: string; from: number; to: number }[], paras: string[], size: number): { title: string; from: number; to: number }[] {
  const out: { title: string; from: number; to: number }[] = [];
  for (const s of sections) {
    let piece = { title: s.title, from: s.from, to: s.from };
    let used = 0;
    for (let i = s.from; i < s.to; i++) {
      const h = headingOf(paras[i]);
      // A new piece at a subheading once this one has some length, or wherever it would run over.
      if (i > piece.from && ((h && used >= size / 2) || used + paras[i].length > size)) {
        out.push(piece);
        piece = { title: h?.text ?? piece.title, from: i, to: i };
        used = 0;
      } else if (h && i > s.from && used === 0) piece.title = h.text;
      piece.to = i + 1;
      used += paras[i].length;
    }
    if (piece.to > piece.from) out.push(piece);
  }
  return out;
}

/** Neighboring sections joined until each is about `size` characters, so a paper isn't read a subsection at a time. */
export function joinSmall(sections: { title: string; from: number; to: number }[], paras: string[], size: number): { title: string; from: number; to: number }[] {
  const len = (s: { from: number; to: number }) => paras.slice(s.from, s.to).reduce((n, p) => n + p.length, 0);
  const out: { title: string; from: number; to: number }[] = [];
  for (const s of sections) {
    const last = out.at(-1);
    if (last && last.to === s.from && len(last) + len(s) <= size) out[out.length - 1] = { title: last.title || s.title, from: last.from, to: s.to };
    else out.push({ ...s });
  }
  return out;
}

/** Chunks the linked page or the PDF a map is of, and relates the chunks: the map is done when both are. */
export async function chunkPage(store: CanvasStore, id: string): Promise<void> {
  const fail = (why: string) => store.update(id, { outlineState: "failed", outlineError: why });
  try {
    const item = await store.findItem(id);
    if (item?.kind !== "outline") return;
    const source = await store.findItem(item.sourceId);
    const pdf = source?.kind === "image" && source.doc ? await readPdf(source.doc) : null;
    if (!pdf && (source?.kind !== "card" || !source.pageText)) return void (await fail("What this maps isn't on the canvas any more."));
    const paper = !!pdf;
    const text = pdf ? pdf.text : (source as { pageText: string }).pageText;
    const key = paper ? `paper\n${text}` : text;
    const already = await kept(key);
    if (already) return void (await store.update(id, { chunked: already, outlineState: "done", outlineError: undefined, mapProgress: undefined }));
    const paras = paragraphs(text);
    const llm = (await loadConfig()).llm;
    const title = source?.kind === "image" ? (source.doc?.title ?? source.name) : source?.kind === "card" ? (source.origin?.kind === "page" ? source.origin.title : (source.subject ?? "")) : "";
    const pageOf = (p: number) => {
      for (let i = p; i >= 0; i--) if (pdf?.pageOf[i]) return pdf.pageOf[i];
      return 1;
    };
    // A paper that numbers its statements is read for its logic, from what it writes down.
    if (pdf) {
      await store.update(id, { mapProgress: { done: 0, of: 2, at: new Date().toISOString() } });
      const logic = await paperLogic(llm, title, paras, pageOf);
      if (logic) {
        await keep(key, logic);
        return void (await store.update(id, { chunked: logic, outlineState: "done", outlineError: undefined, mapProgress: undefined }));
      }
    }
    const all = pageSections(paras).filter((s) => paras.slice(s.from, s.to).some((p) => !headingOf(p) && !isPicture(p)));
    const sections = paper ? joinSmall(splitLong(all, paras, PAPER_SECTION), paras, PAPER_SECTION) : all;
    if (!sections.length) return void (await fail("There's no text here to map."));
    const found: Chunk[][] = new Array(sections.length);
    let done = 0;
    await store.update(id, { mapProgress: { done, of: sections.length + 1, at: new Date().toISOString() } });
    let next = 0;
    const work = async () => {
      while (next < sections.length) {
        const i = next++;
        const s = sections[i];
        const body = paras
          .slice(s.from, s.to)
          .map((p, k) => [s.from + k, p] as const)
          .filter(([, p]) => !isPicture(p))
          .map(([n, p]) => `[${n}] ${p}`)
          .join("\n");
        const raw = await chatJson<unknown>(llm, [
          { role: "system", content: paper ? PAPER_CHUNK : CHUNK },
          { role: "user", content: `Page: ${title}\nSection: ${s.title || "(its opening)"}\n\n${body}` },
        ]);
        found[i] = cleanChunks(raw, s.from, s.to, s.title, 0);
        done++;
        await store.update(id, { mapProgress: { done, of: sections.length + 1, at: new Date().toISOString() } });
      }
    };
    await Promise.all(Array.from({ length: AT_ONCE }, work));
    // Numbered in the page's order, once every section is in.
    // A PDF's chunk keeps its page and its words: its text isn't on the canvas to open.
    const chunks = found.flat().map((c, i) => ({
      ...c,
      id: `c${i + 1}`,
      ...(pdf ? { page: pageOf(c.paras[0]), words: c.paras.map((p) => paras[p]).filter((p) => p && !headingOf(p) && !isPicture(p)).slice(0, 8).map((p) => p.slice(0, 1500)) } : {}),
    }));
    if (!chunks.length) return void (await fail("Couldn't cut it into chunks. Try again?"));
    const raw = await chatJson<unknown>(llm, [
      { role: "system", content: paper ? PAPER_RELATE : RELATE },
      { role: "user", content: `${paper ? "Paper" : "Page"}: ${title}\n\n${chunks.map((c) => `${c.id} [${c.section || "opening"}] (${c.kind}${c.when ? `, ${c.when}` : ""}) ${c.title}: ${c.gist}`).join("\n")}` },
    ]);
    const rel = cleanRelations(raw, chunks);
    const map: ChunkMap = { ...rel, what: rel.what.name ? rel.what : { name: title, words: "" }, chunks, ...(paper ? { paper: true } : {}) };
    await keep(key, map);
    await store.update(id, { chunked: map, outlineState: "done", outlineError: undefined, mapProgress: undefined });
  } catch (err) {
    await fail(`Couldn't map it: ${err instanceof Error ? err.message : err}`);
  }
}
