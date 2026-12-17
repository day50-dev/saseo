// Borders: a canvas zoomed out, its cards as countries of the basic kinds of thing they are (docs/BRAINSTORM.md,
// "Borders"; AXIOMS 13c). Sorted by the model once, kept beside the canvas; cards that come later are put in the kinds
// already there. The reader splits a kind by what's useful to them. Categorize is a toggle: the page moves the cards
// into their kinds, and back to where they were (kept here) when it's turned off.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { type ClusterChart, clusterGroupAt, clusterIds, type Item, semGist } from "../shared/canvas.ts";
import { DATA_DIR } from "./canvas.ts";
import { alsoIn, assign, makeBorders, splitGroup, type Steps } from "./cluster.ts";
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
  // A note left on a card isn't a thing of its own kind: it stays with its card.
  const shown = new Set(items.filter((i) => !i.hidden).map((i) => i.id));
  return items.filter((i) => !i.hidden && kindOf(i) && !(i.kind === "note" && i.on && shown.has(i.on.id))).map((i) => ({ ref: i.id, name: titleOf(i), what: whatOf(i) }));
}

/**
 * What's kept beside a canvas: its sort, for the cards as they were (`key`); and whether it's categorized now, with
 * where its things were before it was, to put them back when it's turned off.
 */
export type Kept = { key: string; chart: ClusterChart; on?: boolean; before?: Record<string, { x: number; y: number }> };
type Thing = { ref: string; name: string; what: string };
const keyOf = (things: { ref: string; name: string }[]) => JSON.stringify(things.map((t) => [t.ref, t.name]).sort());
const working = new Map<string, Promise<ClusterChart>>();
/** How far along sorting a canvas is: model calls made, of how many. */
const progress = new Map<string, { done: number; of: number }>();
export const sortingProgress = (cid: string) => progress.get(cid) ?? null;
function stepsFor(cid: string) {
  const p = { done: 0, of: 0 };
  progress.set(cid, p);
  return { add: (n: number) => void (p.of += n), done: () => void (p.done = Math.min(p.of, p.done + 1)) };
}

export async function kept(cid: string): Promise<Kept | null> {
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

/**
 * The sort brought up to date without sorting again: things gone are dropped, things renamed keep their place, and new
 * things are put in the kinds already there (and in the kinds those were split into), so nothing already sorted moves.
 */
async function update(chart: ClusterChart, things: Thing[], steps?: Steps): Promise<ClusterChart> {
  const now = new Map(things.map((t) => [t.ref, t]));
  // Each kept thing's place in every split it's in, by the split's path.
  const placeOf = new Map<string, Record<string, number>>();
  const paths = Object.keys(chart.splits ?? {}).sort((a, b) => a.split(".").length - b.split(".").length);
  for (const p of paths) clusterIds(chart, p).forEach((i, n) => {
    const ref = chart.items[i].ref ?? "";
    placeOf.set(ref, { ...(placeOf.get(ref) ?? {}), [p]: chart.splits![p].of[n] });
  });
  const items = chart.items.filter((it) => it.ref && now.has(it.ref)).map((it) => ({ ...it, name: now.get(it.ref!)!.name, what: now.get(it.ref!)!.what }));
  const have = new Set(items.map((it) => it.ref));
  const fresh = things.filter((t) => !have.has(t.ref));
  if (fresh.length) {
    const groupOf = await assign(fresh, chart.groups, "what kind of thing each card is about", steps);
    const also = await alsoIn(fresh, groupOf, chart.groups, steps).catch(() => fresh.map(() => []));
    fresh.forEach((t, i) => {
      const g = groupOf[i] >= 0 ? groupOf[i] : 0;
      items.push({ name: t.name, what: t.what, ref: t.ref, ...(also[i].length ? { also: also[i] } : {}), group: g, x: 0.5, y: 0.5 });
    });
  }
  // The splits again, outermost first: the kept things where they were, the new ones put in by the model.
  const out: ClusterChart = { ...chart, items, splits: {} };
  for (const p of paths) {
    const sp = chart.splits![p];
    const members = clusterIds(out, p);
    const newcomers = members.filter((i) => placeOf.get(items[i].ref!)?.[p] === undefined);
    const picks = newcomers.length ? await assign(newcomers.map((i) => items[i]), sp.groups, `${chart.title}: ${clusterGroupAt(out, p)?.name ?? ""}`) : [];
    const of = members.map((i) => {
      const was = placeOf.get(items[i].ref!)?.[p];
      if (was !== undefined) return was;
      const k = picks[newcomers.indexOf(i)];
      return k >= 0 ? k : 0;
    });
    out.splits![p] = { groups: sp.groups, of };
  }
  return out;
}

/** The canvas's borders: as kept when its cards haven't changed, else brought up to date (sorted from scratch only the first time). */
export async function bordersOf(cid: string, items: Item[]): Promise<Kept> {
  const things = thingsOn(items);
  const key = keyOf(things);
  const k = await kept(cid);
  if (k?.key === key) return k;
  const run = `${cid}:${key}`;
  let p = working.get(run);
  if (!p) {
    const steps = stepsFor(cid);
    p = (k ? update(k.chart, things, steps) : makeBorders(things, steps)).then(async (chart) => {
      await keep(cid, { ...((await kept(cid)) ?? {}), key, chart });
      return chart;
    });
    working.set(run, p);
    p.finally(() => (working.delete(run), progress.delete(cid))).catch(() => {});
  }
  await p;
  return (await kept(cid))!;
}

/** Categorized, or not: on, with where its things were before; off, handing back where they were. */
export async function setCategorized(cid: string, on: boolean, before?: Record<string, { x: number; y: number }>): Promise<Kept> {
  const k = await kept(cid);
  if (!k) throw new Error("This canvas hasn't been sorted yet.");
  const next: Kept = on ? { ...k, on: true, before: before ?? k.before ?? {} } : { ...k, on: false };
  await keep(cid, next);
  return { ...next, before: k.before };
}

/** A kind split by what the reader says ("how they're stored"), or into the kinds among its things; kept. */
export async function splitBorder(cid: string, at: string, by: string): Promise<ClusterChart> {
  const k = await kept(cid);
  if (!k) throw new Error("This canvas hasn't been sorted yet.");
  if (!clusterGroupAt(k.chart, at)) throw new Error("No such kind.");
  const split = await splitGroup(k.chart, at, by.trim().slice(0, 200), 2);
  const now = (await kept(cid)) ?? k;
  const chart = { ...now.chart, splits: { ...(now.chart.splits ?? {}), [at]: split } };
  await keep(cid, { ...now, chart });
  return chart;
}

/** A split kind put back together: its own kinds gone (and any they were split into), its things as one again; kept. */
export async function unsplitBorder(cid: string, at: string): Promise<ClusterChart> {
  const k = await kept(cid);
  if (!k) throw new Error("This canvas hasn't been sorted yet.");
  const splits = Object.fromEntries(Object.entries(k.chart.splits ?? {}).filter(([p]) => p !== at && !p.startsWith(`${at}.`)));
  const chart = { ...k.chart, splits };
  await keep(cid, { ...k, chart });
  return chart;
}
