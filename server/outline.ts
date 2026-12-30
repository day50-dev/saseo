// Maps of sources: a PDF's or a video's own shape (why it exists, what it is, what it shows in its
// order, where it lands), as a few plain labels written from the source itself. A map is made of
// the whole source first, coarsely; a part is mapped only when the reader opens it, from that
// part's own text. So the cost follows the reader's curiosity, not the length of the source.
import { type ImageItem, type Outline, type OutlineItem, type OutlineLabel, paragraphs } from "../shared/canvas.ts";
import type { CanvasStore } from "./canvas.ts";
import { loadConfig } from "./config.ts";
import { chatJson } from "./llm.ts";
import { Permanent } from "./pages.ts";
import { readPdf } from "./pdftext.ts";
import { SPEECH, listen } from "./call.ts";
import { captions, clock, fetchCopy, hearWhole, knownTranscript } from "./video.ts";

export interface Passage {
  text: string;
  /** Its page (a PDF), or seconds from the start (a video). */
  at: number;
}

/** A video's transcript in stretches of about this many seconds: its passages. */
const STRETCH = 40;

/** A source's text as numbered passages, and what a place in it is told by. */
export async function sourcePassages(source: ImageItem, hearing?: (upTo: number, of: number) => Promise<unknown>): Promise<{ unit: "page" | "time"; passages: Passage[] }> {
  if (source.doc) {
    const read = await readPdf(source.doc);
    let page = 1;
    // A paragraph that couldn't be placed is on the page of the one before it.
    const passages = paragraphs(read.text).map((text, i) => ({ text, at: (page = read.pageOf[i] || page) }));
    return { unit: "page", passages };
  }
  if (source.video) {
    const id = source.video.videoId;
    let known = await knownTranscript(id);
    if (!known.caps.length && known.piece === undefined) {
      const got = await captions(id).catch(() => []);
      if (got.length) known = { caps: got };
    }
    // No transcript from YouTube: it's heard instead (started when the video was added), so the map
    // waits for the whole of it, showing how far the hearing has got, rather than giving up or
    // mapping half a video.
    const unheard = () => !known.caps.length || (known.piece !== undefined && !known.done);
    if (unheard() && SPEECH.stt) {
      const of = source.video.duration || 0;
      await hearing?.(known.upTo ?? 0, of);
      let over = false;
      const heard = fetchCopy(id)
        .then(() => hearWhole(id, (wav) => listen(wav, source.video!.title, 180_000)))
        .catch(() => {})
        .finally(() => (over = true));
      while (!over) {
        await Promise.race([heard, new Promise((r) => setTimeout(r, 5000))]);
        await hearing?.((await knownTranscript(id)).upTo ?? 0, of);
      }
      known = await knownTranscript(id);
    }
    if (!known.caps.length) throw new Permanent("This video has no transcript, and listening to it didn't work, so there's nothing to map it from. Try again?");
    if (unheard()) throw new Permanent(`Listening to the video stopped at ${clock(known.upTo ?? 0)}, so there's only part of it to map from. Try again to carry on?`);
    const caps = known.caps;
    const passages: Passage[] = [];
    for (const c of caps) {
      const last = passages.at(-1);
      if (last && c.t - last.at < STRETCH) last.text += ` ${c.text}`;
      else passages.push({ text: c.text, at: c.t });
    }
    return { unit: "time", passages };
  }
  throw new Permanent("Only a PDF or a video can be mapped.");
}

/** How much of the source one map is made from, in characters. */
const BUDGET = 24_000;

/**
 * The part of the source a map is made from, each passage numbered so labels can say where they
 * start. Small enough, it's all of it. Too long, it's what the source says about itself: every
 * heading, the opening in full (abstract, introduction), and each part's first lines; a
 * transcript, every stretch cut short alike.
 */
export function digest(passages: Passage[], from: number, to: number, unit: "page" | "time", budget = BUDGET): string {
  const where = (p: Passage) => (unit === "page" ? `p. ${p.at}` : clock(p.at));
  const line = (i: number, text: string) => `[${i}] (${where(passages[i])}) ${text}`;
  const range = Array.from({ length: Math.max(0, to - from) }, (_, k) => from + k);
  const whole = range.map((i) => line(i, passages[i].text));
  if (whole.join("\n").length <= budget) return whole.join("\n");
  const heading = (t: string) => t.startsWith("#");
  const headings = range.filter((i) => heading(passages[i].text));
  if (headings.length >= 3) {
    const out = new Map<number, string>();
    let used = 0;
    const put = (i: number, text: string) => {
      if (out.has(i)) return;
      const l = line(i, text);
      out.set(i, l);
      used += l.length + 1;
    };
    for (const i of headings) put(i, passages[i].text.slice(0, 200));
    // The opening, in full, up to a third.
    for (const i of range) {
      if (used > budget / 3) break;
      put(i, passages[i].text);
    }
    // Each part's first lines, as room allows.
    const each = Math.max(120, Math.floor((budget - used) / Math.max(1, headings.length)));
    for (const h of headings) {
      const next = range.find((i) => i > h && !heading(passages[i].text));
      if (next !== undefined && used < budget) put(next, passages[next].text.slice(0, each));
    }
    return [...out.entries()].sort((a, b) => a[0] - b[0]).map(([, l]) => l).join("\n");
  }
  const each = Math.max(80, Math.floor(budget / range.length) - 20);
  return range.map((i) => line(i, passages[i].text.slice(0, each))).join("\n");
}

const MAP = `You map a source a reader has in front of them (a paper, a book, a lecture): its own shape, so
they can see where any part of it sits, what comes before it and what it leads to. You are not
explaining it and not summarizing it: you are drawing its skeleton, from what it says.

Below is the source (or the part of it to map), as numbered passages, each with its page or time.

Return JSON only:
{
  "why": [{"name": "...", "words": "...", "from": n}],
  "what": {"name": "...", "words": "...", "from": n},
  "steps": [{"name": "...", "words": "...", "from": n}],
  "lands": {"name": "...", "words": "...", "from": n}
}

- why: 1 to 3 labels. What the source starts from: the problem, the history, the question it answers.
- what: 1 label. What the source is, or what it introduces, in one line.
- steps: 3 to 7 labels, in the source's own order. What it shows or does, part by part: its moves,
  its results, its sections. "from" is the passage where that part starts; each part runs until
  the next one starts, so the steps' "from" numbers must increase.
- lands: 1 label. Where it ends up: its main result, or what it means. Leave it out if the passage
  shown doesn't get there.
- name: 2 to 6 words, the source's own term for the thing when it has one.
- words: at most 14 plain words: what that part says, so a newcomer can follow the shape.
- Use only what the passages say. Add no fact of your own, no example, no claim it doesn't make.
- "from" is a passage number shown below, never anything else.`;

const str = (v: unknown, n: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, n) : "");

/**
 * The model's map made sound: every label named, inside the span, its place told as a page or a
 * second; the steps in order, one per starting passage, at most seven. Null when there's no shape.
 */
export function cleanOutline(raw: unknown, passages: Passage[], from: number, to: number): Outline | null {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const label = (v: unknown, fallback = from): OutlineLabel | null => {
    const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
    const name = str(o.name, 80);
    if (!name) return null;
    let at = Math.round(Number(o.from));
    if (!Number.isFinite(at) || at < from || at >= to) at = fallback;
    return { name, words: str(o.words, 200), from: at, at: passages[at]?.at ?? 0 };
  };
  const what = label(r.what);
  if (!what) return null;
  const why = (Array.isArray(r.why) ? r.why : []).map((v) => label(v)).filter((l): l is OutlineLabel => !!l).slice(0, 3);
  const seen = new Set<number>();
  const steps = (Array.isArray(r.steps) ? r.steps : [])
    .map((v) => label(v, -1))
    .filter((l): l is OutlineLabel => !!l && l.from >= 0)
    .sort((a, b) => a.from - b.from)
    .filter((l) => !seen.has(l.from) && seen.add(l.from))
    .slice(0, 7);
  const lands = label(r.lands, Math.max(from, to - 1));
  return { why, what, steps, ...(lands ? { lands } : {}) };
}

/** Makes a map: of its whole source, or of the part a label of another map stands for. */
export async function mapOutline(store: CanvasStore, id: string): Promise<void> {
  const fail = (why: string) => store.update(id, { outlineState: "failed", outlineError: why });
  try {
    const item = await store.findItem(id);
    if (item?.kind !== "outline") return;
    const source = await store.findItem(item.sourceId);
    if (source?.kind !== "image") return void (await fail("What this maps isn't on the canvas any more."));
    const { passages, unit } = await sourcePassages(source);
    // A whole source's length is known once it's read.
    if (item.span.to < 0) await store.update(id, { span: { from: 0, to: passages.length, atFrom: passages[0]?.at ?? 0 } });
    const to = item.span.to < 0 ? passages.length : Math.min(item.span.to, passages.length);
    const from = Math.min(item.span.from, to);
    if (to - from < 1) return void (await fail("There's no text here to map."));
    const raw = await chatJson<unknown>((await loadConfig()).llm, [
      { role: "system", content: MAP },
      { role: "user", content: `${item.under ? `The part “${item.title}” of ` : ""}“${source.doc?.title ?? source.video?.title ?? source.name}”\n\n${digest(passages, from, to, unit)}` },
    ]);
    const outline = cleanOutline(raw, passages, from, to);
    if (!outline) return void (await fail("Couldn't find a shape in it. Try again?"));
    await store.update(id, { outline, outlineState: "done", outlineError: undefined });
  } catch (err) {
    await fail(err instanceof Permanent ? err.message : `Couldn't map it: ${err instanceof Error ? err.message : err}`);
  }
}
