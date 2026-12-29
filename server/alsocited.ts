// Which of a reader's other papers also cite a reference (the user, 2026-12-29: "what might be interesting though is
// if I have other papers that ALSO reference that"; across all their canvases). Entries in different styles are
// matched by an arXiv id, a DOI, or their title.
import { entryParts } from "../shared/paperrefs.ts";
import type { CanvasInfo } from "../shared/canvas.ts";
import { canvasStore } from "./canvas.ts";
import { pdfReferences } from "./pdftext.ts";
import { keptParts, referenceParts } from "./refparts.ts";

export interface AlsoIn {
  title: string;
  canvas: string;
  item: string;
}

const flat = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

/** What an entry can be matched by. `ask`: have the model read a title the patterns can't find (else only one read before). */
async function keysOf(entry: string, ask: boolean): Promise<string[]> {
  const out: string[] = [];
  const arxiv = /arxiv[^\d]{0,20}(\d{4}\.\d{4,5})/i.exec(entry) ?? /arxiv\.org\/(?:abs|pdf)\/(\d{4}\.\d{4,5})/i.exec(entry);
  if (arxiv) out.push(`arxiv:${arxiv[1]}`);
  const doi = /\b(10\.\d{4,9}\/[^\s,;]+[^\s,;.)])/i.exec(entry);
  if (doi) out.push(`doi:${doi[1].toLowerCase()}`);
  const title = entryParts(entry)?.title ?? (ask ? await referenceParts(entry).catch(() => null) : await keptParts(entry))?.title;
  // A title long enough to mean one work ("Introduction" doesn't).
  if (title && flat(title).length >= 16) out.push(`title:${flat(title)}`);
  return out;
}

/** For each of this paper's references (by number), the reader's other papers that cite it too. */
export async function alsoCited(canvases: CanvasInfo[], file: string, refs: Record<number, string>): Promise<Record<number, AlsoIn[]>> {
  // The reader's other PDFs, each once however many canvases it's on.
  const others = new Map<string, AlsoIn>();
  for (const info of canvases) {
    const items = (await (await canvasStore(info.id))?.getState().catch(() => null))?.items ?? [];
    for (const it of items) {
      if (it.kind !== "image" || !it.doc || it.doc.file === file || others.has(it.doc.file)) continue;
      others.set(it.doc.file, { title: it.doc.title, canvas: info.id, item: it.id });
    }
  }
  const index = new Map<string, Set<string>>();
  await Promise.all(
    [...others.keys()].map(async (f) => {
      const theirs = await pdfReferences(f).catch(() => ({}) as Record<number, string>);
      for (const e of Object.values(theirs)) for (const k of await keysOf(e, false)) (index.get(k) ?? index.set(k, new Set()).get(k)!).add(f);
    }),
  );
  const out: Record<number, AlsoIn[]> = {};
  await Promise.all(
    Object.entries(refs).map(async ([n, e]) => {
      const files = new Set<string>();
      for (const k of await keysOf(e, true)) for (const f of index.get(k) ?? []) files.add(f);
      if (files.size) out[Number(n)] = [...files].map((f) => others.get(f)!);
    }),
  );
  return out;
}
