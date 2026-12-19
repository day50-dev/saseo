// Fetching a page someone links to, safely, and pulling out its readable text.
//
// On a public server, a link a user types makes the server fetch it, which could be aimed at
// addresses inside the server's own network. So only public http(s) addresses are fetched,
// every redirect is checked the same way, and the size and time are capped.
import { lookup } from "node:dns/promises";
import net from "node:net";
import { Readability } from "@mozilla/readability";
import katex from "katex";
import { parseHTML } from "linkedom";
import { headingOf } from "../shared/canvas.ts";

const USER_AGENT = "saseo (open-source study tool; https://github.com/day50-dev/saseo)";
const MAX_BYTES = 3_000_000;
// The whole page: even the longest Wikipedia articles are a few hundred thousand characters.
// Prompts take excerpts of it (see excerpt and shapePage in explain.ts).
const MAX_TEXT = 400_000;
const MAX_REDIRECTS = 4;

/** A failure trying again won't fix (nothing exists to find, or the link can't ever be read here): the card says so and doesn't retry by itself. */
export class Permanent extends Error {}

function privateV4(ip: string): boolean {
  const [a, b] = ip.split(".").map(Number);
  return (
    a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) || // carrier-grade NAT
    (a === 169 && b === 254) || // link-local, including cloud metadata
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0) ||
    (a === 198 && (b === 18 || b === 19))
  );
}

function privateAddress(ip: string): boolean {
  if (net.isIPv4(ip)) return privateV4(ip);
  const v6 = ip.toLowerCase();
  const mapped = v6.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return privateV4(mapped[1]);
  return v6 === "::" || v6 === "::1" || /^f[cd]/.test(v6) || /^fe[89ab]/.test(v6) || v6.startsWith("ff");
}

/** Refuses anything but a public http(s) address on the usual ports (any port, with `anyPort`: a person's own model server). */
export async function checkUrl(url: URL, anyPort = false): Promise<void> {
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Permanent("Only http and https links can be opened.");
  if (url.username || url.password) throw new Permanent("Links with a username or password can't be opened.");
  if (!anyPort && url.port && url.port !== "80" && url.port !== "443") throw new Permanent("Only links on the usual web ports can be opened.");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) {
    throw new Permanent("That link points inside a private network.");
  }
  const addresses = net.isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
  if (!addresses.length || addresses.some((a) => privateAddress(a.address))) throw new Permanent("That link points inside a private network.");
}

/** Answers that won't change by asking again: unauthorized, forbidden, not found, gone, unavailable for legal reasons. */
const REFUSED = new Set([401, 403, 404, 410, 451]);

/** Whether a link refuses to be read here (forbidden, not found, gone…), the archive's copy included. Other trouble isn't refusal. */
export async function refuses(link: string): Promise<boolean> {
  try {
    await fetchOrArchive(link);
    return false;
  } catch (err) {
    return err instanceof Permanent && /answered HTTP/.test(err.message);
  }
}

/** Fetches a public URL, following up to a few redirects, each checked, and reads at most MAX_BYTES. */
async function fetchPublic(start: string): Promise<{ url: URL; type: string; body: string }> {
  let url = new URL(start);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    await checkUrl(url);
    const res = await fetch(url, {
      redirect: "manual",
      headers: { "User-Agent": USER_AGENT, Accept: "text/html,text/plain;q=0.9,*/*;q=0.5" },
      signal: AbortSignal.timeout(20_000),
    });
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      url = new URL(res.headers.get("location")!, url);
      continue;
    }
    // Refused or gone: asking again won't change it, so it isn't retried (the archive is still tried).
    if (!res.ok) throw new (REFUSED.has(res.status) ? Permanent : Error)(`The page answered HTTP ${res.status}.`);
    const reader = res.body?.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (reader) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > MAX_BYTES) {
        await reader.cancel();
        throw new Permanent("That page is too large to read.");
      }
      chunks.push(value);
    }
    return { url, type: res.headers.get("content-type") ?? "", body: Buffer.concat(chunks).toString("utf8") };
  }
  throw new Permanent("That link redirects too many times.");
}

// ---- A page's own LaTeX shorthands ----
// Books written for MathJax define their own commands on the page (\newcommand{\twovec}[2]{…}) and
// use them everywhere. KaTeX on the canvas has never seen them, so they're expanded as the page is
// read: the text then holds plain LaTeX, and the definitions themselves are dropped.

type Macro = { args: number; body: string };

/** The {…} group starting at `i` (which must be "{"): its inside and where it ends. */
function group(s: string, i: number): { inside: string; end: number } | null {
  if (s[i] !== "{") return null;
  let depth = 0;
  for (let j = i; j < s.length; j++) {
    if (s[j] === "\\") {
      j++;
      continue;
    }
    if (s[j] === "{") depth++;
    else if (s[j] === "}" && --depth === 0) return { inside: s.slice(i + 1, j), end: j + 1 };
  }
  return null;
}

/** Every \newcommand, \renewcommand and \DeclareMathOperator in a page's text. */
export function texMacros(text: string): Map<string, Macro> {
  const macros = new Map<string, Macro>();
  const re = /\\(?:re)?newcommand\*?\s*(?:\{\s*\\([A-Za-z]+)\s*\}|\\([A-Za-z]+))\s*(?:\[(\d)\])?\s*(?=\{)|\\DeclareMathOperator\*?\s*\{\s*\\([A-Za-z]+)\s*\}\s*(?=\{)/g;
  for (const m of text.matchAll(re)) {
    const body = group(text, m.index + m[0].length);
    if (!body) continue;
    if (m[4]) macros.set(m[4], { args: 0, body: `\\operatorname{${body.inside}}` });
    else macros.set(m[1] ?? m[2], { args: Number(m[3] ?? 0), body: body.inside });
  }
  return macros;
}

/** LaTeX with a page's own commands replaced by what they stand for (nested ones too, a few levels deep). */
export function expandTex(tex: string, macros: Map<string, Macro>): string {
  if (!macros.size) return tex;
  let out = tex;
  for (let pass = 0; pass < 6; pass++) {
    let changed = false;
    let res = "";
    let i = 0;
    while (i < out.length) {
      const m = /\\([A-Za-z]+)/.exec(out.slice(i));
      if (!m) {
        res += out.slice(i);
        break;
      }
      const start = i + m.index;
      const def = macros.get(m[1]);
      res += out.slice(i, start);
      let j = start + m[0].length;
      if (!def || /[A-Za-z]/.test(out[j] ?? "")) {
        res += m[0];
        i = j;
        continue;
      }
      // Its arguments: braced groups, or single characters, as TeX reads them.
      const args: string[] = [];
      let ok = true;
      for (let a = 0; a < def.args; a++) {
        while (out[j] === " ") j++;
        const g = group(out, j);
        if (g) {
          args.push(g.inside);
          j = g.end;
        } else if (j < out.length) {
          const tok = out[j] === "\\" ? (/^\\([A-Za-z]+|.)/.exec(out.slice(j))?.[0] ?? "\\") : out[j];
          args.push(tok);
          j += tok.length;
        } else ok = false;
      }
      if (!ok) {
        res += m[0];
        i = start + m[0].length;
        continue;
      }
      res += def.body.replace(/#(\d)/g, (_, n: string) => args[Number(n) - 1] ?? "");
      // A command ending in a letter mustn't run into the next word.
      if (/\\[A-Za-z]+$/.test(def.body) && /[A-Za-z]/.test(out[j] ?? "")) res += " ";
      i = j;
      changed = true;
    }
    out = res;
    if (!changed) break;
  }
  return out;
}

/**
 * A page's text with its math ready for the canvas: its own commands expanded, math that only
 * defined them dropped, and bare display environments (\begin{equation*}…, as MathJax pages
 * write them) put between \[ \], which is what the canvas draws.
 */
export function withPageMacros(text: string, macros: Map<string, Macro>): string {
  return text
    // LibreTexts numbers figures and examples with \PageIndex{…} ("2 & 3" for two), never defined.
    .replace(/\\PageIndex\{([^{}]*)\}/g, (_, n: string) => n.replace(/&/g, "\\&"))
    .replace(
      /\\\(([\s\S]*?)\\\)|\\\[([\s\S]*?)\\\]|\\begin\{((?:equation|align|gather|multline|eqnarray)\*?)\}([\s\S]*?)\\end\{\3\}/g,
      (whole, inline: string | undefined, display: string | undefined, env: string | undefined, body: string | undefined) => {
        if (env !== undefined) return `\\[\\begin{${env}}${expandTex(body ?? "", macros)}\\end{${env}}\\]`;
        const tex = inline ?? display ?? "";
        if (/^\s*\\(re)?newcommand|^\s*\\DeclareMathOperator/.test(tex)) return "";
        const out = expandTex(tex, macros);
        return inline !== undefined ? `\\(${out}\\)` : `\\[${out}\\]`;
      },
    )
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n");
}

/**
 * The commands used in a text's math that KaTeX doesn't know: a book's own shorthands, quoted in a
 * search result without the page they're defined on. KaTeX names one unknown at a time, so each is
 * set aside and the formula tried again.
 */
export function unknownTexCommands(text: string): string[] {
  const names = new Set<string>();
  for (const m of text.matchAll(/\\\(([\s\S]+?)\\\)|\\\[([\s\S]+?)\\\]|\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g)) {
    let tex = m[1] ?? m[2] ?? m[3] ?? m[4] ?? "";
    for (let tries = 0; tries < 8; tries++) {
      try {
        katex.renderToString(tex, { throwOnError: true, strict: "ignore", trust: false });
        break;
      } catch (err) {
        const name = /Undefined control sequence: \\([A-Za-z]+)/.exec(String(err))?.[1];
        if (!name) break;
        names.add(name);
        tex = tex.replace(new RegExp(`\\\\${name}(?![A-Za-z])`, "g"), "x");
      }
    }
  }
  return [...names];
}

// A book's commands are the same on every page of it; asked once per page, kept a while.
const macroCache = new Map<string, { at: number; macros: Map<string, Macro> }>();
const MACRO_TTL = 6 * 3600_000;

/** The LaTeX commands a page defines for itself, read off the page; none if it can't be reached soon. */
export async function pageMacros(link: string): Promise<Map<string, Macro>> {
  const key = link.replace(/#.*$/, "");
  const hit = macroCache.get(key);
  if (hit && Date.now() - hit.at < MACRO_TTL) return hit.macros;
  let macros = new Map<string, Macro>();
  try {
    const page = await Promise.race([
      fetchPublic(key),
      new Promise<never>((_, no) => setTimeout(() => no(new Error("slow")), 6000)),
    ]);
    if (/html/i.test(page.type)) macros = texMacros(parseHTML(page.body).document.body?.textContent ?? "");
  } catch {}
  if (macroCache.size > 200) macroCache.delete(macroCache.keys().next().value!);
  macroCache.set(key, { at: Date.now(), macros });
  return macros;
}

/** A search result's text with the commands its page defines spelled out, when it uses any KaTeX lacks. */
export async function withSourceMacros(url: string, text: string): Promise<string> {
  if (!/^https:\/\//.test(url) || !unknownTexCommands(text).length) return text;
  const macros = await pageMacros(url);
  return macros.size ? withPageMacros(text, macros) : text;
}

// ---- When a page can't be reached: an archived copy ----
// Sites go down (a 502 for hours), time out, or move pages away. The Internet Archive usually has
// the page as it was; its "id_" form gives the original HTML, without the archive's own toolbar.

/** Whether a failed fetch is worth looking for an archived copy: the site erred, refused, timed out or lost the page. */
export function worthArchive(err: unknown): boolean {
  const m = err instanceof Error ? `${err.name} ${err.message}` : String(err);
  return /answered HTTP (4(03|04|10|29)|5\d\d)|fetch failed|Timeout|aborted|ECONN|ENOTFOUND|EAI_AGAIN/i.test(m);
}

/** The raw archived copy named by the Wayback Machine's availability answer, and when it was taken. */
export function archivedCopy(answer: unknown, original: string): { url: string; taken: Date } | null {
  const snap = (answer as { archived_snapshots?: { closest?: { available?: boolean; status?: string; timestamp?: string } } })?.archived_snapshots?.closest;
  if (!snap?.available || snap.status !== "200" || !/^\d{14}$/.test(snap.timestamp ?? "")) return null;
  const t = snap.timestamp!;
  return {
    url: `https://web.archive.org/web/${t}id_/${original}`,
    taken: new Date(Date.UTC(+t.slice(0, 4), +t.slice(4, 6) - 1, +t.slice(6, 8), +t.slice(8, 10), +t.slice(10, 12), +t.slice(12, 14))),
  };
}

/** A public page, or when it can't be reached, its latest archived copy (its address stays the original's). */
async function fetchOrArchive(link: string): Promise<{ url: URL; type: string; body: string; archived?: Date }> {
  try {
    return await fetchPublic(link);
  } catch (err) {
    if (!worthArchive(err)) throw err;
    const found = await fetch(`https://archive.org/wayback/available?url=${encodeURIComponent(link)}`, { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(15_000) })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
    const copy = archivedCopy(found, link);
    if (!copy) throw err;
    const page = await fetchPublic(copy.url).catch(() => null);
    if (!page) throw err;
    return { ...page, url: new URL(link), archived: copy.taken };
  }
}

export interface ReadPage {
  url: string;
  title: string;
  site: string;
  text: string;
  /** A page made from LaTeX (arXiv's HTML): how many commands its converter couldn't run. */
  texErrors?: number;
}

const tidy = (s: string) =>
  s
    .replace(/\r/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, MAX_TEXT);

// Math is kept as LaTeX between \( \) (inline) or \[ \] (on its own line), which the canvas
// renders and the language model reads, instead of the flattened characters a page's text gives.

/** The LaTeX behind a math element: Wikipedia's source, a MathML annotation, or alt text. */
function texOf(el: Element): string {
  const mw = el.getAttribute("data-mw");
  if (mw) {
    try {
      const src = JSON.parse(mw)?.body?.extsrc;
      if (typeof src === "string") return src.trim();
    } catch {}
  }
  const note = el.querySelector('annotation[encoding="application/x-tex"]');
  if (note?.textContent) return note.textContent.trim();
  const alt = el.getAttribute("alttext") ?? "";
  return alt.replace(/^\{\\displaystyle\s*([\s\S]*)\}$/, "$1").trim();
}

const escapeTex = (s: string) => s.replace(/[\\{}$&#%_^~]/g, (c) => (c === "\\" ? "\\backslash " : `\\${c}`));

/** Replaces every formula in the page with its LaTeX as text, before anything else reads it. */
function mathToTex(document: Document): void {
  const swap = (el: Element, tex: string, block: boolean) => {
    if (!tex) return;
    el.replaceWith(document.createTextNode(block ? ` \\[${tex}\\] ` : `\\(${tex}\\)`));
  };
  for (const el of [...document.querySelectorAll("math")]) {
    swap(el, texOf(el), el.getAttribute("display") === "block" || /math-element-block/.test(el.getAttribute("class") ?? ""));
  }
  // MathJax pages keep their source in script tags.
  for (const el of [...document.querySelectorAll('script[type^="math/tex"]')]) {
    swap(el, (el.textContent ?? "").trim(), /mode=display/.test(el.getAttribute("type") ?? ""));
  }
  // Wikipedia's lighter {{math}} formulas use HTML subscripts and superscripts.
  for (const el of [...document.querySelectorAll("sub, sup")]) {
    const t = (el.textContent ?? "").trim();
    if (!t || t.length > 20 || /reference/.test(el.getAttribute("class") ?? "")) continue;
    swap(el, `${el.tagName.toLowerCase() === "sub" ? "_" : "^"}{${escapeTex(t)}}`, false);
  }
}

const SKIP =
  "script, style, noscript, link, meta, nav, footer, form, button, .mw-editsection, .reference, .mw-references-wrap, .reflist, " +
  ".navbox, .sidebar, .vertical-navbox, .infobox, .side-box, .rightHandSide, .mw-heading .mw-editsection, .hatnote, .metadata, .ambox, .sistersitebox, .noprint, .shortdescription, .mw-cite-backlink, .mw-empty-elt";
const BLOCK = new Set(["p", "div", "section", "article", "dl", "dd", "dt", "ul", "ol", "table", "tr", "figure", "blockquote", "pre", "center"]);
const SKIP_SECTIONS = /^(references|notes|external links|further reading|see also|bibliography|citations|sources)$/i;

/** Plain text with paragraphs, "## " headings, bullets and images, from an element's HTML. */
function textOf(root: Element, base: URL): string {
  const out: string[] = [];
  const walk = (n: Node) => {
    if (n.nodeType === 3) {
      out.push((n.textContent ?? "").replace(/\s+/g, " "));
      return;
    }
    if (n.nodeType !== 1) return;
    const el = n as Element;
    const tag = el.tagName.toLowerCase();
    if (el.matches(SKIP)) return;
    if (/^h[1-6]$/.test(tag)) {
      const t = (el.textContent ?? "").replace(/\s+/g, " ").trim();
      // Nested as the page nests them: a section, a subsection, anything deeper.
      if (t) out.push(`\n\n${"#".repeat(Math.min(4, Math.max(2, Number(tag[1]))))} ${t}\n\n`);
      return;
    }
    if (tag === "section") {
      const h = el.querySelector(":scope > h2, :scope > h3, :scope > h4");
      if (h && SKIP_SECTIONS.test((h.textContent ?? "").trim())) return;
    }
    if (tag === "img") {
      // Diagrams carry much of the meaning in math pages; icons and spacers don't.
      const src = el.getAttribute("src") ?? "";
      const w = Number(el.getAttribute("width") ?? 999);
      if (!src || w < 40 || src.startsWith("data:")) return;
      try {
        const url = new URL(src, base);
        if (url.protocol !== "https:") return;
        const alt = (el.getAttribute("alt") ?? "").replace(/[\[\]\n]/g, " ").trim();
        out.push(`\n\n![${alt}](${url.toString()})\n\n`);
      } catch {}
      return;
    }
    if (tag === "br") return void out.push("\n");
    if (tag === "li") out.push("\n• ");
    const block = BLOCK.has(tag);
    if (block) out.push("\n\n");
    for (const c of el.childNodes) walk(c);
    if (block) out.push("\n\n");
    else if (tag === "td" || tag === "th") out.push(" ");
    else if (tag === "li") out.push("\n");
  };
  walk(root);
  // Displayed formulas stand on their own line.
  return tidy(out.join("").replace(/•\s*\n+/g, "• ").replace(/\s*\\\[([\s\S]*?)\\\]\s*/g, "\n\n\\[$1\\]\n\n"));
}

/** Wikipedia's own HTML keeps each formula's LaTeX source; its plain-text extract flattens them. */
async function readWikipedia(url: URL): Promise<ReadPage | null> {
  const m = url.pathname.match(/^\/wiki\/(.+)$/);
  if (!m || !/(^|\.)wikipedia\.org$/.test(url.hostname)) return null;
  const page = await fetchPublic(`https://${url.hostname}/api/rest_v1/page/html/${m[1]}`);
  const { document } = parseHTML(page.body);
  mathToTex(document as unknown as Document);
  const title = (document.querySelector("title")?.textContent ?? decodeURIComponent(m[1]).replace(/_/g, " ")).trim();
  const text = textOf(document.body as unknown as Element, page.url);
  if (!text) return null;
  return { url: `https://${url.hostname}/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}`, title, site: "Wikipedia", text };
}

interface HnItem {
  id?: number;
  title?: string | null;
  url?: string | null;
  text?: string | null;
  author?: string | null;
  points?: number | null;
  children?: HnItem[];
}

/**
 * A Hacker News thread, whole: its post and every comment, each under the one it answers. HN's pages are
 * tables a reader can't make sense of, so it's read through HN's public search API (Algolia), which gives
 * the whole tree at once.
 */
async function readHackerNews(url: URL): Promise<ReadPage | null> {
  if (!/(^|\.)news\.ycombinator\.com$/.test(url.hostname) || url.pathname !== "/item") return null;
  const id = url.searchParams.get("id");
  if (!id || !/^\d+$/.test(id)) return null;
  const page = await fetchPublic(`https://hn.algolia.com/api/v1/items/${id}`);
  const root = JSON.parse(page.body) as HnItem;
  const plain = (html: string | null | undefined) => {
    if (!html) return "";
    const { document } = parseHTML(`<!doctype html><html><body>${html.replace(/<p>/gi, "\n\n<p>")}</body></html>`);
    for (const a of [...document.querySelectorAll("a[href]")]) {
      const href = a.getAttribute("href") ?? "";
      if (href && href !== a.textContent) a.textContent = `${a.textContent} (${href})`;
    }
    return (document.body?.textContent ?? "").replace(/[ \t]+\n/g, "\n").trim();
  };
  const lines: string[] = [];
  if (root.url) lines.push(`Link: ${root.url}`);
  if (root.text) lines.push(plain(root.text));
  let comments = 0;
  // Each comment marked by how deep it is in the thread, so who answers whom stays plain.
  const walk = (kids: HnItem[] | undefined, depth: number) => {
    for (const k of kids ?? []) {
      const said = plain(k.text);
      if (said) {
        comments++;
        lines.push(`${">".repeat(depth)} ${k.author ?? "someone"}: ${said.replace(/\n+/g, `\n${">".repeat(depth)} `)}`);
      }
      walk(k.children, depth + 1);
    }
  };
  walk(root.children, 1);
  const title = (root.title ?? "").trim() || `Hacker News item ${id}`;
  return {
    url: `https://news.ycombinator.com/item?id=${id}`,
    title,
    site: `Hacker News, ${comments} comment${comments === 1 ? "" : "s"}`,
    text: [`${title}${root.author ? ` (posted by ${root.author})` : ""}`, ...lines].join("\n\n"),
  };
}

/** A link in a Wikipedia article: the words it's on, and the article it goes to. */
export type WikiLink = { text: string; title: string; url: string };

/** Words compared loosely: case, accents, kinds of dash and spacing don't matter. */
const loose = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[\u2010-\u2015\u2212-]/g, "-")
    .replace(/[^\p{L}\p{N}-]+/gu, " ")
    .trim();

/** The link a selection is: one whose words, or whose article's title, are the selected words. */
export function matchWikiLink(links: WikiLink[], words: string): WikiLink | null {
  const w = loose(words);
  if (!w) return null;
  const singular = (s: string) => s.replace(/s$/, "");
  return (
    links.find((l) => loose(l.text) === w) ??
    links.find((l) => loose(l.title) === w) ??
    links.find((l) => singular(loose(l.text)) === singular(w) || singular(loose(l.title)) === singular(w)) ??
    null
  );
}

const linkCache = new Map<string, WikiLink[]>();
/** The links to other articles in a Wikipedia article (fetched once per article while the server runs). */
export async function wikiLinks(article: string): Promise<WikiLink[]> {
  const url = new URL(article);
  const m = url.pathname.match(/^\/wiki\/(.+)$/);
  if (!m || !/(^|\.)wikipedia\.org$/.test(url.hostname)) return [];
  const hit = linkCache.get(url.toString());
  if (hit) return hit;
  const page = await fetchPublic(`https://${url.hostname}/api/rest_v1/page/html/${m[1]}`);
  const { document } = parseHTML(page.body);
  const links: WikiLink[] = [];
  for (const a of [...document.querySelectorAll('a[rel~="mw:WikiLink"]')]) {
    const href = a.getAttribute("href") ?? "";
    const target = href.replace(/^\.\//, "").split("#")[0];
    // Articles only: not files, categories, help pages and the like.
    if (!target || /^[A-Za-z_]+:/.test(decodeURIComponent(target))) continue;
    const title = decodeURIComponent(target).replace(/_/g, " ");
    links.push({ text: (a.textContent ?? "").trim(), title, url: `https://${url.hostname}/wiki/${target}` });
  }
  linkCache.set(url.toString(), links);
  return links;
}

/** The opening of a Wikipedia article, as plain words: what it is, in its own first lines. */
export async function wikiLead(article: string): Promise<{ title: string; lead: string } | null> {
  const page = await readWikipedia(new URL(article)).catch(() => null);
  if (!page) return null;
  const lead = page.text
    .split(/\n\n+/)
    .filter((p) => !headingOf(p) && !p.startsWith("!["))
    .slice(0, 3)
    .join(" ")
    .slice(0, 1200);
  return { title: page.title, lead };
}

/** The readable text of a public web page: its title and main content, without navigation and ads. */
/**
 * arXiv's HTML is made by LaTeXML, which leaves each command it couldn't run as text marked ltx_ERROR, and its
 * arguments loose after it: a paper's own page setup comes out as paragraphs of "\\setlist [itemize]leftmargin=18pt…".
 * A paragraph holding such a command that is less than half ordinary words is that setup, not the paper, and goes;
 * the stray command names go from everywhere; a section heading left as a bare number goes.
 */
export function withoutTexLeaks(document: Document): void {
  if (!document.querySelector(".ltx_ERROR")) return;
  const prose = (t: string) => {
    const toks = t.split(/\s+/).filter(Boolean);
    const words = toks.filter((w) => /^\p{L}[\p{Ll}'’-]{2,}[.,;:)?!]*$/u.test(w) && !/^(plus|minus)$/.test(w));
    return toks.length ? words.length / toks.length : 0;
  };
  for (const p of [...document.querySelectorAll(".ltx_p")]) {
    if (!p.querySelector(".ltx_ERROR")) continue;
    const c = p.cloneNode(true) as Element;
    for (const e of [...c.querySelectorAll(".ltx_ERROR")]) e.remove();
    if (prose(c.textContent ?? "") < 0.5) p.remove();
  }
  for (const e of [...document.querySelectorAll(".ltx_ERROR")]) e.remove();
  for (const h of [...document.querySelectorAll(".ltx_title")]) if (/^[\d.\s]*$/.test(h.textContent ?? "")) h.remove();
}

export async function readPage(link: string): Promise<ReadPage> {
  const url = new URL(link.trim());
  const wiki = await readWikipedia(url);
  if (wiki) return wiki;
  const hn = await readHackerNews(url);
  if (hn) return hn;
  const page = await fetchOrArchive(url.toString());
  // Said where the source is shown, so nobody takes an old copy for today's page.
  const archivedNote = page.archived ? ` (archived copy, ${page.archived.toISOString().slice(0, 10)})` : "";
  if (/pdf/i.test(page.type)) {
    throw new Permanent(/arxiv\.org/.test(page.url.hostname) ? "That's an arXiv PDF: use the arXiv button to add its pages." : "PDF links can't be read yet.");
  }
  if (/text\/plain/i.test(page.type)) {
    return { url: page.url.toString(), title: page.url.pathname.split("/").pop() || page.url.hostname, site: page.url.hostname + archivedNote, text: tidy(page.body) };
  }
  const { document } = parseHTML(page.body);
  // The page's own LaTeX commands, from anywhere on it (books often keep them in hidden parts).
  const macros = texMacros(document.body?.textContent ?? "");
  mathToTex(document as unknown as Document);
  const texErrors = document.querySelectorAll(".ltx_ERROR").length;
  withoutTexLeaks(document as unknown as Document);
  // Readability drops class names, so side panels and tables of contents go first.
  for (const el of [...document.querySelectorAll(`${SKIP}, #toc, .toc, .maruku_toc, #Context`)]) el.remove();
  const article = new Readability(document as unknown as Document).parse();
  const text = article?.content ? withPageMacros(textOf(parseHTML(`<!doctype html><html><body>${article.content}</body></html>`).document.body as unknown as Element, page.url), macros) : "";
  if (!text) throw new Error("Couldn't find readable text on that page.");
  return {
    url: page.url.toString(),
    title: (article?.title ?? "").trim() || page.url.hostname,
    site: (article?.siteName?.trim() || page.url.hostname.replace(/^www\./, "")) + archivedNote,
    text,
    ...(texErrors ? { texErrors } : {}),
  };
}

/** The links on a page, as written there: where each goes and what it says. Pictures and the page's own anchors left out. */
export async function pageLinks(link: string): Promise<{ text: string; url: string }[]> {
  const page = await fetchOrArchive(new URL(link.trim()).toString());
  if (!/html/i.test(page.type)) return [];
  const { document } = parseHTML(page.body);
  for (const el of [...document.querySelectorAll(`${SKIP}, script, style`)]) el.remove();
  const seen = new Set<string>();
  const out: { text: string; url: string }[] = [];
  for (const a of [...document.querySelectorAll("a[href]")] as unknown as Element[]) {
    let url: URL;
    try {
      url = new URL(a.getAttribute("href") ?? "", page.url);
    } catch {
      continue;
    }
    if (!/^https?:$/.test(url.protocol) || /\.(png|jpe?g|gif|svg|webp|mp4)$/i.test(url.pathname)) continue;
    url.hash = "";
    const text = (a.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
    if (!text || url.toString() === page.url.toString() || seen.has(url.toString())) continue;
    seen.add(url.toString());
    out.push({ text, url: url.toString() });
    if (out.length >= 150) break;
  }
  return out;
}

/** Whether what someone typed is a link rather than a statement. */
export function looksLikeLink(input: string): boolean {
  return /^https?:\/\/\S+$/i.test(input.trim());
}

/**
 * A page's tables, kept as tables (rows of cells joined with " | ", each under its caption), with
 * some of its prose for context. The readable text above flattens tables; figures need their rows.
 */
export async function readTables(link: string): Promise<{ url: string; title: string; tables: string[]; prose: string }> {
  const page = await fetchOrArchive(new URL(link.trim()).toString());
  if (!/html/i.test(page.type)) throw new Error("Not an HTML page.");
  const { document } = parseHTML(page.body);
  const cell = (el: Element) => (el.textContent ?? "").replace(/\[\d+\]|\[[a-z]\]/g, "").replace(/\s+/g, " ").trim();
  const tables: string[] = [];
  for (const t of [...document.querySelectorAll("table")] as unknown as Element[]) {
    if (t.closest(".navbox, .vertical-navbox, .sidebar, .metadata, .ambox, .sistersitebox")) continue;
    const rows = ([...t.querySelectorAll("tr")] as unknown as Element[])
      .map((tr) => ([...tr.querySelectorAll("th, td")] as unknown as Element[]).map(cell).join(" | "))
      .filter((r) => r.replace(/[ |]/g, ""));
    if (rows.length < 2) continue;
    const caption = cell((t.querySelector("caption") as unknown as Element) ?? t.ownerDocument.createElement("x"));
    tables.push([caption && `Table: ${caption}`, ...rows.slice(0, 80)].filter(Boolean).join("\n"));
  }
  for (const el of [...document.querySelectorAll(`${SKIP}, table, script, style, nav, header, footer, #toc`)]) el.remove();
  const prose = ((document.body?.textContent as string) ?? "").replace(/\s+/g, " ").trim().slice(0, 2500);
  return { url: page.url.toString(), title: (document.querySelector("title")?.textContent ?? page.url.hostname).trim(), tables, prose };
}

import { unescapeHtml } from "../shared/canvas.ts";
export { unescapeHtml };

/** What a page says of itself in its head: its title, description, picture and site (Open Graph, else plain tags). */
export interface PageHead {
  url: string;
  title: string;
  description: string;
  image?: string;
  site: string;
}



/** Reads a page's head (fetched as any public page is: checked, redirects followed) for how it presents itself. */
export async function pageHead(link: string): Promise<PageHead> {
  const { url, body } = await fetchPublic(link);
  return headOf(body, url);
}

/** How a page presents itself, read from its HTML (`url`: where it was read, for relative pictures). */
export function headOf(body: string, url: URL): PageHead {
  const head = body.slice(0, 300_000);
  const meta = new Map<string, string>();
  for (const m of head.matchAll(/<meta\b[^>]*>/gi)) {
    const tag = m[0];
    const key = /\b(?:property|name)\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1]?.toLowerCase();
    const content = /\bcontent\s*=\s*"([^"]*)"|\bcontent\s*=\s*'([^']*)'/i.exec(tag);
    if (key && content && !meta.has(key)) meta.set(key, unescapeHtml(content[1] ?? content[2] ?? ""));
  }
  const title = meta.get("og:title") || unescapeHtml(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(head)?.[1] ?? "");
  const rawImage = meta.get("og:image") || meta.get("og:image:url") || meta.get("twitter:image");
  let image: string | undefined;
  try {
    const u = rawImage ? new URL(rawImage, url) : null;
    if (u && (u.protocol === "https:" || u.protocol === "http:")) image = u.href;
  } catch {}
  return {
    url: url.href,
    title: title.slice(0, 200),
    description: (meta.get("og:description") || meta.get("description") || meta.get("twitter:description") || "").slice(0, 400),
    ...(image ? { image } : {}),
    site: meta.get("og:site_name") || url.hostname.replace(/^www\./, ""),
  };
}
