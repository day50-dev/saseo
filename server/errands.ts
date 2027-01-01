// Errands: something to go and do in several steps, asked in plain words ("find other episodes of this, listen to them,
// and email me what's interesting"). The model plans it as calls to what Saseo can already do, and the plan is run like a
// script, each step ticked off on the errand's card with what it found (the user, 2027-01-01: "create some kind of
// document and then ... plan it out with calls and then you just go through it like a script"; "give good primitives and
// then trust the model"). Nothing here is about one kind of errand: the calls are the primitives, and which to make, with
// what, is the model's. A step whose inputs depend on what earlier steps found is filled in by the model when it's
// reached, so the plan can fan out over what a search turns up.
//
// Kept on disk (data/errands/<card>.json) with everything each step returned, so a restart carries on where it stopped.
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { CardItem, Errand, ErrandStep, OutlineItem } from "../shared/canvas.ts";
import type { Spelling } from "../shared/spelling.ts";
import { searchArxiv } from "./arxiv.ts";
import { DATA_DIR, canvasStore, type CanvasStore } from "./canvas.ts";
import { loadConfig } from "./config.ts";
import { webSearch } from "./explain.ts";
import { chat, chatJson } from "./llm.ts";
import { sendMail } from "./mail.ts";
import { readPage } from "./pages.ts";

const DIR = path.join(DATA_DIR, "errands");
/** Apple's podcast directory (free, keyless); tests point it at their stand-in. */
const PODCASTS_API = process.env.LIBRARIAN_PODCASTS_API ?? "https://itunes.apple.com/search";
/** The most steps a plan runs, the most inputs one step fans out to, and the most things one errand puts on a canvas. */
const MAX_STEPS = 12;
const MAX_EACH = 6;
const MAX_ADDS = 8;
const MAX_REPLANS = 3;
/** How long a map may take: a long episode is listened to first. */
const MAP_WAIT_MS = 3 * 60 * 60 * 1000;

/** What the canvas does for an errand, handed in by the server (it lives there). */
export interface Abilities {
  /** Puts a link on the canvas, as Add does: a page, a PDF, a video or an episode. */
  add(store: CanvasStore, url: string, at: { x: number; y: number }): Promise<{ id: string; title: string; kind: string }>;
  /** Maps what's on the canvas, as Map it does; the map's id. */
  map(store: CanvasStore, sourceId: string): Promise<{ id: string }>;
  /** The canvas's address, for links in an email. */
  link(canvasId: string, itemId?: string): string;
  /** Where the canvas's owner hears how an errand went: their account's address; none for a visitor. */
  mailFor(canvasId: string): Promise<MailTo | undefined>;
}
let can: Abilities | null = null;
export const setAbilities = (a: Abilities) => void (can = a);

/** Who hears how it went: an address, and the email it answers when it was asked by email. */
export interface MailTo {
  to: string;
  from: string;
  subject?: string;
  inReplyTo?: string;
}

/** A step as planned, with its inputs (given, or decided when it's reached) and everything it returned. */
interface Step {
  do: string;
  why: string;
  with?: Record<string, unknown> | Record<string, unknown>[];
  /** Its inputs are decided when it's reached, from what came before. */
  decide?: boolean;
  out?: string;
}
interface Kept {
  canvas: string;
  card: string;
  ask: string;
  mail?: MailTo;
  steps: Step[];
  adds: number;
  /** How many times the rest was planned again after a step didn't work. */
  replans?: number;
}

const CALLS = `- {"do": "search", "with": {"query": "..."}}: the web. Titles, addresses and snippets.
- {"do": "episodes", "with": {"query": "..."}}: podcast episodes (Apple's directory): title, show, date, length, what it's about, and the link to its sound.
- {"do": "papers", "with": {"query": "..."}}: arXiv papers: title, authors, date, abstract, link.
- {"do": "read", "with": {"url": "..."}}: the text of a page, for you to read (nothing goes on the canvas).
- {"do": "add", "with": {"url": "..."}}: puts a link on their canvas as Add does: a page is read, a PDF opened, a video or a podcast episode (its sound file, or a page that plays it) put there to play and be listened to.
- {"do": "map", "with": {"id": "..."}}: maps something added (its id, from add): a video or episode is listened to first, which can take a while. Returns its map: what it's for, and its ideas, each with where it's said (a time, or a page).
- {"do": "think", "with": {"about": "..."}}: you, working over everything found so far, writing what's asked ("which of these is worth their time, and why").
- {"do": "email", "with": {"about": "..."}}: writes them the email of what it came to, with links to what's on the canvas and to the moments that matter, and sends it. The last step, when they want to hear back.`;

const PLAN = `You run errands for someone using Saseo, a canvas for understanding hard things. They asked for something that takes
several steps. Plan it as calls, one after another; it will be run like a script, and what each step returns is handed
to the later ones.

The calls:
${CALLS}

A step's "with" can be left out and "decide": true put instead, when it depends on what earlier steps find: it's
filled in when it's reached, from everything found so far, and it can then be a list, to do the same call for each
(add each of the episodes found, map each of them). At most ${MAX_STEPS} steps; a step done for each does at most
${MAX_EACH}; at most ${MAX_ADDS} things go on the canvas in all. Listening takes time, so add and map only what the errand
needs.
Each step has "why": a few plain words for them on what it's for.
Return JSON only: {"steps": [{"do": "...", "with": {...}, "why": "..."} | {"do": "...", "decide": true, "why": "..."}]}`;

const REPLAN = `You're running an errand for someone, step by step, and the last step didn't work, or didn't for some of what it was
done for (a link that's dead, a page that won't load). Plan the rest again from here, with what's been found: another way
to the same end (another of the things found, another search), as a person would. The calls:
${CALLS}
The same rules as the first plan: "decide": true for a step that depends on what's found; "why" in a few plain words.
Return JSON only: {"steps": [...]}, the steps from here on.`;

const DECIDE = `You're running an errand for someone, step by step. The next step's inputs depend on what was found so far: decide
them. For one call, {"with": {...}}; to do it for each of several, {"with": [{...}, {...}]} (at most ${MAX_EACH}); if it no
longer makes sense, {"skip": "why, in a few words"}. The calls:
${CALLS}
Return JSON only.`;

const keptPath = (card: string) => path.join(DIR, `${card}.json`);
const save = async (k: Kept) => (await mkdir(DIR, { recursive: true }), writeFile(keptPath(k.card), JSON.stringify(k)));
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s);

/** The card's errand, with a change. */
async function show(store: CanvasStore, card: string, change: (e: Errand) => Errand): Promise<void> {
  const c = await store.findItem(card);
  if (c?.kind !== "card" || !c.errand) return;
  await store.update(card, { errand: change(c.errand) });
}

/** Starts an errand on a card already on the canvas: it's planned, then run. */
export async function startErrand(store: CanvasStore, cardId: string, ask: string, mail?: MailTo): Promise<void> {
  const started = new Date().toISOString();
  await store.update(cardId, { stage: "done", subject: ask, errand: { ask, state: "planning", steps: [], started } });
  const k: Kept = { canvas: store.id, card: cardId, ask, mail: mail ?? (await can?.mailFor(store.id).catch(() => undefined)), steps: [], adds: 0 };
  await save(k);
  try {
    const llm = (await loadConfig()).llm;
    const r = await chatJson<{ steps?: unknown }>(llm, [
      { role: "system", content: PLAN },
      { role: "user", content: `What they asked: ${ask}` },
    ]);
    k.steps = ending(k, planned(r.steps).slice(0, MAX_STEPS));
    if (!k.steps.length) throw new Error("Couldn't plan it");
    await save(k);
    await show(store, cardId, (e) => ({ ...e, state: "working", steps: k.steps.map((s) => ({ do: s.do, why: s.why, state: "waiting" as const })) }));
  } catch (err) {
    return fail(store, k, err);
  }
  await run(store, k);
}

/** Errands a restart cut off, carried on from the step they were on. */
export async function resumeErrands(): Promise<void> {
  const files = await readdir(DIR).catch(() => [] as string[]);
  for (const f of files) {
    const k = JSON.parse(await readFile(path.join(DIR, f), "utf8").catch(() => "null")) as Kept | null;
    if (!k) continue;
    const store = await canvasStore(k.canvas);
    const card = await store?.findItem(k.card);
    if (!store || card?.kind !== "card" || card.hidden || card.errand?.state !== "working") continue;
    void run(store, k).catch((e) => console.warn(`errand ${k.card} failed: ${(e as Error).message}`));
  }
}

async function fail(store: CanvasStore, k: Kept, err: unknown) {
  const why = err instanceof Error ? err.message : String(err);
  await show(store, k.card, (e) => ({ ...e, state: "failed", error: clip(why, 300), finished: new Date().toISOString() }));
  if (k.mail) await mailOut(k, `I couldn't finish this: ${why}.\n\nSaseo`).catch(() => {});
}

/** Goes through the plan from the first step not yet done. */
async function run(store: CanvasStore, k: Kept): Promise<void> {
  const llm = (await loadConfig()).llm;
  for (let i = 0; i < k.steps.length; i++) {
    const step = k.steps[i];
    if (step.out !== undefined) continue;
    const mark = (state: ErrandStep["state"], found?: string) =>
      show(store, k.card, (e) => ({ ...e, steps: e.steps.map((s, j) => (j === i ? { ...s, state, ...(found !== undefined ? { found: clip(found, 400) } : {}) } : s)) }));
    await mark("doing");
    try {
      let inputs = step.with;
      if (step.decide) {
        const d = await chatJson<{ with?: unknown; skip?: unknown }>(llm, [
          { role: "system", content: DECIDE },
          { role: "user", content: `${story(k, i)}\n\nThe next step: ${step.do}, ${step.why}.` },
        ]);
        if (str(d.skip) || !d.with) {
          step.out = `Skipped: ${str(d.skip) || "nothing to do"}`;
          await save(k);
          await mark("skipped", str(d.skip));
          continue;
        }
        inputs = d.with as Step["with"];
      }
      const each = (Array.isArray(inputs) ? inputs : [inputs ?? {}]).slice(0, MAX_EACH) as Record<string, unknown>[];
      step.with = inputs;
      // Done for each: one that doesn't work (a dead link) is said, and the others still are.
      const outs: string[] = [];
      const found: string[] = [];
      let worked = 0;
      for (const w of each) {
        try {
          const r = await call(store, k, step.do, w, i);
          outs.push(r.out);
          found.push(r.found);
          worked++;
        } catch (err) {
          const why = err instanceof Error ? err.message : String(err);
          outs.push(`Failed${each.length > 1 ? ` for ${JSON.stringify(w)}` : ""}: ${why}`);
          found.push(`Didn't work${each.length > 1 && (w.url || w.query) ? ` for ${String(w.url ?? w.query).slice(0, 60)}` : ""}: ${why}`);
        }
      }
      step.out = outs.join("\n\n");
      await save(k);
      await mark(worked ? "done" : "failed", found.filter(Boolean).join("; "));
      if (worked < each.length) await replan(store, k, i);
    } catch (err) {
      step.out = `Failed: ${err instanceof Error ? err.message : String(err)}`;
      await save(k);
      await mark("failed", err instanceof Error ? err.message : String(err));
      await replan(store, k, i);
    }
  }
  await show(store, k.card, (e) => ({ ...e, state: "done", finished: new Date().toISOString() }));
}

/**
 * A step that didn't work (or didn't for some of what it was done for): the model plans the rest again from what's been
 * found, as a person would go another way. A few times at most.
 */
async function replan(store: CanvasStore, k: Kept, i: number): Promise<void> {
  if ((k.replans ?? 0) >= MAX_REPLANS) return;
  k.replans = (k.replans ?? 0) + 1;
  try {
    const r = await chatJson<{ steps?: unknown }>((await loadConfig()).llm, [
      { role: "system", content: REPLAN },
      { role: "user", content: story(k, i + 1) },
    ]);
    const rest = ending(k, planned(r.steps).slice(0, MAX_STEPS - (i + 1)));
    k.steps = [...k.steps.slice(0, i + 1), ...rest];
    await save(k);
    await show(store, k.card, (e) => ({ ...e, steps: [...e.steps.slice(0, i + 1), ...rest.map((x) => ({ do: x.do, why: x.why, state: "waiting" as const }))] }));
  } catch {
    // Planned again or not, it carries on with the plan it has.
  }
}

/** A plan always ends by saying what it came to: one cut short, or planned again without an end, gets one. */
function ending(k: Kept, steps: Step[]): Step[] {
  const last = steps[steps.length - 1];
  if (last && (last.do === "think" || last.do === "email")) return steps;
  const end: Step = { do: k.mail ? "email" : "think", why: "say what it came to", with: { about: k.ask } };
  return [...steps.slice(0, MAX_STEPS - 1), end];
}

/** Steps as the model wrote them, kept where they're well formed. */
function planned(steps: unknown): Step[] {
  return (Array.isArray(steps) ? steps : [])
    .map((x) => (x && typeof x === "object" ? (x as Record<string, unknown>) : {}))
    .filter((x) => CALL_NAMES.has(str(x.do)))
    .map((x) => ({ do: str(x.do), why: clip(str(x.why), 160), ...(x.decide || !x.with ? { decide: true } : { with: x.with as Step["with"] }) }));
}

/** The errand so far, for the model: what was asked, and each step with what it returned. */
function story(k: Kept, upTo: number): string {
  const done = k.steps.slice(0, upTo).map((s, i) => `Step ${i + 1}: ${s.do}${s.with ? ` ${JSON.stringify(s.with)}` : ""} (${s.why})\n${clip(s.out ?? "", 12_000)}`);
  return `What they asked: ${k.ask}\n\nThe plan: ${k.steps.map((s, i) => `${i + 1}. ${s.do}: ${s.why}`).join("; ")}\n\n${done.join("\n\n") || "Nothing done yet."}`;
}

const CALL_NAMES = new Set(["search", "episodes", "papers", "read", "add", "map", "think", "email"]);

/** One call: what it returns, for the model, and a line for the card. */
async function call(store: CanvasStore, k: Kept, name: string, w: Record<string, unknown>, at: number): Promise<{ out: string; found: string }> {
  const llm = (await loadConfig()).llm;
  if (name === "search") {
    const hits = await webSearch(str(w.query));
    return { out: hits.map((h) => `- ${h.title} (${h.url}): ${h.snippet}`).join("\n") || "Nothing found.", found: `${hits.length} pages for “${str(w.query)}”` };
  }
  if (name === "episodes") {
    const r = await fetch(`${PODCASTS_API}?${new URLSearchParams({ media: "podcast", entity: "podcastEpisode", limit: "15", term: str(w.query) })}`, { signal: AbortSignal.timeout(20_000) });
    const j = (await r.json()) as { results?: Record<string, unknown>[] };
    const eps = (j.results ?? []).filter((e) => str(e.episodeUrl));
    const out = eps
      .map((e) => `- "${str(e.trackName)}" from ${str(e.collectionName)}, ${str(e.releaseDate).slice(0, 10)}, ${Math.round(Number(e.trackTimeMillis ?? 0) / 60000)} min. Sound: ${str(e.episodeUrl)}${str(e.trackViewUrl) ? ` Page: ${str(e.trackViewUrl)}` : ""}\n  ${clip(str(e.description ?? e.shortDescription).replace(/\s+/g, " "), 400)}`)
      .join("\n");
    return { out: out || "No episodes found.", found: `${eps.length} episodes for “${str(w.query)}”` };
  }
  if (name === "papers") {
    const { papers } = await searchArxiv(str(w.query), { max: 10 });
    return { out: papers.map((p) => `- "${p.title}" by ${p.authors.slice(0, 3).join(", ")} (${p.published.slice(0, 10)}) ${p.url}\n  ${clip(p.summary.replace(/\s+/g, " "), 400)}`).join("\n") || "No papers found.", found: `${papers.length} papers for “${str(w.query)}”` };
  }
  if (name === "read") {
    const page = await readPage(str(w.url));
    return { out: `"${page.title}" (${page.url}):\n${clip(page.text, 15_000)}`, found: `Read “${page.title}”` };
  }
  if (name === "add") {
    if (!can) throw new Error("Can't add to the canvas here");
    if (k.adds >= MAX_ADDS) return { out: "Not added: this errand has put as much on the canvas as it may.", found: "" };
    const card = (await store.findItem(k.card)) as CardItem | undefined;
    const x = (card?.x ?? 0) + (card?.w ?? 720) + 120;
    const y = (card?.y ?? 0) + k.adds * 700;
    const item = await can.add(store, str(w.url), { x, y });
    k.adds++;
    return { out: `Added "${item.title}" (a ${item.kind}), id ${item.id}.`, found: `Added “${item.title}”` };
  }
  if (name === "map") {
    if (!can) throw new Error("Can't map here");
    const { id } = await can.map(store, str(w.id));
    const until = Date.now() + MAP_WAIT_MS;
    for (;;) {
      const m = await store.findItem(id);
      if (m?.kind !== "outline") throw new Error("The map was taken off the canvas");
      if (m.outlineState === "failed") throw new Error(m.outlineError || "The map couldn't be made");
      if (m.outlineState !== "mapping" && m.spelled) break;
      if (Date.now() > until) throw new Error("The map took too long");
      await new Promise((r) => setTimeout(r, 5000));
    }
    const { items } = await store.getState();
    const maps = items.filter((i): i is OutlineItem => i.kind === "outline" && !i.hidden && (i.id === id || i.facetOf === id) && Boolean(i.spelled));
    const title = maps[0]?.title ?? "";
    const text = maps.map((m) => spelledText(m.spelled!, can!.link(store.id, m.id))).join("\n\n");
    return { out: `The map of "${title}" (on the canvas: ${can.link(store.id, id)}):\n${text}`, found: `Mapped “${title}”` };
  }
  if (name === "think" || name === "email") {
    const about = str(w.about) || k.ask;
    const text = await chat(llm, [
      {
        role: "system",
        content:
          name === "think"
            ? "You're running an errand for someone. Work over everything found so far and write what's asked: plainly, briefly, with the specifics (titles, times, pages) that let them go straight to it. What you only know from a description, say so; what couldn't be done, say plainly."
            : "You're running an errand for someone, and it's done: write them the email of what it came to. Plain, short, the way a good research assistant writes: what's worth their time and why, with the links and the times or pages that take them straight to it; what you only know from a description, and what couldn't be done, said plainly. No greeting beyond their name's absence; sign it Saseo. Text only, no markdown.",
      },
      { role: "user", content: `${story(k, at)}\n\nNow: ${about}${name === "email" ? `\n\nTheir canvas: ${can?.link(store.id) ?? ""}` : ""}` },
    ]);
    await show(store, k.card, (e) => ({ ...e, result: text.trim() }));
    if (name === "think") return { out: text.trim(), found: clip(text.trim().split("\n")[0] ?? "", 200) };
    if (!k.mail) {
      await show(store, k.card, (e) => ({ ...e, emailed: false, noEmail: "There's no email address for this canvas: sign in to get errands by email." }));
      return { out: "Not emailed: no address. It's on the card.", found: "No address to email it to; it's here instead" };
    }
    await mailOut(k, text.trim());
    await show(store, k.card, (e) => ({ ...e, emailed: true }));
    return { out: "Emailed.", found: "Emailed you" };
  }
  throw new Error(`No such call: ${name}`);
}

/** A map as text: what each part is for, and its ideas, each with where it's said. */
function spelledText(s: Spelling, link: string): string {
  const where = (n: Spelling["nodes"][number]) => (n.at?.t !== undefined ? ` [${clock(n.at.t)}]` : n.at?.page !== undefined ? ` [p. ${n.at.page}]` : "");
  return [`${s.purpose ? `${s.purpose}: ` : ""}${s.glance} (${link})`, ...s.nodes.map((n) => `- ${n.name}${where(n)}: ${n.says}`)].join("\n");
}

const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;

async function mailOut(k: Kept, text: string) {
  if (!k.mail) return;
  await sendMail({
    to: k.mail.to,
    from: k.mail.from,
    subject: k.mail.subject ? (/^re:/i.test(k.mail.subject) ? k.mail.subject : `Re: ${k.mail.subject}`) : clip(`Your errand: ${k.ask}`, 90),
    text,
    inReplyTo: k.mail.inReplyTo,
  });
}
