// A call with the librarian: you talk while pointing at things on the canvas, it answers aloud
// and changes the canvas as it goes (grows a piece, opens a deeper card). Speech runs on
// OpenAI-compatible servers you point it at: Kokoro for speaking, a /transcribe endpoint
// (faster-whisper) for listening. See docs/DESIGN.md, "A call with the librarian".
import { otherCanvases, readOtherCanvas } from "./othercanvases.ts";
import { kept } from "./borders.ts";
import { besideFree, CARD_WIDTH, paragraphs, type CardItem, EXTENSION_SHAPES, type Extension, type ExtensionShape, type FoundSource, type ImageItem, type Item, type NoteItem, type ObjectKind } from "../shared/canvas.ts";
import { type CanvasStore, getCanvasInfo, newId } from "./canvas.ts";
import { loadConfig } from "./config.ts";
import { chat, type Message, parseLenient } from "./llm.ts";
import { guide, lookup } from "./guide.ts";
import { goalsFor } from "./goals.ts";
import { speak } from "./providers.ts";
import { languageOf, outputText, runOnce } from "./sandbox.ts";

// Listening is a server named in the environment; speaking is set up in Settings (config.tts).
export const SPEECH = {
  stt: process.env.LIBRARIAN_STT_URL ?? "",
};

/**
 * Whether the recognizer answers now (any reply counts; a moment's wait at most), remembered half a minute. A call
 * offered one that's down loses its first words finding out, so one that isn't answering isn't offered.
 */
let heardAt = { at: 0, up: false };
export const canListen = async () => {
  if (!SPEECH.stt) return false;
  if (Date.now() - heardAt.at < 30_000) return heardAt.up;
  const up = await fetch(SPEECH.stt, { signal: AbortSignal.timeout(1500) }).then(() => true, () => false);
  heardAt = { at: Date.now(), up };
  return up;
};

/** Whether this server can speak aloud: a speech endpoint is set in Settings. */
export const canSpeak = async () => Boolean((await loadConfig()).tts.baseUrl);

/**
 * Audio in, words out. `hint` primes the recogniser with the canvas's own vocabulary. `wait`: how
 * long to give it (a call is waiting on it; hearing a whole video in the background can wait longer,
 * as some passages take the recogniser close to a minute).
 */
export async function listen(audio: ArrayBuffer, hint: string, wait = 60_000): Promise<string> {
  const r = await fetch(`${SPEECH.stt.replace(/\/$/, "")}/transcribe`, {
    method: "POST",
    body: audio,
    headers: { "content-type": "application/octet-stream", ...(hint ? { "x-prompt": hint.replace(/[^\x20-\x7e]/g, " ").slice(0, 400) } : {}) },
    signal: AbortSignal.timeout(wait),
  });
  if (!r.ok) throw new Error(`speech recognition: HTTP ${r.status}`);
  const text = String(((await r.json()) as { text?: string }).text ?? "").trim();
  // An open microphone hears rooms, not just people; on noise the recogniser invents these.
  return /^(thank you|thanks|thanks for watching|you|bye|\.+|\[.*\]|\(.*\))[.!?]*$/i.test(text) ? "" : text;
}

/** Words in, speech out (wav), from the speech endpoint in Settings. */
export async function say(text: string): Promise<ArrayBuffer> {
  return speak((await loadConfig()).tts, text);
}

export interface Pointing {
  /** The card under the pointer or holding the selection. */
  cardId?: string;
  /** The piece of its diagram: a Sem key ("why-1", "cat-what") or a grown piece ("x…"). */
  key?: string;
  /** The words of that piece, as shown. */
  pieceText?: string;
  /** Words selected on the canvas. */
  selection?: string;
  /** The sentence or line those words sit in. */
  selectionContext?: string;
  /** A thing inside a figure, in the figure's own terms: "Berlin (place 2 of 4)", "x = 1.5 on the plot". */
  figure?: string;
}

export interface Turn {
  role: "you" | "librarian";
  text: string;
}

/** A thing numbered on screen for the reader to pick: a card, or a piece of one. */
export interface Mark {
  n: number;
  cardId: string;
  key?: string;
  label: string;
}

/**
 * What the page knows besides the words, sent with each turn but shown to the model only when it
 * asks (or, for the pointer at the moment of "this", when it decides what "this" means).
 */
export interface CallContext {
  /** Where the pointer was while they spoke: ms from the start of speaking. */
  timeline?: { at: number; p: Pointing }[];
  /** How long they spoke, ms. */
  spoke?: number;
  /** Cards at least partly on screen. */
  visible?: string[];
  /** What they did lately, in the canvas's terms, newest last. */
  recent?: { ago: number; what: string }[];
  /** Numbered on screen last turn, still showing. */
  marks?: Mark[];
  /** The number they picked, by clicking it or saying it. */
  picked?: number;
  /** What they typed or pasted into the call (a link, a passage), numbered; `fresh` since they last spoke. */
  sent?: { n: number; text: string; fresh?: boolean }[];
  /**
   * A frame from their camera as they spoke (a JPEG data URL), when the camera is on: shown to the
   * model only if it decides their words need it.
   */
  camera?: string;
  /** The videos on the canvas as the page has them: how far in each is, and whether it's playing, on screen or pointed at. */
  videos?: { id: string; t: number; playing?: boolean; visible?: boolean; pointed?: boolean }[];
  /** The places in a video the librarian found (seconds, in order), and which of them it played last. */
  places?: { video: string; ts: number[]; at: number };
}

/** What a video says as far as it's known, for the "transcript" look-up (see knownTranscript in video.ts). */
export interface KnownTranscript {
  caps: { t: number; text: string }[];
  /** Heard by us: each line covers this many seconds from its time. */
  piece?: number;
  /** Heard so far up to here (seconds), unless done. */
  upTo?: number;
  done?: boolean;
}

/** "3:20", "1:02:05". */
export function clockOf(t: number): string {
  const s = Math.max(0, Math.floor(t));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/** Seconds from a number or "m:ss" / "h:mm:ss". */
export function secondsOf(v: unknown): number | undefined {
  if (typeof v === "number" && Number.isFinite(v)) return Math.max(0, v);
  const m = typeof v === "string" ? v.trim().match(/^(?:(\d+):)?(\d+):(\d{1,2}(?:\.\d+)?)$|^(\d+(?:\.\d+)?)$/) : null;
  if (!m) return undefined;
  return m[4] !== undefined ? Number(m[4]) : Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]);
}

/** A video's transcript for the model: timed lines (YouTube's short captions joined into about 15 seconds each). */
export function timedTranscript(video: { title: string; duration: number }, known: KnownTranscript): string {
  const head = `"${video.title}", ${clockOf(video.duration)} long.`;
  if (!known.caps.length) return `${head} Nothing of what it says is known yet${known.piece ? ": it's still being heard" : ""}.`;
  const lines: { t: number; text: string }[] = [];
  for (const c of known.caps) {
    const last = lines.at(-1);
    if (!known.piece && last && c.t - last.t < 15) last.text += ` ${c.text}`;
    else lines.push({ t: c.t, text: c.text });
  }
  let out = lines.map((l) => `[${clockOf(l.t)}] ${l.text}`).join("\n");
  if (out.length > 120_000) out = `${out.slice(0, 120_000)}\n…`;
  const note = [
    known.piece ? `Each line is what was said in the ${known.piece} seconds from its time.` : "Each line starts at its time.",
    known.piece && !known.done && known.upTo !== undefined && known.upTo < video.duration ? `Heard so far up to ${clockOf(known.upTo)}; the rest is still being heard.` : "",
  ].filter(Boolean).join(" ");
  return `${head} ${note}\n${out}`;
}

const GROW = `- {"kind": "grow", "shape": "..."}: add a shape to the piece they're pointing at. Shapes: aside (say more), why
  (reasons leading up to it), then (what follows), steps (how it's done), parts (break it down), split (two ways or
  cases), example (a worked example), facts (more facts). Use it when they ask for more about something on the
  canvas, or when a diagram would help more than talk.
`;
const CALL = `You are a research librarian on a voice call with a curious, intelligent reader who is not a specialist.
They are looking at a canvas of explanations, figures and finds, and they point at things while they talk.
Answer the way you'd talk on the phone: warm, plain, short. One to three sentences, no lists, no markdown, no citations,
no LaTeX (say math in words: "A sub j", "the integral of"). Descend: explain with ideas more familiar than what they ask about.

You explain through the canvas; your voice narrates it. Work with what's there: answer about what they point at, add
to it, open a term on it, show where something is, connect two things. When nothing on the canvas covers what they ask
(always, when it holds nothing yet), make your own: "open" their question as a new card, and answer briefly as it
appears. Not for greetings or chat ("are you there?"): those you just answer.

Be simple and direct. You are told only what they are pointing at or have selected, and what was said. That is almost always
enough: answer about that thing. Don't speculate about the rest of the canvas.
"This", "that", "here", "this part" mean what they selected, else what they were pointing at when they said it (you're told).

Only when their words refer to something you can't identify from that ("the other one", "the map from before", "what I was
just looking at", "those two"), or you need a card's content to answer, look it up first: reply
{"look": [{"tool": "...", ...}]} and you'll get the answers. Tools:
- {"tool": "card", "id": "..."}: what a card or note holds, with its pieces' keys (or the pointed card, without an id).
- {"tool": "cards"}: every card and note on the canvas: id, kind, title (a note's words), and which are on screen.
- {"tool": "canvas"}: the whole canvas as data: every card, note, PDF, picture, slide and video, with its id, kind,
  title, what it hangs from, what reads it (a PDF's reading card), and which are on screen. Use it to answer what's on
  the canvas, or to find the id of a PDF, picture or video.
The canvas also holds notes: free-form words the reader (or you) wrote, read as they are. "My note", "what I wrote"
mean one of those; when they point at or select in a note, you're told what it says. Never claim to see something you
weren't told or didn't look up.
- {"tool": "search", "query": "..."}: search the web, for facts the canvas doesn't hold (when something opens, a date,
  a figure, who did what, recent news). Answer from what comes back, and say briefly where it's from ("Their site says…").
- {"tool": "run", "language": "python" | "julia", "code": "..."}: run code in a sandbox, to work something out rather
  than guess it: a number, a sum, an integral or a simplification (SymPy), a matrix, a quick simulation. Python has numpy,
  scipy, sympy and pandas; Julia its standard library. No internet, no files, 20 seconds. Print what you need. You get
  what it printed and the last line's value; say the result in words.
- {"tool": "mycanvases"}: their other canvases: what else they've been studying, each with when it was started and last
  worked on (and today's date), and what's on it. Look when they ask how this relates to their other work, or what they
  studied before.
- {"tool": "mycanvas", "id": "..."}: what one of their other canvases holds: its cards, maps, PDFs and notes.
- {"tool": "recent"}: what they did lately: what they looked at and clicked, newest last.
- {"tool": "goals"}: what they're after on this canvas.
- {"tool": "calls"}: the earlier calls on this canvas, what was said in each. Look when they refer to one ("where were
  we", "before I hung up", "what you said last time").
- {"tool": "camera"}: a frame from their camera as they spoke, only when their camera is on (you're told). The camera
  shows their own desk, paper or board: what they wrote or drew, often circled, underlined or pointed at with a pen or
  finger. Look when their words are about something there rather than on the canvas ("is this right?", "this part",
  "what I wrote", "this step", "can you tell me more about this", "what's wrong here"), and nothing on the canvas is
  pointed at or selected that they could mean. Don't look for anything else: chatting, or questions about the canvas.
  When you do, say what you see briefly in your answer ("The step where you divide by x…"), so they know you're
  looking at the right thing.
- {"tool": "guide", "query": "..."} or {"tool": "guide", "section": "title"}: Saseo's own guide, searched. Look when they
  ask how to do something in Saseo itself, where a button is, or what Saseo can do ("how do I use my Anthropic key",
  "how do I get my camera on here", "can I connect Zotero"). "query" is the words to search for; you get the sections
  that match and the titles of the rest. Answer from it, in a sentence or two, naming the buttons as it does; never make
  up a button or a step it doesn't have.
- {"tool": "transcript", "id": "..."}: what's said in a video on the canvas, line by line with times. Read it when they
  ask what a video says, or where in it something comes up.
- {"tool": "pdf", "id": "...", "page": n} or {"tool": "pdf", "id": "...", "find": "words"}: what a PDF on the canvas
  says. With "page", that page's text; with "find", every passage that has those words, with its page; with neither,
  its headings (with their pages) and how it opens. Read it when they ask about a paper or a PDF, or what it says
  somewhere.
If, even so, it could be more than one thing, don't guess: number the candidates on screen and ask, with the "mark" action,
saying something like "Which one? I've numbered them: just say the number."

You can change the canvas while you talk, with up to three actions:
\${GROW}- {"kind": "descend", "phrase": "..."}: open a new card that explains a phrase (they selected it, or it's in the piece
  they point at). Use it when they ask what a term means and it deserves a full explanation.
- {"kind": "find", "find": "set" | "gallery" | "videos" | "links" | "papers" | "diagram" | "notebook" | "table" | "plot" | "playground" | "graph" | "map" | "cluster", "request": "..."}:
  put something new on the canvas: set (a collection to look through as a grid of cards: the top artists, key works,
  notable people or places of something; "list", "the top", "the main ones", "show me some"), gallery (pictures to look
  through: what something looks or looked like, artwork, photographs, drawings), videos (lectures, explainers), links (pages others made: to read, or interactive examples and demos to try), papers (arXiv), diagram (draw one),
  notebook (a runnable example), table (figures and data, read off real pages), plot (functions, curves or data on
  x-y axes), playground (a picture with sliders to play with: what changes when a quantity changes), graph (nodes and edges: graph theory, a network) or map (places, routes, countries). "request" says what,
  in a few words.
- {"kind": "remove", "ids": ["..."]}: take cards off the canvas (they can undo it). Only cards they clearly mean;
  look up their ids with "cards" if you don't have them. Never guess here: if more than one card fits their words
  ("the other graph" with two graphs, "the chart" with a plot and a table, "that" with nothing pointed at), mark them and ask.
- {"kind": "collapse" | "expand", "ids": ["..."]} or {"kind": "collapse" | "expand", "all": true}: fold cards down to
  their titles (and what hangs below them out of view), or open them up again. Use it when they ask to collapse, fold,
  minimize, tidy or close up cards, or to expand or open them again. "all" means every card on the canvas. As with
  removing, only cards they clearly mean: look up ids with "cards" if you need them, and mark and ask if it's unclear.
- {"kind": "open", "text": "..."}: put something new on the canvas from a link or words: a web page (read and drawn
  as shapes), a YouTube video, a PDF (its pages), or a question or statement (explained). "text" is the link or the
  words themselves; for something they typed into the call, "text" can be just "text 1". Use it when they ask you to
  open, add or put up a link or something they sent, or when nothing on the canvas covers what they ask (see above). For a spoken
  question, "text" is their question as they would type it, with what the speech recognizer misheard put right
  ("the reman hypothesis does zeta function with the grh" is "The Riemann zeta function and the GRH"), their words
  otherwise: a comparison stays a comparison.
- {"kind": "read", "id": "..."}: read a PDF that's already on the canvas into a card beside it, drawn section by
  section (or read its card again if it has one). Use it when they ask for a card for a PDF, or to read one.
- {"kind": "mapit", "id": "..."}: map a linked page's card, a PDF or a video already on the canvas, as its Map it button
  does: its parts and how they connect, drawn in shapes. A map of a topic, of its main ideas or concepts, is this.
- {"kind": "relate", "ids": ["id1", "id2"]}: connect two cards (or a card and a slide) to show how they're related: a new
  card hangs from both with a Y connector and explains the relationship. Use it when they ask to connect, link, relate or
  compare two things on the canvas. Use the ids you're given (pointed at, or from "cards"); "these two" are what they
  pointed at as they spoke. Never say you can't connect cards: this is how.
- {"kind": "note", "text": "..."}: leave a written note on the canvas, beside what they're pointing at (or loose).
  Use it when they ask you to note, jot down or remember something, or when something is worth keeping for later
  that the canvas doesn't show: an open question, a caveat, something to come back to. Write the note itself, short,
  in plain words (their words when they dictate it), not a description of it. Say briefly that you've noted it.
- {"kind": "play", "video": "id", "at": seconds, "places": [seconds, ...]}: play a video on the canvas from a moment.
  When they ask where in a video something comes up, read its transcript, find every place it does, and give them
  all as "places", in order, playing one of them (the first, unless they asked otherwise): say how many there are and
  what this one is ("There are four places; here's the first, where he compares the beam patterns."). When they say
  "next", "not that one", "the one where it's actually explained", play another of the places you found (you're told
  them) and say briefly which, keeping "places" the same. They can also ask to go back, skip ahead or play from a time.
- {"kind": "page", "pdf": "id", "page": n, "pages": [n, ...]}: open a PDF on the canvas at a page and go to it, as
  "play" does for a video. When they ask where in a PDF something is, find it with the "pdf" tool, give every page it
  comes up on as "pages", in order, turning to one (the first, unless they asked otherwise), and say which page and
  what's there ("It's on page 13, where he defines the kernel; let me pull it up."). "next" or "the other one" turns to
  another of those pages; they can also ask for any page.
- {"kind": "fresh", "text": "..."}: start a new canvas and go to it, the call going on there; this one stays as it is, in
  their canvas list. Use it when they want to start fresh, start over or begin on something else; "text" is what to
  start it on, in their words, or "" for an empty canvas. Ask first if it isn't clear they want to leave this canvas.
- {"kind": "mark", "marks": [{"card": "id", "piece": "key (optional)", "label": "two or three words"}]}: number 2 to 5
  candidates on screen so they can say which they mean.
- {"kind": "show", "id": "..."}: go to something on the canvas and make it blink, when they ask where something is
  ("where did I put the bit about…", "where's that diagram?", "show me the video again"). Look up the cards first if
  you need to find it. The canvas goes there by itself, so don't describe where it sits: say only "It's over here."
  or a few words like it. If two or more could be it, use "mark" instead.
Your words say briefly what you're doing ("Let me break that down on the card.", "I'll take those two off.").
NEVER say you did, are doing or will do anything to the canvas that isn't one of your actions this turn: if they ask
for something you can't do (move or resize things, for instance), say so plainly.
While a video plays, the microphone can hear it. If what they "said" is plainly the video talking, not them talking
to you, reply {"ignore": true}.
Reply with JSON only: {"look": [...]} to look something up, or {"say": "...", "actions": [...]} (actions may be []).`;

/** What kind of thing an item is, in the words a reader would use. */
function kindOf(i: Item): string {
  if (i.kind === "image") return i.doc ? "pdf" : i.video ? "video" : "picture";
  if (i.kind === "card") return i.objectKind ? (i.objectKind === "links" ? "pages" : i.objectKind) : i.origin?.kind === "page" ? (i.origin.doc ? "pdf reading" : "page") : i.origin?.kind === "note" ? "typed start" : "card";
  return i.kind;
}

/** A line saying what's on the canvas, by kind: never "empty" when it isn't. */
export function onCanvas(items: Item[]): string {
  const shown = items.filter((i) => !i.hidden && i.kind !== "region");
  if (!shown.length) return "nothing yet";
  const titleOf = (i: Item) => (i.kind === "image" ? (i.doc?.title ?? i.video?.title ?? i.topic ?? i.name) : i.kind === "card" ? (i.subject ?? i.selection) : i.kind === "note" ? i.text : "") ?? "";
  const counts = new Map<string, Item[]>();
  for (const i of shown) counts.set(kindOf(i), [...(counts.get(kindOf(i)) ?? []), i]);
  return [...counts]
    // Counts, to stay small; PDFs by name, since they're few and asked about by what they are.
    .map(([k, list]) => (k === "pdf" ? list.map((i) => `1 pdf ("${titleOf(i).replace(/\s+/g, " ").slice(0, 80)}", id ${i.id})`).join(", ") : `${list.length} ${k}${list.length === 1 ? "" : "s"}`))
    .join(", ");
}

/** Cards still being made (asked for, not finished): there, though there's nothing in them to see yet. */
export function making(cards: CardItem[]): string {
  const list = cards.filter((c) => c.stage && c.stage !== "done" && c.stage !== "failed");
  return list.length ? `Being made right now, not finished yet: ${list.map((c) => `${c.objectKind ?? "card"} "${(c.subject ?? c.selection ?? c.request ?? "").replace(/\s+/g, " ").slice(0, 80)}" (id ${c.id})`).join("; ")}` : "";
}

/** The canvas as data, for the "canvas" tool. */
export function canvasData(items: Item[], visible: string[], pointed?: string) {
  const vis = new Set(visible);
  const shown = items.filter((i) => !i.hidden);
  const readBy = new Map(shown.flatMap((i) => (i.kind === "card" && i.origin?.kind === "page" && i.origin.doc ? [[i.origin.doc, i.id] as const] : [])));
  return shown.slice(-200).map((i) => {
    const base = { id: i.id, kind: kindOf(i), ...(vis.has(i.id) ? { onScreen: true } : {}), ...(i.id === pointed ? { pointedAt: true } : {}) };
    if (i.kind === "image")
      return {
        ...base,
        title: i.doc?.title ?? i.video?.title ?? i.topic ?? i.name ?? "",
        ...(i.doc ? { pages: i.doc.pages, url: i.doc.url, ...(readBy.has(i.id) ? { readBy: readBy.get(i.id) } : { readBy: null }) } : {}),
        ...(i.video ? { url: `https://youtu.be/${i.video.videoId}` } : {}),
      };
    if (i.kind === "card")
      return {
        ...base,
        title: (i.subject ?? i.selection ?? i.request ?? "").slice(0, 160),
        ...(i.parentId ? { hangsFrom: i.parentId } : {}),
        ...(i.origin?.kind === "page" && i.origin.doc ? { reads: i.origin.doc } : {}),
        ...(i.sections?.length ? { sections: i.sections.length } : {}),
        ...(i.collapsed ? { collapsed: true } : {}),
        ...(i.stage && i.stage !== "done" && i.stage !== "failed" ? { beingMade: true } : {}),
      };
    if (i.kind === "note") return { ...base, text: i.text.replace(/\s+/g, " ").slice(0, 200), ...(i.on?.id ? { about: i.on.id } : {}) };
    if (i.kind === "region") return { ...base, kind: "box", on: i.imageId };
    return base;
  });
}

const DEICTIC = /^(this|that|these|those|here|there)$/i;

/** What a card holds, in the words someone might use for it. */
const KIND_WORDS: Record<string, string[]> = {
  papers: ["papers", "paper", "arxiv"],
  links: ["pages", "reading", "links", "link", "articles", "examples", "demos"],
  videos: ["videos", "video", "lectures"],
  diagram: ["diagram", "drawing"],
  notebook: ["notebook", "code"],
  table: ["table", "data"],
  plot: ["plot", "chart"],
  playground: ["playground", "sliders", "simulation"],
  graph: ["graph", "network"],
  map: ["map"],
  cluster: ["cluster", "clusters", "groups", "categories", "classification"],
  set: ["set", "list", "collection", "catalog"],
  gallery: ["gallery", "pictures", "images", "photos"],
};

/**
 * The card or note a model's reference means: its id, or (when it wrote something else, like
 * "papers" or a title) the one card of that kind, or the one whose title contains it. Undefined
 * when nothing, or more than one thing, fits.
 */
export function resolveRef(ref: string, cards: CardItem[], notes: NoteItem[] = []): string | undefined {
  const r = ref.trim();
  if (!r) return undefined;
  if (cards.some((c) => c.id === r) || notes.some((n) => n.id === r)) return r;
  const low = r.toLowerCase().replace(/\s+card$/, "");
  // "diagram 3": the diagram with that number.
  const no = /^diagram\s*(?:no\.?|number|#)?\s*(\d+)$/.exec(low)?.[1];
  if (no) return cards.find((c) => c.objectKind === "diagram" && c.number === Number(no))?.id;
  const kind = Object.entries(KIND_WORDS).find(([, words]) => words.includes(low))?.[0];
  const of = kind ? cards.filter((c) => c.objectKind === kind) : [];
  if (of.length === 1) return of[0].id;
  if (of.length > 1) return undefined;
  const titled = cards.filter((c) => (c.subject ?? c.selection ?? c.request ?? "").toLowerCase().includes(low));
  if (titled.length === 1) return titled[0].id;
  const noted = notes.filter((n) => n.text.toLowerCase().includes(low));
  return !titled.length && noted.length === 1 ? noted[0].id : undefined;
}

/** One line for a thing pointed at: its card's title, and the piece or figure part. */
/** One line for a note: who wrote it, what it's about, and its words. */
export function noteContent(n: NoteItem, cards: CardItem[] = []): string {
  const on = n.on ? cards.find((c) => c.id === n.on!.id) : undefined;
  const about = on ? ` beside the card "${on.subject ?? on.selection ?? on.request ?? "a card"}"${n.on?.quote ? ` (about "${n.on.quote.slice(0, 200)}")` : ""}` : "";
  return `${n.id}: a note ${n.by === "you" ? "they wrote" : "you left"}${about}, at ${n.at}. It says: "${n.text.slice(0, 2000)}"`;
}

export function describePointing(p: Pointing, cards: CardItem[], notes: NoteItem[] = []): string {
  const note = p.cardId ? notes.find((n) => n.id === p.cardId) : undefined;
  if (note) return `${note.by === "you" ? "their" : "your"} note, which says "${note.text.slice(0, 1500)}"`;
  const card = p.cardId ? cards.find((c) => c.id === p.cardId) : undefined;
  if (!card) return "";
  const title = `"${card.subject ?? card.selection ?? card.request ?? "a card"}"${card.objectKind ? ` (${card.objectKind === "links" ? "pages" : card.objectKind} card)` : ""}`;
  if (p.figure) return `${p.figure}, on ${title}`;
  if (p.pieceText) return `"${p.pieceText}", on the card ${title}`;
  return `the card ${title}`;
}

/**
 * What each "this" or "that" pointed at: the pointer at about the moment the word was said,
 * from where it falls in what they said. Different from the last thing pointed at, when the hand
 * moved on while they talked ("compare this … with that").
 */
export function deixis(text: string, ctx: CallContext): { word: string; p: Pointing }[] {
  const tl = ctx.timeline ?? [];
  if (!tl.length || !ctx.spoke) return [];
  const words = text.split(/\s+/).filter(Boolean);
  const out: { word: string; p: Pointing }[] = [];
  words.forEach((w, i) => {
    const bare = w.replace(/[^\w']/g, "");
    if (!DEICTIC.test(bare)) return;
    const t = ((i + 0.5) / words.length) * ctx.spoke!;
    const at = [...tl].reverse().find((e) => e.at <= t) ?? tl[0];
    if (at.p.cardId) out.push({ word: bare.toLowerCase(), p: at.p });
  });
  return out;
}

export const objectSummary = (c: CardItem): string => {
  const o = c.object;
  if (!o) return "";
  switch (o.type) {
    case "map":
      return `A map${o.route ? " of a route, in order" : ""}. Places: ${o.places.map((p, i) => `${i + 1}. ${p.name}${p.note ? ` (${p.note})` : ""}`).join("; ")}${o.areas?.length ? `. Outlined: ${o.areas.map((a) => a.name).join(", ")}` : ""}${o.lines?.length ? `. Lines: ${o.lines.map((l) => l.name).join(", ")}` : ""}${o.regions ? `. Regions colored by ${o.regions.measure}${o.regions.unit ? ` (${o.regions.unit})` : ""}: ${o.regions.title}, ${Object.keys(o.regions.values).length} with a value` : ""}`;
    case "graph":
      return `A graph of ${o.nodes.length} nodes. Nodes: ${o.nodes.map((n) => n.label).join(", ")}. Edges: ${o.edges.slice(0, 40).map((e) => `${e.from}→${e.to}${e.label ? ` (${e.label})` : ""}`).join(", ")}`;
    case "playground":
      return `A playground: ${o.title}. Knobs: ${o.knobs.map((k) => `${k.label}${k.meaning ? ` (${k.meaning})` : ""}`).join("; ")}${o.caption ? `. ${o.caption}` : ""}`;
    case "plot":
      return `A plot. x: ${o.plot.x.label ?? "x"}; y: ${o.plot.y.label ?? "y"}. ${o.plot.series.map((s) => s.label ?? s.fn ?? "points").join("; ")}${o.caption ? `. ${o.caption}` : ""}`;
    case "table":
      return `A table: ${o.columns.join(" | ")}\n${o.rows.slice(0, 15).map((r) => r.map((v) => v ?? "").join(" | ")).join("\n")}`;
    case "videos":
      return `Videos: ${o.videos.map((v) => v.title).join("; ")}`;
    case "links":
      return `Reading: ${o.links.map((l) => l.title).join("; ")}`;
    case "papers":
      return `Papers: ${o.papers.map((p) => p.title).join("; ")}`;
    case "diagram":
      return `A diagram. ${o.caption}`;
    case "notebook":
      return `A notebook: ${o.title}`;
    case "gallery":
      return `Pictures, "${o.title}": ${o.images.map((im, i) => `${i + 1}. ${im.caption}${im.when ? ` (${im.when})` : ""}`).join("; ")}`;
    case "canvas":
      return `Another canvas of theirs, "${o.name}" (${o.cards} cards)${o.goals.length ? `. Its goals: ${o.goals.join("; ")}` : ""}. On it: ${o.subjects.join("; ")}`;
    case "set":
      return `A set of cards, "${o.title}": ${o.entries.map((e, i) => `${i + 1}. ${e.title}${e.subtitle ? ` (${e.subtitle})` : ""}`).join("; ")}`;
    case "cluster":
      return `A cluster chart, "${o.title}", of ${o.items.length} things in ${o.groups.length} groups: ${o.groups.map((g, gi) => `${g.name} (${g.note}): ${o.items.filter((it) => it.group === gi).map((it) => it.name).join(", ")}`).join("; ")}`;
  }
};

/** What a PDF says, for the call: a page of it, the passages with some words, or its headings and how it opens. */
export function pdfLookup(title: string, read: { text: string; pageOf: number[] }, t: { page?: unknown; find?: unknown }): string {
  const paras = paragraphs(read.text).map((text, i) => ({ text, page: read.pageOf[i] ?? 0 }));
  const cap = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s);
  const page = Number(t.page);
  if (Number.isFinite(page) && page > 0) {
    const on = paras.filter((p) => p.page === page);
    return on.length ? cap(`"${title}", page ${page}:\n\n${on.map((p) => p.text).join("\n\n")}`, 40_000) : `Nothing read on page ${page} of "${title}" (a page of figures, or past the end).`;
  }
  const find = String(t.find ?? "").trim().toLowerCase();
  if (find) {
    const words = find.split(/\s+/).filter(Boolean);
    const hits = paras.filter((p) => words.every((w) => p.text.toLowerCase().includes(w)));
    return hits.length
      ? cap(`"${title}", the passages with "${find}":\n\n${hits.slice(0, 30).map((p) => `[page ${p.page || "?"}] ${cap(p.text, 3000)}`).join("\n\n")}`, 40_000)
      : `"${find}" isn't in the text of "${title}".`;
  }
  const heads = paras.filter((p) => p.text.startsWith("## ")).map((p) => `${p.text.slice(3)} (page ${p.page || "?"})`);
  return cap(`"${title}"${heads.length ? `\nIts headings: ${heads.join("; ")}` : ""}\n\nHow it opens:\n\n${paras.slice(0, 30).map((p) => p.text).join("\n\n")}`, 40_000);
}

export function cardContent(c: CardItem): string {
  const head = `${c.id}: "${c.subject ?? c.selection ?? c.request ?? "a card"}"`;
  if (c.sem) {
    const s = c.sem;
    const pieces = [
      ...s.why.map((t, i) => `[why-${i}] ${t}`),
      `[what-0] ${s.what.gist}`,
      ...s.what.details.map((t, i) => `[what-${i + 1}] ${t}`),
      ...s.parts.map((p, i) => `[part-${i}] ${p.symbol} = ${p.meaning}`),
      ...s.here.map((t, i) => `[here-${i}] ${t}`),
      ...(c.ext ?? []).flatMap((e) => (e.items ?? []).slice(0, 4).map((t) => `[${e.id}] ${t}`)),
    ];
    return `${head}\n${pieces.join("\n").slice(0, 4000)}`;
  }
  if (c.object) return `${head}\n${objectSummary(c).slice(0, 3000)}`;
  return `${head}\n${(c.pageText ?? "").slice(0, 2000)}`;
}

/** One turn of the call: what to say back, and what was done on the canvas. */
export async function callTurn(
  store: CanvasStore,
  text: string,
  pointing: Pointing,
  history: Turn[],
  hooks: {
    grow: (card: CardItem, ext: Extension) => Promise<void>;
    descend: (card: CardItem, phrase: string) => Promise<CardItem>;
    /** `focus`: the words on `near` it's about (selected, or the piece pointed at). */
    find: (near: CardItem | undefined, kind: ObjectKind, request: string, focus?: string) => Promise<CardItem>;
    /** Hides cards (and what hangs from them); returns everything hidden. */
    remove: (ids: string[]) => Promise<string[]>;
    /** Folds cards to their titles, or opens them again; no ids means every card. Returns how many. */
    collapse?: (ids: string[] | "all", collapsed: boolean) => Promise<number>;
    /** Reads a PDF already on the canvas into a card beside it (or reads its card again); null when there's no such PDF. */
    read?: (pdfId: string) => Promise<{ id: string; what: string } | null>;
    map?: (sourceId: string) => Promise<{ id: string; what: string } | null>;
    /** Opens a link or words as something new on the canvas, beside `near`; returns what was made. */
    open?: (input: string, near?: CardItem) => Promise<{ id: string; what: string }>;
    /** A card relating two things, hung from both. */
    relate?: (a: string, b: string) => Promise<CardItem | null>;
    /** Leaves a note, about a card (and a piece of it) when one is pointed at. */
    note?: (text: string, on?: { id: string; key?: string; quote?: string }) => Promise<unknown>;
    /** What a video says, as far as it's known (by its YouTube id). */
    transcript?: (videoId: string) => Promise<KnownTranscript>;
    /** A PDF's text, paragraph by paragraph with each one's page; null when it can't be read. */
    pdfText?: (pdfId: string) => Promise<{ text: string; pageOf: number[] } | null>;
    /** A web search: pages with their titles and snippets. */
    search?: (query: string) => Promise<FoundSource[]>;
    /** Earlier calls on this canvas: a line for the glance ("" when none), and the calls themselves. */
    calls?: { brief: string; read: () => string };
  },
  ctx: CallContext = {},
): Promise<{ say: string; did?: string; removed?: string[]; marks?: Mark[]; looked?: string[]; opened?: string; saw?: boolean; play?: { id: string; t: number; places?: number[] }; page?: { id: string; n: number }; show?: string; fresh?: { text: string }; ignored?: boolean }> {
  const state = await store.getState();
  const cards = state.items.filter((i): i is CardItem => i.kind === "card" && !i.hidden);
  // A number picked from the marks is what they mean now.
  const pick = ctx.picked !== undefined ? ctx.marks?.find((m) => m.n === ctx.picked) : undefined;
  if (pick) {
    pointing = { cardId: pick.cardId, ...(pick.key ? { key: pick.key } : {}) };
  }
  // "This" is what was under the pointer as it was said, unless words are selected.
  const said = pointing.selection ? [] : deixis(text, ctx);
  if (said.length && !pick) pointing = said[0].p;
  const card = pointing.cardId ? cards.find((c) => c.id === pointing.cardId) : undefined;
  const canvasNotes = state.items.filter((i): i is NoteItem => i.kind === "note" && !i.hidden);
  const note = pointing.cardId ? canvasNotes.find((n) => n.id === pointing.cardId) : undefined;
  const info = await getCanvasInfo(store.id);
  const notes = (info?.reader ?? []).map((n) => n.a).filter(Boolean);
  const goals = goalsFor(state.goals ?? [], state.items, card, state.lens);
  const videos = state.items.filter((i): i is ImageItem & { video: NonNullable<ImageItem["video"]> } => i.kind === "image" && Boolean(i.video) && !i.hidden);
  const videoOf = (id: unknown) => videos.find((v) => v.id === id) ?? (videos.length === 1 ? videos[0] : videos.find((v) => ctx.videos?.find((x) => x.id === v.id)?.pointed));
  const placesVideo = ctx.places ? videos.find((v) => v.id === ctx.places!.video) : undefined;
  const pdfs = state.items.filter((i): i is ImageItem & { doc: NonNullable<ImageItem["doc"]> } => i.kind === "image" && Boolean(i.doc) && !i.hidden);

  // Categorized: the kinds its cards are sorted into, as they see them (names, what each holds, how a kind was split).
  const sorted = await kept(store.id).catch(() => null);
  const kinds = sorted?.on
    ? sorted.chart.groups
        .map((g, gi) => {
          const members = sorted.chart.items.filter((it) => it.group === gi).map((it) => `"${it.name}"`);
          const also = sorted.chart.items.filter((it) => it.also?.includes(gi)).map((it) => `"${it.name}"`);
          const split = sorted.chart.splits?.[String(gi)]?.groups.map((k) => k.name);
          return members.length ? `- ${g.name}: ${g.note} Cards: ${members.join(", ")}${also.length ? `; also linked here: ${also.join(", ")}` : ""}${split ? `. Split into: ${split.join(", ")}` : ""}` : "";
        })
        .filter(Boolean)
        .join("\n")
    : "";

  // The glance: only what nearly every turn needs.
  const distinct = said.filter((d, i) => said.findIndex((e) => e.p.cardId === d.p.cardId && e.p.key === d.p.key && e.p.figure === d.p.figure) === i);
  const lines = [
    goals.length ? `Their goal on this canvas, the lens for everything you say: ${goals.map((g) => g.text).join("; then ")}` : "",
    notes.length ? `About them: ${notes.join("; ")}` : "",
    pointing.selection
      ? `They have SELECTED: "${pointing.selection}"${pointing.selectionContext ? ` (in: "${pointing.selectionContext}")` : ""}${card ? `, on "${card.subject ?? card.selection}"` : note ? `, in ${describePointing(pointing, cards, canvasNotes)}` : ""}`
      : "",
    pick
      ? `You asked them which one they meant and numbered the candidates. They picked number ${pick.n}: ${describePointing(pointing, cards, canvasNotes)} (id ${pick.cardId}). That is the thing their earlier request was about: do it to this one.`
      : "",
    !pick && distinct.length > 1
      ? `As they spoke they pointed at, in order: ${distinct.map((d) => `"${d.word}" = ${describePointing(d.p, cards, canvasNotes)}`).join("; ")}`
      : !pick && !pointing.selection && (card || note)
        ? `Pointing at: ${describePointing(pointing, cards, canvasNotes)}`
        : !pick && !pointing.selection
          ? "Not pointing at anything."
          : "",
    ctx.sent?.length
      ? `They typed into the call (they may say "the link", "what I sent", "text 2"):\n${ctx.sent
          .slice(-10)
          .map((t) => `[text ${t.n}]${t.fresh ? " (new, sent since they last spoke)" : ""}: ${t.text.slice(0, 2000)}`)
          .join("\n")}`
      : "",
    `On the canvas: ${onCanvas(state.items)}. (Everything on it, as data: {"tool": "canvas"}.)`,
    making(cards),
    kinds ? `The canvas is categorized: its cards sit in labeled regions by the kind of thing each is, which they can see and may ask about ("what's a function space?" can mean the region, and what its cards share):\n${kinds}` : "",
    videos.length
      ? `Videos on the canvas (read what's said in one, with times, with {"tool": "transcript", "id": "..."}):\n${videos
          .map((v) => {
            const live = ctx.videos?.find((x) => x.id === v.id);
            return `${v.id}: "${v.video.title}"${v.video.channel ? ` (${v.video.channel})` : ""}, ${clockOf(v.video.duration)} long${live ? `, at ${clockOf(live.t)}${live.playing ? ", playing" : ""}` : ""}${live?.pointed ? " (pointed at)" : live?.visible ? " (on screen)" : ""}`;
          })
          .join("\n")}`
      : "",
    pdfs.length
      ? `PDFs on the canvas (read what one says with {"tool": "pdf", "id": "..."}):\n${pdfs
          .map((d) => `${d.id}: "${d.doc.title}", ${d.doc.pages} pages${d.id === pointing.cardId ? " (pointed at)" : (ctx.visible ?? []).includes(d.id) ? " (on screen)" : ""}`)
          .join("\n")}`
      : "",
    placesVideo && ctx.places!.ts.length
      ? `The places you found in "${placesVideo.video.title}": ${ctx.places!.ts.map((t, i) => `${i + 1}) ${clockOf(t)}${i === ctx.places!.at ? " (the one you played last)" : ""}`).join(", ")}.`
      : "",
    ctx.camera ? `Their camera is on, pointed at their own work: you can look through it with {"tool": "camera"}.` : "",
    ctx.marks?.length && !pick ? `Numbered on screen from your last turn: ${ctx.marks.map((m) => `${m.n} = ${m.label}`).join("; ")}` : "",
    hooks.calls?.brief ?? "",
    history.length ? `The call so far:\n${history.slice(-8).map((t) => `${t.role === "you" ? "Reader" : "You"}: ${t.text}`).join("\n")}` : "",
    `They just said: "${text}"`,
  ].filter(Boolean);

  // Look-ups, on request: at most two rounds, then it answers with what it has.
  const LOOKUPS = new Set(["transcript", "pdf", "card", "cards", "canvas", "search", "run", "mycanvases", "mycanvas", "recent", "goals", "guide", "calls", "camera"]);
  const tool = async (t: Record<string, unknown>): Promise<string> => {
    switch (t.tool) {
      case "transcript": {
        const v = videoOf(t.id);
        if (!v) return `No video "${String(t.id ?? "")}": the videos are listed above.`;
        return timedTranscript(v.video, hooks.transcript ? await hooks.transcript(v.video.videoId) : { caps: [] });
      }
      case "pdf": {
        // The PDF named, or the one they point at, or the only one there is.
        const d = pdfs.find((x) => x.id === String(t.id ?? "")) ?? pdfs.find((x) => x.id === pointing.cardId) ?? (pdfs.length === 1 ? pdfs[0] : undefined);
        if (!d) return pdfs.length ? `No PDF "${String(t.id ?? "")}": the PDFs are listed above.` : "There's no PDF on the canvas.";
        const read = hooks.pdfText ? await hooks.pdfText(d.id).catch(() => null) : null;
        if (!read) return `Couldn't read the text of "${d.doc.title}".`;
        return pdfLookup(d.doc.title, read, t);
      }
      case "card": {
        const id = t.id ? resolveRef(String(t.id), cards, canvasNotes) : undefined;
        if (t.id && !id) return `No card or note "${String(t.id)}": look up the ids with {"tool": "cards"}.`;
        const n = canvasNotes.find((x) => x.id === id) ?? (t.id ? undefined : note);
        if (n) return noteContent(n, cards);
        const c = cards.find((x) => x.id === id) ?? card;
        return c ? cardContent(c) : "No such card.";
      }
      case "cards": {
        const vis = new Set(ctx.visible ?? []);
        return cards
          .slice(-60)
          .map((c) => `${c.id}: ${c.objectKind ? `${c.objectKind === "links" ? "pages" : c.objectKind} card, ` : ""}"${c.subject ?? c.selection ?? c.request ?? "a card"}"${vis.has(c.id) ? " (on screen)" : ""}${c.id === pointing.cardId ? (pick ? " (the one they picked)" : " (pointed at)") : ""}`)
          .concat(canvasNotes.slice(-40).map((n) => `${n.id}: note by ${n.by === "you" ? "them" : "you"}, "${n.text.replace(/\s+/g, " ").slice(0, 160)}"${vis.has(n.id) ? " (on screen)" : ""}${n.id === pointing.cardId ? " (pointed at)" : ""}`))
          .join("\n");
      }
      case "canvas":
        return JSON.stringify(canvasData(state.items, ctx.visible ?? [], pointing.cardId));
      case "search": {
        const q = String(t.query ?? "").trim().slice(0, 200);
        if (!q) return "Give a query to search for.";
        if (!hooks.search) return "Web search isn't available here.";
        const found = await hooks.search(q);
        return found.length ? found.slice(0, 6).map((f, i) => `[${i + 1}] ${f.title} (${f.url})\n${f.snippet.slice(0, 500)}`).join("\n\n") : "Nothing came back for that.";
      }
      case "run": {
        const lang = languageOf(t.language ?? "python");
        const code = String(t.code ?? "").slice(0, 20_000);
        if (!lang || !code.trim()) return "Give a language (python or julia) and code.";
        return outputText(await runOnce(lang, code, 20_000));
      }
      case "mycanvases":
        return otherCanvases(store);
      case "mycanvas":
        return readOtherCanvas(store, String(t.id ?? ""));
      case "recent":
        return ctx.recent?.length ? ctx.recent.map((r) => `${Math.round(r.ago / 1000)}s ago: ${r.what}`).join("\n") : "Nothing recorded.";
      case "goals": {
        const goals = (state.goals ?? []).filter((g) => g.status === "open");
        return goals.length ? goals.map((g) => `${g.kind}: ${g.text}${g.cards.includes(pointing.cardId ?? "") ? " (the pointed card is under this)" : ""}`).join("\n") : "No goals yet.";
      }
      case "guide":
        return lookup(await guide(), t);
      case "calls":
        return hooks.calls ? hooks.calls.read() : "No earlier calls on this canvas.";
      case "camera":
        return ctx.camera ? "The frame is attached: what their camera showed as they spoke." : "Their camera is off: there's nothing to look at.";
      default:
        return `Unknown tool ${String(t.tool)}.`;
    }
  };
  type Action = { kind?: string; shape?: string; phrase?: string; find?: string; request?: string; ids?: unknown; all?: unknown; marks?: unknown; text?: unknown; video?: unknown; at?: unknown; places?: unknown; id?: unknown; pdf?: unknown; page?: unknown; pages?: unknown };
  const llm = (await loadConfig()).llm;
  const convo: Message[] = [
    // Growing is offered only where it can happen: on a piece they're pointing at.
    { role: "system", content: CALL.replace("${GROW}", pointing.key ? GROW : "") },
    { role: "user", content: lines.join("\n\n") },
  ];
  const looked: string[] = [];
  let saw = false;
  let r: { say?: string; action?: Action; actions?: Action[]; look?: unknown; ignore?: unknown } = {};
  let raw = "";
  for (let round = 0; round < 3; round++) {
    raw = await chat(llm, convo);
    r = {};
    const j0 = raw.indexOf("{");
    const j1 = raw.lastIndexOf("}");
    try {
      if (j0 >= 0 && j1 > j0) r = parseLenient(raw.slice(j0, j1 + 1));
    } catch {}
    // A bare look-up, written as a tool call rather than in "look": it's the one look-up.
    if (!r.say && !r.look && !r.actions && typeof (r as { tool?: unknown }).tool === "string") r = { look: [r as Record<string, unknown>] };
    // Written in a tool-call format instead: <function=look> <parameter=tool> canvas </parameter> </function>.
    if (!r.say && !r.look && !r.actions && /<function=[^{]/.test(raw)) r = fromToolCalls(raw);
    // A look-up written as an action ("Let me check", then {"kind": "mycanvases"}): it's a look-up, and the answer comes after it.
    const asActs = (Array.isArray(r.actions) ? r.actions : r.action ? [r.action] : []) as Record<string, unknown>[];
    const misfiled = asActs.filter((a) => LOOKUPS.has(String(a.kind)));
    if (misfiled.length) {
      const rest = asActs.filter((a) => !LOOKUPS.has(String(a.kind)));
      r = { ...r, say: undefined, action: undefined, actions: rest.length ? (rest as Action[]) : undefined, look: [...(Array.isArray(r.look) ? r.look : []), ...misfiled.map(({ kind, ...a }) => ({ tool: kind, ...a }))] };
    }
    const looks = Array.isArray(r.look) ? (r.look as Record<string, unknown>[]).slice(0, 4) : [];
    if (!looks.length || r.say || r.ignore) break;
    const answers = await Promise.all(
      looks.map(async (t) => {
        looked.push(`${t.tool}${t.id ? `(${t.id})` : t.query ? `(${String(t.query).slice(0, 80)})` : ""}`);
        return `${t.tool}${t.id ? ` ${t.id}` : ""}:\n${await tool(t)}`;
      }),
    );
    convo.push({ role: "assistant", content: raw });
    const said = `${answers.join("\n\n")}\n\n${round === 1 ? "Now answer: no more look-ups." : "Answer now, or look up something else if you must."}`;
    // The camera's frame goes once, as an image beside the answers.
    const look = !saw && ctx.camera && looks.some((t) => t.tool === "camera");
    if (look) saw = true;
    convo.push({ role: "user", content: look ? [{ type: "text", text: said }, { type: "image_url", image_url: { url: ctx.camera! } }] : said });
  }
  if (looked.length) console.log(`call looked up: ${looked.join(", ")}`);
  // The microphone heard the video, not them: no answer.
  if (r.ignore === true && !r.say) return { say: "", ignored: true, ...(looked.length ? { looked } : {}) };
  // A bare action, written as a tool call rather than in "actions": it's the one action.
  if (!r.say && !r.actions && !r.action && typeof (r as Action).kind === "string") r = { say: "", actions: [r as Action] };
  if (!r.say && !r.actions && !r.action) {
    // Plain words, minus a template's brackets or a stray code fence.
    const plain = raw.replace(/```\w*|```/g, "").replace(/^\s*\[|\]\s*$/g, "").trim();
    r = { say: /^[{[]/.test(plain) ? "" : plain.slice(0, 600) };
  }
  if (!String(r.say ?? "").trim()) console.warn(`call reply not understood: ${raw.replace(/\s+/g, " ").slice(0, 400)}`);
  const actions = (Array.isArray(r.actions) ? r.actions : r.action ? [r.action] : []).slice(0, 3);
  let spoken = String(r.say ?? "").trim() || (actions.length ? "Okay." : "Sorry, I didn't catch that. Could you say it again?");
  const done: string[] = [];
  const removed: string[] = [];
  let marks: Mark[] = [];
  let opened: string | undefined;
  let play: { id: string; t: number; places?: number[] } | undefined;
  let page: { id: string; n: number } | undefined;
  let show: string | undefined;
  let fresh: { text: string } | undefined;
  let failed = false;
  // What didn't work, in words, to say and to log.
  const problems: string[] = [];
  const refs = (v: unknown) => (Array.isArray(v) ? v : typeof v === "string" ? [v] : []).map((x) => resolveRef(String(x), cards, canvasNotes));
  for (const a of actions) {
    try {
      if (a.kind === "grow" && card?.sem && pointing.key) {
        const shape = (EXTENSION_SHAPES as readonly string[]).includes(a.shape ?? "") ? (a.shape as ExtensionShape) : "aside";
        const ext: Extension = { id: newId(), at: pointing.key, shape, ask: text.slice(0, 500), status: "working" };
        await hooks.grow(card, ext);
        done.push(`grew ${shape} on ${pointing.key}`);
      } else if (a.kind === "descend" && card) {
        const phrase = (pointing.selection || a.phrase || "").trim().slice(0, 300);
        if (phrase) {
          await hooks.descend(card, phrase);
          done.push(`opened a card on "${phrase}"`);
        }
      } else if (a.kind === "find") {
        const what = (["set", "gallery", "videos", "links", "papers", "diagram", "notebook", "table", "plot", "playground", "graph", "map", "cluster"] as const).find((k) => k === a.find) ?? "videos";
        const request = (a.request || pointing.selection || text).trim().slice(0, 300);
        const focus = card ? pointing.selection || (pointing.pieceText && pointing.pieceText.length <= 240 ? pointing.pieceText : undefined) : undefined;
        // Beside what they're pointing at, else beside the newest card.
        const made = await hooks.find(card ?? cards.at(-1), what, request, focus);
        // Gone to as it's made: it can land far from where they're looking.
        opened = made.id;
        done.push(`finding ${what}: ${request} (${made.id})`);
      } else if (a.kind === "read" && hooks.read) {
        const pdfs = state.items.filter((i): i is ImageItem => i.kind === "image" && !i.hidden && Boolean(i.doc));
        // The PDF named, or the one they point at, or the only one there is.
        const id = String(a.id ?? "");
        const pdf = pdfs.find((p) => p.id === id) ?? pdfs.find((p) => p.id === pointing.cardId) ?? (pdfs.length === 1 ? pdfs[0] : undefined);
        const made = pdf ? await hooks.read(pdf.id) : null;
        if (made) {
          opened = made.id;
          done.push(made.what);
        } else problems.push(pdfs.length ? "I couldn't tell which PDF" : "there's no PDF on the canvas");
      } else if (a.kind === "open" && hooks.open) {
        let input = String(a.text ?? "").trim();
        // "text 2" (or "[text 2]") is what they typed into the call.
        const ref = input.match(/^\[?\s*text\s*(\d+)\s*\]?$/i);
        if (ref) input = ctx.sent?.find((t) => t.n === Number(ref[1]))?.text.trim() ?? "";
        if (!input && ctx.sent?.length === 1) input = ctx.sent[0].text.trim();
        if (input) {
          const made = await hooks.open(input.slice(0, 2000), card);
          opened = made.id;
          done.push(`opened ${made.what}`);
        } else problems.push("I couldn't tell what to open");
      } else if (a.kind === "mapit" && hooks.map) {
        // The one named, or the one they point at, or the only one there is.
        const mappable = state.items.filter((i) => !i.hidden && ((i.kind === "card" && i.origin?.kind === "page" && !i.origin.doc && Boolean(i.pageText)) || (i.kind === "image" && Boolean(i.doc || i.video))));
        const id = String(a.id ?? "");
        const src = mappable.find((i) => i.id === id) ?? mappable.find((i) => i.id === pointing.cardId) ?? (mappable.length === 1 ? mappable[0] : undefined);
        const made = src ? await hooks.map(src.id) : null;
        if (made) {
          opened = made.id;
          done.push(made.what);
        } else problems.push(mappable.length ? "I couldn't tell which one to map" : "there's no page, PDF or video on the canvas to map");
      } else if (a.kind === "relate" && hooks.relate) {
        const known = new Set(state.items.filter((i) => !i.hidden && (i.kind === "card" || i.kind === "image")).map((i) => i.id));
        let ids = (Array.isArray(a.ids) ? a.ids : []).map((x) => resolveRef(String(x), cards) ?? String(x)).filter((id) => known.has(id));
        // "These two": what they pointed at while saying it.
        if (ids.length < 2) ids = [...new Set([...ids, ...said.map((d) => d.p.cardId!).filter((id) => known.has(id))])];
        const made = ids.length >= 2 ? await hooks.relate(ids[0], ids[1]) : null;
        if (made) {
          opened = made.id;
          done.push(`related two things on a new card (${made.id})`);
        } else problems.push("I couldn't tell which two things to connect");
      } else if (a.kind === "note" && hooks.note) {
        const words = String(a.text ?? "").trim().slice(0, 2000);
        if (words) {
          const quote = pointing.selection || pointing.pieceText || pointing.figure;
          const about = card ?? note;
          await hooks.note(words, about ? { id: about.id, ...(pointing.key ? { key: pointing.key } : {}), ...(quote ? { quote } : {}) } : undefined);
          done.push(`left a note: ${words.slice(0, 80)}`);
        } else failed = true;
      } else if (a.kind === "play") {
        const v = videoOf(a.video);
        const at = secondsOf(a.at);
        if (!v || at === undefined) problems.push("I couldn't tell which video to play, or from where");
        else {
          const end = v.video.duration > 0 ? Math.max(0, v.video.duration - 1) : Infinity;
          const t = Math.min(at, end);
          const given = (Array.isArray(a.places) ? a.places : []).map(secondsOf).filter((x): x is number => x !== undefined && x <= end);
          // Moving on to another of the places found before keeps them.
          const kept = !given.length && ctx.places?.video === v.id && ctx.places.ts.some((x) => Math.abs(x - t) < 1) ? ctx.places.ts : undefined;
          const places = given.length ? [...new Set(given)].sort((x, y) => x - y).slice(0, 20) : kept;
          play = { id: v.id, t, ...(places ? { places } : {}) };
          done.push(`played "${v.video.title}" from ${clockOf(t)}`);
        }
      } else if (a.kind === "page") {
        // The PDF named, or the one they point at, or the only one there is.
        const pdfs = state.items.filter((i): i is ImageItem & { doc: NonNullable<ImageItem["doc"]> } => i.kind === "image" && !i.hidden && Boolean(i.doc));
        const d = pdfs.find((x) => x.id === String(a.pdf ?? a.id ?? "")) ?? pdfs.find((x) => x.id === pointing.cardId) ?? (pdfs.length === 1 ? pdfs[0] : undefined);
        const n = Math.round(Number(a.page));
        if (!d || !Number.isFinite(n)) problems.push("I couldn't tell which PDF, or which page");
        else {
          page = { id: d.id, n: Math.max(1, Math.min(n, d.doc.pages || n)) };
          done.push(`turned "${d.doc.title}" to page ${page.n}`);
        }
      } else if (a.kind === "fresh") {
        fresh = { text: String(a.text ?? "").trim().slice(0, 2000) };
        done.push(`starting a new canvas${fresh.text ? ` on "${fresh.text.slice(0, 80)}"` : ""}`);
      } else if (a.kind === "show") {
        const ref = String(a.id ?? "");
        const id = resolveRef(ref, cards, canvasNotes) ?? state.items.find((i) => i.id === ref && !i.hidden && i.kind !== "region")?.id;
        if (id) {
          show = id;
          done.push(`showed ${id}`);
        } else problems.push("I couldn't find which one to show");
      } else if (a.kind === "mark") {
        const list = ((Array.isArray(a.marks) ? a.marks : []) as Record<string, unknown>[]).map((m): Record<string, unknown> => ({ ...m, card: resolveRef(String(m.card ?? ""), cards, canvasNotes) }));
        marks = list
          .filter((m) => m.card)
          .slice(0, 5)
          .map((m, i) => ({ n: i + 1, cardId: String(m.card), ...(m.piece ? { key: String(m.piece) } : {}), label: String(m.label ?? "").slice(0, 40) || `option ${i + 1}` }));
        if (marks.length) done.push(`numbered ${marks.length} on screen`);
      } else if ((a.kind === "collapse" || a.kind === "expand") && hooks.collapse) {
        const fold = a.kind === "collapse";
        const asked = Array.isArray(a.ids) ? a.ids : typeof a.ids === "string" ? [a.ids] : [];
        const ids = a.all === true ? ("all" as const) : [...new Set(refs(a.ids).filter((x): x is string => Boolean(x)))];
        const n = ids === "all" || ids.length ? await hooks.collapse(ids, fold) : 0;
        if (n) done.push(`${fold ? "collapsed" : "expanded"} ${ids === "all" ? "every card" : `${n} card${n > 1 ? "s" : ""}`}`);
        if (ids !== "all" && ids.length < asked.length) problems.push(`I couldn't tell which card to ${fold ? "collapse" : "expand"}${asked.length ? ` (${asked.map(String).join(", ")})` : ""}`);
      } else if (a.kind === "remove") {
        const asked = Array.isArray(a.ids) ? a.ids : typeof a.ids === "string" ? [a.ids] : [];
        const ids = [...new Set(refs(a.ids).filter((x): x is string => Boolean(x)))];
        if (ids.length) {
          const gone = await hooks.remove(ids);
          removed.push(...gone);
          done.push(`removed ${ids.length} card${ids.length > 1 ? "s" : ""}`);
        }
        if (ids.length < asked.length) problems.push(`I couldn't tell which card to take off${asked.length ? ` (${asked.map(String).join(", ")})` : ""}`);
      } else if (a.kind === "grow") {
        // Said, never skipped in silence: it grows the piece they point at, and they weren't pointing at one.
        problems.push("I couldn't grow it there: point at the line you want it under, and ask again");
      } else if (a.kind === "descend") {
        problems.push("I couldn't open a card on that: point at the words, and ask again");
      } else {
        problems.push(`I couldn't do that here${a.kind ? ` (${String(a.kind)})` : ""}`);
      }
    } catch (err) {
      problems.push(`${a.kind ?? "something"} went wrong: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  if (failed) problems.push("something I tried on the canvas didn't work");
  if (problems.length) {
    console.warn(`call actions failed: ${problems.join("; ")} (actions: ${JSON.stringify(actions).slice(0, 600)})`);
    spoken += ` Though ${problems.join(", and ")}.`;
  }
  const did = done.length ? done.join("; ") : undefined;
  return { say: spoken, did, ...(removed.length ? { removed } : {}), ...(marks.length ? { marks } : {}), ...(looked.length ? { looked } : {}), ...(opened ? { opened } : {}), ...(saw ? { saw } : {}), ...(play ? { play } : {}), ...(page ? { page } : {}), ...(show ? { show } : {}), ...(fresh ? { fresh } : {}) };
}

/** A reply written as tool calls rather than JSON: each function is a look-up, a said line, or an action of that kind. */
export function fromToolCalls(raw: string): { say?: string; look?: Record<string, unknown>[]; actions?: Record<string, unknown>[] } {
  const look: Record<string, unknown>[] = [];
  const actions: Record<string, unknown>[] = [];
  let say = "";
  for (const m of raw.matchAll(/<function=([^>\s]+)\s*>([\s\S]*?)(?:<\/function>|$)/g)) {
    const args: Record<string, unknown> = {};
    for (const p of m[2].matchAll(/<parameter=([^>\s]+)\s*>([\s\S]*?)<\/parameter>/g)) {
      const v = p[2].trim();
      try {
        args[p[1]] = /^[[{]/.test(v) ? JSON.parse(v) : v;
      } catch {
        args[p[1]] = v;
      }
    }
    const name = m[1];
    if (name === "look") look.push(args);
    else if (name === "say") say = String(args.say ?? args.text ?? Object.values(args)[0] ?? "");
    else actions.push({ kind: name, ...args });
  }
  return { ...(say ? { say } : {}), ...(look.length ? { look } : {}), ...(actions.length ? { actions } : {}) };
}

/** Where a new card for a phrase in `from` goes: to its right, in free space among everything on the canvas. */
export function besideOf(items: Item[], from: CardItem, height: (i: Item) => number): { x: number; y: number } {
  return besideFree(items, from, height);
}
