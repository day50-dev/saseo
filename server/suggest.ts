// Suggest (docs/BRAINSTORM.md, "Suggest: what to look into next, found by trying ways in"): something next to a canvas
// someone has spent time on, found the way a person would, by trying ways in: back along what its paper cites, forward
// along what cites it, a syllabus that teaches it with what comes before and after, a series it's part of. The model
// says which ways in look most fruitful for this person; each is tried for real, in that order, and what it turns up is
// judged. The first that's good is the suggestion; when none is, the best found is sent with a caveat. Nothing is
// suggested from memory: every suggestion was found somewhere, and the email says where. It takes minutes (a source
// may refuse for a while and be tried again later), so it comes by email, to people who turned it on, at most daily.
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import type { CardItem, ImageItem, Item, NoteItem } from "../shared/canvas.ts";
import { emailOf, signed, signedOk } from "./auth.ts";
import { type CanvasStore, canvasStore, DATA_DIR, listCanvases } from "./canvas.ts";
import { loadConfig } from "./config.ts";
import { search } from "./explain.ts";
import { freeCopy } from "./findref.ts";
import { chatJson, type Message } from "./llm.ts";
import { sendMail } from "./mail.ts";
import { readPage } from "./pages.ts";
import { profileNotes } from "./profile.ts";
import { playlistEntries } from "./video.ts";

const USER_AGENT = "saseo (open-source study tool; https://github.com/day50-dev/saseo)";
const SITE = () => (process.env.SASEO_URL ?? "https://saseo.app").replace(/\/+$/, "");
const OPENALEX = () => process.env.LIBRARIAN_OPENALEX_API ?? "https://api.openalex.org";

/** Something a way in turned up, with how it was found: the evidence the email gives. */
export interface Found {
  title: string;
  url?: string;
  year?: number;
  /** How it was found, in a plain sentence ("Cited by 31,000 later papers that cite this one"). */
  how: string;
}

/** What a way in works from: the canvas as words, what they're after, and its paper when it has one. */
export interface Ground {
  canvas: string;
  about: string;
  topic: string;
  paper?: string;
}

/** A source that refused for now (too many requests, down): the way in is tried again later. */
export class TryLater extends Error {}

// ---- The ways in ----

type Work = { id: string; display_name: string; publication_year?: number; cited_by_count?: number; doi?: string | null; referenced_works?: string[] };

async function openalex(pathAndQuery: string): Promise<unknown> {
  const res = await fetch(`${OPENALEX()}${pathAndQuery}`, { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(20_000) }).catch((e: Error) => {
    throw new TryLater(`OpenAlex didn't answer: ${e.message}`);
  });
  if (res.status === 429 || res.status >= 500) throw new TryLater(`OpenAlex said ${res.status}`);
  if (!res.ok) throw new Error(`OpenAlex said ${res.status}`);
  return res.json();
}

const SELECT = "id,display_name,publication_year,cited_by_count,doi";
const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const short = (id: string) => id.replace(/^https?:\/\/openalex\.org\//, "");

/** The canvas's paper in OpenAlex, by its title: the one titled so, the most cited of those (versions are many). */
async function workOf(title: string): Promise<Work | null> {
  const r = (await openalex(`/works?${new URLSearchParams({ search: title, per_page: "8", select: `${SELECT},referenced_works` })}`)) as { results?: Work[] };
  const same = (r.results ?? []).filter((w) => norm(w.display_name) === norm(title));
  return same.sort((a, b) => (b.cited_by_count ?? 0) - (a.cited_by_count ?? 0))[0] ?? null;
}

const cites = (n?: number) => `${(n ?? 0).toLocaleString("en-US")} citation${n === 1 ? "" : "s"}`;
const hrefOf = (w: Work) => (w.doi ? w.doi : `https://openalex.org/${short(w.id)}`);

async function references(g: Ground): Promise<Found[]> {
  if (!g.paper) return [];
  const w = await workOf(g.paper);
  if (!w?.referenced_works?.length) return [];
  const ids = w.referenced_works.slice(0, 100).map(short).join("|");
  const r = (await openalex(`/works?${new URLSearchParams({ filter: `openalex_id:${ids}`, per_page: "100", select: SELECT })}`)) as { results?: Work[] };
  return (r.results ?? [])
    .sort((a, b) => (b.cited_by_count ?? 0) - (a.cited_by_count ?? 0))
    .slice(0, 12)
    .map((x) => ({ title: x.display_name, url: hrefOf(x), year: x.publication_year, how: `${w.display_name} cites it; it has ${cites(x.cited_by_count)}.` }));
}

async function citedBy(g: Ground): Promise<Found[]> {
  if (!g.paper) return [];
  const w = await workOf(g.paper);
  if (!w) return [];
  const r = (await openalex(`/works?${new URLSearchParams({ filter: `cites:${short(w.id)}`, sort: "cited_by_count:desc", per_page: "12", select: SELECT })}`)) as { results?: Work[] };
  return (r.results ?? []).map((x) => ({ title: x.display_name, url: hrefOf(x), year: x.publication_year, how: `It cites ${w.display_name}; it has ${cites(x.cited_by_count)} of its own.` }));
}

const LOOK = `Someone has been studying something; you're looking for what they might look into next, one particular way.
You can look, several at once, round after round; you'll be given what comes back:
- {"search": "query"}: the web: titles, links and snippets.
- {"read": "url"}: the whole of a page.
- {"playlist": "url"}: a YouTube playlist or channel's videos, in order, with their links.
When you've looked enough, return {"found": [{"title": "...", "url": "...", "where": "before" or "after", "how": "one
plain sentence on where you found it and where it sits, e.g. 'Lecture 8 of Stanford CS224n, right after lecture 7 on
attention'"}]}: the parts just before and just after the one on their topic (that one they have already), only what
you actually saw on a page you read, never what you remember. {"found": []} when this way in turned up nothing. JSON
only.`;

const WAYS_TOLD = {
  syllabus:
    "Find a university course that teaches this topic (a syllabus, a schedule of lectures or readings). Read it, find where this topic sits, and give what's taught just before and just after it, with the readings or lectures for those.",
  series:
    "Find a series this is part of: a YouTube lecture series or playlist, or a textbook's chapters. Find where this topic sits in it, and give the parts just before and just after it, with their links.",
};

/** A way in the model works through itself, with search, read and playlist, as a person would. */
async function looked(way: keyof typeof WAYS_TOLD, g: Ground): Promise<Found[]> {
  const llm = (await loadConfig()).llm;
  const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const talk: Message[] = [
    { role: "system", content: LOOK },
    { role: "user", content: `${WAYS_TOLD[way]}\n\nWhat they're studying: ${g.topic}${g.paper ? ` (the paper: ${g.paper})` : ""}\n\nTheir canvas:\n${g.canvas}` },
  ];
  let refused = 0;
  const look = async (key: string, v: unknown): Promise<string> => {
    try {
      if (key === "search") {
        const hits = await search(str(v));
        return hits.length ? `You searched for "${str(v)}":\n${hits.map((h) => `- ${h.title} (${h.url}): ${h.snippet}`).join("\n")}` : `Nothing found for "${str(v)}".`;
      }
      if (key === "read") {
        const p = await readPage(str(v));
        return `You read "${p.title}" (${p.url}):\n${p.text.slice(0, 30_000)}`;
      }
      if (key === "playlist") {
        const list = await playlistEntries(str(v));
        return `The videos of ${str(v)}, in order:\n${list.map((e, i) => `${i + 1}. ${e.title} (${e.url})`).join("\n")}`;
      }
      return "";
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (/429|too many|rate/i.test(msg)) refused++;
      return `Couldn't ${key} ${str(v)}: ${msg}`;
    }
  };
  for (let round = 0; round <= 6; round++) {
    const raw = await chatJson<Record<string, unknown>>(llm, talk);
    if (Array.isArray(raw.found)) {
      return raw.found
        .map((f) => f as Record<string, unknown>)
        // Only its neighbors: the part on their topic itself is what they already have.
        .filter((f) => f.where === "before" || f.where === "after")
        .map((f) => ({ title: str(f.title).slice(0, 300), url: str(f.url) || undefined, how: str(f.how).slice(0, 400) }))
        .filter((f) => f.title && f.how);
    }
    const wants = Object.entries(raw).flatMap(([k, v]) => (["search", "read", "playlist"].includes(k) ? (Array.isArray(v) ? v.map((x) => [k, x] as const) : [[k, v] as const]) : []));
    const got = wants.length ? (await Promise.all(wants.slice(0, 5).map(([k, v]) => look(k, v)))).filter(Boolean).join("\n\n") : "That was neither a look nor an answer.";
    // Everything it asked for was refused: the sources are busy, so this way in waits.
    if (wants.length && refused >= wants.length) throw new TryLater("the search was refused for now");
    refused = 0;
    talk.push({ role: "assistant", content: JSON.stringify(raw) }, { role: "user", content: `${got}\n\n${round + 1 >= 6 ? "Now answer: return found." : "Look further, or answer."}` });
  }
  return [];
}

export const WAYS: { id: string; what: string; run: (g: Ground) => Promise<Found[]> }[] = [
  { id: "references", what: "back: the papers its paper cites, the most cited first (only when the canvas is about a paper)", run: references },
  { id: "cited-by", what: "forward: the most cited papers that cite its paper (only when the canvas is about a paper)", run: citedBy },
  { id: "syllabus", what: "a university course that teaches it: what's taught just before and after", run: (g) => looked("syllabus", g) },
  { id: "series", what: "a series it's part of (a lecture playlist, a textbook): the parts just before and after", run: (g) => looked("series", g) },
];

// ---- Choosing ----

export const PLAN = `Someone has spent time on a canvas, studying something. You'll find them one thing they'd like to look into
next, something adjacent to what's on it, by trying ways in, each tried for real. Say which ways in look most fruitful
for THIS person and canvas, most fruitful first, leaving out ones that can't work (no paper, no references to follow).
Also say what the canvas is about. Return JSON only: {"paper": "the exact title of the paper the canvas is about, or
\\"\\" if it isn't about one paper", "topic": "what they're studying, in a few words", "order": ["way ids"], "why": "one
sentence"}`;

export const JUDGE = `Someone has spent time on a canvas, studying something. One way of looking turned up these candidates
for what they might look into next. Judge them for this person: adjacent to what they're studying, a real step for
them given what they're after and what's known of them, not something already on their canvas, not something
already suggested to them. Pick the best one, and say whether it's good enough to send them. Return JSON only:
{"pick": the candidate's number (0 when none is any use), "good": true or false, "why": "one or two plain sentences,
to them, on what it is and why it's a good next step from their canvas", "caveat": "when it isn't good enough, one
plain sentence on what's lacking; else \\"\\""}`;

export interface Suggestion extends Found {
  why: string;
  caveat?: string;
  /** The way in that found it. */
  way: string;
}

/** What's on a canvas, as words for the model: its pages, documents and cards. */
export function canvasWords(items: Item[]): string {
  const pages = items.filter((i): i is CardItem => i.kind === "card" && i.origin?.kind === "page").map((c) => `- ${(c.origin as { title: string }).title} (${(c.origin as { url: string }).url})`);
  const docs = items.filter((i): i is ImageItem => i.kind === "image").map((d) => `- ${d.name}`);
  const cards = items.filter((i): i is CardItem => i.kind === "card" && !i.hidden && Boolean(i.subject)).map((c) => `- ${c.subject}`);
  const notes = items.filter((i): i is NoteItem => i.kind === "note" && Boolean(i.text)).map((n) => `- ${n.text.slice(0, 300)}`);
  return [
    pages.length ? `Pages read here:\n${pages.join("\n")}` : "",
    docs.length ? `Documents:\n${docs.slice(0, 20).join("\n")}` : "",
    cards.length ? `Cards (what they explored):\n${cards.slice(0, 60).join("\n")}` : "",
    notes.length ? `Their notes:\n${notes.slice(0, 30).join("\n")}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
/** How long a way in that was refused waits before it's tried again, each time. */
export const LATER = { ms: process.env.LIBRARIAN_SUGGEST_LATER_MS ? process.env.LIBRARIAN_SUGGEST_LATER_MS.split(",").map(Number) : [60_000, 180_000, 360_000] };

/**
 * One suggestion for a canvas: the ways in tried in the order the model thinks most fruitful, each judged; the first
 * good one, else the best with its caveat; null when nothing at all turned up.
 */
export async function suggestFor(store: CanvasStore, owner: string, already: string[] = [], passed: Passed[] = []): Promise<Suggestion | null> {
  const state = await store.getState();
  const canvas = canvasWords(state.items);
  if (!canvas) return null;
  const goals = (state.goals ?? []).filter((g) => g.by === "you" && g.status === "open");
  const notes = await profileNotes(owner);
  // What they said they weren't interested in, with why when they said: the model takes it as it means it.
  const nope = passed.slice(-30).map((p) => `- ${p.title}${p.why ? `: "${p.why}"` : ""}`);
  const about = [
    goals.length ? `What they're after, in their own words:\n${goals.map((g) => `- ${g.text}`).join("\n")}` : "",
    notes,
    nope.length ? `Suggested to them before, and they said they weren't interested:\n${nope.join("\n")}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
  const llm = (await loadConfig()).llm;
  const plan = await chatJson<{ paper?: unknown; topic?: unknown; order?: unknown }>(llm, [
    { role: "system", content: PLAN },
    { role: "user", content: `Ways in:\n${WAYS.map((w) => `- ${w.id}: ${w.what}`).join("\n")}\n\n${about}\n\nTheir canvas:\n${canvas}` },
  ]);
  const ground: Ground = { canvas, about, topic: String(plan.topic ?? "").trim() || canvas.slice(0, 200), paper: String(plan.paper ?? "").trim() || undefined };
  const order = (Array.isArray(plan.order) ? plan.order.map(String) : []).filter((id) => WAYS.some((w) => w.id === id));
  // Ways in left out are still tried, last: exhausting them all is the point before settling.
  const queue = [...new Set([...order, ...WAYS.map((w) => w.id)])].map((id) => ({ id, tries: 0, at: 0 }));
  let best: Suggestion | null = null;
  while (queue.length) {
    queue.sort((a, b) => a.at - b.at);
    const next = queue.shift()!;
    if (next.at > Date.now()) await sleep(next.at - Date.now());
    let found: Found[];
    try {
      found = await WAYS.find((w) => w.id === next.id)!.run(ground);
    } catch (e) {
      if (e instanceof TryLater && next.tries < LATER.ms.length) queue.push({ ...next, tries: next.tries + 1, at: Date.now() + LATER.ms[next.tries] });
      else console.warn(`suggest: ${next.id} failed:`, e instanceof Error ? e.message : e);
      continue;
    }
    const fresh = found.filter((f) => !already.some((a) => norm(a) === norm(f.title)));
    if (!fresh.length) continue;
    const verdict = await chatJson<{ pick?: unknown; good?: unknown; why?: unknown; caveat?: unknown }>(llm, [
      { role: "system", content: JUDGE },
      {
        role: "user",
        content: `${about}\n\nTheir canvas:\n${canvas}${already.length ? `\n\nAlready suggested to them:\n${already.map((a) => `- ${a}`).join("\n")}` : ""}\n\nCandidates:\n${fresh.map((f, i) => `${i + 1}. ${f.title}${f.year ? ` (${f.year})` : ""}: ${f.how}`).join("\n")}`,
      },
    ]);
    const pick = fresh[Number(verdict.pick) - 1];
    if (!pick) continue;
    const s: Suggestion = { ...pick, way: next.id, why: String(verdict.why ?? "").trim(), caveat: String(verdict.caveat ?? "").trim() || undefined };
    if (verdict.good === true) return { ...s, caveat: undefined };
    best ??= s;
  }
  return best && { ...best, caveat: best.caveat || "Nothing turned up that fits you well; this is the closest found." };
}

// ---- Whom, when, and the email ----

/** A suggestion they said they weren't interested in, from the email, and why when they said. */
export interface Passed {
  at: string;
  title: string;
  why?: string;
}

interface Kept {
  on: boolean;
  passed?: Passed[];
  lastEmailAt?: string;
  sent: { at: string; canvas: string; title: string; url?: string }[];
  /** When each canvas was last looked from, so one canvas isn't looked from day after day. */
  tried: Record<string, string>;
}
const dir = () => path.join(DATA_DIR, "suggest");
const fileOf = (user: string) => path.join(dir(), `${user.replace(/[^A-Za-z0-9_-]/g, "_")}.json`);

export async function keptFor(user: string): Promise<Kept> {
  try {
    return { on: false, sent: [], tried: {}, ...(JSON.parse(await readFile(fileOf(user), "utf8")) as Partial<Kept>) };
  } catch {
    return { on: false, sent: [], tried: {} };
  }
}
async function keep(user: string, k: Kept) {
  await mkdir(dir(), { recursive: true });
  await writeFile(`${fileOf(user)}.tmp`, `${JSON.stringify(k, null, 2)}\n`, { mode: 0o600 });
  await rename(`${fileOf(user)}.tmp`, fileOf(user));
}
export async function setSuggestOn(user: string, on: boolean) {
  await keep(user, { ...(await keptFor(user)), on });
}

/** The link that turns these emails off for someone, without signing in (signed, so only theirs works). */
export const unsubscribeUrl = (user: string) => `${SITE()}/unsubscribe?u=${encodeURIComponent(user)}&t=${signed("suggest-off", user)}`;
/** Turns them off from such a link; false when the link isn't genuine. */
export async function unsubscribe(user: string, token: string): Promise<boolean> {
  if (!user || !token || !signedOk("suggest-off", user, token)) return false;
  await setSuggestOn(user, false);
  return true;
}

/** The link in an email that says its suggestion isn't for them, without signing in (signed for that one title). */
export const notInterestedUrl = (user: string, title: string) =>
  `${SITE()}/not-interested?u=${encodeURIComponent(user)}&s=${encodeURIComponent(title)}&t=${signed("suggest-pass", `${user}\n${title}`)}`;
/** Keeps that from such a link (again with why, when they add it); false when the link isn't genuine. */
export async function notInterested(user: string, title: string, token: string, why = ""): Promise<boolean> {
  if (!user || !title || !token || !signedOk("suggest-pass", `${user}\n${title}`, token)) return false;
  await pass(user, title, why);
  return true;
}
/** Takes that back: interested again, so it no longer steers the next ones away. */
export async function unpass(user: string, title: string) {
  const k = await keptFor(user);
  await keep(user, { ...k, passed: (k.passed ?? []).filter((p) => p.title !== title) });
}
/** Keeps that a suggestion isn't for them (said in an email or on their profile): never again, and the next ones steer away. */
export async function pass(user: string, title: string, why = "") {
  const k = await keptFor(user);
  const rest = (k.passed ?? []).filter((p) => p.title !== title);
  const was = (k.passed ?? []).find((p) => p.title === title);
  const said = why.trim().slice(0, 1000) || was?.why;
  await keep(user, { ...k, passed: [...rest, { at: new Date().toISOString(), title, ...(said ? { why: said } : {}) }].slice(-200) });
}

/** Where the plain link goes, said plainly: the PDF itself where there is one (arXiv's for an arXiv paper). */
export function original(url: string): { href: string; label: string } {
  const arxiv = /arxiv\.org\/(?:abs|pdf)\/([^\s?#]+?)(?:\.pdf)?$/i.exec(url)?.[1];
  if (arxiv) return { href: `https://arxiv.org/pdf/${arxiv}`, label: "Read the PDF" };
  if (/\.pdf($|[?#])/i.test(url)) return { href: url, label: "Read the PDF" };
  if (/doi\.org\//i.test(url)) return { href: url, label: "The publisher's page" };
  if (/openalex\.org\//i.test(url)) return { href: url, label: "Its library record" };
  let host = "";
  try {
    host = new URL(url).hostname.replace(/^www\./, "");
  } catch {}
  return { href: url, label: host ? `On ${host}` : "The original" };
}

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The email: its subject, its plain text, its styled form, and the headers that let a mail program unsubscribe in one click. */
export function emailText(
  s: Suggestion,
  canvasName: string,
  canvasId: string,
  user = "",
): { subject: string; text: string; html: string; headers: Record<string, string> } {
  const open = s.url ? `${SITE()}/go?start=${encodeURIComponent(s.url)}` : "";
  const orig = s.url ? original(s.url) : null;
  const canvas = `${SITE()}/c/${canvasId}`;
  const off = user ? unsubscribeUrl(user) : `${SITE()}/profile`;
  const pass = user ? notInterestedUrl(user, s.title) : "";
  const text = [
    `From your canvas "${canvasName}" (${canvas}):`,
    "",
    `${s.title}${s.year ? ` (${s.year})` : ""}`,
    s.why,
    "",
    `How it was found: ${s.how}`,
    ...(s.caveat ? ["", `A caveat: ${s.caveat}`] : []),
    ...(s.url ? ["", `Read it on a new canvas: ${open}`, `${orig!.label}: ${orig!.href}`] : []),
    ...(pass ? ["", `Not interested: ${pass}`] : []),
    "",
    `You get these because "Email me something to look into next" is on in your profile: ${SITE()}/profile`,
    `Unsubscribe: ${off}`,
  ].join("\n");
  // Inline styles and a table: what mail programs reliably draw. Saseo's paper and ink.
  const ink = "#1f3b63";
  const muted = "#6b6a64";
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(s.title)}</title></head>
<body style="margin:0;padding:0;background:#f6f5f1;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6f5f1;"><tr><td align="center" style="padding:28px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1d1d1b;">
<tr><td style="padding:0 4px 14px;font-size:13px;letter-spacing:0.08em;text-transform:uppercase;color:${ink};font-weight:700;">Saseo · something to look into next</td></tr>
<tr><td style="background:#ffffff;border:1px solid #e4e2da;border-top:4px solid ${ink};border-radius:10px;padding:26px 26px 22px;">
<p style="margin:0 0 14px;font-size:13px;color:${muted};">From your canvas <a href="${esc(canvas)}" style="color:${ink};">${esc(canvasName)}</a></p>
<h1 style="margin:0 0 4px;font-size:22px;line-height:1.3;color:${ink};">${s.url ? `<a href="${esc(s.url)}" style="color:${ink};text-decoration:none;">${esc(s.title)}</a>` : esc(s.title)}</h1>
${s.year ? `<p style="margin:0 0 16px;font-size:14px;color:${muted};">${s.year}</p>` : `<div style="height:12px"></div>`}
<p style="margin:0 0 18px;font-size:16px;line-height:1.55;">${esc(s.why)}</p>
<p style="margin:0 0 18px;font-size:14px;line-height:1.5;color:${muted};"><strong style="color:#1d1d1b;">How it was found:</strong> ${esc(s.how)}</p>
${s.caveat ? `<p style="margin:0 0 18px;padding:10px 12px;background:#fbf6e6;border-left:3px solid #c9ad4f;font-size:14px;line-height:1.5;"><strong>A caveat:</strong> ${esc(s.caveat)}</p>` : ""}
${
  s.url
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:6px 0 4px;"><tr>
<td style="border-radius:8px;background:${ink};"><a href="${esc(open)}" style="display:inline-block;white-space:nowrap;padding:11px 18px;font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;">Read it on a new canvas</a></td>
<td style="width:14px"></td>
<td><a href="${esc(orig!.href)}" style="font-size:14px;color:${ink};">${esc(orig!.label)}</a></td>
</tr></table>`
    : ""
}
${pass ? `<p style="margin:16px 0 0;font-size:14px;"><a href="${esc(pass)}" style="color:${muted};">Not interested</a></p>` : ""}
</td></tr>
<tr><td style="padding:16px 4px 0;font-size:12px;line-height:1.6;color:${muted};">
You get these because <em>Email me something to look into next</em> is on in your <a href="${SITE()}/profile" style="color:${muted};">profile</a>, at most one a day.<br>
<a href="${esc(off)}" style="color:${muted};">Unsubscribe</a> from these emails.
</td></tr>
</table></td></tr></table></body></html>`;
  return {
    subject: `Something to look into next: ${s.title}`,
    text,
    html,
    // RFC 8058: a mail program's own Unsubscribe button, one click, no page in between.
    headers: user ? { "List-Unsubscribe": `<${off}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } : {},
  };
}

/** Looks from one canvas now and emails what it finds to its owner. Returns what was sent, or null. */
export async function suggestAndSend(canvasId: string, user: string): Promise<Suggestion | null> {
  const to = emailOf(user);
  const info = (await listCanvases()).find((c) => c.id === canvasId);
  const store = await canvasStore(canvasId);
  if (!to || !info || !store) return null;
  const k = await keptFor(user);
  await keep(user, { ...k, tried: { ...k.tried, [canvasId]: new Date().toISOString() } });
  const s = await suggestFor(store, user, k.sent.map((x) => x.title), k.passed ?? []);
  if (!s) return null;
  // A free copy to open where there is one (a DOI's arXiv version, an open PDF).
  const doi = s.url && /doi\.org\/(10\.\S+)$/i.exec(s.url)?.[1];
  const free = doi ? await freeCopy(decodeURIComponent(doi)) : null;
  const out = { ...s, url: free ?? s.url };
  await sendMail({ to, ...emailText(out, info.name, canvasId, user) });
  const now = await keptFor(user);
  await keep(user, { ...now, lastEmailAt: new Date().toISOString(), sent: [...now.sent, { at: new Date().toISOString(), canvas: canvasId, title: out.title, url: out.url }].slice(-200) });
  return out;
}

/** Time spent on a canvas today, from what its owner did there: enough to suggest from. */
export const SPENT = { minutes: 10, actions: 8 };
/** Whether what someone did on a canvas (when, in ms) adds up to real time spent there. */
export const spentEnough = (times: number[]) => times.length >= SPENT.actions && Math.max(...times) - Math.min(...times) >= SPENT.minutes * 60_000;
const DAY = 24 * 60 * 60 * 1000;

/** The canvas someone spent the most real time on in the last day, not looked from in a week; or null. */
export async function canvasToSuggestFrom(user: string, tried: Record<string, string>): Promise<string | null> {
  let best: { id: string; n: number } | null = null;
  for (const info of await listCanvases()) {
    if (info.owner !== user || info.trashedAt) continue;
    if (tried[info.id] && Date.now() - Date.parse(tried[info.id]) < 7 * DAY) continue;
    const store = await canvasStore(info.id);
    if (!store) continue;
    const mine = (await store.events()).filter((e) => e.by?.id === user && Date.now() - Date.parse(e.at) < DAY).map((e) => Date.parse(e.at));
    if (!spentEnough(mine)) continue;
    if (!best || mine.length > best.n) best = { id: info.id, n: mine.length };
  }
  return best?.id ?? null;
}

let sweeping = false;
/** Everyone who turned it on, not emailed in the last day, with a canvas they spent time on: one suggestion each. */
export async function sweep() {
  if (sweeping) return;
  sweeping = true;
  try {
    const users = new Set((await listCanvases()).map((c) => c.owner).filter((o): o is string => Boolean(o)));
    for (const user of users) {
      const k = await keptFor(user);
      if (!k.on || (k.lastEmailAt && Date.now() - Date.parse(k.lastEmailAt) < DAY - 60 * 60_000)) continue;
      const cid = await canvasToSuggestFrom(user, k.tried);
      if (!cid) continue;
      await suggestAndSend(cid, user).catch((e) => console.warn("suggest:", e instanceof Error ? e.message : e));
    }
  } finally {
    sweeping = false;
  }
}

/** Looks every quarter of an hour, in the background. */
export function startSuggesting() {
  setInterval(() => void sweep(), 15 * 60_000).unref();
}
