// The canvas is an append-only log of events; its current state is the log replayed.
// Nothing is ever overwritten, and placed items never move.
import type { Spelling } from "./spelling.ts";

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** State every item can carry, set by events. */
interface ItemState {
  /** Added from a card (a page or video it found): that card, which a line leads back to. */
  foundBy?: string;
  /** The learner moved it: it stays where they put it, and the machine doesn't move it again. */
  held?: boolean;
  /** Set by a hide event. Hidden items stay in the log and can be shown again. */
  hidden?: boolean;
  /** Folded: an image or card shows only its title, and everything below it is out of view. */
  collapsed?: boolean;
  /** Stacking order among images and cards; higher draws on top. Unset means 0. */
  z?: number;
}

export interface ImageItem extends ItemState {
  kind: "image";
  id: string;
  asset: string; // file name under the assets endpoint
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  naturalW: number;
  naturalH: number;
  /** Provenance, for a page added from arXiv. */
  source?: ImageSource;
  /**
   * A page of a PDF: `asset` is that page alone as a PDF (drawn crisp, its text selectable), and the
   * image's own asset is its rendering (for boxes and the vision model).
   */
  pdf?: { asset: string; page: number; pages: number; url: string; title: string; doc?: string };
  /**
   * A whole PDF, read here a page at a time (a pager, like a video's timeline). The asset is its
   * first page drawn; `file` is the PDF itself. A page taken out becomes an image with `pdf`, whose
   * `doc` points back here.
   */
  doc?: { file: string; pages: number; url: string; title: string };
  /** Words the reader highlighted in a whole PDF, for themselves; the model never sees them. */
  highlights?: PdfHighlight[];
  /** Words the reader asked to have defined in this PDF: part of the canvas's glossary, as a card's are. */
  defined?: CardDefined[];
  /** The whole page read once, when something first needs it (relating two slides). */
  pageText?: string;
  topic?: string;
  /** A video on the canvas: played in place, and the asset is its thumbnail. */
  video?: VideoMeta;
  /** Quarter turns clockwise it's shown at (a photo taken sideways). Its pixels and boxes don't change. */
  turn?: number;
  /**
   * A live camera on the canvas, played like a video: whoever opens the canvas sees their own
   * camera in it. Its frames are snapped into photos beside it. It has no picture of its own.
   */
  camera?: true;
  /** A moment stopped at in a video: this image is the frame, `transcript` what was said around it. */
  moment?: { videoImageId: string; videoId: string; t: number; title: string };
  transcript?: string;
}

/** How a copy's download is going, for the canvas to show while it waits. */
export interface CopyProgress {
  phase: "starting" | "video" | "sound" | "joining" | "ready" | "failed";
  /** 0 to 100, for the part being downloaded now. */
  percent?: number;
  bytes?: number;
  total?: number;
  /** Bytes a second. */
  speed?: number;
  /** Seconds left for the part being downloaded now. */
  eta?: number;
  error?: string;
}

/** How wide a video plays on the canvas, and how wide a moment's frame lands. */
/** A time in a video, as 1:05 or 1:02:05. */
export function clock(t: number): string {
  const s = Math.max(0, Math.floor(t));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

export const VIDEO_WIDTH = 720;
/** How narrow and how wide a video on the canvas can be dragged. */
export const VIDEO_MIN_WIDTH = 320;
export const VIDEO_MAX_WIDTH = 1920;
/** How narrow and how wide a PDF on the canvas can be dragged: narrow enough to sit beside its notes, wide enough for its pager. */
export const DOC_MIN_WIDTH = 480;
export const DOC_MAX_WIDTH = 1920;
/** How narrow a page taken out of a PDF can be dragged. */
export const PAGE_MIN_WIDTH = 240;
/** The width bounds of an image that can be resized (a video, a PDF or a page taken out of one), or null for one that can't. */
export function resizeBounds(item: { kind: string; video?: unknown; doc?: unknown; camera?: unknown; pdf?: unknown }): { min: number; max: number } | null {
  if (item.kind !== "image") return null;
  if (item.video || item.camera) return { min: VIDEO_MIN_WIDTH, max: VIDEO_MAX_WIDTH };
  if (item.doc) return { min: DOC_MIN_WIDTH, max: DOC_MAX_WIDTH };
  // A page taken out of a PDF (its boxes are in its natural pixels, so they follow it).
  if (item.pdf) return { min: PAGE_MIN_WIDTH, max: DOC_MAX_WIDTH };
  return null;
}
export const MOMENT_WIDTH = 640;

export interface VideoMeta {
  videoId: string;
  title: string;
  channel: string;
  /** Seconds. */
  duration: number;
  /** False when the uploader doesn't allow playing it on other sites; then we play our own copy. */
  embeddable?: boolean;
  /** Our own copy of the video, for when it can't be embedded. */
  hosted?: "downloading" | "ready" | "failed";
  /** Why fetching the copy failed. */
  hostError?: string;
  /** Why we needed our own copy: the uploader disallows embedding, or the player refused it. */
  why?: "not-embeddable" | "player-refused";
  /** Sound only (a podcast episode): its picture is its cover art, held still. */
  audio?: true;
}

/** What an update event may change: a card's fields, what was read off an image, or a note's words. */
export type ItemPatch = Partial<Omit<CardItem, "kind" | "id" | "highlights">> & { highlights?: CardHighlight[] | PdfHighlight[] } & Partial<Pick<ImageItem, "pageText" | "topic" | "video" | "foundBy">> & Partial<Pick<NoteItem, "text" | "was" | "edited">> & Partial<Pick<OutlineItem, "outline" | "chunked" | "spelled" | "written" | "ext" | "checks" | "checked" | "sources" | "chatPending" | "mapProgress" | "outlineState" | "outlineError" | "span" | "title" | "revising" | "reviseError">>;

/**
 * A free-form note: words left on the canvas by the reader or the librarian, read as they are and
 * never explained. It remembers who left it, when, what it was about and what led to it, so it can
 * just sit there as a note or be looked into later ("why did I write this?").
 */
export interface NoteItem extends ItemState {
  kind: "note";
  id: string;
  text: string;
  by: "you" | "librarian";
  /** The person who left it (or asked the librarian to), on a shared canvas. */
  author?: Actor;
  /** When it was left. */
  at: string;
  x: number;
  y: number;
  w: number;
  /** Height as last drawn, recorded with moves. */
  h?: number;
  /** What it's about: a card or an image, a piece of a card, and the words there. Absent for a loose note. */
  on?: { id: string; key?: string; quote?: string };
  /** What led to it: where it was left from, what had just been said, and the log's seq at that moment. */
  context: { via: NoteVia; said?: string; seq: number };
  /** Its earlier wordings, oldest first: each with when it was written and by whom. */
  was?: { text: string; at: string; by: "you" | "librarian" }[];
  /** Who last reworded it, and when (absent until it's reworded). */
  edited?: { at: string; by: "you" | "librarian" };
  /**
   * A link to another canvas, like a web page's, with a way back: left where things were moved to a new
   * canvas, and on that canvas, back to where they came from (back). Its text is the other canvas's name
   * when it was made; it's shown with the name it has now.
   */
  link?: { canvas: string; back?: true };
}

/** Words highlighted in a card: the words, and the piece of the card they're in when known (so the same words elsewhere aren't marked). */
export interface CardHighlight {
  text: string;
  piece?: string;
}

/** Words the reader asked to have defined: a sentence or two, as they're used where they were picked. The canvas's glossary. */
export interface CardDefined {
  text: string;
  means: string;
  piece?: string;
}

/** Words highlighted on a PDF's page: the words, and where they lie on it as boxes in fractions of the page (one a line). */
export interface PdfHighlight {
  page: number;
  text: string;
  boxes: { x: number; y: number; w: number; h: number }[];
}

export type NoteVia = "canvas" | "call" | "chat" | "email" | "ai";

/** A note's story, for looking into it. */
export interface NoteHistory {
  /** Its wordings, oldest first, the current one last. */
  versions: { text: string; at: string; by: "you" | "librarian" }[];
  /** What happened on the canvas just before it was left, oldest first. */
  before: { at: string; what: string; id?: string }[];
  /** What happened to it, and to what it's about, since. */
  since: { at: string; what: string; id?: string }[];
}

/** How wide a new note is. */
export const NOTE_WIDTH = 340;

/** A rectangle the learner drew on an image; `rect` is in the image's natural pixels. */
export interface RegionItem extends ItemState {
  kind: "region";
  id: string;
  imageId: string;
  rect: Rect;
  /** On a card: the figure (its picture's address) the box is on, when the card shows a paper's figures. */
  figure?: string;
}

export interface Facets {
  why: string;
  what: string;
  how: string;
  name: string;
}

/**
 * An explanation as meaning, not layout (principle 5). Each field maps to a semshape:
 * why/here are Paths (a chain where each step follows from the last), what is a Category
 * with Descriptions, parts are a horizontal bus joined by a Y-connector into `together`,
 * and name is an Aside. Text may cite found sources as [n].
 */
/**
 * A titled run of short pieces, for an explanation that isn't shaped as why / what / parts: "steps"
 * follow one from the next, "list" sit side by side, "math" are formulas set on their own line.
 */
export interface SemSection {
  title: string;
  kind: "steps" | "list" | "math";
  items: string[];
}

/**
 * How an explanation is shaped, chosen by the model for its subject. "concept" is why / what /
 * parts / here; the others are titled sections: "worked" reads what's there and works it through,
 * "formula" gives a formula, each symbol and when it holds, "free" is whatever sections fit. "kind" is a kind of thing
 * (a property, a class, a field among its neighbors): what makes something one (in `what`), examples and near-misses,
 * how to tell, and its neighbors (in `parts`: each one's name, how it differs, an example).
 * Cards from before the choice have no shape, and are concepts.
 */
export type SemShape = "concept" | "worked" | "formula" | "free" | "kind" | "brief";
export const SEM_SHAPES: SemShape[] = ["concept", "worked", "formula", "free", "kind", "brief"];
/**
 * The most words a brief answer holds: about what a chat gives for a quick question. Anything that needs more is a
 * card (AXIOMS 32), so the brief answer can't be used for everything.
 */
export const BRIEF_MOST = 90;

export interface Sem {
  shape?: SemShape;
  /** The brief answer the reader was told first, read before the rest, which expands on it (AXIOMS 32). */
  brief?: string;
  /** For any shape but "concept": its sections, in order (piece keys s<i>-<j>, headings cat-s<i>). */
  sections?: SemSection[];
  why: string[];
  what: { gist: string; details: string[] };
  parts: { symbol: string; meaning: string; note: string }[];
  together: string;
  here: string[];
  /** For a kind: things that are one, and things that look like one but aren't (piece keys is-<i>, isnt-<i>). */
  examples?: { is: string[]; isnt: string[] };
  /** For a kind: how to tell whether something is one, in order (piece keys tell-<i>). */
  tell?: string[];
  name: string;
  /** Terms of art the explanation itself uses, as written: drawn so they read as strict terms. */
  terms?: string[];
  /** What each of those terms means, in a few plain words, keyed by the term in lower case: shown on hover. */
  termMeans?: Record<string, string>;
  /** Everyday phrases standing in for a real term ("an invisible push" for "magnetic field"). */
  standIns?: { phrase: string; concept: string }[];
  /** What its words were taken from ("the lecture", "the PDF"): its why and its use are that source's (AXIOMS 28). */
  from?: string;
}

/** Every piece of an explanation, by key and in reading order, whatever its shape. */
export function semPieces(sem: Sem): [string, string][] {
  return [
    ...(sem.sections ?? []).flatMap((sec, i) => sec.items.map((t, j): [string, string] => [`s${i}-${j}`, t])),
    ...sem.why.map((t, i): [string, string] => [`why-${i}`, t]),
    ...[sem.what.gist, ...sem.what.details].filter(Boolean).map((t, i): [string, string] => [`what-${i}`, t]),
    ...sem.parts.map((p, i): [string, string] => [`part-${i}`, `${p.symbol}: ${p.meaning}. ${p.note}`]),
    ...(sem.together ? [["together", sem.together] as [string, string]] : []),
    ...sem.here.map((t, i): [string, string] => [`here-${i}`, t]),
    ...(sem.examples?.is ?? []).map((t, i): [string, string] => [`is-${i}`, t]),
    ...(sem.examples?.isnt ?? []).map((t, i): [string, string] => [`isnt-${i}`, t]),
    ...(sem.tell ?? []).map((t, i): [string, string] => [`tell-${i}`, t]),
  ];
}

/**
 * One piece of an explanation (a key from semPieces, or "name") rewritten, or taken out with null.
 * A part's own fields go by "part-0.symbol", "part-0.meaning", "part-0.note"; "part-0" alone takes the whole
 * part out (or, given text, replaces its note). Returns a new Sem; an unknown key changes nothing.
 */
export function editSem(sem: Sem, key: string, text: string | null): Sem {
  const out: Sem = structuredClone(sem);
  const at = (list: string[], i: number) => (text === null ? list.splice(i, 1) : (list[i] = text));
  let m: RegExpExecArray | null;
  if (key === "name") out.name = text ?? "";
  else if (key === "together") out.together = text ?? "";
  else if ((m = /^s(\d+)-(\d+)$/.exec(key)) && out.sections?.[+m[1]]?.items[+m[2]] !== undefined) at(out.sections[+m[1]].items, +m[2]);
  else if ((m = /^why-(\d+)$/.exec(key)) && out.why[+m[1]] !== undefined) at(out.why, +m[1]);
  else if ((m = /^here-(\d+)$/.exec(key)) && out.here[+m[1]] !== undefined) at(out.here, +m[1]);
  else if ((m = /^is-(\d+)$/.exec(key)) && out.examples?.is[+m[1]] !== undefined) at(out.examples.is, +m[1]);
  else if ((m = /^isnt-(\d+)$/.exec(key)) && out.examples?.isnt[+m[1]] !== undefined) at(out.examples.isnt, +m[1]);
  else if ((m = /^tell-(\d+)$/.exec(key)) && out.tell?.[+m[1]] !== undefined) at(out.tell, +m[1]);
  else if ((m = /^part-(\d+)\.(symbol|meaning|note)$/.exec(key)) && out.parts[+m[1]]) {
    const field = m[2] as "symbol" | "meaning" | "note";
    // A part keeps its name and meaning; only its note can go.
    if (text !== null || field === "note") out.parts[+m[1]][field] = text ?? "";
  } else if ((m = /^part-(\d+)$/.exec(key)) && out.parts[+m[1]]) {
    if (text === null) out.parts.splice(+m[1], 1);
    else out.parts[+m[1]].note = text;
  } else if ((m = /^what-(\d+)$/.exec(key))) {
    // what-0 is the gist when there is one; the details follow.
    const i = +m[1] - (out.what.gist ? 1 : 0);
    if (out.what.gist && +m[1] === 0) out.what.gist = text ?? "";
    else if (out.what.details[i] !== undefined) at(out.what.details, i);
  }
  return out;
}

/**
 * An explanation as the reader sees it: under the card's own headings, in reading order, in plain text. What's kept
 * behind it (its terms, which words stand in for which) isn't here: only what's read.
 */
export function semAsRead(sem: Sem): string {
  const block = (title: string, lines: string[]) => (lines.filter(Boolean).length ? `${title}\n${lines.filter(Boolean).map((l) => `- ${l}`).join("\n")}` : "");
  const kind = sem.shape === "kind";
  const parts = sem.parts.map((p) => [p.symbol, p.meaning, p.note].filter(Boolean).join(": "));
  return [
    sem.brief ? block("The short answer", [sem.brief]) : "",
    ...(sem.sections ?? []).map((sec) => block(sec.title, sec.items)),
    block("Why it exists", sem.why),
    block(kind ? "What makes one" : "What it is", [sem.what.gist, ...sem.what.details]),
    kind ? block("Examples", sem.examples?.is ?? []) : "",
    kind ? block("How to tell", sem.tell ?? []) : "",
    block(kind ? "Its neighbors" : "Its parts", [...parts, sem.together ? `Put together: ${sem.together}` : ""]),
    block("How it's used here", sem.here),
    block("The name", [sem.name]),
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** An explanation in one line: its gist, or the first thing a sectioned one says. */
export const semGist = (sem: Sem): string => sem.what.gist || sem.sections?.[0]?.items[0] || "";

/**
 * A shape grown from one piece of an explanation because the reader wanted more there (the
 * shape language): an aside off to the side, a path down, numbered steps, a split into two
 * ways, a break-down into parts. Its own pieces can be extended in turn, so it grows as deep as
 * the reader takes it.
 */
export const EXTENSION_SHAPES = ["aside", "why", "then", "steps", "parts", "split", "example", "facts", "box"] as const;
export type ExtensionShape = (typeof EXTENSION_SHAPES)[number];

export interface Extension {
  id: string;
  /** The piece it grows from: a Sem key ("why-1", "cat-why", "part-0") or an extension piece ("x3.1"). */
  at: string;
  shape: ExtensionShape;
  /** What the reader typed, when they asked in their own words (the model then chose the shape). */
  ask?: string;
  /** The words a button stands for, when the reader grew it with one ("Why?", "Break it down"): what they could have
   *  typed. Kept, with `ask`, as the card's record of what the reader asked of it. Never set for what Saseo grew. */
  said?: string;
  /** Words selected inside the piece: the extension is about those (a source connector's circle). */
  focus?: string;
  status: "working" | "done" | "failed";
  error?: string;
  /** The pieces: lines for asides, paths, steps and examples. */
  items?: string[];
  /** A heading per branch for a split ("The hard way", "The easy way"), then each branch's lines. */
  branches?: { label: string; items: string[] }[];
  /** For parts: each part, and what they add up to. */
  parts?: { name: string; note: string }[];
  together?: string;
  /** A short label drawn on the connector ("Two ways", "4 steps"), per the deck's Label shape. */
  label?: string;
  /** For a block of a restructured page: the paragraphs (in pageText) it carries. */
  from?: number[];
  /** When the ask was for a thing (videos, reading, a diagram…), not words: the card made for it. */
  made?: string;
}

/**
 * A cross-check of a piece, made in the background once a canvas is quiet (AXIOMS 27): the model, with the same
 * look-ups as a grow, asked whether what the piece says (and how it's connected) is true. Kept only when it comes
 * back with a suggested improvement. The piece itself is never rewritten (AXIOMS 3): the fix is offered, and if the
 * reader takes it, it's added beside the piece as something grown from it.
 */
/**
 * Emphasis: the few words on a card that matter most for this reader, given their goals and what's known of them,
 * each with why, shown when pointed at. Often nothing: a card unrelated to what they're after has no marks.
 */
export interface Emphasis {
  /** The goals and reader notes it was judged for: judged again only when they change. */
  for: string;
  marks: { at: string; words: string; why: string }[];
  when: string;
}

export interface CrossCheck {
  id: string;
  /** The piece's key, as a grow's `at`. */
  at: string;
  /** What's wrong with it, in a sentence. */
  problem: string;
  /** What shows it: the passages or pages found, citing sources as [n]. */
  evidence: string;
  /** The improvement, as one or a few short lines to add beside the piece. */
  fix: string[];
  status: "open" | "added" | "dismissed";
  when: string;
}

/**
 * One section of a linked page, restructured without loss: its content regrouped into shapes
 * (blocks), every paragraph carried by some block, anything the model left out kept verbatim.
 */
export interface PageSection {
  title: string;
  /** Its paragraphs in pageText, first to last. */
  start: number;
  end: number;
  status: "working" | "done" | "failed";
  blocks?: Extension[];
  error?: string;
  /** For a theorem, lemma and the like: what it says, in a few plain words, shown beside its number. */
  name?: string;
  /** How deep the page put its heading: 2 a section, 3 a subsection, 4 deeper. */
  level?: number;
}

/**
 * Principle 9: the same English words can be a strict term of art or casual description, and
 * an outsider can't tell which. Every phrase the librarian explains or flags carries its register.
 */
export type Register = "term" | "idiom" | "casual" | "notation";

export const REGISTERS: Record<Register, { label: string; gloss: string }> = {
  term: { label: "Term of art", gloss: "a technical term with a strict definition" },
  idiom: { label: "Idiom", gloss: "a standard move or phrase insiders use, with a precise meaning that's rarely spelled out" },
  casual: { label: "Informal", gloss: "everyday language the author is using loosely" },
  notation: { label: "Loosened notation", gloss: "a symbol used roughly, meaning 'morally this, details skipped'" },
};

export interface RegisterNote {
  text: string;
  register: Register;
  /** For informal language and loosened notation: what is actually meant. For a term: a short gloss. */
  means: string;
  /** Where a term of art comes from, when it was borrowed from another field. */
  field?: string;
}

export interface FoundSource {
  n: number; // citation number used in the facets, [n]
  url: string;
  title: string;
  snippet: string;
  searcher: string;
  /** Reported or found not to work (a 404, the wrong page): kept, struck through, with why. */
  broken?: string;
  /** When it was checked in the background (a HEAD, or a GET): once. */
  checked?: string;
  /** As the page presents itself (its head): its picture, its site, and what it says it is. */
  image?: string;
  site?: string;
  description?: string;
}

/** How far along a course sits; course codes aren't comparable across institutions, so this is the common scale. */
export const COURSE_LEVELS = ["intro undergraduate", "upper undergraduate", "graduate", "unknown"] as const;
export type CourseLevel = (typeof COURSE_LEVELS)[number];

/** One sighting of a concept in a course, found while explaining it (see docs/BRAINSTORM.md, "Course level"). */
export interface CourseSighting {
  /** The concept's lookup key; `name` is how it was written. */
  concept: string;
  name: string;
  institution: string;
  /** The course code as the institution writes it: "MATH 54", "18.06", "Math 44A". */
  code: string;
  title: string;
  /** Who teaches it or wrote its notes, as the page names them; for the catalog. Older sightings lack it. */
  instructor?: string;
  level: CourseLevel;
  /** Whether the course teaches the concept or assumes it. */
  role: "introduces" | "uses" | "unclear";
  url: string;
  quote: string;
  at: string;
}

export interface ChatMessage {
  role: "user" | "assistant";
  text: string;
  at: string;
  /** When the message made something, the card that holds it. */
  objectId?: string;
}

/** An arXiv paper, as found by search or looked up by id. */
export interface Paper {
  id: string;
  title: string;
  authors: string[];
  summary: string;
  published: string;
  category: string;
  url: string;
}

/** Where an image came from, when it wasn't dropped in by hand. */
export interface ImageSource {
  kind: "arxiv";
  id: string;
  title: string;
  page: number;
  url: string;
}

export interface Video {
  url: string;
  videoId: string;
  title: string;
  snippet: string;
  /** Who posted it (the YouTube channel): a university, a museum, a lecturer, or a hobbyist. */
  channel?: string;
}

/**
 * Things a conversation can make. Each lives on its own card, connected to the card it was asked
 * from, so a card gathers a collection of objects rather than a long transcript.
 */
/** A notebook cell, as in Jupyter: code to run, or markdown to read. */
export interface NotebookCell {
  id: string;
  kind: "code" | "markdown";
  source: string;
  /** What it showed when its author ran it (text, or a PNG as base64), kept from the original. */
  saved?: { text?: string; image?: string }[];
}

/** Where a notebook came from, when it was found rather than written. */
export interface NotebookSource {
  /** The notebook's page (GitHub, say). */
  url: string;
  /** "owner/repo: path", for crediting it. */
  title: string;
  /** Runs the original live on Binder (GitHub notebooks). */
  binder?: string;
}

/**
 * One tile of a card set: a person, a band, a work, a place, a video. Whatever can be checked is
 * from a real page (its picture, its one-line description, its link); `note` says why it's in the set.
 */
export interface SetEntry {
  title: string;
  /** Who or what it is, in a few words: "band, 1976–1982", "singer". */
  subtitle?: string;
  /** Why it's in this set. */
  note?: string;
  /** A picture: the article's thumbnail. */
  image?: string;
  /** The page it was checked against. */
  url?: string;
  /** The opening of that page, for a closer look. */
  extract?: string;
  /** No page could be found for it: it's the model's say-so, to be checked. */
  unverified?: boolean;
}

/** A picture in a gallery: kept as an asset, with what it shows and where it was found. */
export interface GalleryImage {
  asset: string;
  w: number;
  h: number;
  caption: string;
  /** A year or period, when the source says. */
  when?: string;
  /** The page it was found on, and that site's name. */
  page: string;
  site: string;
  /** Who made it and its license, when the source says (Commons does). */
  credit?: string;
}

export type CardObject =
  | { type: "set"; title: string; caption?: string; entries: SetEntry[] }
  | { type: "gallery"; title: string; caption?: string; images: GalleryImage[] }
  | { type: "notebook"; title: string; cells: NotebookCell[]; source?: NotebookSource; why?: string; language?: string }
  | { type: "videos"; videos: Video[] }
  | { type: "links"; links: FoundSource[] }
  | { type: "diagram"; svg: string; caption: string }
  | { type: "papers"; papers: Paper[] }
  | ({ type: "table" } & DataTable)
  | { type: "plot"; title: string; caption?: string; plot: Plot }
  | ({ type: "graph" } & NodeGraph)
  | ({ type: "map" } & PlaceMap)
  | ({ type: "playground" } & Playground)
  | ({ type: "cluster" } & ClusterChart)
  | CanvasLink;

/**
 * A cluster chart: many things sorted into the kinds they fall into (AXIOMS 14d: a chart, not the shape
 * language). Each thing is a point at (x, y) in [0, 1], placed by its meaning (or, without embeddings, by its
 * group alone), colored by its group.
 */
export interface ClusterChart {
  title: string;
  caption?: string;
  /** "meaning": near on the chart is near in meaning; "group": only the clumps mean anything. */
  placed: "meaning" | "group";
  groups: { name: string; note: string }[];
  /**
   * `ref`: the thing on the canvas it is, for a chart of a canvas's own cards (its borders). `also`: the other groups
   * it clearly belongs to besides its own (categories aren't exclusive): it's linked to from those.
   */
  items: { name: string; what: string; url?: string; ref?: string; also?: number[]; group: number; x: number; y: number }[];
  /**
   * Groups split further at the reader's ask, at any depth, by path: "2" is group 2, "2.1" the second kind it was
   * split into, and so on. Each holds the kinds the model divided it into (often with "Everything else"), and for
   * each of its things, in their order in `items`, which of those it's in.
   */
  splits?: Record<string, { groups: { name: string; note: string }[]; of: number[] }>;
  /** The paths being split now. */
  splitting?: (string | number)[];
}

/** The things (by their place in `items`) in a group or kind of a cluster chart, by its path ("2", "2.1", ...). */
export function clusterIds(chart: ClusterChart, path: string): number[] {
  const [g, ...rest] = path.split(".").map(Number);
  let ids = chart.items.flatMap((it, i) => (it.group === g ? [i] : []));
  let at = String(g);
  for (const k of rest) {
    const sp = chart.splits?.[at];
    if (!sp) return [];
    ids = ids.filter((_, n) => sp.of[n] === k);
    at += `.${k}`;
  }
  return ids;
}

/** A group or kind of a cluster chart, by its path, with the names of those it's inside, outermost first. */
export function clusterGroupAt(chart: ClusterChart, path: string): { name: string; note: string; within: string[] } | undefined {
  const [g, ...rest] = path.split(".").map(Number);
  let cur: { name: string; note: string } | undefined = chart.groups[g];
  const within: string[] = [];
  let at = String(g);
  for (const k of rest) {
    if (!cur) return undefined;
    within.push(cur.name);
    cur = chart.splits?.[at]?.groups[k];
    at += `.${k}`;
  }
  return cur && { ...cur, within };
}

/**
 * Another of the reader's canvases, put on this one to connect to it. What it held when it was put
 * here, so the librarian can read it; the card shows it as it is now to whoever can open it.
 */
export interface CanvasLink {
  type: "canvas";
  canvasId: string;
  name: string;
  /** What it's about: its cards' subjects, the ones that started threads first. */
  subjects: string[];
  /** Its goals still open. */
  goals: string[];
  cards: number;
}

// ---- Playgrounds: a picture with knobs (docs/PLAYGROUND.md) ----

/** When a knob or view applies: another knob's value within a range, or one of some choices. */
export interface PlayWhen {
  knob: string;
  min?: number;
  max?: number;
  /** For a choice: the options it applies to. For a switch: [true] or [false]. */
  is?: (string | boolean)[];
}

/** Something to turn. Knobs are data, so Saseo draws them alike everywhere, and a join can match them. */
export interface PlayKnob {
  id: string;
  label: string;
  /** What it does, in plain words: "how steep, and which way the U opens". */
  meaning?: string;
  type: "range" | "whole" | "choice" | "switch";
  min?: number;
  max?: number;
  step?: number;
  options?: string[];
  value: number | string | boolean;
  unit?: string;
  shownWhen?: PlayWhen;
}

/** A picture: a short script the model wrote, drawn in a locked box with the knobs' values. */
export interface PlayView {
  id: string;
  caption?: string;
  when?: PlayWhen;
  /** Height in pixels at the card's width (the width follows the card). */
  height?: number;
  script: string;
  /** Older pictures: rewritten once from an error. Counts as one repair. */
  repaired?: true;
  /** How many times its script was rewritten from an error in a browser (at most PLAY_REPAIRS). */
  repairs?: number;
  /** The errors it was rewritten from, latest last, so a rewrite knows what earlier ones got wrong. */
  errors?: string[];
}

/** A picture that fails is rewritten from its error at most this many times, so it can't loop. */
export const PLAY_REPAIRS = 3;
export const repairsOf = (v: { repaired?: true; repairs?: number }) => v.repairs ?? (v.repaired ? 1 : 0);

/** A number that follows the knobs, worked out with Saseo's own math reader (no code runs). */
export interface PlayReadout {
  label: string;
  expr: string;
  unit?: string;
  digits?: number;
  when?: PlayWhen;
}

export interface Playground {
  title: string;
  caption?: string;
  /** The formula, in TeX between $…$, set above the knobs. */
  formula?: string;
  /** Each symbol and what it does. */
  symbols?: { symbol: string; meaning: string }[];
  knobs: PlayKnob[];
  views: PlayView[];
  readouts?: PlayReadout[];
  /** What to try: "push r past 3 and watch it split". */
  tryThis?: string[];
}

// ---- Figures: data in a table, curves and points on axes, nodes and edges ----

/** A table of figures: empirical data, found on pages (credited), or from the model's memory (flagged). */
export interface DataTable {
  title: string;
  caption?: string;
  columns: string[];
  rows: (string | number | null)[][];
  sources: { title: string; url: string }[];
  /** No page held the figures: they're the model's recollection, to be checked. */
  fromMemory?: boolean;
  /** How it charts: the column along the bottom, the columns plotted, and how. */
  chart?: { x: number; y: number[]; kind: "line" | "bar" | "scatter" };
}

export interface PlotAxis {
  label?: string;
  min?: number;
  max?: number;
  log?: boolean;
}

/** One thing drawn on a plot: a function y = f(x), a curve (x(t), y(t)), or points. */
export interface PlotSeries {
  label?: string;
  /** y in terms of x, in plain math: "sin(x)/x", "x^2 - 3x + 1". */
  fn?: string;
  /** A curve in t, with t's range. */
  xt?: string;
  yt?: string;
  t?: [number, number];
  points?: [number, number][];
  /** Join the points with a line. */
  line?: boolean;
}

export interface Plot {
  x: PlotAxis;
  y: PlotAxis;
  series: PlotSeries[];
  /** Points called out with a label: a root, a maximum, an intersection. */
  marks?: { x: number; y: number; label: string }[];
  /** Keep x and y at the same scale (circles look round). */
  equal?: boolean;
}

/**
 * Places on a map. The model only names them; OpenStreetMap's geocoder says where they are, and
 * outlines come from its boundaries, so nothing on the map is the model's drawing.
 */
export interface PlaceMap {
  title: string;
  caption?: string;
  places: {
    name: string;
    lat: number;
    lon: number;
    note?: string;
    group?: string;
    /** The geocoder couldn't find it: placed where the model thought, to be checked. */
    approximate?: boolean;
    /** A number that sizes its dot (a quake's magnitude, a city's population), said in `sized`. */
    value?: number;
  }[];
  /** What the places' values are. */
  sized?: { measure: string; unit?: string };
  /** Join the places in order: a route, a journey, a front line's advance. */
  route?: boolean;
  /** Lines drawn on the earth: currents, flows, routes, fronts, as [lat, lon] points in order; arrows when it runs one way. */
  lines?: { name: string; note?: string; group?: string; arrows?: boolean; points: [number, number][] }[];
  /** Countries or regions outlined, as GeoJSON geometry (today's borders). */
  areas?: { name: string; group?: string; geometry: unknown }[];
  /**
   * Regions colored by a number (minimum wage by county): the boundary set (server/boundaries.ts, drawn from
   * /api/boundaries/<set>), what the number is, and each region's value by its id in the set.
   */
  regions?: { set: string; title: string; source: string; measure: string; unit?: string; values: Record<string, number> };
  /** Where its numbers came from; `fromMemory` when the model filled them from what it knows. */
  sources?: { title: string; url: string }[];
  fromMemory?: boolean;
  /** Names the geocoder couldn't find at all, and regions no outline matched. */
  missing?: string[];
}

/** Nodes and edges: a graph in the mathematical sense, or a network of how things connect. */
export interface NodeGraph {
  title: string;
  caption?: string;
  directed?: boolean;
  /** x and y (0 to 1, y down) give a standard drawing (the Petersen graph's star in a pentagon); else it's laid out. */
  nodes: { id: string; label: string; group?: string; note?: string; x?: number; y?: number }[];
  edges: { from: string; to: string; label?: string }[];
}

// What the librarian can be asked to find or make: not a canvas, which only the reader puts on.
export type ObjectKind = Exclude<CardObject["type"], "canvas">;

/** A line of someone's own work, as read off the page. */
export interface WorkLine {
  /** As written, in LaTeX. */
  latex: string;
  /** The same in SymPy's syntax ("" for words): what the computer algebra looked at. */
  sympy: string;
  /** What SymPy found about it against the line before, given to the model as evidence; never shown as a verdict. */
  follows?: "yes" | "no" | "unsure";
  note?: string;
}

/** A named technique, result or idea the work uses or reaches for. */
export interface WorkIdea {
  name: string;
  /** Line numbers (1-based) where it happens. */
  lines: number[];
  /** What it is, in a sentence. */
  what: string;
  /** How it's being used here, and where it goes a different way from the usual one. */
  note: string;
  /** Goes about it differently from how it's usually done. */
  differs?: boolean;
  /** Where it comes from (who, when, what it's usually called), when that's known. */
  origin?: string;
}

/** Someone's own work, looked at with them: what they're doing, what it's called, where to go from here. */
export interface WorkLook {
  problem: string;
  lines: WorkLine[];
  opening: string;
  ideas: WorkIdea[];
  /** What it leads to next, as a question to them. */
  invite: string;
}

export type CardStage = "reading" | "asking" | "searching" | "writing" | "checking" | "done" | "failed";

/** A question the librarian asked the reader before explaining, and what they said. */
export interface Clarify {
  question: string;
  /** Likely answers, offered as buttons. */
  options: string[];
  /** What they answered; "" when they chose to skip. Absent while waiting. */
  answer?: string;
  /** "form": asking which kind of card they want (the options are KIND_OF_CARD, in order), not about them. */
  about?: "form";
}

/** Asked when it isn't clear whether a subject is one idea or a kind of thing: the card's two forms, said plainly. */
export const KIND_OF_CARD = { question: "What kind of card do you want?", idea: "Explain the idea", kind: "Category card: what makes one, examples, how to tell" } as const;

/** Something the reader told the librarian about themselves or their goal, kept for the canvas. */
/** Something Saseo assumes about a reader, from what they've explored: shown on their profile, theirs to correct. */
export interface ProfileAssumption {
  id: string;
  /** In plain words: "Comfortable with calculus". */
  text: string;
  /** What it rests on: "Read past derivative on 9 cards". */
  basis: string;
  /** A guess, or confirmed by the reader. */
  status: "guess" | "confirmed";
  at: string;
}

export interface ReaderNote {
  q: string;
  a: string;
}

/** A question split into the approaches that answer it, and what they add up to. */
/** One person's change to a followed Google Doc: the paragraphs they added and took out. */
export interface GdocChange {
  at: string;
  by: string;
  added: string[];
  removed: string[];
  /** Written by Saseo, for this canvas. */
  saseo?: boolean;
}

/** A Google Doc a card follows, as Saseo's own Google account sees it. */
export interface GdocLink {
  id: string;
  url: string;
  /** When it last changed, and who changed it. */
  modified?: string;
  by?: string;
  /** Saseo's account may write to it. */
  canEdit?: boolean;
  /** When Saseo last looked. */
  checked?: string;
  /** Who changed what, oldest first: the doc's recent versions, then what changed while it was followed. */
  changes?: GdocChange[];
  /** The shapes were drawn from an earlier version of the doc. */
  stale?: boolean;
  /** Why it can't be read now, in words to show. */
  error?: string;
  /** The error is about access: the doc has to be shared with Saseo's account. */
  access?: boolean;
}

/** The colors a reader can tint a card, one per hue so no two look alike. */
export const TINTS = ["red", "orange", "yellow", "green", "teal", "blue", "purple", "pink"] as const;
export type Tint = (typeof TINTS)[number];

/** Exact words in a card, and the piece of it they're in, when known. */
export interface CardMark {
  piece?: string;
  text: string;
}

/** The pieces a mark can name: a piece of a card's shapes, or a message of its conversation. */
export const MARK_PIECE = /^(?:(?:why|what|here|part|chat)-\d{1,3}|s\d{1,2}-\d{1,3}|together)$/;

export interface Survey {
  approaches: { name: string; gist: string }[];
  together: string;
}

/**
 * An errand: something to go and do in several steps, asked in plain words ("find other episodes, listen to them, and email
 * me what's interesting"). The model writes its plan as calls to what Saseo can do, and it's run like a script, each step
 * ticked off with what it found (the user, 2027-01-01: "create some kind of document and then ... plan it out with calls
 * and then you just go through it like a script"). Shown on its card; the result comes by email when there's an address.
 */
export interface ErrandStep {
  /** The call: search, episodes, papers, read, add, map, think, email. */
  do: string;
  /** Why this step, in a few plain words. */
  why: string;
  state: "waiting" | "doing" | "done" | "failed" | "skipped";
  /** What it found, in a line or two. */
  found?: string;
}
export interface Errand {
  ask: string;
  state: "planning" | "working" | "done" | "failed";
  steps: ErrandStep[];
  /** What it comes to, for them: the last thing thought or written. */
  result?: string;
  /** Sent by email (to the person's own address, never shown here), or why not. */
  emailed?: boolean;
  noEmail?: string;
  error?: string;
  started: string;
  finished?: string;
}

export interface CardItem extends ItemState {
  /** How hard the model thought for what it holds now: when it was made, or last redone. */
  thinking?: ThinkingLevel;
  /** An errand this card runs: its plan, each step as it goes, and what it came to. */
  errand?: Errand;
  kind: "card";
  id: string;
  /** How tall it was last drawn in full: zoomed out a card isn't measured, so this is the size it's drawn at. */
  drawnH?: number;
  /** The region or card this explains part of. */
  parentId: string;
  /** For a descent from another card: the words the learner selected there. */
  selection?: string;
  /** The sentence or line those words sat in, which says what they refer to. */
  context?: string;
  /**
   * Where this card's words are in its parent, recorded when the card is made (never searched for
   * afterwards): the piece of the parent's shapes ("why-0", "what-1", "part-2", "together",
   * "here-0") or message of its conversation ("chat-3"), and the exact words there. The parent
   * marks those words, and they link to this card. Older cards have none, and are matched by
   * `selection` instead.
   */
  mark?: CardMark;
  /** Explained from a box of a map: that map and box, which it lights. */
  mapAt?: { id: string; node: string };
  /**
   * Other places this card was asked for, after it was made: the model found the same thing asked again, so no second
   * card was made; each draws its line to this one as `parentId` does (the user, 2027-01-01: "probably one").
   */
  alsoFrom?: { parentId: string; mark?: CardMark; context?: string }[];
  /** Made for an ask the model found was this other card: not drawn; the ask's line goes to that one. */
  sameAs?: string;
  /**
   * Cards joined to this one by the cross-link (by the way, and also: no arrow), found by a check once the canvas is
   * quiet (the user, 2027-01-01: "a latent check to connect cards after they're generated").
   */
  joined?: string[];
  /** The quiet check has looked at this card for cards to join it to. */
  joinLooked?: true;
  /** For a descent: whether the selected words were a strict term, an idiom, casual, or notation. */
  register?: RegisterNote;
  /** For a box on a page: the whole page's text, so every later step knows the context. */
  pageText?: string;
  /** For a box on a page: the phrases in it whose register an outsider could misjudge. */
  terms?: RegisterNote[];
  /**
   * A relation card: the learner asked how two things relate, and this explains it. Either may be
   * a card or a whole image. `parentId` is the first of the two; the card depends on both.
   */
  relates?: [string, string];
  /** The two ends' names, kept when the card went to another canvas without them (moved or copied out). */
  relatesNames?: [string, string];
  /**
   * Explained from outside the card it was asked from (AXIOMS 13c): the reader said they don't know what it is, so
   * it's written from other sources for someone meeting it for the first time, not inside that card's page.
   */
  outside?: {
    asked: string;
    from: string;
    /**
     * The one everyday kind of thing it is ("an animal", not a taxonomy: AXIOMS 13c), and a sentence saying so with
     * the familiar thing it's basically like. Found before it's explained; the card opens with it.
     */
    kind?: string;
    line?: string;
    /** What it takes for granted: the ideas it can't be understood without. */
    premises?: { name: string; means: string; line: string }[];
  };
  /** Kept to come back to: listed under Bookmarks on the canvas. */
  bookmarked?: boolean;
  /** A Google Doc this card reads and follows (its text is in pageText, as a linked page's is). */
  gdoc?: GdocLink;
  /** A color the reader gave the card to sort things for themselves: it means nothing to Saseo. */
  tint?: Tint | null;
  /** Words the reader highlighted, for themselves: like a tint, they mean nothing to Saseo and the model never sees them. */
  highlights?: CardHighlight[];
  /** Words the reader asked to have defined here: kept together as the canvas's glossary, and told to what's written next. */
  defined?: CardDefined[];
  /** How hard its conversation thinks, when the reader asked for more or less there (medium otherwise). */
  chatThinking?: ThinkingLevel;
  /** What the learner asked about the two (RELATION_KINDS); none is "relates", the open question. */
  relKind?: RelationKind;
  /**
   * For a directed kind (leads, within): which of the two leads to the other, or is the part of the
   * other, as the librarian found it. None: neither does.
   */
  relFrom?: 0 | 1;
  /** Height as last drawn, recorded with moves. */
  h?: number;
  /**
   * A source card: a starting point that isn't an image. A page someone linked to (its readable
   * text is in pageText) or a statement or question they typed.
   */
  origin?:
    | {
        kind: "page";
        url: string;
        site?: string;
        title: string;
        /** For a PDF's reading: the PDF on the canvas it reads (its image's id). Its text comes from the file, not the link. */
        doc?: string;
      }
    | { kind: "note"; title: string };
  /** For a PDF's reading: each paragraph's page in the PDF (from 1; 0 when not known), as `paragraphs(pageText)` numbers them. */
  paraPages?: number[];
  /** A conversation about this card, held at the card (principle 4), oldest first. */
  /** A box asked about in the reader's own words ("Ask…" on a box): their question, answered as the card's first message. */
  boxQuestion?: string;
  /** A box on a picture with a shape picked for it: once the box is explained, that shape grows from the explanation. */
  boxShape?: { shape: ExtensionShape; said: string };
  chat?: ChatMessage[];
  /** Messages taken out of the conversation by an edit or a retry, oldest first: kept, not shown. */
  chatWas?: ChatMessage[];
  /** The card as it was before each change the reader asked for (a rewrite, or in its conversation), oldest first:
   * its history, any of which can be brought back. `asked` is what replaced it. */
  versions?: { at: string; asked: string; sem?: Sem; sources?: FoundSource[]; ext?: Extension[]; levels?: Levels; subject?: string; /** The form it had, where a change of form replaced it; "auto" for none set. */ form?: "idea" | "kind" | "auto" }[];
  /** The librarian is answering the last message. */
  chatPending?: boolean;
  /** While the model writes: tokens received and milliseconds since it began. Shown live, never logged. */
  progress?: { tokens: number; ms: number };
  /** An object card: what was asked for, and once made, the object itself. */
  objectKind?: ObjectKind;
  /** A diagram's number on its canvas (Diagram 1, 2, …), in its title too, so it can be asked for by number. Kept when it's redrawn, never reused. */
  number?: number;
  request?: string;
  object?: CardObject;
  /** What it held before a message asked for something else (and what it was asked for), to bring back. */
  replaced?: { object: CardObject; request?: string; subject?: string };
  x: number;
  y: number;
  w: number;
  stage: CardStage;
  /** A question asked before explaining; the card waits at stage "asking" until it's answered. */
  clarify?: Clarify;
  /** The form it's explained in, when decided (by the librarian, or the reader asked or switched): one idea, or a kind of thing. */
  form?: "idea" | "kind";
  /** The reader asked for the whole card (switched its form, said which card, or asked for it in depth): not a brief answer. */
  full?: boolean;
  /** How the reader asked for it to be rewritten, in their words (Redo): said to the model when it's written. */
  rewriteAs?: string;
  /** The same, as the reader did it ("less formal; without calculus"): shown on the card, not what the model was told. */
  rewriteSaid?: string;
  /** Each thing they asked of that rewrite, in their terms ("much less formal", "without calculus"): each links to its changes. */
  rewriteAsks?: string[];
  /** The card as it read before the rewrite: what its changes are noted against. */
  semWas?: Sem;
  /** What the rewrite changed, for each thing asked, in plain sentences ("The example changed from dice to coins"). */
  changes?: { asked: string; notes: string[] }[];
  /**
   * For a linked page: which paragraphs each piece of its shapes (sem) came from, by the piece's
   * key ("why-0", "what-0", "part-1", "together", "here-2") and paragraph number in pageText.
   */
  anchors?: Record<string, number[]>;
  /** For a linked page: its shapes are being drawn, or couldn't be. */
  shaping?: "working" | "failed" | "done";
  /** Why drawing its shapes failed, in plain words. */
  shapingError?: string;
  /**
   * For an explanation of something on an image: where on that image (`lookImage`) each piece
   * points, in the image's natural pixels, by piece key. Shown beside the piece, so "the diagram"
   * or "the second equation" is there to see.
   */
  looks?: Record<string, Rect>;
  /** Shapes the reader grew from pieces of the explanation, oldest first. */
  ext?: Extension[];
  /** Cross-checks of its pieces, and which pieces have been checked (AXIOMS 27). */
  checks?: CrossCheck[];
  checked?: string[];
  /** What on it matters most for this reader, judged in the background from their goals and what's known of them. */
  emphasis?: Emphasis;
  /**
   * A link brought to the canvas: what the librarian decided to read besides the page before drawing it, and why
   * (a repository's files, the paper its code implements, a page it links to); or that the page was enough.
   */
  prepared?: { status: "working" | "done" | "failed"; why?: string; read?: { title: string; url: string }[] };
  /** For a linked page: the whole page, section by section, restructured into shapes without loss. */
  sections?: PageSection[];
  /** Explains a typed question: its last section is how it unfolds, not how a page uses it. */
  flow?: boolean;
  /**
   * For a typed question answered by several approaches (methods, lines of evidence, schools): the
   * model's split, decided once. This card then frames the question, and each approach is a card of
   * its own in a row to its right, on a category bus, with a Y-connector into what they add up to.
   * False when the model judged the question to have one answer.
   */
  survey?: Survey | false;
  /**
   * One card of a row side by side on a bus out of its parent (`parentId`): an approach of a survey
   * (`method`), or one of the concepts opened on a card (`part`); or what a survey's approaches add up to (`sum`).
   */
  branch?: "method" | "part" | "sum";
  /** Where the card's subject has been seen taught (or assumed), from the course map. */
  taught?: CourseSighting[];
  lookImage?: string;
  looking?: "working" | "failed" | "done";
  /** The looks were snapped to the page's ink (older ones drifted along their line). */
  snapped?: boolean;
  /** The beginner search the explanation will use, kept so it can resume after a question. */
  searchQuery?: string;
  subject?: string;
  transcription?: string;
  topic?: string;
  /** Older cards: plain paragraphs. Newer cards carry `sem` instead. */
  facets?: Facets;
  sem?: Sem;
  sources?: FoundSource[];
  /** Older cards: the System One check that the explanation climbs (0 = clearly descends). No longer made or shown. */
  climb?: number;
  rewritten?: boolean;
  /** Older cards: readings as likelihoods, before levels. Not shown. */
  qualities?: Record<string, number>;
  /** Being measured, behind the finished card: its small bars breathe meanwhile. */
  measuring?: boolean;
  /** How it reads, measured once it's written (AXIOMS 34): shown when the reader would rewrite it, to ask for more or less. */
  levels?: Levels;
  /** What was measured before the reader's last rewrite, so they can see whether it moved the way they asked. */
  levelsWas?: Levels;
  /** Done and shown, and its math being mended: a formula didn't parse, or LaTeX was loose in the words. */
  mathFixing?: boolean;
  /** Its brief answer is shown, and the rest is being written to expand on it. */
  expanding?: boolean;
  /** This card looks at the work in its box (what it's doing, what that's called) rather than explaining it. */
  look?: boolean;
  work?: WorkLook;
  error?: string;
  /** Tries made again by themselves after failing (up to RETRY_TRIES), and when the next one is due ("" when none is). */
  retries?: number;
  retryAt?: string;
}

/** How many times a failed card tries again by itself, waiting 2, 4, 8, 16, then 32 seconds. */
export const RETRY_TRIES = 5;
export const retryDelay = (n: number) => 2000 * 2 ** (n - 1);

/**
 * Ink: strokes drawn by hand on the canvas, one drawing session's worth. Kept and shown as drawn;
 * what they mean is the reader's (the model leaves them alone unless told what they mean).
 */
export interface InkItem extends ItemState {
  kind: "ink";
  id: string;
  /** Each stroke's points as x, y pairs, flattened, relative to the ink's top-left (x, y). */
  strokes: number[][];
  /**
   * What it was drawn on (its first stroke started there) and where that was then: it's shown that
   * far from where the thing is now, so it moves with it however it moves. Loose ink has none.
   */
  on?: { id: string; ax: number; ay: number };
  author?: Actor;
  at: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** How thick ink is drawn, in canvas units. */
export const INK_WIDTH = 7;

/** Where ink is shown: where it was drawn, moved as far as what it's on has moved since. */
export function inkPlace(ink: InkItem, byId: Map<string, Item>): { x: number; y: number } {
  const a = ink.on && byId.get(ink.on.id);
  if (!ink.on || !a || a.kind === "region" || a.kind === "ink" || a.hidden) return { x: ink.x, y: ink.y };
  return { x: ink.x + a.x - ink.on.ax, y: ink.y + a.y - ink.on.ay };
}

/**
 * One place on a map of a source: a few plain words for a part of it, written from the source
 * itself, and where that part starts.
 */
export interface OutlineLabel {
  name: string;
  words: string;
  /** The passage it starts at: a paragraph of a PDF's reading, or a stretch of a video's transcript. */
  from: number;
  /** Where that is, as a reader finds it: a page of the PDF, or seconds into the video. */
  at: number;
}

/** A source's own shape: why it exists, what it is, what it shows in its order, and where it lands. */
export interface Outline {
  why: OutlineLabel[];
  what: OutlineLabel;
  /** In the source's order: each runs until the next starts, the last to the end of the map's span. */
  steps: OutlineLabel[];
  lands?: OutlineLabel;
}

/**
 * A map of a source (a PDF, a video), or of one part of it: its shape drawn among plain labels,
 * not explained. A part's map hangs from the label it opens (`under`); nothing is mapped until
 * asked for, so a 700-page book is only ever as deep as the reader went.
 */
export interface OutlineItem extends ItemState {
  /** How hard the model thought for what it holds now: when it was made, or last redone. */
  thinking?: ThinkingLevel;
  kind: "outline";
  id: string;
  /** Kept to come back to: listed under Bookmarks on the canvas, as a card is. */
  bookmarked?: boolean;
  /** A color the reader gave the map to sort things for themselves: it means nothing to Saseo. */
  tint?: Tint | null;
  sourceId: string;
  unit: "page" | "time" | "para";
  /** The passages it covers ([from, to)), and where they start and end as pages or seconds; `to` is -1 until a whole source's length is known. */
  span: { from: number; to: number; atFrom: number; atTo?: number };
  under?: { outlineId: string; key: string };
  /** Another narrative of the map with this id: a facet of the same source, its own card (docs/spec.html). */
  facetOf?: string;
  title: string;
  x: number;
  y: number;
  w: number;
  /** Height as last drawn, recorded with moves. */
  h?: number;
  outlineState: "mapping" | "done" | "failed";
  outline?: Outline;
  /** A linked page's map: the page cut into chunks along threads (instead of `outline`). */
  chunked?: ChunkMap;
  /** A page or PDF spelled in the shape letters (docs/SHAPES.md): what Map it makes now. */
  spelled?: Spelling;
  /**
   * What's mapped when a reader asked for a map in a card's conversation ("do that in a map"): there's no page to
   * read, so the model writes the piece, and that is spelled as a page would be. Its source is the card it was
   * asked on.
   */
  written?: { asked: string; text: string };
  /** Shapes grown from its boxes, as on a card (a map is a card, with the same rules). */
  ext?: Extension[];
  /** Cross-checks of its pieces, and which pieces have been checked (AXIOMS 27). */
  checks?: CrossCheck[];
  checked?: string[];
  /** While it's revised (the map as it is, what checking found, tried again to do better): since when. */
  revising?: string;
  /** Why the last revision came to nothing. */
  reviseError?: string;
  /** Pages found while growing it. */
  sources?: FoundSource[];
  /** Its conversation, as a card's: asked about, it answers from the map and its source. */
  chat?: ChatMessage[];
  chatPending?: boolean;
  /** While a page is chunked: how many of its sections are done, and when the last one finished. */
  /**
   * While it's made: steps done of how many, when it last moved and when it began, what each reading is
   * finding (its main things, and why it has its shape, in words), what the readings agreed on, and the
   * boxes as they're drawn.
   */
  mapProgress?: {
    done: number;
    of: number;
    at: string;
    started?: string;
    /** How long the piece is, in words. */
    words?: number;
    /** From maps made before the notes sheet: what each whole-text reading found. */
    found?: { main: string[]; why: string[] }[];
    /** A video with no transcript, being listened to before it's mapped: seconds heard, of its length. */
    hearing?: { upTo: number; of: number };
    /** What step it's on: taking notes part by part, finding its shape, drawing, checking. */
    phase?: "notes" | "shape" | "drawing" | "checking";
    /** When a server restart stopped it and it was started again (the parts it had read are kept). */
    resumed?: string;
    /** Each part of the piece, and the names of the notes taken on it so far. */
    parts?: { title: string; done: boolean; notes: string[] }[];
    agreed?: string[];
    /** The boxes' names, as they're drawn. */
    drawing?: string[];
  };
  outlineError?: string;
  author?: Actor;
  at: string;
}

/**
 * One thing a page says that stands on its own (an idea, a mechanism, an event, a finding), as the
 * page's own paragraphs: not a paragraph, and not rewritten. Its title and gist are only labels.
 */
export interface Chunk {
  id: string;
  title: string;
  gist: string;
  kind: string;
  when?: string;
  /** Its paragraphs, as `paragraphs(pageText)` numbers them. */
  paras: number[];
  /** The page's section it's in. */
  section: string;
  /** A PDF's: the page it starts on. */
  page?: number;
  /** A PDF's: its own words, kept with it (a PDF's text isn't on the canvas to open). */
  words?: string[];
  /** A paper's numbered statement, as the paper names it: "Lemma 4". */
  label?: string;
  /** Its part in the paper's logic: the main result, a route to it, a step, or the prose around it. */
  role?: "main" | "route" | "step" | "context";
  /** The pages its proofs start on; more than one when the paper proves it more than one way. */
  proofs?: number[];
}

/** What the page itself says joins two chunks. */
export const CHUNK_LINKS = ["causes", "part of", "example of", "depends on", "contrasts with", "proves"] as const;
export type ChunkLinkKind = (typeof CHUNK_LINKS)[number];
export interface ChunkLink {
  from: string;
  to: string;
  kind: ChunkLinkKind;
  why: string;
}

/** A line a reader can follow through the page, across its sections: some of its chunks, in order. */
export interface ChunkThread {
  name: string;
  ids: string[];
}

/** A long page read as chunks along threads, so it's connected pieces instead of one long scroll. */
export interface ChunkMap {
  what: { name: string; words: string };
  chunks: Chunk[];
  links: ChunkLink[];
  threads: ChunkThread[];
  /** A paper (a PDF): drawn as what rests on what, not as threads. */
  paper?: boolean;
  /** A paper with numbered statements: its main result, and the results that each get to it. */
  main?: string;
  routes?: { name: string; via: string }[];
}

/** The chunk a paragraph of the page is in, or the nearest one before it. */
export function chunkAt(map: ChunkMap, para: number): string | null {
  let best: { id: string; d: number } | null = null;
  for (const c of map.chunks)
    for (const p of c.paras) {
      if (p === para) return c.id;
      if (p < para && (!best || para - p < best.d)) best = { id: c.id, d: para - p };
    }
  return best && best.d <= 3 ? best.id : null;
}

/** How wide a map is drawn. */
export const OUTLINE_WIDTH = 980;
/** How wide a linked page's map is drawn: a thread's chunks run across it. */
export const CHUNK_MAP_WIDTH = 1500;

/** A label's key on its map: "why-0", "what", "step-2", "lands". */
export function outlineLabels(o: Outline): { key: string; label: OutlineLabel }[] {
  return [
    ...o.why.map((label, i) => ({ key: `why-${i}`, label })),
    { key: "what", label: o.what },
    ...o.steps.map((label, i) => ({ key: `step-${i}`, label })),
    ...(o.lands ? [{ key: "lands", label: o.lands }] : []),
  ];
}

/** The passages a step of a map stands for, and where they start and end: what mapping it maps. */
export function stepSpan(item: OutlineItem, i: number): OutlineItem["span"] | null {
  const steps = item.outline?.steps ?? [];
  const step = steps[i];
  if (!step) return null;
  const next = steps[i + 1];
  return { from: step.from, to: next ? next.from : item.span.to, atFrom: step.at, ...(next ? { atTo: next.at } : item.span.atTo !== undefined ? { atTo: item.span.atTo } : {}) };
}

/**
 * Which label of a map a place in its source falls under: the step it's in (by passage, or by page
 * or second), else what the map is of. Null when it's outside the map's span.
 */
export function labelAt(item: OutlineItem, where: { from?: number; at?: number }): string | null {
  const o = item.outline;
  if (!o) return null;
  const inSpan =
    where.from !== undefined
      ? where.from >= item.span.from && where.from < item.span.to
      : where.at !== undefined && where.at >= item.span.atFrom && (item.span.atTo === undefined || where.at < item.span.atTo);
  if (!inSpan) return null;
  let key = "what";
  o.steps.forEach((s, i) => {
    if (where.from !== undefined ? s.from <= where.from : s.at <= where.at!) key = `step-${i}`;
  });
  return key;
}

export type Item = ImageItem | RegionItem | CardItem | NoteItem | InkItem | OutlineItem;

/**
 * Strokes as drawn (canvas coordinates, each a flat list of x, y pairs) made into ink's place and
 * shape: its box, and each point relative to the box's corner, to a tenth of a unit. Null when
 * there's nothing to draw. Within limits, so a drawing can't swell the log.
 */
export function inkFrom(raw: unknown): Pick<InkItem, "x" | "y" | "w" | "h" | "strokes"> | null {
  if (!Array.isArray(raw)) return null;
  const strokes = raw
    .slice(0, 400)
    .filter((s): s is unknown[] => Array.isArray(s))
    .map((s) => s.slice(0, 4000).map(Number))
    .map((s) => (s.length % 2 ? s.slice(0, -1) : s))
    .filter((s) => s.length >= 2 && s.every(Number.isFinite));
  if (!strokes.length) return null;
  const pad = INK_WIDTH;
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const s of strokes)
    for (let i = 0; i < s.length; i += 2) {
      x0 = Math.min(x0, s[i]);
      x1 = Math.max(x1, s[i]);
      y0 = Math.min(y0, s[i + 1]);
      y1 = Math.max(y1, s[i + 1]);
    }
  const x = Math.floor(x0 - pad);
  const y = Math.floor(y0 - pad);
  const r = (n: number) => Math.round(n * 10) / 10;
  return {
    x,
    y,
    w: Math.ceil(x1 + pad) - x,
    h: Math.ceil(y1 + pad) - y,
    strokes: strokes.map((s) => s.map((n, i) => r(n - (i % 2 ? y : x)))),
  };
}



export type CanvasEvent =
  | { type: "add"; item: Item }
  | { type: "update"; id: string; patch: ItemPatch }
  | { type: "hide"; ids: string[] }
  | { type: "show"; ids: string[] }
  /**
   * Things moved. By the learner, unless `auto`: the machine may move what it placed (to make room
   * as cards grow, or when asked to untangle), but never what the learner has moved themselves.
   */
  | { type: "move"; moves: Move[]; auto?: true }
  | { type: "collapse"; ids: string[]; collapsed: boolean }
  | { type: "chat"; id: string; message: ChatMessage }
  /** An edit or a retry: the conversation from message `from` on is taken out (kept in chatWas). */
  | { type: "chatTrim"; id: string; from: number }
  /** The learner restacked things: front, back, forward, backward. */
  | { type: "z"; order: { id: string; z: number }[] }
  /** A goal, as it now is (added, reworded, finished, cleared, or given another card). */
  | { type: "goal"; goal: Goal }
  /** The goal the reader picked to look through: everything written next is written for it (null: none picked). */
  | { type: "lens"; goal: string | null }
  /**
   * The learner turned an image a quarter turn (1 clockwise, -1 counterclockwise). Only how it's
   * shown changes: the picture, its size in pixels and the boxes on it stay as they are. (The
   * first turns recorded an `asset`, a turned copy; it's not used.)
   */
  | { type: "rotate"; id: string; turn: 1 | -1; asset?: string };

/** The image's footprint, size in pixels and how it's turned: all that's needed to place things on it. */
type Shown = { w: number; h: number; naturalW: number; naturalH: number; turn?: number };

/** How many quarter turns clockwise an image is shown at, 0 to 3. */
export const turnsOf = (img: { turn?: number }) => (((img.turn ?? 0) % 4) + 4) % 4;

/**
 * Where a block `want.w` by `want.h` can go without covering anything: at `want` if it's clear,
 * else further down the same column (not too far), else in the next clear column to the right.
 */
const NAMED: Record<string, string> = { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " ", ndash: "–", mdash: "—", hellip: "…", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", middot: "·", copy: "©", reg: "®", trade: "™" };
/** Text with its HTML entities undone, as many times as it was escaped (sites and searchers sometimes escape twice). */
export function unescapeHtml(s: string): string {
  let out = s;
  for (let i = 0; i < 3; i++) {
    const next = out.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) =>
      e[0] === "#" ? String.fromCodePoint(e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : (NAMED[e.toLowerCase()] ?? m),
    );
    if (next === out) break;
    out = next;
  }
  return out.replace(/\s+/g, " ").trim();
}

/**
 * Where a new card goes beside `from`: to its right if that's clear, else the nearest clear spot any way (left,
 * right, above or below). Everything on the canvas takes room (cards, maps, PDFs, videos, pictures, notes), not only cards;
 * `height` guesses an item's height where it hasn't been measured.
 */
export function besideFree(items: Item[], from: { id?: string; x: number; y: number; w: number }, height: (i: Item) => number, room = { w: CARD_WIDTH, h: 900 }): { x: number; y: number } {
  // The card it's beside takes room too: looking any way, the new one could land on it.
  const boxes = items.filter((i) => !i.hidden && i.kind !== "region" && i.kind !== "ink").map((i) => {
    const r = i as Item & { x: number; y: number; w: number };
    return { x: r.x, y: r.y, w: r.w, h: height(i) };
  });
  // Beside it if that's clear; else the nearest clear spot any way (the user, 2026-12-29).
  return freeSpot(boxes, { x: from.x + from.w + 64, y: from.y, ...room }, 24, 100_000, "any");
}

/** A height for an item not yet measured: what it says it is, else a likely one for its kind. */
export const likelyHeight = (i: Item, card = 300): number => (i as { h?: number }).h ?? (i.kind === "card" ? card : i.kind === "outline" ? 800 : i.kind === "note" ? 70 : 400);

export function freeSpot(boxes: Rect[], want: Rect, gap = 60, reach = 1400, along: "down" | "right" | "any" = "down"): { x: number; y: number } {
  const hits = (x: number, y: number) => boxes.filter((b) => x < b.x + b.w + gap && b.x < x + want.w + gap && y < b.y + b.h + gap && b.y < y + want.h + gap);
  // Any way at all, left, right, above or below: the clear spot nearest where it was wanted, beside one of the things
  // there (the user, 2026-12-29: "we can do any direction ... we just don't want things to overlap and crowd").
  if (along === "any") {
    if (!hits(want.x, want.y).length) return { x: want.x, y: want.y };
    const spots: { x: number; y: number }[] = [];
    for (const b of boxes) {
      const xs = [b.x - want.w - gap, b.x + b.w + gap, want.x, b.x];
      const ys = [b.y - want.h - gap, b.y + b.h + gap, want.y, b.y];
      for (const x of xs) for (const y of ys) spots.push({ x: Math.round(x), y: Math.round(y) });
    }
    const far = (p: { x: number; y: number }) => Math.hypot(p.x - want.x, p.y - want.y);
    const clear = spots.filter((p) => !hits(p.x, p.y).length).sort((a, b) => far(a) - far(b));
    if (clear.length) return clear[0];
  }
  let x = want.x;
  // Level with where it was asked for: the first clear room to the right, never further down.
  if (along === "right") {
    for (let step = 0; step < 200; step++) {
      const over = hits(x, want.y);
      if (!over.length) return { x, y: want.y };
      x = Math.max(...over.map((b) => b.x + b.w)) + gap;
    }
    return { x, y: want.y };
  }
  for (let col = 0; col < 40; col++) {
    let y = want.y;
    while (y <= want.y + reach) {
      const over = hits(x, y);
      if (!over.length) return { x, y };
      y = Math.max(...over.map((b) => b.y + b.h)) + gap;
    }
    // This column is full near where it was wanted: past what blocks it, to the right.
    const blocking = hits(x, want.y);
    x = (blocking.length ? Math.max(...blocking.map((b) => b.x + b.w)) : x + want.w) + gap;
  }
  return { x, y: want.y };
}

/**
 * Where a rectangle in an image's own pixels shows on it, from its top-left corner on the canvas,
 * as the image is turned. The image's footprint (`w` by `h`) is as shown, already turned.
 */
export function shownRect(r: Rect, img: Shown): Rect {
  const t = turnsOf(img);
  // The picture's shown size before turning, and how much it's scaled from its pixels.
  let [W, H] = t % 2 ? [img.h, img.w] : [img.w, img.h];
  const k = W / img.naturalW;
  let out = { x: r.x * k, y: r.y * k, w: r.w * k, h: r.h * k };
  for (let i = 0; i < t; i++) {
    out = turnRect(out, W, H, 1);
    [W, H] = [H, W];
  }
  return out;
}

/** The other way: a rectangle as shown on the image (from its top-left) in the image's own pixels. */
export function ownRect(r: Rect, img: Shown): Rect {
  const t = turnsOf(img);
  let [W, H] = [img.w, img.h];
  let out = r;
  for (let i = 0; i < t; i++) {
    out = turnRect(out, W, H, -1);
    [W, H] = [H, W];
  }
  const k = img.naturalW / W;
  return { x: Math.round(out.x * k), y: Math.round(out.y * k), w: Math.round(out.w * k), h: Math.round(out.h * k) };
}

/** A rectangle in an image's pixels, after the image (`w` by `h` before) turns a quarter. */
export function turnRect(r: Rect, w: number, h: number, turn: 1 | -1): Rect {
  return turn === 1 ? { x: h - (r.y + r.h), y: r.x, w: r.h, h: r.w } : { x: r.y, y: w - (r.x + r.w), w: r.h, h: r.w };
}

/**
 * Why the reader is reading, in their words: the lens everything written for them is written through
 * (the one picked in CanvasState.lens; a librarian's guess only while the reader has set none). Goals are open-ended, never finished; "done" is only in old
 * logs. They form a tree (a narrower goal under a broader one, read together), and each card is
 * noted under one, which is what lights up when a goal is hovered. Rewording one keeps what it was.
 */
export interface Goal {
  id: string;
  text: string;
  /** The goal this one serves; none for a goal of its own. */
  parentId?: string;
  kind: "goal" | "subgoal" | "detour";
  /** "done" is only in old logs, from when goals could be checked off; it reads as open. */
  status: "open" | "done" | "dropped";
  /** The cards that work toward it, in the order they came. */
  cards: string[];
  /** Its earlier wordings, oldest first. */
  was?: string[];
  /** Who set it: the librarian's guess, or the learner. */
  by: "librarian" | "you";
  at: string;
}

export interface Move {
  id: string;
  x: number;
  y: number;
  /** A card's height as drawn when it was moved, so overlap above and below can be checked. */
  h?: number;
  /** A card's new width, when it was resized. */
  w?: number;
}

/** How narrow and how wide a card can be dragged. */
export const CARD_MIN_WIDTH = 280;
export const CARD_MAX_WIDTH = 4000;

/** Position is semantic: an explanation sits at least this far from what it explains, on any side, never on it. */
export const MIN_CHILD_GAP = 24;

/** A canvas: a name and a stable id, which is what its URL (/c/<id>) is built from. */
/** A page's text as paragraphs, numbered the same way on the server and in the browser. */
/**
 * A heading paragraph in page text: "## " a section, "### " a subsection, "#### " anything deeper,
 * as the page itself nested them. Its level (2 to 4) and words.
 */
export function headingOf(p: string): { level: number; text: string } | undefined {
  const m = /^(#{2,4}) ([\s\S]*)$/.exec(p);
  return m ? { level: m[1].length, text: m[2].trim() } : undefined;
}

export const paragraphs = (text: string): string[] =>
  text
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

export interface CanvasInfo {
  id: string;
  name: string;
  /** Named after what's on it, not by a person: it's renamed as better titles arrive. */
  autoNamed?: boolean;
  createdAt: string;
  /** Who it belongs to when accounts are on. Canvases from before accounts belong to the admins. */
  owner?: string;
  /** In the trash since then. Nothing in it is deleted; it can be restored. */
  trashedAt?: string;
  /** What the reader has told the librarian about their goal and background on this canvas. */
  reader?: ReaderNote[];
  /** The owner's name, as others see it. */
  ownerName?: string;
  /** People it's shared with, besides its owner. */
  members?: Member[];
  /** Links that let whoever has them join, as an editor or a viewer. Only the owner sees these. */
  links?: ShareLink[];
  /** How far into the log each person (by id) has looked: what came after is new to them. */
  seen?: Record<string, number>;
  /** People who asked to be let in (a link to it led them here), waiting for its owner. Only the owner sees these. */
  requests?: AccessRequest[];
  /**
   * Assistants that read it through a share link (its plain pages, docs: "People and AI"), by name when their
   * user agent says (ChatGPT, Claude…), else "An AI": when last, and how many pages. Only the owner sees these.
   */
  aiReaders?: { name: string; at: string; pages: number }[];
}

/** What someone can do on a canvas: everything (its owner), add and change things, or only look. */
export type Role = "owner" | "editor" | "viewer";

/** Someone a canvas is shared with. */
/** Someone asking to be let onto a canvas they can't open. */
export interface AccessRequest {
  id: string;
  name: string;
  at: string;
}

export interface Member {
  id: string;
  name: string;
  role: "editor" | "viewer";
  joinedAt: string;
}

/** A link that lets whoever has it join a canvas. */
export interface ShareLink {
  token: string;
  role: "editor" | "viewer";
  createdAt: string;
}

/** How hard the model thinks: off, or how much. */
export type ThinkingLevel = "off" | "low" | "medium" | "high";

/** Who did something on a canvas: a person, or (later) an agent. */
export interface Actor {
  id: string;
  name: string;
  /** How hard the model thinks for this one piece of work, when the person chose it for it (a rewrite). */
  thinking?: ThinkingLevel;
}

/**
 * Something someone else did on a canvas since you last looked, per thing it touched: added it,
 * removed it, put it back, moved it, changed it (a note reworded, a card grown or asked about), or
 * a goal. `before` is where a moved thing was, so the move can be undone.
 */
export interface Change {
  id: string;
  what: "added" | "removed" | "restored" | "moved" | "changed" | "goal";
  by: Actor;
  at: string;
  /** The thing's name as the canvas shows it. */
  label: string;
  before?: { x: number; y: number };
}

/** A canvas as the list shows it: its name, plus what it holds and when it last changed. */
export interface CanvasSummary extends CanvasInfo {
  /** What you can do on it. */
  role: Role;
  updatedAt: string;
  cards: number;
  pages: number;
}

/**
 * One step in a canvas's history, for the timeline: what happened to which things, when, and by whom.
 * Work done for a step (a card being written after it was added) belongs to it.
 */
export interface TimelineStep {
  seq: number;
  at: string;
  what: "added" | "removed" | "restored" | "moved" | "changed" | "asked" | "goal";
  /** The things it touched. */
  ids: string[];
  /** What they're called, or what was asked. */
  label: string;
  /** Who did it; absent for the server's own work and in old logs. */
  by?: Actor;
  /** Done by whoever is looking. */
  mine?: boolean;
  /** For something added: what kind of thing it is ("card", "map", "pdf", "videos"...) and what it came from. */
  kind?: string;
  from?: string;
}

export interface LoggedEvent {
  seq: number;
  at: string;
  event: CanvasEvent;
  /** Who did it (or asked for the work that did it). Absent for the server's own work, and in old logs. */
  by?: Actor;
}

export interface CanvasState {
  seq: number;
  items: Item[];
  goals?: Goal[];
  /** The goal the reader picked as the lens for what's written next. */
  lens?: string;
  /** When the last event was recorded. */
  updatedAt?: string;
}

/** New cards are laid out for landscape screens; any card's right edge drags it wider or narrower. */
export const CARD_WIDTH = 720;
/** A page read from a link is wider: it holds an article, not a diagram. */
export const SOURCE_WIDTH = 960;

// Sounds an open microphone hears that aren't anyone asking anything.
const FILLER = new Set(["a", "i", "o", "oh", "uh", "um", "umm", "uhm", "hmm", "hm", "mm", "mhm", "ah", "eh", "er", "huh", "the", "and", "so", "is", "it", "to", "of", "you", "thank", "thanks", "bye"]);

/**
 * Whether something heard on a call is worth answering: real words, not a stray "o" or "a",
 * a cough the recognizer turned into a syllable, or silence. One word counts if it's a word
 * that could be a question on its own ("why", "really", "eigenvectors").
 */
export function substantive(text: string): boolean {
  const words = (text.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? []).filter((w) => !FILLER.has(w));
  if (words.length >= 2) return true;
  return words.length === 1 && (words[0].length >= 3 || ["no", "ok", "go"].includes(words[0]));
}

// ---- Relations: what a connection between two things asks ----
// A connection carries meaning, and the meaning decides how it is drawn (a theme), never the reverse.

export const RELATION_KINDS = ["relates", "differs", "disputes", "leads", "within"] as const;
export type RelationKind = (typeof RELATION_KINDS)[number];

/** The question each kind asks, as the reader chooses it when connecting two things. */
export const RELATION_ASK: Record<RelationKind, string> = {
  relates: "How are they related?",
  differs: "How are they different?",
  disputes: "Where do they disagree?",
  leads: "Does one lead to the other?",
  within: "Is one part of the other?",
};

/** Between the two names while the librarian works out the relation's own name. */
export const RELATION_MARK: Record<RelationKind, string> = { relates: "⟷", differs: "≠", disputes: "vs", leads: "→", within: "⊂" };

/** Kinds where one of the two comes first: it leads to the other, or is a part of it. */
export const DIRECTED: RelationKind[] = ["leads", "within"];

/**
 * One end of a relation: an item on the canvas, or a box inside a map, written "<map id>~<box id>" (a map is
 * a card, and its boxes can be connected as cards are).
 */
export function relEnd(ref: string): { id: string; node?: string } {
  const k = ref.indexOf("~");
  return k < 0 ? { id: ref } : { id: ref.slice(0, k), node: ref.slice(k + 1) };
}

/** A box in a map, by its end: its name and what it says, if the map still has it. */
export function mapBox(item: Item | undefined, node: string | undefined): { name: string; says: string } | undefined {
  if (!node || item?.kind !== "outline" || !item.spelled) return undefined;
  const n = item.spelled.nodes.find((x) => x.id === node);
  return n ? { name: n.name, says: n.says } : undefined;
}

/** A PDF being read on the canvas, and a page taken out of it (world pixels wide). */
export const DOC_WIDTH = 620;
export const PAGE_WIDTH = 480;

/** Find on a canvas (/): where to look, and what was found, by kind of thing. */
export type FindScope = "titles" | "cards" | "media";
export interface FindHit {
  id: string;
  title: string;
  /** Where the words were found: the title, the thing's own words, or its source. */
  in?: FindScope;
  /** The words around the first place found. */
  snippet?: string;
  /** How many places. */
  count?: number;
  /** In a PDF: the page of the first place. In a video: its second. */
  page?: number;
  t?: number;
}
export interface FindGroup {
  kind: string;
  label: string;
  hits: FindHit[];
}

/**
 * How a card reads, each a level from 1 to 4 (AXIOMS 34): measured, never set. A fixed set in version 1, in this order
 * everywhere it's drawn, so the small bars beside redo come to be read as the meters in the rewrite box. A few named
 * levels, not a percentage: "100 graduated levels of how formal something is is a ludicrous idea" (the user,
 * 2026-12-23). The levels and their names are a first try, expected to change.
 */
export type Levels = { technical: number; formal: number; specific: number; long: number };
export const LEVEL_COUNT = 4;
export const QUALITIES: { key: keyof Levels; label: string; levels: [string, string, string, string] }[] = [
  { key: "technical", label: "Technical", levels: ["everyday words", "a few terms, explained", "the field's terms", "specialist shorthand"] },
  { key: "formal", label: "Formal", levels: ["pictures and analogies", "worked examples", "step-by-step argument", "definitions and notation"] },
  { key: "specific", label: "Specific", levels: ["the big idea", "the idea, with an example", "cases worked through", "figures and numbers"] },
  { key: "long", label: "Long", levels: ["a few lines", "a paragraph", "a few paragraphs", "a full page"] },
];
