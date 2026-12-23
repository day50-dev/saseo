// Looking inside canvases, not just at their names: the canvas's own find (/), across every canvas the reader can
// open, for when a name search finds nothing. Slower (it reads what's on each), so the list asks for it, and it's
// done twenty canvases at a time, side by side, each batch's finds sent as soon as they're known.
import type { CanvasInfo, FindHit } from "../shared/canvas.ts";
import { canvasStore } from "./canvas.ts";
import { findOnCanvas } from "./find.ts";

/** A canvas with the words on it, and up to three of the things they're in. */
export type InsideHit = { id: string; name: string; updatedAt: string; found: (FindHit & { label: string })[] };

/** A canvas and when it last changed. */
type Dated = { info: CanvasInfo; last: string };

/** How many canvases are read at once, and so how often what's found is reported. */
const BATCH = 20;
/** Enough to look through: the most canvases reported. */
const MOST = 40;

async function inside({ info, last }: Dated, q: string): Promise<InsideHit | null> {
  const store = await canvasStore(info.id);
  if (!store) return null;
  const groups = await findOnCanvas((await store.getState()).items, q, ["titles", "cards", "media"]).catch(() => []);
  const found = groups.flatMap((g) => g.hits.map((h) => ({ ...h, label: g.label }))).slice(0, 3);
  return found.length ? { id: info.id, name: info.name, updatedAt: last, found } : null;
}

/**
 * The canvases among `infos` (in their order) with `query` in a title, a thing's words, or a PDF's or video's, a batch
 * at a time: `onBatch` hears each batch's finds and how many have been looked through.
 */
export async function searchInside(infos: Dated[], query: string, onBatch?: (hits: InsideHit[], done: number) => void): Promise<InsideHit[]> {
  const q = query.replace(/\s+/g, " ").trim();
  if (!q) return [];
  const all: InsideHit[] = [];
  for (let k = 0; k < infos.length && all.length < MOST; k += BATCH) {
    const batch = (await Promise.all(infos.slice(k, k + BATCH).map((i) => inside(i, q)))).filter((h): h is InsideHit => !!h).slice(0, MOST - all.length);
    all.push(...batch);
    onBatch?.(batch, Math.min(infos.length, k + BATCH));
  }
  return all;
}
