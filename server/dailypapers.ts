// Today's papers, as Hugging Face's Daily Papers lists them: a page people can come to and say "I'm curious
// about this", then open one in Saseo. Read from their public feed (free), kept for a while so a dozen
// visitors make one request, not a dozen.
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
const cache = new Map<string, { at: number; papers: DailyPaper[] }>();

const str = (v: unknown) => (typeof v === "string" ? v : "");

/** A day's papers (YYYY-MM-DD), or the latest; most upvoted first, as on their page. */
export async function dailyPapers(date?: string, base = "https://huggingface.co"): Promise<DailyPaper[]> {
  const key = date ?? "latest";
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < KEEP_MS) return hit.papers;
  const url = `${base}/api/daily_papers?limit=50${date ? `&date=${date}` : ""}`;
  const r = await fetch(url, { signal: AbortSignal.timeout(15000), headers: { accept: "application/json" } });
  if (!r.ok) throw new Error(`Hugging Face answered ${r.status}`);
  const raw = (await r.json()) as Record<string, unknown>[];
  const papers = (Array.isArray(raw) ? raw : [])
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
  cache.set(key, { at: Date.now(), papers });
  return papers;
}
