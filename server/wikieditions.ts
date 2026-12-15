// A subject's Wikipedia article in other languages, read alongside the English one. English math articles are
// often written for people already in the sub-branch; other editions (Russian and Chinese especially) often say
// what the thing is first (docs/BRAINSTORM.md, "Sources matched to the reader"). The model reads them all and
// writes in the reader's language; which edition says it best for this reader is its judgment, not a fixed order.
import type { FoundSource } from "../shared/canvas.ts";
import { sameThing } from "./sets.ts";

const WIKI = process.env.LIBRARIAN_WIKIPEDIA ?? "https://en.wikipedia.org";
/** Where another language's edition is: "{lang}" is its code. */
const EDITION = process.env.LIBRARIAN_WIKIPEDIA_EDITION ?? "https://{lang}.wikipedia.org";
const UA = "Librarian/1.0 (study canvas)";
/** Editions read, in this order when there are more than fit. Russian and Chinese first: the user finds them clearest. */
const LANGS = ["ru", "zh", "de", "fr", "ja", "es", "it", "pl", "uk", "pt"];
const MAX = 5;
const CHARS = 3500;

export interface Edition {
  lang: string;
  /** The language's name in English ("Russian"). */
  language: string;
  title: string;
  url: string;
  /** Its opening, as plain text. */
  text: string;
}

async function getJson<T>(url: string): Promise<T | null> {
  try {
    const r = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" }, signal: AbortSignal.timeout(12_000) });
    return r.ok ? ((await r.json()) as T) : null;
  } catch {
    return null;
  }
}

type Pages = { query?: { pages?: Record<string, { title?: string; missing?: string; extract?: string; fullurl?: string; langlinks?: { lang: string; url?: string; "*": string }[] }> } };
const first = (r: Pages | null) => Object.values(r?.query?.pages ?? {})[0];

async function opening(base: string, title: string): Promise<string> {
  const q = new URLSearchParams({ action: "query", prop: "extracts", explaintext: "1", exintro: "1", redirects: "1", format: "json", titles: title });
  return (first(await getJson<Pages>(`${base}/w/api.php?${q}`))?.extract ?? "").trim().slice(0, CHARS);
}

const languageName = (lang: string) => {
  try {
    return new Intl.DisplayNames(["en"], { type: "language" }).of(lang) ?? lang;
  } catch {
    return lang;
  }
};

/**
 * The subject's article in English and up to five other languages, each its opening. Fetched one after another:
 * Wikipedia turns away quick bursts. None when no English article is about the subject.
 */
export async function wikiEditions(subject: string): Promise<Edition[]> {
  const s = new URLSearchParams({ action: "query", list: "search", srsearch: subject, srlimit: "3", format: "json" });
  const hits = (await getJson<{ query?: { search?: { title: string }[] } }>(`${WIKI}/w/api.php?${s}`))?.query?.search ?? [];
  const title = hits.find((h) => sameThing(subject, h.title))?.title;
  if (!title) return [];
  const q = new URLSearchParams({ action: "query", prop: "langlinks|info", inprop: "url", llprop: "url", lllimit: "500", redirects: "1", format: "json", titles: title });
  const page = first(await getJson<Pages>(`${WIKI}/w/api.php?${q}`));
  if (!page || page.missing !== undefined) return [];
  const out: Edition[] = [];
  const en = await opening(WIKI, page.title ?? title);
  if (en) out.push({ lang: "en", language: "English", title: page.title ?? title, url: page.fullurl ?? `${WIKI}/wiki/${encodeURIComponent((page.title ?? title).replace(/ /g, "_"))}`, text: en });
  const links = new Map((page.langlinks ?? []).map((l) => [l.lang, l]));
  for (const lang of LANGS.filter((l) => links.has(l)).slice(0, MAX)) {
    const l = links.get(lang)!;
    const text = await opening(EDITION.replace("{lang}", lang), l["*"]);
    if (text) out.push({ lang, language: languageName(lang), title: l["*"], url: l.url ?? `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(l["*"].replace(/ /g, "_"))}`, text });
  }
  return out;
}

/** Editions as sources, numbered from `from`: what the explanation cites, said as what they are. */
export function editionSources(editions: Edition[], from: number): FoundSource[] {
  return editions.map((e, i) => ({
    n: from + i,
    url: e.url,
    title: e.lang === "en" ? `${e.title} (Wikipedia)` : `${e.title} (${e.language} Wikipedia, read in translation)`,
    snippet: e.text,
    searcher: "wikipedia",
  }));
}
