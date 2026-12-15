// Find on a canvas (/): every thing on it, sorted by its kind (playgrounds, maps, PDFs…), narrowed to those whose
// title, own words, or source (a PDF's text, a video's transcript, a linked page) say what's searched for.
import { type CardItem, type FindGroup, type FindHit, type FindScope, type ImageItem, type Item, paragraphs } from "../shared/canvas.ts";
import { readPdf } from "./pdftext.ts";
import { knownTranscript } from "./video.ts";

/** Each kind, in the order they're listed, said as a reader would. */
const KINDS: [string, string][] = [
  ["card", "Cards"],
  ["relation", "Relations"],
  ["map", "Maps"],
  ["playground", "Playgrounds"],
  ["notebook", "Notebooks"],
  ["pdf", "PDFs"],
  ["reading", "PDF readings"],
  ["video", "Videos"],
  ["page", "Pages"],
  ["picture", "Pictures"],
  ["note", "Notes"],
  ["diagram", "Diagrams"],
  ["plot", "Plots"],
  ["graph", "Graphs"],
  ["table", "Tables"],
  ["cluster", "Cluster charts"],
  ["set", "Sets"],
  ["gallery", "Galleries"],
  ["videos", "Video lists"],
  ["links", "Link lists"],
  ["papers", "Paper lists"],
  ["placemap", "Place maps"],
  ["canvas", "Other canvases"],
];

export function kindOf(i: Item): string | null {
  if (i.kind === "image") return i.doc ? "pdf" : i.video ? "video" : i.pdf ? "pdf" : "picture";
  if (i.kind === "outline") return "map";
  if (i.kind === "note") return "note";
  if (i.kind !== "card") return null;
  if (i.objectKind) return i.objectKind === "map" ? "placemap" : i.objectKind;
  if (i.relates) return "relation";
  if (i.origin?.kind === "page") return i.origin.doc ? "reading" : "page";
  return "card";
}

export function titleOf(i: Item): string {
  const t =
    i.kind === "image"
      ? (i.doc?.title ?? i.video?.title ?? (i.pdf ? `${i.pdf.title}, page ${i.pdf.page}` : undefined) ?? i.topic ?? i.name)
      : i.kind === "card"
        ? (i.subject ?? i.selection ?? (i.object && "title" in i.object ? i.object.title : undefined) ?? (i.origin && "title" in i.origin ? i.origin.title : undefined))
        : i.kind === "outline"
          ? i.title
          : i.kind === "note"
            ? i.text.split("\n")[0]
            : "";
  return (t ?? "").replace(/\s+/g, " ").trim() || "Untitled";
}

/** Not words: ids, files, places, drawings. */
const SKIP = new Set(["id", "parentId", "asset", "file", "url", "svg", "image", "at", "when", "x", "y", "w", "h", "z", "pageText", "paraPages", "anchors", "looks", "tint", "checked", "sourceId"]);
/** A thing's own words: everything it says, however it's shaped. */
export function ownWords(v: unknown, out: string[] = [], key = ""): string[] {
  if (SKIP.has(key)) return out;
  if (typeof v === "string") out.push(v);
  else if (Array.isArray(v)) for (const x of v) ownWords(x, out);
  else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) ownWords(x, out, k);
  return out;
}

/** The places the words are in a text (any case), and the words around the first. */
function placesIn(text: string, q: string) {
  const low = text.toLowerCase();
  const at: number[] = [];
  for (let i = low.indexOf(q); i >= 0 && at.length < 500; i = low.indexOf(q, i + q.length)) at.push(i);
  if (!at.length) return null;
  const a = Math.max(0, at[0] - 50);
  const b = Math.min(text.length, at[0] + q.length + 70);
  const snippet = `${a > 0 ? "…" : ""}${text.slice(a, b).replace(/\s+/g, " ").trim()}${b < text.length ? "…" : ""}`;
  return { at, snippet };
}

/** The source behind a thing, as text: a PDF's, a video's transcript, a linked page's. Never fetched: what's kept. */
async function sourceOf(i: Item): Promise<{ text: string; page?: (at: number) => number; t?: (at: number) => number } | null> {
  if (i.kind === "image" && i.doc) {
    const read = await readPdf(i.doc).catch(() => null);
    if (!read) return null;
    // Which paragraph a place is in, and so its page.
    const paras = paragraphs(read.text);
    const starts: number[] = [];
    let from = 0;
    for (const p of paras) {
      const k = read.text.indexOf(p, from);
      starts.push(k < 0 ? from : k);
      from = k < 0 ? from : k + p.length;
    }
    const page = (at: number) => {
      let n = 0;
      while (n + 1 < starts.length && starts[n + 1] <= at) n++;
      return read.pageOf[n] || 1;
    };
    return { text: read.text, page };
  }
  if (i.kind === "image" && i.video) {
    const { caps } = await knownTranscript(i.video.videoId);
    if (!caps.length) return null;
    const starts: number[] = [];
    let text = "";
    for (const c of caps) {
      starts.push(text.length);
      text += `${c.text} `;
    }
    const t = (at: number) => {
      let n = 0;
      while (n + 1 < starts.length && starts[n + 1] <= at) n++;
      return Math.floor(caps[n].t);
    };
    return { text, t };
  }
  if (i.kind === "card" && i.pageText && i.origin?.kind === "page") return { text: i.pageText };
  if (i.kind === "image" && i.pageText) return { text: i.pageText };
  return null;
}

/** Everything on the canvas by kind; with words to find, only what has them, where it was asked to look. */
export async function findOnCanvas(items: Item[], words: string, scopes: FindScope[]): Promise<FindGroup[]> {
  const q = words.replace(/\s+/g, " ").trim().toLowerCase();
  const by = new Map<string, FindHit[]>();
  await Promise.all(
    items.map(async (i) => {
      if (i.hidden) return;
      const kind = kindOf(i);
      if (!kind) return;
      const title = titleOf(i);
      let hit: FindHit | null = q ? null : { id: i.id, title };
      if (q && scopes.includes("titles") && title.toLowerCase().includes(q)) hit = { id: i.id, title, in: "titles" };
      if (q && !hit && scopes.includes("cards") && i.kind !== "image") {
        const p = placesIn(ownWords(i).join(" \n"), q);
        if (p) hit = { id: i.id, title, in: "cards", snippet: p.snippet, count: p.at.length };
      }
      if (q && !hit && scopes.includes("media")) {
        const src = await sourceOf(i as ImageItem | CardItem).catch(() => null);
        const p = src && placesIn(src.text, q);
        if (src && p) hit = { id: i.id, title, in: "media", snippet: p.snippet, count: p.at.length, ...(src.page ? { page: src.page(p.at[0]) } : {}), ...(src.t ? { t: src.t(p.at[0]) } : {}) };
      }
      if (hit) by.set(kind, [...(by.get(kind) ?? []), hit]);
    }),
  );
  // Each kind's things alphabetically, as a reader looks down a list for a name: case aside, numbers in order (9 before 10).
  const byName = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
  return KINDS.filter(([k]) => by.has(k)).map(([kind, label]) => ({ kind, label, hits: by.get(kind)!.sort((a, b) => byName.compare(a.title, b.title) || a.id.localeCompare(b.id)) }));
}
