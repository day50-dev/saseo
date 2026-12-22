// The reader's other canvases, for the librarian to look across: what else they've been studying, and what's on
// each. Only canvases the reader owns, never one merely shared with them, someone else's, or one in the trash.
import { semGist, type CanvasInfo, type Item } from "../shared/canvas.ts";
import { canvasStore, type CanvasStore, getCanvasInfo, listCanvases, listSummary } from "./canvas.ts";
import { readerOf } from "./profile.ts";

/** Whether a canvas is the reader's own: theirs by owner (with no accounts, every canvas is the one reader's). */
const theirs = (info: CanvasInfo, reader: string) => !info.trashedAt && (info.owner ?? "local") === reader;

/** What's on a canvas, in a line: its cards' subjects, its maps' titles, its PDFs' and pages' names. */
function titles(items: Item[]): string[] {
  return items.flatMap((i) => {
    if (i.hidden) return [];
    if (i.kind === "card" && i.stage === "done" && !i.parentId) return [i.subject ?? i.selection ?? ""];
    if (i.kind === "outline" && !i.facetOf) return [i.title];
    if (i.kind === "image" && i.doc) return [i.doc.title];
    return [];
  }).filter(Boolean);
}

const day = (iso: string | undefined) => (iso ? iso.slice(0, 10) : "unknown");

/** The reader's other canvases, newest worked on first, each with its link, its dates and what's on it; and today's date, to place them. */
export async function otherCanvases(store: CanvasStore): Promise<string> {
  const reader = await readerOf(store);
  if (!reader) return "Their other canvases can't be known here.";
  const mine = (await listCanvases()).filter((c) => c.id !== store.id && theirs(c, reader));
  if (!mine.length) return "They have no other canvases: this is the only one.";
  const dated = await Promise.all(mine.map(async (c) => ({ c, last: (await listSummary(c)).updatedAt ?? c.createdAt })));
  dated.sort((a, b) => b.last.localeCompare(a.last));
  const lines = await Promise.all(
    dated.slice(0, 40).map(async ({ c, last }) => {
      const s = await canvasStore(c.id);
      const on = s ? titles((await s.getState()).items).slice(0, 12) : [];
      return `${c.id}: "${c.name}" (/c/${c.id}), started ${day(c.createdAt)}, last worked on ${day(last)}${on.length ? `: ${on.map((t) => `"${t.slice(0, 80)}"`).join(", ")}` : ": nothing on it yet"}`;
    }),
  );
  return `Today is ${day(new Date().toISOString())}. Their other canvases, last worked on first (read one with its id):\n${lines.join("\n")}`;
}

/** A word the reader had defined on another of their canvases, and where. */
export type OtherTerm = { text: string; means: string; canvasId: string; canvasName: string; cardId: string };

/**
 * The glossaries of the reader's other canvases, last worked on first, each word once: a larger topic spans canvases.
 * Only their own canvases, as everywhere here.
 */
export async function otherGlossaries(store: CanvasStore): Promise<OtherTerm[]> {
  const reader = await readerOf(store);
  if (!reader) return [];
  const mine = (await listCanvases()).filter((c) => c.id !== store.id && theirs(c, reader));
  const dated = await Promise.all(mine.map(async (c) => ({ c, last: (await listSummary(c)).updatedAt ?? c.createdAt })));
  dated.sort((a, b) => b.last.localeCompare(a.last));
  const seen = new Set<string>();
  const out: OtherTerm[] = [];
  for (const { c } of dated) {
    const s = await canvasStore(c.id);
    if (!s) continue;
    for (const i of (await s.getState()).items) {
      if (i.hidden || (i.kind !== "card" && i.kind !== "image")) continue;
      for (const d of i.defined ?? []) {
        const k = d.text.trim().toLowerCase();
        if (seen.has(k)) continue;
        seen.add(k);
        out.push({ text: d.text, means: d.means, canvasId: c.id, canvasName: c.name, cardId: i.id });
      }
    }
  }
  return out.slice(0, 500);
}

/** What one of the reader's other canvases holds: its cards (each's subject and gist), its maps and its PDFs. */
export async function readOtherCanvas(store: CanvasStore, id: string): Promise<string> {
  const reader = await readerOf(store);
  const info = await getCanvasInfo(id);
  // Not theirs (or not there): said the same way, so nothing about another's canvas is given away.
  if (!reader || !info || id === store.id || !theirs(info, reader)) return `No canvas "${id}" of theirs: list their canvases to find one.`;
  const other = await canvasStore(id);
  if (!other) return `No canvas "${id}" of theirs: list their canvases to find one.`;
  const items = (await other.getState()).items.filter((i) => !i.hidden);
  const last = (await listSummary(info)).updatedAt ?? info.createdAt;
  const out: string[] = [`Their canvas "${info.name}" (/c/${id}), started ${day(info.createdAt)}, last worked on ${day(last)} (today is ${day(new Date().toISOString())}):`];
  for (const i of items) {
    if (i.kind === "card" && i.stage === "done") out.push(`- card "${i.subject ?? i.selection ?? "a card"}"${i.sem ? `: ${semGist(i.sem)}` : ""}`);
    else if (i.kind === "outline" && i.spelled) out.push(`- map "${i.title}": ${i.spelled.nodes.map((n) => n.name).join("; ")}`);
    else if (i.kind === "image" && i.doc) out.push(`- PDF "${i.doc.title}"`);
    else if (i.kind === "note") out.push(`- their note: "${i.text.replace(/\s+/g, " ").slice(0, 200)}"`);
  }
  if (out.length === 1) out.push("Nothing on it yet.");
  return out.join("\n").slice(0, 20_000);
}
