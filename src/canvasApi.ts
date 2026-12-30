import type { CellOutput } from "./python.ts";
import { unreachable } from "./api.ts";
export type { NoteHistory } from "../shared/canvas.ts";
import type { Item, Move, Change, Role, ShareLink, NoteHistory, NoteItem, InkItem, OutlineItem, CanvasInfo, CanvasState, CanvasSummary, CardItem, ClusterChart, Extension, FindGroup, Goal, ImageItem, NotebookCell, ImageSource, Rect, RegionItem, Tint, TimelineStep, CardHighlight, PdfHighlight } from "../shared/canvas.ts";

async function json<T>(res: Response): Promise<T> {
  if (res.status === 401) location.reload();
  if (!res.ok) {
    const down = unreachable(res.status);
    if (down) throw new Error(down);
    const body = await res.text();
    throw new Error(`HTTP ${res.status}: ${body.slice(0, 200)}`);
  }
  return res.json() as Promise<T>;
}

const send = (method: string, path: string, body: unknown) =>
  fetch(path, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const post = (path: string, body: unknown) => send("POST", path, body);

/** A canvas's sort by kind, whether it's categorized now, and where its things were before it was. */
export type Categorized = { chart: ClusterChart; on: boolean; before: Record<string, { x: number; y: number }> };
/** A reply whose error is a sentence to show as it is (`{"error": "..."}`). */
async function said<T>(res: Response): Promise<T> {
  if (res.ok) return res.json() as Promise<T>;
  const body = (await res.json().catch(() => ({}))) as { error?: string };
  throw new Error(body.error ?? unreachable(res.status) ?? `HTTP ${res.status}`);
}

/** Canvases found to have the words on them, a batch at a time, with how many of how many have been looked through. */
export type InsideHit = { id: string; name: string; updatedAt: string; found: { id: string; title: string; label: string; snippet?: string; page?: number }[] };
export type InsideBatch = { hits: InsideHit[]; done: number; total: number; end?: boolean; error?: string };

/** The list of canvases, and making or renaming one. */
export const canvasesApi = {
  /** Every canvas you can open, trashed ones included, most recently changed first. */
  list: () => fetch("/api/canvases").then((r) => json<CanvasSummary[]>(r)),
  /**
   * Every canvas you can open with these words on it (in a card, a map, a note, a PDF, a video), and where. Slow, so
   * it comes in batches as they're looked through; the function returned stops it.
   */
  inside: (q: string, on: (m: InsideBatch) => void): (() => void) => {
    const es = new EventSource(`/api/canvases/search?q=${encodeURIComponent(q)}`);
    es.onmessage = (e) => {
      const m = JSON.parse(e.data) as InsideBatch;
      on(m);
      if (m.end) es.close();
    };
    es.onerror = () => {
      es.close();
      on({ hits: [], done: 0, total: 0, end: true, error: "the connection dropped" });
    };
    return () => es.close();
  },
  /** Saseo's own tutorials: id, title and length. */
  tutorials: () => fetch("/api/tutorials").then((r) => json<{ tutorials: { videoId: string; title: string; duration: number }[] }>(r)),
  create: (name: string) => post("/api/canvases", { name }).then((r) => json<CanvasInfo>(r)),
  rename: (id: string, name: string) => send("PATCH", `/api/canvases/${id}`, { name }).then((r) => json<CanvasInfo>(r)),
  /** Moves a canvas into or out of the trash; nothing in it is deleted. */
  trash: (id: string, trashed: boolean) => send("PATCH", `/api/canvases/${id}`, { trashed }).then((r) => json<CanvasInfo>(r)),
  /** The keys of the examples that are ready-made canvases. */
  preparedExamples: () => fetch("/api/examples").then((r) => json<{ prepared: string[] }>(r)),
  /** A copy of an example's ready-made canvas, yours to explore further. */
  openExample: (key: string, name: string) => post(`/api/examples/${encodeURIComponent(key)}`, { name }).then((r) => json<CanvasInfo>(r)),
  duplicate: (id: string) => post(`/api/canvases/${id}/duplicate`, {}).then((r) => json<CanvasInfo>(r)),
  /** For good: the canvas and its history are erased. */
  remove: (id: string) => send("DELETE", `/api/canvases/${id}`, {}).then((r) => json<{ ok: true }>(r)),
  /** What a share link is to, before joining. */
  joinInfo: (token: string) =>
    fetch(`/api/join/${encodeURIComponent(token)}`).then((r) => json<{ name: string; ownerName: string; role: ShareLink["role"]; already: Role | null }>(r)),
  /** Joins a canvas someone shared, under the name given (for a visitor not signed in). */
  join: (token: string, name: string) => post(`/api/join/${encodeURIComponent(token)}`, { name }).then((r) => json<{ id: string; name: string }>(r)),
};

export class CanvasNotFound extends Error {}

/** Everything on one canvas. */
export function canvasApi(cid: string) {
  const base = `/api/canvases/${encodeURIComponent(cid)}`;
  return {
    state: () =>
      fetch(base).then((r) => {
        if (r.status === 404) throw new CanvasNotFound(cid);
        return json<CanvasState & CanvasInfo & { role: Role }>(r);
      }),

    // ---- Sharing ----
    /** A link to share it with (the owner only). */
    addLink: (role: ShareLink["role"]) => post(`${base}/links`, { role }).then((r) => json<ShareLink>(r)),
    removeLink: (token: string) => send("DELETE", `${base}/links/${encodeURIComponent(token)}`, {}).then((r) => json<{ ok: true }>(r)),
    removeMember: (id: string) => send("DELETE", `${base}/members/${encodeURIComponent(id)}`, {}).then((r) => json<{ ok: true }>(r)),
    /** What other people did since you last looked. */
    /** A followed Google Doc: has it changed since Saseo last looked? */
    gdocCheck: (id: string) => post(`${base}/cards/${id}/gdoc/check`, {}).then((r) => said<{ changed: boolean }>(r)),
    /** What Saseo would add to the doc for `ask`, to show before writing. */
    gdocDraft: (id: string, ask: string) => post(`${base}/cards/${id}/gdoc/draft`, { ask }).then((r) => said<{ after: string; text: string; say: string }>(r)),
    gdocWrite: (id: string, after: string, text: string) => post(`${base}/cards/${id}/gdoc/write`, { after, text }).then((r) => said<{ ok: true }>(r)),
    /** The canvas as it was once step `seq` had happened. */
    at: (seq: number) => fetch(`${base}/at/${seq}`).then((r) => json<{ seq: number; at?: string; items: Item[]; goals: Goal[]; lens?: string }>(r)),
    /** Makes the canvas look as it did at step `seq`, as a new step; `was` is where moved things had been. */
    goBack: (seq: number) => post(`${base}/go-back`, { seq }).then((r) => json<{ show: string[]; hide: string[]; moves: Move[]; was: Move[] }>(r)),
    timeline: () => fetch(`${base}/timeline`).then((r) => json<{ seq: number; steps: TimelineStep[]; tokens?: number }>(r)),
    since: () => fetch(`${base}/since`).then((r) => json<{ since: number; latest: number; changes: Change[] }>(r)),
    /** You've seen everything up to `seq`. */
    seen: (seq: number) => post(`${base}/seen`, { seq }).then((r) => json<{ ok: true }>(r)),

    /** A live camera on the canvas. */
    /** Another of your canvases, as a card here that stands for it. */
    addCanvas: (canvasId: string, x: number, y: number) => post(`${base}/canvases`, { canvasId, x, y }).then((r) => said<{ card: CardItem }>(r)),
    addCamera: (x: number, y: number) => post(`${base}/camera`, { x, y }).then((r) => json<{ image: ImageItem }>(r)),
    addImage: (
      file: File,
      place: { x: number; y: number; w: number; h: number; naturalW: number; naturalH: number },
      source?: ImageSource,
    ) => {
      const form = new FormData();
      form.append("file", file);
      for (const [k, v] of Object.entries(place)) form.append(k, String(v));
      if (source) form.append("source", JSON.stringify(source));
      return fetch(`${base}/images`, { method: "POST", body: form }).then((r) => json<ImageItem>(r));
    },

    /** A figure a card shows, fetched through Saseo so its pixels can be read for a box on it. */
    figureUrl: (cardId: string, src: string) => `${base}/cards/${encodeURIComponent(cardId)}/figure?src=${encodeURIComponent(src)}`,
    addRegion: (body: { imageId: string; figure?: string; rect: Rect; card: { x: number; y: number }; marked: string; crop: string; text?: string; look?: boolean; ask?: string; shape?: string; said?: string }) =>
      post(`${base}/regions`, body).then((r) => json<{ region: RegionItem; card: CardItem }>(r)),

    /** A PDF file (dropped on the canvas): its pages, and its reading beside it. */
    addPdf: (file: File, x: number, y: number) => {
      const form = new FormData();
      form.append("file", file);
      form.append("x", String(x));
      form.append("y", String(y));
      return fetch(`${base}/pdfs`, { method: "POST", body: form }).then((r) => json<{ image: ImageItem; card: CardItem }>(r));
    },

    /** Where my pointer is on the canvas, for the others on it to see; or that it left. */
    pointer: (client: string, at: { x: number; y: number } | { gone: true }) => post(`${base}/pointer?client=${encodeURIComponent(client)}`, at).catch(() => {}),

    /** Starts from a link (the page is read) or a statement (explained beside it). */
    addSource: (input: string, x: number, y: number, from?: string) =>
      post(`${base}/sources`, { input, x, y, from }).then((r) => json<{ card?: CardItem; answer?: CardItem; image?: ImageItem; images?: ImageItem[]; total?: number }>(r)),

    /** Puts one of Saseo's own tutorials on the canvas, a video like any other. */
    addTutorial: (videoId: string, x: number, y: number) => post(`${base}/tutorials`, { videoId, x, y }).then((r) => json<{ image: ImageItem }>(r)),

    /** Asks the server to fetch its own copy of a video that can't be embedded. */
    hostVideo: (videoId: string) => post(`${base}/videos/${videoId}/host`, {}).then((r) => json<{ ok: true }>(r)),

    /** Stops a video at `t` seconds: the frame and what was said around it land at x, y. */
    moment: (videoId: string, t: number, x: number, y: number, whole?: boolean) =>
      post(`${base}/videos/${videoId}/moments`, { t, x, y, ...(whole ? { whole } : {}) }).then((r) => said<{ image?: ImageItem; card?: CardItem }>(r)),

    /** Takes a page out of a PDF being read: it lands at (x, y) as its own page. */
    takePage: (docId: string, page: number, x: number, y: number) =>
      post(`${base}/docs/${docId}/pages`, { page, x, y }).then((r) => json<{ image: ImageItem }>(r)),
    /** Asks how two cards are related; the answer is a new card between them. */
    relate: (body: { a: string; b: string; x: number; y: number; kind?: string }) =>
      post(`${base}/relate`, body).then((r) => json<{ card: CardItem }>(r)),

    descend: (body: { parentId: string; selection: string; context: string; piece?: string; x: number; y: number; mapAt?: { id: string; node: string } }) =>
      post(`${base}/descend`, body).then((r) => json<{ card: CardItem }>(r)),

    /** Leaves a note: loose, or about a card or an image (`on`). */
    addNote: (body: { text: string; x?: number; y?: number; on?: { id: string; key?: string; quote?: string } }) =>
      post(`${base}/notes`, body).then((r) => json<{ note: NoteItem }>(r)),
    /** Maps a PDF or a video (its shape, beside it), or opens a step of a map onto its own map. */
    mapSource: (sourceId: string, x?: number, y?: number) => post(`${base}/outlines`, { sourceId, x, y }).then((r) => said<{ outline: OutlineItem }>(r)),
    openStep: (outlineId: string, key: string, x?: number, y?: number) => post(`${base}/outlines/${outlineId}/open`, { key, x, y }).then((r) => said<{ outline: OutlineItem }>(r)),
    cardHeight: (cardId: string, h: number) => post(`${base}/cards/${cardId}/height`, { h }).then((r) => json<{ ok: true }>(r)),
    mapSize: (outlineId: string, w: number, h: number) => post(`${base}/outlines/${outlineId}/size`, { w, h }).then((r) => json<{ ok: true }>(r)),
    retryOutline: (outlineId: string) => post(`${base}/outlines/${outlineId}/retry`, {}).then((r) => json<{ ok: true }>(r)),
    /** Revises a map: the map as it is, what checking found, tried again to do better. */
    reviseOutline: (outlineId: string, thinking?: string) => post(`${base}/outlines/${outlineId}/revise`, thinking ? { thinking } : {}).then((r) => json<{ ok: true }>(r)),
    /** Ink drawn by hand (each stroke x, y pairs in canvas coordinates), on something or loose. */
    addInk: (strokes: number[][], on?: string) => post(`${base}/ink`, { strokes, on }).then((r) => json<{ ink: InkItem }>(r)),
    /** Rewords a note; what it said before is kept. */
    editNote: (id: string, text: string) => send("PATCH", `${base}/notes/${id}`, { text }).then((r) => json<{ note: NoteItem }>(r)),
    noteHistory: (id: string) => fetch(`${base}/notes/${id}/history`).then((r) => json<NoteHistory>(r)),

    /** Hides items and whatever depends on them; returns everything that was hidden. */
    /** Moves these (and what hangs off them) to a new canvas, linked both ways. */
    copyOut: (ids: string[]) => post(`${base}/copy-out`, { ids }).then((r) => json<{ canvas: CanvasSummary; ids: string[] }>(r)),
    moveOut: (ids: string[]) => post(`${base}/move-out`, { ids }).then((r) => json<{ canvas: CanvasSummary; link: NoteItem; ids: string[] }>(r)),
    /** The owner answers someone asking to join: let them edit, let them look, or not (null). */
    answerRequest: (userId: string, role: "editor" | "viewer" | null) => post(`${base}/requests/${encodeURIComponent(userId)}`, { role }).then((r) => json<{ ok: true }>(r)),
    hide: (ids: string[]) => post(`${base}/hide`, { ids }).then((r) => json<{ ids: string[] }>(r)),

    bookmark: (id: string, on: boolean) => post(`${base}/cards/${id}/bookmark`, { on }).then((r) => json<{ ok: true }>(r)),
    tint: (id: string, tint: Tint | null) => post(`${base}/cards/${id}/tint`, { tint }).then((r) => json<{ ok: true }>(r)),
    docHighlights: (id: string, highlights: PdfHighlight[]) => post(`${base}/docs/${id}/highlights`, { highlights }).then((r) => json<{ ok: true }>(r)),
    highlights: (id: string, highlights: CardHighlight[]) => post(`${base}/cards/${id}/highlights`, { highlights }).then((r) => json<{ ok: true }>(r)),
    defineDoc: (id: string, text: string, context: string) => post(`${base}/docs/${id}/define`, { text, context }).then((r) => json<{ means: string }>(r)),
    /** A word out of the glossary, off the card it was defined on: on this canvas or another of the reader's. */
    undefine: (id: string, text: string, canvasId = cid) => fetch(`/api/canvases/${canvasId}/undefine/${id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }) }).then((r) => json<{ ok: true }>(r)),
    otherGlossaries: () => fetch(`${base}/glossary/others`).then((r) => json<{ terms: { text: string; means: string; canvasId: string; canvasName: string; cardId: string }[] }>(r)),
    define: (id: string, text: string, context: string, piece?: string) => post(`${base}/cards/${id}/define`, { text, context, piece }).then((r) => json<{ means: string }>(r)),
    collapse: (ids: string[], collapsed: boolean) =>
      post(`${base}/collapse`, { ids, collapsed }).then((r) => json<{ ok: true }>(r)),

    /** Moves things; `auto` when it's the machine placing them (they stay free to be placed again). */
    /** `free`: put exactly where asked (a categorized country dragged by its name). */
    move: (moves: { id: string; x: number; y: number; h?: number }[], auto = false, free = false) =>
      post(`${base}/move`, { moves, ...(auto ? { auto: true } : {}), ...(free ? { free: true } : {}) }).then((r) => json<{ ok: true }>(r)),

    /** Answers the librarian's question on a card; "" skips it. */
    /** Restructures the whole of a linked page, section by section. */
    /** A read PDF's reference list, n to its entry (kept apart from the reading). */
    /** Whether words selected in a PDF are a reference (the decision model's call), and if so the works they point to. */
    selectedInDoc: (imageId: string, text: string, page?: number, around?: string) =>
      post(`${base}/docs/${imageId}/selected`, { text, page, around }).then((r) => json<{ reference: boolean; entries: { n?: number; entry: string; href: string }[] }>(r)),
    docReferences: (imageId: string) => fetch(`${base}/docs/${imageId}/references`).then((r) => json<{ references: Record<number, string> }>(r)),
    /** For each reference, the reader's other papers that cite it too. */
    docAlsoCited: (imageId: string) =>
      fetch(`${base}/docs/${imageId}/references/also`).then((r) => json<{ also: Record<number, { title: string; canvas: string; item: string }[]> }>(r)),
    sections: (cardId: string) => post(`${base}/cards/${cardId}/sections`, {}).then((r) => json<{ ok: true }>(r)),
    checkSources: (cardId: string) => post(`${base}/cards/${cardId}/sources/check`, {}).then((r) => json<{ ok: true }>(r)),
    names: (cardId: string) => post(`${base}/cards/${cardId}/names`, {}).then((r) => json<{ ok: true }>(r)),
    /** Grows a shape from a piece of a card's diagram. */
    extend: (cardId: string, body: { at: string; shape?: string; ask?: string; said?: string; focus?: string }) =>
      post(`${base}/cards/${cardId}/extend`, body).then((r) => json<{ ext: Extension }>(r)),
    /** Takes a cross-check's fix (added beside its piece) or sets it aside. */
    /** The canvas's cards as countries of the kinds of thing they are; and a kind split by what the reader says. */
    borders: () => fetch(`${base}/borders`).then((r) => json<Categorized>(r)),
    /** How far along sorting the canvas is: model calls made, of how many (none while nothing's being sorted). */
    bordersProgress: () => fetch(`${base}/borders/progress`).then((r) => json<{ done?: number; of?: number }>(r)),
    /** What's kept, without sorting: whether the canvas is categorized now. */
    bordersPeek: () => fetch(`${base}/borders?peek=1`).then((r) => json<Categorized | { chart: null; on: false; before: Record<string, never> }>(r)),
    /** Categorized on (with where things were) or off (handing back where they were). */
    categorized: (on: boolean, before?: Record<string, { x: number; y: number }>) =>
      post(`${base}/borders/categorized`, { on, ...(before ? { before } : {}) }).then((r) => json<{ on: boolean; before: Record<string, { x: number; y: number }> }>(r)),
    splitBorder: (path: string, by: string) => post(`${base}/borders/split`, { path, by }).then((r) => json<{ chart: ClusterChart }>(r)),
    unsplitBorder: (path: string) => post(`${base}/borders/unsplit`, { path }).then((r) => json<{ chart: ClusterChart }>(r)),
    find: (q: string, scopes: string[], signal?: AbortSignal) =>
      fetch(`${base}/find?q=${encodeURIComponent(q)}&in=${scopes.join(",")}`, { signal }).then((r) => json<{ groups: FindGroup[] }>(r)),
    check: (cardId: string, checkId: string, action: "add" | "dismiss") => post(`${base}/cards/${cardId}/checks/${checkId}`, { action }).then((r) => json<{ ok: true }>(r)),
    unextend: (cardId: string, extId: string) => post(`${base}/cards/${cardId}/extend/${extId}/remove`, {}).then((r) => json<{ removed: string[]; taken: Extension[] }>(r)),
    /** Brings back what an object card held before it was redone (swapping, so it can go again). */
    /** Answers your latest message again (the reply it replaces is kept in the card's history). */
    retryChat: (cardId: string) => post(`${base}/cards/${cardId}/chat/retry`, {}).then((r) => json<{ ok: true }>(r)),
    /** Sends an edited message in place of yours at `index`; what followed it is kept in the history. */
    editChat: (cardId: string, index: number, text: string) => post(`${base}/cards/${cardId}/chat/edit`, { index, text }).then((r) => json<{ ok: true }>(r)),
    /** Stops what a card's conversation is doing: its reply, and the cards it opened that are still being written. */
    stopChat: (cardId: string) => post(`${base}/cards/${cardId}/chat/stop`, {}).then((r) => json<{ ok: true }>(r)),
    /** A playground's picture failed here: asks for its script to be rewritten from the error (once). */
    splitCluster: (cardId: string, path: string) => post(`${base}/cards/${cardId}/cluster/split`, { path }).then((r) => json<{ ok: true; already?: boolean }>(r)),
    repairPicture: (cardId: string, view: string, error: string, knobs: Record<string, unknown>) =>
      post(`${base}/cards/${cardId}/playground/repair`, { view, error, knobs }).then((r) => json<{ ok: true; already?: boolean }>(r)),
    /** Turns a picture a quarter turn (1 clockwise, -1 counterclockwise); its boxes turn with it. */
    rotateImage: (imageId: string, turn: 1 | -1) => post(`${base}/images/${imageId}/rotate`, { turn }).then((r) => json<{ ok: true }>(r)),
    versionBack: (cardId: string, n: number) => post(`${base}/cards/${cardId}/versions/${n}/back`, {}).then((r) => json<{ ok: true }>(r)),
    objectBack: (cardId: string) => post(`${base}/cards/${cardId}/object/back`, {}).then((r) => json<{ ok: true }>(r)),
    /** A goal of your own, or one that something needs. */
    addGoal: (text: string, parentId?: string) => post(`${base}/goals`, { text, parentId }).then((r) => json<{ goal: Goal }>(r)),
    /** Rewords, finishes, clears, reopens or moves a goal; `restore` puts one back exactly as it was. */
    /** Picks the goal everything next is written for (null: none). */
    pickLens: (goal: string | null) => send("PUT", `${base}/lens`, { goal }).then((r) => json<{ lens: string | null }>(r)),
    changeGoal: (id: string, change: Partial<Goal> & { restore?: Goal }) => send("PATCH", `${base}/goals/${id}`, change).then((r) => json<{ goal: Goal }>(r)),
    /** Puts grown shapes back (undoing their removal). */
    restoreExt: (cardId: string, ext: Extension[]) => post(`${base}/cards/${cardId}/extend/restore`, { ext }).then((r) => json<{ ok: true }>(r)),
    courses: (cardId: string) => post(`${base}/cards/${cardId}/courses`, {}).then((r) => json<{ ok: true }>(r)),
    /** Saves a notebook's cells as you've edited them. */
    saveNotebook: (cardId: string, cells: NotebookCell[]) => send("PUT", `${base}/cards/${cardId}/notebook`, { cells }).then((r) => json<{ ok: true }>(r)),
    /** Runs a notebook cell on the server, in the notebook's own session. */
    runCell: (cardId: string, language: string, code: string) =>
      send("POST", `${base}/cards/${cardId}/run`, { language, code }).then((r) => json<CellOutput>(r)),
    restartCells: (cardId: string, language: string) => send("POST", `${base}/cards/${cardId}/run`, { language, restart: true }).then((r) => json<{ ok: true }>(r)),
    look: (cardId: string) => post(`${base}/cards/${cardId}/look`, {}).then((r) => json<{ ok: true }>(r)),
    /** `again`: a new answer to a card already written from an earlier one. */
    answer: (cardId: string, answer: string, again = false) => post(`${base}/cards/${cardId}/answer`, { answer, ...(again ? { again } : {}) }).then((r) => json<{ ok: true }>(r)),
    /** `auto`: the page trying again by itself (a box on a slide), which keeps the count of tries. */
    /** Explains a card again as one idea or as a kind of thing (a box on a picture sends its crop, as for a retry). */
    form: (cardId: string, form: "idea" | "kind" | "depth", images?: { marked: string; crop: string }) => post(`${base}/cards/${cardId}/form`, { form, ...images }).then((r) => json<{ ok: true }>(r)),
    /** Makes a card again from scratch: what it holds, and what grew from it, is replaced (a box sends its crop). */
    redo: (cardId: string, images?: { marked: string; crop: string }, how = "", said = how, asks: string[] = [], thinking?: string) => post(`${base}/cards/${cardId}/redo`, { ...(images ?? {}), how, said, asks, ...(thinking ? { thinking } : {}) }).then((r) => json<{ ok: true }>(r)),
    retry: (cardId: string, images?: { marked: string; crop: string }, auto = false) =>
      post(`${base}/cards/${cardId}/retry`, { ...(images ?? {}), ...(auto ? { auto } : {}) }).then((r) => json<{ ok: true }>(r)),

    /** A linked page's shapes drawn again, from the text already read. */
    reshape: (cardId: string) => post(`${base}/cards/${cardId}/reshape`, {}).then((r) => json<{ ok: true }>(r)),
    /** Adds a message to a card's conversation; the answer arrives in the canvas state. */
    chat: (cardId: string, text: string) => post(`${base}/cards/${cardId}/chat`, { text }).then((r) => json<{ ok: true }>(r)),

    /** Sets stacking order: higher z draws on top. */
    restack: (order: { id: string; z: number }[]) => post(`${base}/z`, { order }).then((r) => json<{ ok: true }>(r)),

    show: (ids: string[]) => post(`${base}/show`, { ids }).then((r) => json<{ ids: string[] }>(r)),
  };
}

export const assetUrl = (name: string) => `/api/assets/${name}`;
