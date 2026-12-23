// Looking inside canvases, not just at their names: the canvas's own find (/), across every canvas the reader can
// open, for when a name search finds nothing. Slower (it reads what's on each), so the list asks for it.
import type { CanvasInfo, FindHit } from "../shared/canvas.ts";
import { canvasStore } from "./canvas.ts";
import { findOnCanvas } from "./find.ts";

/** A canvas with the words on it, and up to three of the things they're in. */
export type InsideHit = { id: string; name: string; found: (FindHit & { label: string })[] };

/** The canvases among `infos` (in their order) with `query` in a title, a thing's words, or a PDF's or video's. */
export async function searchInside(infos: CanvasInfo[], query: string): Promise<InsideHit[]> {
  const q = query.replace(/\s+/g, " ").trim();
  if (!q) return [];
  const hits: InsideHit[] = [];
  for (const info of infos) {
    const store = await canvasStore(info.id);
    if (!store) continue;
    const groups = await findOnCanvas((await store.getState()).items, q, ["titles", "cards", "media"]).catch(() => []);
    const found = groups.flatMap((g) => g.hits.map((h) => ({ ...h, label: g.label }))).slice(0, 3);
    if (found.length) hits.push({ id: info.id, name: info.name, found });
    if (hits.length >= 40) break;
  }
  return hits;
}
