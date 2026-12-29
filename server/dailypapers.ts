// Today's papers, as Hugging Face's Daily Papers lists them: a page people can come to and say "I'm curious
// about this", then open one in Saseo. Read from their public feed (free), kept for a while so a dozen
// visitors make one request, not a dozen. The copy is kept on disk too, so a restart doesn't lose it; any copy is
// shown at once and an old one refreshed behind it, and when they won't answer (429, too many requests, or down)
// the last copy is shown rather than nothing.
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { DATA_DIR } from "./canvas.ts";
export interface DailyPaper {
  /** The arXiv id: what Saseo opens. */
  id: string;
  title: string;
  /** Their one-line summary when they have one, else the abstract. */
  summary: string;
  org?: string;
  authors: number;
  upvotes: number;
  comments: number;
  thumbnail?: string;
}

/** The list changes about once a day, so a copy is kept for two hours. */
const KEEP_MS = 2 * 60 * 60 * 1000;
/** After they refuse or fail, they're left alone this long (or as long as their Retry-After asks). */
const REST_MS = 10 * 60 * 1000;
const DIR = path.join(DATA_DIR, "dailypapers");
type Kept = { at: number; papers: DailyPaper[] };
const cache = new Map<string, Kept>();
const restUntil = new Map<string, number>();

const str = (v: unknown) => (typeof v === "string" ? v : "");
const fileOf = (key: string) => path.join(DIR, `${key}.json`);

async function keptCopy(key: string): Promise<Kept | undefined> {
  const mem = cache.get(key);
  if (mem) return mem;
  const disk = await readFile(fileOf(key), "utf8").then((t) => JSON.parse(t) as Kept, () => undefined);
  if (disk && Array.isArray(disk.papers)) cache.set(key, disk);
  return cache.get(key);
}
async function keep(key: string, k: Kept): Promise<void> {
  cache.set(key, k);
  await mkdir(DIR, { recursive: true });
  await writeFile(`${fileOf(key)}.tmp`, JSON.stringify(k));
  await rename(`${fileOf(key)}.tmp`, fileOf(key));
}

const fetching = new Map<string, Promise<DailyPaper[]>>();

/**
 * A day's papers (YYYY-MM-DD), or the latest; most upvoted first, as on their page. Any copy kept (in memory or on
 * disk, from before a restart) is answered at once; when it's old, a fresh list is fetched behind it for the next
 * visitor. Only with no copy at all does anyone wait for Hugging Face.
 */
export async function dailyPapers(date?: string, base = "https://huggingface.co"): Promise<DailyPaper[]> {
  const key = date ?? "latest";
  const hit = await keptCopy(key);
  if (hit) {
    const fresh = Date.now() - hit.at < KEEP_MS;
    const resting = Date.now() < (restUntil.get(key) ?? 0);
    if (!fresh && !resting) void refresh(date, base, key).catch(() => {});
    return hit.papers;
  }
  return refresh(date, base, key);
}

/** Fetches the list once, however many ask at the same time, and keeps it; on failure, rests before trying again. */
function refresh(date: string | undefined, base: string, key: string): Promise<DailyPaper[]> {
  const going = fetching.get(key);
  if (going) return going;
  const job = (async () => {
    const hit = cache.get(key);
    try {
      const papers = await fetchPapers(date, base, key);
      // An empty answer doesn't replace a list that had papers in it.
      if (!papers.length && hit?.papers.length) return hit.papers;
      await keep(key, { at: Date.now(), papers }).catch(() => {});
      return papers;
    } catch (err) {
      if (!restUntil.has(key) || Date.now() >= restUntil.get(key)!) restUntil.set(key, Date.now() + REST_MS);
      if (hit) {
        console.log(`Daily papers: ${(err as Error).message}; showing the copy from ${new Date(hit.at).toISOString()}`);
        return hit.papers;
      }
      throw err;
    } finally {
      fetching.delete(key);
    }
  })();
  fetching.set(key, job);
  return job;
}

async function fetchPapers(date: string | undefined, base: string, key: string): Promise<DailyPaper[]> {
  if (date) return fetchDay(date, base, key);
  // Undated, their feed mixes two weeks of papers; their page shows one day's. So: the latest day that has any
  // (a weekend has none, and a day not yet reached in their time is refused).
  let last: unknown;
  for (let back = 0; back < 7; back++) {
    const day = new Date(Date.now() - back * 86400000).toISOString().slice(0, 10);
    try {
      const papers = await fetchDay(day, base, key);
      if (papers.length) return papers;
    } catch (err) {
      last = err;
      if (/\b429\b/.test((err as Error).message)) throw err;
    }
  }
  if (last) throw last;
  return [];
}

async function fetchDay(date: string | undefined, base: string, key: string): Promise<DailyPaper[]> {
  const url = `${base}/api/daily_papers?limit=50${date ? `&date=${date}` : ""}`;
  const r = await fetch(url, { signal: AbortSignal.timeout(15000), headers: { accept: "application/json" } });
  if (!r.ok) {
    const wait = Number(r.headers.get("retry-after"));
    if (wait > 0) restUntil.set(key, Date.now() + Math.min(wait * 1000, 6 * 60 * 60 * 1000));
    throw new Error(`Hugging Face answered ${r.status}`);
  }
  const raw = (await r.json()) as Record<string, unknown>[];
  return (Array.isArray(raw) ? raw : [])
    .map((x): DailyPaper | null => {
      const p = (x.paper ?? {}) as Record<string, unknown>;
      const id = str(p.id);
      if (!/^\d{4}\.\d{4,5}$/.test(id)) return null;
      const org = ((x.organization ?? p.organization) as Record<string, unknown> | undefined) ?? undefined;
      return {
        id,
        title: str(x.title) || str(p.title),
        summary: str(p.ai_summary) || str(x.summary) || str(p.summary),
        org: str(org?.fullname) || str(org?.name) || undefined,
        authors: Array.isArray(p.authors) ? p.authors.length : 0,
        upvotes: Number(p.upvotes) || 0,
        comments: Number(x.numComments) || 0,
        thumbnail: str(x.thumbnail) || undefined,
      };
    })
    .filter((p): p is DailyPaper => Boolean(p && p.title))
    .sort((a, b) => b.upvotes - a.upvotes);
}
