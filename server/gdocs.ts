// Google Docs: a doc someone shares by link becomes something Saseo reads, follows and (when they
// say so) writes to, as one more collaborator on it. Nobody links their own Google account: Saseo
// has its own, and opens a doc the way a person holding the link would.
//
// Saseo's Google account is set in data/google-account.json, read each time so it can be set
// without a restart. Either the key file of a service account, exactly as Google gives it
// ({"type": "service_account", "client_email": ..., "private_key": ...}), or an ordinary Google
// account's OAuth client and refresh token: {"client_id", "client_secret", "refresh_token", "email"}.
// The Google Cloud project behind it needs the Docs and Drive APIs turned on, and no billing account:
// then the free quotas apply and nothing can ever be charged.
import { createSign } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { GdocChange } from "../shared/canvas.ts";

const DATA_DIR = process.env.LIBRARIAN_DATA ?? path.resolve("data");
const TOKEN_URL = process.env.GOOGLE_TOKEN_URL ?? "https://oauth2.googleapis.com/token";
const DOCS = process.env.GOOGLE_DOCS_API ?? "https://docs.googleapis.com/v1";
const DRIVE = process.env.GOOGLE_DRIVE_API ?? "https://www.googleapis.com/drive/v3";
const SCOPES = "https://www.googleapis.com/auth/documents https://www.googleapis.com/auth/drive";

type Account =
  | { kind: "service"; email: string; key: string }
  | { kind: "user"; email: string; clientId: string; clientSecret: string; refreshToken: string };

async function account(): Promise<Account | null> {
  try {
    const a = JSON.parse(await readFile(path.join(DATA_DIR, "google-account.json"), "utf8")) as Record<string, string>;
    if (a.type === "service_account" && a.client_email && a.private_key) return { kind: "service", email: a.client_email, key: a.private_key };
    if (a.client_id && a.client_secret && a.refresh_token) return { kind: "user", email: a.email ?? "", clientId: a.client_id, clientSecret: a.client_secret, refreshToken: a.refresh_token };
  } catch {}
  return null;
}

/** Saseo's Google account, by its address (to share a doc with), or null when there's none yet. */
export async function googleAccount(): Promise<{ email: string } | null> {
  const a = await account();
  return a ? { email: a.email } : null;
}

export class GdocError extends Error {
  constructor(
    message: string,
    /** The doc can't be opened by Saseo's account: shared too narrowly, or gone. */
    readonly access = false,
  ) {
    super(message);
  }
}

let cached: { token: string; until: number } | null = null;

const b64url = (s: string | Buffer) => Buffer.from(s).toString("base64url");

/** An access token for Saseo's account, kept until a minute before it runs out. */
async function token(): Promise<string> {
  if (cached && cached.until > Date.now()) return cached.token;
  const a = await account();
  if (!a) throw new GdocError("Google Docs isn't set up on this server yet.");
  let body: URLSearchParams;
  if (a.kind === "service") {
    const now = Math.floor(Date.now() / 1000);
    const head = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
    const claim = b64url(JSON.stringify({ iss: a.email, scope: SCOPES, aud: TOKEN_URL, iat: now, exp: now + 3600 }));
    const sig = createSign("RSA-SHA256").update(`${head}.${claim}`).sign(a.key).toString("base64url");
    body = new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${head}.${claim}.${sig}` });
  } else {
    body = new URLSearchParams({ grant_type: "refresh_token", client_id: a.clientId, client_secret: a.clientSecret, refresh_token: a.refreshToken });
  }
  const r = await fetch(TOKEN_URL, { method: "POST", body, signal: AbortSignal.timeout(20000) });
  const j = (await r.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string };
  if (!r.ok || !j.access_token) throw new GdocError(`Google didn't let Saseo's account sign in (${j.error ?? r.status}).`);
  cached = { token: j.access_token, until: Date.now() + ((j.expires_in ?? 3600) - 60) * 1000 };
  return cached.token;
}

/** Calls a Google API as Saseo's account; a refused doc becomes a GdocError that says what to do. */
async function google<T>(url: string, init: RequestInit = {}, raw = false): Promise<T> {
  const r = await fetch(url, {
    ...init,
    headers: { authorization: `Bearer ${await token()}`, ...(init.body ? { "content-type": "application/json" } : {}), ...init.headers },
    signal: AbortSignal.timeout(30000),
  });
  if (r.status === 401) cached = null;
  if (r.status === 403 || r.status === 404) {
    const who = (await googleAccount())?.email;
    throw new GdocError(`Saseo can't open this doc. Share it with ${who ?? "Saseo's Google account"}, or set it to "Anyone with the link".`, true);
  }
  if (r.status === 429) throw new GdocError("Google asked Saseo to slow down: try again in a minute.");
  if (!r.ok) throw new GdocError(`Google said ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return (raw ? r.text() : r.json()) as Promise<T>;
}

/** A Google Doc's id from its link, or null for anything else. */
export function gdocId(input: string): string | null {
  const m = input.trim().match(/^https?:\/\/docs\.google\.com\/document\/(?:u\/\d+\/)?d\/([A-Za-z0-9_-]{20,})/);
  return m ? m[1] : null;
}

/** A paragraph of a doc, where it sits, and whether it's a heading (1 to 6) or a list item. */
export interface DocPara {
  text: string;
  heading?: number;
  bullet?: boolean;
  start: number;
  end: number;
}

interface DocJson {
  title?: string;
  revisionId?: string;
  body?: { content?: { startIndex?: number; endIndex?: number; paragraph?: { elements?: { textRun?: { content?: string } }[]; paragraphStyle?: { namedStyleType?: string }; bullet?: unknown } }[] };
}

/** A doc's paragraphs from the Docs API's structure. */
export function docParas(doc: DocJson): DocPara[] {
  const out: DocPara[] = [];
  for (const el of doc.body?.content ?? []) {
    const p = el.paragraph;
    if (!p) continue;
    const text = (p.elements ?? []).map((e) => e.textRun?.content ?? "").join("").replace(/\n$/, "").replace(/\u000b/g, "\n");
    const style = p.paragraphStyle?.namedStyleType ?? "";
    const h = style === "TITLE" ? 1 : /^HEADING_(\d)$/.exec(style)?.[1];
    out.push({ text, start: el.startIndex ?? 0, end: el.endIndex ?? 0, ...(h ? { heading: Number(h) } : {}), ...(p.bullet ? { bullet: true } : {}) });
  }
  return out;
}

/** The doc as Saseo's page text: paragraphs apart, "## " headings, "- " list items. */
export function docText(paras: DocPara[]): string {
  return paras
    .filter((p) => p.text.trim())
    .map((p) => (p.heading ? `## ${p.text.trim()}` : p.bullet ? `- ${p.text.trim()}` : p.text.trim()))
    .join("\n\n");
}

export interface Gdoc {
  title: string;
  revisionId: string;
  paras: DocPara[];
  text: string;
}

export async function readGdoc(id: string): Promise<Gdoc> {
  const doc = await google<DocJson>(`${DOCS}/documents/${id}`);
  const paras = docParas(doc);
  return { title: doc.title ?? "Untitled document", revisionId: doc.revisionId ?? "", paras, text: docText(paras) };
}

/** Who last changed the doc, and when; and whether Saseo's account may edit it. */
export async function gdocMeta(id: string): Promise<{ modified: string; by?: string; canEdit: boolean }> {
  const f = await google<{ modifiedTime?: string; lastModifyingUser?: { displayName?: string; emailAddress?: string }; capabilities?: { canEdit?: boolean } }>(
    `${DRIVE}/files/${id}?fields=modifiedTime,lastModifyingUser(displayName,emailAddress),capabilities(canEdit)&supportsAllDrives=true`,
  );
  const by = f.lastModifyingUser?.displayName || f.lastModifyingUser?.emailAddress;
  return { modified: f.modifiedTime ?? "", ...(by ? { by } : {}), canEdit: Boolean(f.capabilities?.canEdit) };
}

/**
 * What changed between two versions, paragraph by paragraph: what's there now that wasn't, and what
 * went. A reworded paragraph is one of each.
 */
export function diffParas(before: string, after: string): { added: string[]; removed: string[] } {
  const a = before.split(/\n\n+/).map((s) => s.trim()).filter(Boolean);
  const b = after.split(/\n\n+/).map((s) => s.trim()).filter(Boolean);
  // Longest common subsequence, so a moved-down paragraph isn't counted as changed.
  const n = a.length;
  const m = b.length;
  const L = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const added: string[] = [];
  const removed: string[] = [];
  let i = 0;
  let j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && a[i] === b[j]) (i++, j++);
    else if (j < m && (i >= n || L[i][j + 1] >= L[i + 1][j])) added.push(b[j++]);
    else removed.push(a[i++]);
  }
  return { added, removed };
}

const clip = (s: string) => (s.length > 300 ? `${s.slice(0, 300)}…` : s);

/**
 * The doc's recent history from its saved versions, before Saseo was following it: who changed it,
 * when, and what (the last few versions compared). Empty when Google won't show the versions (they
 * need edit access).
 */
export async function gdocHistory(id: string, last = 5): Promise<GdocChange[]> {
  let revs: { id: string; modifiedTime?: string; lastModifyingUser?: { displayName?: string; emailAddress?: string }; exportLinks?: Record<string, string> }[];
  try {
    const r = await google<{ revisions?: typeof revs }>(`${DRIVE}/files/${id}/revisions?fields=revisions(id,modifiedTime,lastModifyingUser(displayName,emailAddress),exportLinks)&pageSize=200`);
    revs = r.revisions ?? [];
  } catch {
    return [];
  }
  const recent = revs.slice(-(last + 1));
  const texts: (string | null)[] = [];
  for (const r of recent) {
    const link = r.exportLinks?.["text/plain"];
    texts.push(link ? await google<string>(link, {}, true).then((t) => t.replace(/\r/g, "").replace(/\n(?!\n)/g, "\n\n"), () => null) : null);
  }
  const out: GdocChange[] = [];
  for (let k = 1; k < recent.length; k++) {
    const r = recent[k];
    const before = texts[k - 1];
    const after = texts[k];
    const by = r.lastModifyingUser?.displayName || r.lastModifyingUser?.emailAddress || "someone";
    const d = before !== null && after !== null ? diffParas(before, after) : { added: [], removed: [] };
    out.push({ at: r.modifiedTime ?? "", by, added: d.added.slice(0, 8).map(clip), removed: d.removed.slice(0, 8).map(clip) });
  }
  return out;
}

/**
 * Puts paragraphs into the doc: after the section under `after` (a heading's words), else at the
 * end. Lines starting "## " become headings and "- " list items; the rest is normal text. Merged with
 * whatever others typed meanwhile.
 */
export async function writeGdoc(id: string, after: string | undefined, text: string): Promise<void> {
  const doc = await google<DocJson>(`${DOCS}/documents/${id}`);
  const paras = docParas(doc);
  if (!paras.length) throw new GdocError("The doc is empty in a way Saseo can't write into.");
  // The end of the section: the paragraph before the next heading at its level or above.
  let last = paras.length - 1;
  const want = after?.trim().toLowerCase();
  if (want) {
    const h = paras.findIndex((p) => p.heading && p.text.trim().toLowerCase() === want) ?? -1;
    const at = h >= 0 ? h : paras.findIndex((p) => p.heading && p.text.toLowerCase().includes(want));
    if (at < 0) throw new GdocError(`There's no heading "${after}" in the doc any more.`);
    const level = paras[at].heading!;
    const next = paras.findIndex((p, i) => i > at && p.heading !== undefined && p.heading <= level);
    last = next < 0 ? paras.length - 1 : next - 1;
  }
  const lines = text.replace(/\r/g, "").split(/\n+/).map((l) => l.trimEnd()).filter((l) => l.trim());
  if (!lines.length) throw new GdocError("There's nothing to write.");
  // After the last paragraph's words (before its newline): each line a new paragraph of its own.
  const index = paras[last].end - 1;
  const plain = lines.map((l) => l.replace(/^##\s+/, "").replace(/^[-•*]\s+/, ""));
  const requests: unknown[] = [{ insertText: { location: { index }, text: plain.map((l) => `\n${l}`).join("") } }];
  let pos = index + 1;
  for (let k = 0; k < lines.length; k++) {
    const range = { startIndex: pos, endIndex: pos + plain[k].length + 1 };
    const heading = /^##\s+/.test(lines[k]);
    requests.push({ updateParagraphStyle: { range, paragraphStyle: { namedStyleType: heading ? "HEADING_2" : "NORMAL_TEXT" }, fields: "namedStyleType" } });
    if (/^[-•*]\s+/.test(lines[k])) requests.push({ createParagraphBullets: { range, bulletPreset: "BULLET_DISC_CIRCLE_SQUARE" } });
    else requests.push({ deleteParagraphBullets: { range } });
    pos += plain[k].length + 1;
  }
  await google(`${DOCS}/documents/${id}:batchUpdate`, {
    method: "POST",
    body: JSON.stringify({ requests, writeControl: { targetRevisionId: doc.revisionId } }),
  });
}
