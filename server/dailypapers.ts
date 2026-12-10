// Today's papers, as Hugging Face's Daily Papers lists them: a page people can come to and say "I'm curious
// about this", then open one in Saseo. Read from their public feed (free), kept for a while so a dozen
// visitors make one request, not a dozen. The copy is kept on disk too, so a restart doesn't lose it, and when
// they won't answer (429, too many requests, or down) the last copy is shown rather than nothing.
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

/** A day's papers (YYYY-MM-DD), or the latest; most upvoted first, as on their page. */
export async function dailyPapers(date?: string, base = "https://huggingface.co"): Promise<DailyPaper[]> {
  const key = date ?? "latest";
  const hit = await keptCopy(key);
  if (hit && Date.now() - hit.at < KEEP_MS) return hit.papers;
  if (hit && Date.now() < (restUntil.get(key) ?? 0)) return hit.papers;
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
  }
}

async function fetchPapers(date: string | undefined, base: string, key: string): Promise<DailyPaper[]> {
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
