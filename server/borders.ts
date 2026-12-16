// Borders: a canvas zoomed out, its cards as countries of the basic kinds of thing they are (docs/BRAINSTORM.md,
// "Borders"; AXIOMS 13c). Sorted by the model once for the cards as they are, kept beside the canvas, and sorted
// again only when cards come or go or are renamed. The reader splits a kind by what's useful to them.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { type ClusterChart, clusterGroupAt, type Item, semGist } from "../shared/canvas.ts";
import { DATA_DIR } from "./canvas.ts";
import { makeBorders, splitGroup } from "./cluster.ts";
import { kindOf, titleOf } from "./find.ts";

const DIR = path.join(DATA_DIR, "borders");
const file = (cid: string) => path.join(DIR, `${cid}.json`);
const clip = (s: string, n = 220) => s.replace(/\s+/g, " ").trim().slice(0, n);

/** What a thing on the canvas says, in a line: enough to tell what it's about. */
function whatOf(i: Item): string {
  if (i.kind === "card") {
    const o = i.object;
    return clip(
      i.outside?.line ||
        (i.sem && semGist(i.sem)) ||
        (o && "caption" in o && typeof o.caption === "string" && o.caption) ||
        (o?.type === "notebook" ? (o.why ?? o.cells.find((c) => c.kind === "markdown")?.source ?? "") : "") ||
        i.request ||
        i.pageText ||
        "",
    );
  }
  if (i.kind === "image") return clip(i.pageText || i.topic || "");
  if (i.kind === "outline") return clip(i.spelled?.glance || i.outline?.what.words || "");
  if (i.kind === "note") return clip(i.text);
  return "";
}

/** The canvas's things to sort: each one's id, title and line. */
export function thingsOn(items: Item[]): { ref: string; name: string; what: string }[] {
  return items.filter((i) => !i.hidden && kindOf(i)).map((i) => ({ ref: i.id, name: titleOf(i), what: whatOf(i) }));
}

type Kept = { key: string; chart: ClusterChart };
const keyOf = (things: { ref: string; name: string }[]) => JSON.stringify(things.map((t) => [t.ref, t.name]).sort());
const working = new Map<string, Promise<ClusterChart>>();

async function kept(cid: string): Promise<Kept | null> {
  try {
    return JSON.parse(await readFile(file(cid), "utf8")) as Kept;
  } catch {
    return null;
  }
}
async function keep(cid: string, k: Kept) {
  await mkdir(DIR, { recursive: true });
  await writeFile(file(cid), JSON.stringify(k));
}

/** The canvas's borders: as kept when its cards haven't changed, else sorted again (once, however many ask). */
export async function bordersOf(cid: string, items: Item[]): Promise<ClusterChart> {
  const things = thingsOn(items);
  const key = keyOf(things);
  const k = await kept(cid);
  if (k?.key === key) return k.chart;
  const run = `${cid}:${key}`;
  let p = working.get(run);
  if (!p) {
    p = makeBorders(things).then(async (chart) => {
      await keep(cid, { key, chart });
      return chart;
    });
    working.set(run, p);
    p.finally(() => working.delete(run)).catch(() => {});
  }
  return p;
}

/** A kind split by what the reader says ("how they're stored"), or into the kinds among its things; kept. */
export async function splitBorder(cid: string, at: string, by: string): Promise<ClusterChart> {
  const k = await kept(cid);
  if (!k) throw new Error("This canvas hasn't been sorted yet.");
  if (!clusterGroupAt(k.chart, at)) throw new Error("No such kind.");
  const split = await splitGroup(k.chart, at, by.trim().slice(0, 200), 2);
  const now = (await kept(cid)) ?? k;
  const chart = { ...now.chart, splits: { ...(now.chart.splits ?? {}), [at]: split } };
  await keep(cid, { key: now.key, chart });
  return chart;
}
