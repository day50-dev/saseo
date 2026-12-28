// Finding the work a reference points to, when the entry itself carries no link (most don't: "In CVPR,
// pages 605-613, 2017"). Someone engaging with a reference wants the paper, so it's looked up: on arXiv
// by its title (readable here), else on Crossref by the whole citation (its DOI). The model reads the
// citation and says which result, if any, is the work cited; code only searches. Found once, kept.
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { referenceHref } from "../shared/paperrefs.ts";
import { searchArxiv } from "./arxiv.ts";
import { DATA_DIR } from "./canvas.ts";
import { loadConfig } from "./config.ts";
import { chatJson, decideYesNo, systemOneConfigured } from "./llm.ts";
import { Permanent, readPage, refuses } from "./pages.ts";
import { pdfLink, servesPdf } from "./pdf.ts";
import { runSearch } from "./providers.ts";
import { SEARCHER_IDS } from "../shared/providers.ts";

export interface FoundRef {
  /** Where the work is: its arXiv page, or its DOI; none if it wasn't found. */
  href?: string;
  title?: string;
  /** arXiv (it can be read here), a DOI (its publisher's page), or a page the web search found. */
  via?: "arxiv" | "doi" | "web";
  /** The site the entry's own link is on, when it refused to be read here and this was looked for elsewhere. */
  refused?: string;
}

const USER_AGENT = "saseo (open-source study tool; https://github.com/day50-dev/saseo)";
const file = () => path.join(DATA_DIR, "references-found.json");
let cache: Record<string, FoundRef> | null = null;
const key = (entry: string) => entry.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim().slice(0, 300);

async function kept(): Promise<Record<string, FoundRef>> {
  if (cache) return cache;
  try {
    cache = JSON.parse(await readFile(file(), "utf8")) as Record<string, FoundRef>;
  } catch {
    cache = {};
  }
  return cache;
}
async function keep(entry: string, found: FoundRef) {
  const all = await kept();
  all[key(entry)] = found;
  await mkdir(DATA_DIR, { recursive: true });
  await writeFile(`${file()}.tmp`, JSON.stringify(all));
  await rename(`${file()}.tmp`, file());
}

interface Candidate {
  title: string;
  authors: string;
  year: string;
  href: string;
  via: "arxiv" | "doi" | "web";
}

/**
 * Last, the web (the searchers in Settings; Keenable needs no key): a workshop paper or a tech report is often
 * on no index but its authors' or the venue's page. What it finds is a page, its title and a snippet; the
 * model says which, if any, is the work cited.
 */
async function onTheWeb(entry: string, title: string): Promise<Candidate[]> {
  const config = await loadConfig();
  const ids = SEARCHER_IDS.filter((id) => config.searchers[id].enabled);
  if (!ids.length) return [];
  const results = await runSearch(config, title ? `"${title}"` : entry.slice(0, 200), ids, 5);
  const seen = new Set<string>();
  return Object.values(results)
    .flatMap((r) => r?.hits ?? [])
    .filter((h) => !seen.has(h.url) && seen.add(h.url))
    .slice(0, 6)
    .map((h) => ({ title: h.title, authors: h.snippet.replace(/\s+/g, " ").slice(0, 200), year: h.publishedDate?.slice(0, 4) ?? "", href: h.url, via: "web" as const }));
}

async function crossref(entry: string): Promise<Candidate[]> {
  const url = `${process.env.LIBRARIAN_CROSSREF_API ?? "https://api.crossref.org/works"}?${new URLSearchParams({ "query.bibliographic": entry, rows: "4", select: "DOI,title,author,issued" })}`;
  const res = await fetch(url, { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`Crossref: HTTP ${res.status}`);
  const items = ((await res.json()) as { message?: { items?: Record<string, unknown>[] } }).message?.items ?? [];
  return items.flatMap((it) => {
    const title = (it.title as string[] | undefined)?.[0];
    const doi = it.DOI as string | undefined;
    if (!title || !doi) return [];
    const authors = ((it.author as { family?: string; given?: string }[] | undefined) ?? []).map((a) => [a.given, a.family].filter(Boolean).join(" ")).slice(0, 6).join(", ");
    const year = String((it.issued as { "date-parts"?: number[][] } | undefined)?.["date-parts"]?.[0]?.[0] ?? "");
    // An arXiv DOI is an arXiv paper: readable here.
    const ax = /^10\.48550\/arxiv\.(.+)$/i.exec(doi);
    return [{ title, authors, year, href: ax ? `https://arxiv.org/abs/${ax[1]}` : `https://doi.org/${doi}`, via: ax ? ("arxiv" as const) : ("doi" as const) }];
  });
}

const READ = `A reader engaged with a reference in a paper's bibliography. Read the citation and give the cited work's title, exactly as it would be published, without authors or venue.
Return JSON only: {"title": "..."} (empty if there's no title in it).`;

const PICK = `A reader engaged with a reference in a paper's bibliography; these were found searching for it.
Which one is the very work cited (the same paper: its title, authors and year agree, allowing for a preprint and its published version)? If none is, say so.
A web page counts only if it is the paper itself or its own page (its PDF, or the venue's or authors' page for it), not a page that only mentions or cites it.
The reader wants to read the paper: when its PDF was found as well as a page about it, pick the PDF.
Return JSON only: {"pick": <number of the one that is>} or {"pick": null}.`;

/** The model's choice among what was found: the cited work, or none. */
async function pick(entry: string, found: Candidate[]): Promise<Candidate | undefined> {
  if (!found.length) return undefined;
  const r = await chatJson<{ pick?: unknown }>((await loadConfig()).llm, [
    { role: "system", content: PICK },
    { role: "user", content: `Citation: ${entry}\n\nFound:\n${found.map((c, i) => `${i + 1}. ${c.title}. ${c.authors}. ${c.year}${c.via === "web" ? ` <${c.href}>` : ""}`).join("\n")}` },
  ]);
  return typeof r.pick === "number" ? found[r.pick - 1] : undefined;
}

/**
 * A free copy of a paper known by its DOI, from OpenAlex (free, no key): its arXiv version, else an
 * open PDF (the authors', a repository's, an open-access proceedings' like CVF's). Null if none is known.
 */
export async function freeCopy(doi: string): Promise<string | null> {
  const base = process.env.LIBRARIAN_OPENALEX_API ?? "https://api.openalex.org";
  try {
    const res = await fetch(`${base}/works/doi:${encodeURIComponent(doi)}`, { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(15_000) });
    if (!res.ok) return null;
    type Loc = { pdf_url?: string | null; landing_page_url?: string | null } | null;
    const w = (await res.json()) as { best_oa_location?: Loc; locations?: Loc[] };
    const locs = [w.best_oa_location, ...(w.locations ?? [])].filter((l): l is NonNullable<Loc> => Boolean(l));
    const arxiv = locs.map((l) => /arxiv\.org\/(?:abs|pdf)\/([^\s?#]+?)(?:\.pdf)?$/i.exec(l.pdf_url ?? l.landing_page_url ?? "")?.[1]).find(Boolean);
    if (arxiv) return `https://arxiv.org/abs/${arxiv}`;
    return locs.map((l) => l.pdf_url).find((u): u is string => Boolean(u)) ?? null;
  } catch {
    return null;
  }
}

/** A DOI link as a free copy where there is one: arXiv's, or an open PDF. */
async function freed(href: string): Promise<FoundRef> {
  const doi = /doi\.org\/(10\.\S+)$/i.exec(href)?.[1];
  const free = doi ? await freeCopy(decodeURIComponent(doi)) : null;
  return free ? { href: free, via: /arxiv\.org/.test(free) ? "arxiv" : "doi" } : { href, via: /arxiv\.org/.test(href) ? "arxiv" : "doi" };
}

/** The work a reference points to: its own link if it has one, else looked up (and kept); a free copy where there is one. */
export async function findReference(entry: string): Promise<FoundRef> {
  const own = referenceHref(entry);
  // Its own link, unless that refuses to be read here (a 403 from a repository that turns away fetches): then
  // the work is looked for like an entry without one, anywhere but there.
  // One kept as not found is looked for again: there may be more places to look now (the web, since 2026-12-09).
  const before = (await kept())[key(entry)];
  if (before?.href) return before;
  let refused = "";
  if (!/scholar\.google\./.test(own)) {
    const ref = await freed(own);
    if (!ref.href || ref.via === "arxiv" || (await isTheWork(entry, ref.href))) return (await keep(entry, ref), ref);
    refused = new URL(ref.href).hostname;
  }
  const config = await loadConfig();
  const title = String((await chatJson<{ title?: unknown }>(config.llm, [{ role: "system", content: READ }, { role: "user", content: entry }])).title ?? "").trim();
  let found: Candidate | undefined;
  // arXiv first: a paper there can be read here.
  if (title) {
    const papers = (await searchArxiv(title, { max: 4 }).catch(() => ({ papers: [] }))).papers;
    found = await pick(
      entry,
      papers.map((p) => ({ title: p.title, authors: p.authors.slice(0, 6).join(", "), year: p.published.slice(0, 4), href: `https://arxiv.org/abs/${p.id}`, via: "arxiv" as const })),
    );
  }
  // The model's pick, unless it refuses to be read here too: then its next choice, a few times.
  const opens = async (cs: Candidate[]): Promise<{ c: Candidate; ref: FoundRef } | undefined> => {
    let left = cs.filter((c) => !refused || !c.href.includes(refused));
    for (let n = 0; n < 3 && left.length; n++) {
      const c = await pick(entry, left);
      if (!c) return undefined;
      const ref = c.via === "doi" ? await freed(c.href) : { href: c.href, via: c.via };
      if (ref.via === "arxiv" || (await isTheWork(entry, ref.href!))) return { c, ref };
      left = left.filter((x) => x !== c);
    }
    return undefined;
  };
  let got = found ? { c: found, ref: { href: found.href, via: found.via } as FoundRef } : undefined;
  if (!got) got = await opens(await crossref(entry).catch(() => []));
  if (!got) got = await opens(await onTheWeb(entry, title).catch(() => []));
  // An arXiv link the web found is an arXiv paper (readable here), spelled the one way; and a web hit's title may
  // be a PDF's font name ("CMMI10"), so the title read from the citation is said instead.
  if (got?.ref.href) {
    const ax = pdfLink(got.ref.href.replace(/(arxiv\.org\/(?:abs|pdf)\/)arxiv:/i, "$1"))?.arxiv;
    if (ax) got.ref = { href: `https://arxiv.org/abs/${ax}`, via: "arxiv" };
  }
  const out: FoundRef = got ? { ...got.ref, title: got.c.via === "web" && title ? title : got.c.title } : {};
  if (refused) out.refused = refused;
  await keep(entry, out);
  return out;
}

const IS_THE_WORK = `A reader followed a reference to a link, and this is what the link served. Is it the cited work itself or its own page (its text, abstract or PDF)? Not if it is a browser check, a captcha, a login, a cookie wall, an error, or a page about something else.
Return JSON only: {"work": true or false}`;

/**
 * Whether a link opens on the work cited, read from here: not refused (403, 404…), and what it serves is the paper,
 * not a "verifying your browser" page that answers 200. The model reads what came back and says.
 */
async function isTheWork(entry: string, href: string): Promise<boolean> {
  if (pdfLink(href) || (await servesPdf(href))) return !(await refuses(href));
  let page;
  try {
    page = await readPage(href);
  } catch (err) {
    // Refused or gone; other trouble (slow, a PDF served without saying so) isn't taken as refusal.
    return !(err instanceof Permanent && /answered HTTP/.test(err.message));
  }
  const r = await chatJson<{ work?: unknown }>((await loadConfig()).llm, [
    { role: "system", content: IS_THE_WORK },
    { role: "user", content: `Citation: ${entry}\n\nThe link: ${href}\nIts title: ${page.title}\nIts text begins:\n${page.text.slice(0, 1500)}` },
  ]).catch(() => ({ work: true }));
  return r.work !== false;
}

/** More words than this before a selection might be a reference. */
export const REFERENCE_MIN_WORDS = 8;
export const wordsIn = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;

const IS_REFERENCE =
  "Are these words, selected by a reader in a PDF, part of a bibliography or reference list: a citation of another work (its authors, title, venue or year), rather than the paper's own text?";

/** Whether words selected in a PDF are a reference: the decision model's call (else the language model's); false if neither can say. */
export async function isReference(state: { selected: string; page?: number; pages?: number; /** The words around them on the page. */ around?: string }): Promise<boolean> {
  // A reference is never short (authors, title, venue, year): a few words are explained, not asked about.
  if (wordsIn(state.selected) <= REFERENCE_MIN_WORDS) return false;
  const config = await loadConfig();
  try {
    return systemOneConfigured(config.systemOne)
      ? (await decideYesNo(config.systemOne, state, IS_REFERENCE)) >= 0.5
      : (
          await chatJson<{ reference?: unknown }>(config.llm, [
            { role: "system", content: `${IS_REFERENCE}\nReturn JSON only: {"reference": true or false}` },
            { role: "user", content: JSON.stringify(state) },
          ])
        ).reference === true;
  } catch {
    return false;
  }
}

/** A paper already on a canvas: a read page, or a PDF. */
export interface Held {
  id: string;
  title: string;
  url: string;
}

/**
 * Which paper on the canvas, if any, is the work a reference cites: looked for before anything is fetched, so a
 * reference to something already there goes to it. The model says, as it does among search results.
 */
export async function alreadyHere(entry: string, held: Held[]): Promise<Held | undefined> {
  const own = referenceHref(entry);
  const same = held.find((h) => h.url && (h.url === own || arxivOf(h.url) !== null && arxivOf(h.url) === arxivOf(own)));
  if (same) return same;
  const found = await pick(entry, held.filter((h) => h.title).map((h) => ({ title: h.title, authors: "", year: "", href: h.url, via: "web" as const })));
  return found ? held.find((h) => h.url === found.href && h.title === found.title) : undefined;
}
const arxivOf = (u: string) => /arxiv\.org\/(?:abs|pdf|html)\/(\d{4}\.\d{4,5})/i.exec(u)?.[1] ?? null;
