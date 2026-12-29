// A canvas as plain pages, for whatever reads it without running it: a browser with scripts off, or an
// assistant (ChatGPT, Claude) handed the link. The canvas's page lists its things by kind, each a link to a
// page of its own with its words, its conversation, and links to the things it hangs from and leads to.
// It goes in the page's root, which the app replaces once it runs.
import { cardMarkdown } from "../shared/cardText.ts";
import type { Item } from "../shared/canvas.ts";
import { type SpellNode, spellingJoins } from "../shared/spelling.ts";
import { findOnCanvas, kindOf, ownWords, titleOf } from "./find.ts";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Inline Markdown (links, bold) in escaped text. Single stars stay: they are as often math (A^*) as italics. */
function inline(s: string): string {
  return esc(s)
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, (_, t, u) => `<a href="${u}">${t}</a>`)
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
}

/** The little Markdown a card's text uses, as HTML: headings, lists, quotes, tables and code kept as written. */
export function markdownHtml(md: string): string {
  const out: string[] = [];
  let list: "ul" | "ol" | null = null;
  let pre: string[] | null = null;
  const close = () => {
    if (list) out.push(`</${list}>`);
    list = null;
  };
  for (const line of md.split("\n")) {
    if (pre) {
      if (line.startsWith("```")) {
        out.push(`<pre>${esc(pre.join("\n"))}</pre>`);
        pre = null;
      } else pre.push(line);
      continue;
    }
    if (line.startsWith("```")) {
      close();
      pre = [];
      continue;
    }
    const h = line.match(/^(#{1,4}) (.*)$/);
    const ul = line.match(/^- (.*)$/);
    const ol = line.match(/^\d+\. (.*)$/);
    if (ul || ol) {
      const want = ul ? "ul" : "ol";
      if (list !== want) {
        close();
        out.push(`<${want}>`);
        list = want;
      }
      out.push(`<li>${inline((ul ?? ol)![1])}</li>`);
      continue;
    }
    close();
    if (h) out.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`);
    else if (line.startsWith("> ")) out.push(`<blockquote>${inline(line.slice(2))}</blockquote>`);
    else if (line.startsWith("|")) out.push(`<pre>${esc(line)}</pre>`);
    else if (line.trim()) out.push(`<p>${inline(line)}</p>`);
  }
  close();
  if (pre) out.push(`<pre>${esc((pre as string[]).join("\n"))}</pre>`);
  return out.join("\n");
}

/** A thing's own words as Markdown, whatever it is. */
export function thingMarkdown(i: Item): string {
  if (i.kind === "card") {
    const out = [cardMarkdown(i)];
    const o = i.object;
    if (o?.type === "notebook") {
      if (o.why) out.push(o.why, "");
      for (const c of o.cells) out.push(...(c.kind === "markdown" ? [c.source] : ["```", c.source, "```"]), "");
    } else if (o && !["links", "papers", "videos", "set", "gallery", "cluster", "table"].includes(o.type)) out.push(...ownWords(o).filter((t) => t.length > 1));
    if (i.origin?.kind === "page") out.push("", `Source: [${i.origin.title}](${i.origin.url})`);
    if (i.chat?.length) out.push("", "## Conversation", ...i.chat.flatMap((m) => [`**${m.role === "user" ? "Reader" : "Librarian"}:** ${m.text}`, ""]));
    return out.join("\n");
  }
  if (i.kind === "note") return i.text;
  if (i.kind === "image") {
    const src = i.doc?.url ?? (i.video ? `https://www.youtube.com/watch?v=${i.video.videoId}` : undefined) ?? i.pdf?.url ?? i.source?.url;
    return [`# ${titleOf(i)}`, ...(src ? ["", `Source: [${src}](${src})`] : []), ...(i.pageText ? ["", i.pageText] : [])].join("\n");
  }
  if (i.kind === "outline") {
    const o = i.outline;
    const label = (l: { name: string; words: string }) => `- **${l.name}**: ${l.words}`;
    const c = i.chunked;
    const sp = i.spelled;
    const where = (n: SpellNode) => (n.at?.page ? ` (p. ${n.at.page})` : n.at?.t !== undefined ? ` (${Math.floor(n.at.t / 60)}:${String(Math.floor(n.at.t % 60)).padStart(2, "0")})` : "");
    return [
      `# ${i.title}`,
      "",
      ...(o ? [...(o.why.length ? ["## Why", ...o.why.map(label), ""] : []), "## What", label(o.what), "", "## Steps", ...o.steps.map(label), ...(o.lands ? ["", "## Where it lands", label(o.lands)] : [])] : []),
      ...(sp ? [...(sp.purpose ? [`*${sp.purpose}*`, ""] : []), ...(sp.glance ? [sp.glance, ""] : []), "## What's in it", ...sp.nodes.map((n) => `- **${n.name}**: ${n.says}${where(n)}`), "", ...(sp.letters.length ? ["## How they connect", ...spellingJoins(sp).map((j) => `- ${j}`)] : [])] : []),
      ...(c ? [`## ${c.what.name}`, c.what.words, "", ...c.chunks.map((k) => label({ name: k.title, words: k.gist }))] : []),
    ].join("\n");
  }
  return "";
}

/** The plain pages of a canvas: its list (no `card`), or one thing on it. `base` is the address its pages hang from. */
export async function plainCanvas(name: string, items: Item[], base: string, card?: string): Promise<{ title: string; body: string } | null> {
  const shown = items.filter((i) => !i.hidden && kindOf(i));
  const link = (id: string) => `<a href="${esc(base)}?card=${encodeURIComponent(id)}">${esc(titleOf(shown.find((x) => x.id === id)!))}</a>`;
  const top = `<p><a href="${esc(base)}">${esc(name)}</a>, a canvas on <a href="https://saseo.app/">Saseo</a></p>`;
  if (card) {
    const i = shown.find((x) => x.id === card);
    if (!i) return null;
    const up = i.kind === "outline" ? (i.under?.outlineId ?? i.sourceId) : "parentId" in i ? i.parentId : undefined;
    const from = up && shown.some((x) => x.id === up) ? [up] : [];
    const rel = i.kind === "card" && i.relates ? i.relates.filter((r) => shown.some((x) => x.id === r)) : [];
    const leads = shown.filter((x) => x.id !== i.id && (("parentId" in x && x.parentId === i.id) || (x.kind === "card" && x.relates?.includes(i.id)) || (x.kind === "outline" && x.sourceId === i.id)));
    const around = [
      ...(from.length && !rel.length ? [`<p>${i.kind === "outline" ? "A map of" : "Explains part of"}: ${from.map(link).join(", ")}</p>`] : []),
      ...(rel.length ? [`<p>How these relate: ${rel.map(link).join(" and ")}</p>`] : []),
      ...(leads.length ? [`<h2>Leads to</h2><ul>${leads.map((x) => `<li>${link(x.id)}</li>`).join("")}</ul>`] : []),
    ];
    // Notes left on it, by people or assistants: so whoever left one can see it there.
    const notes = items.filter((n): n is Extract<Item, { kind: "note" }> => n.kind === "note" && !n.hidden && n.on?.id === i.id);
    const noted = notes.length ? [`<h2>Notes on it</h2><ul>${notes.map((n) => `<li id="note-${esc(n.id)}">${inline(n.text)}${n.author?.name ? ` <small>(${esc(n.author.name)})</small>` : ""}</li>`).join("")}</ul>`] : [];
    // The words the reader had defined here: part of the canvas's glossary.
    const own = "defined" in i && i.defined?.length ? i.defined : [];
    const words = own.length ? [`<h2>Words defined here</h2>`, glossaryHtml(own.map((d) => ({ text: d.text, means: d.means })))] : [];
    return { title: `${titleOf(i)} · ${name}`, body: [top, `<article>${markdownHtml(thingMarkdown(i))}</article>`, ...words, ...noted, ...around].join("\n") };
  }
  const groups = await findOnCanvas(shown, "", []);
  const body = [`<h1>${esc(name)}</h1>`, ...groups.map((g) => `<h2>${esc(g.label)}</h2>\n<ul>${g.hits.map((h) => `<li>${link(h.id)}</li>`).join("")}</ul>`)];
  // The canvas's glossary: every word the reader had defined, with where it was looked up.
  const byWord = new Map<string, { text: string; means: string; at: string[] }>();
  for (const i of shown) {
    if (!("defined" in i) || !i.defined) continue;
    for (const d of i.defined) {
      const k = d.text.trim().toLowerCase();
      const e = byWord.get(k) ?? { text: d.text, means: d.means, at: [] };
      e.at.push(i.id);
      byWord.set(k, e);
    }
  }
  if (byWord.size) body.push(`<h2>Glossary</h2>`, glossaryHtml([...byWord.values()].sort((a, b) => a.text.localeCompare(b.text)), link));
  return { title: name, body: [`<p>A canvas on <a href="https://saseo.app/">Saseo</a></p>`, ...body].join("\n") };
}

/** Defined words as a definition list; with `link`, each says where it was looked up. */
function glossaryHtml(words: { text: string; means: string; at?: string[] }[], link?: (id: string) => string): string {
  return `<dl>${words.map((w) => `<dt>${esc(w.text)}</dt><dd>${inline(w.means)}${link && w.at?.length ? ` <small>(${w.at.map(link).join(", ")})</small>` : ""}</dd>`).join("")}</dl>`;
}

/** The app's page with a canvas's plain pages in its root (the app replaces them), and its title. */
export function withPlain(html: string, plain: { title: string; body: string }, mcp?: { url: string; canWrite: boolean }): string {
  // Through a share link, an assistant is told the canvas is also a connector for it (MCP), and what that lets it do.
  const forAi = mcp
    ? `\n<p><small>For AI assistants: this canvas is also an MCP server, at <a href="${esc(mcp.url)}">${esc(mcp.url)}</a> (streamable HTTP), to read it${mcp.canWrite ? ", leave notes on its cards and add documents to it" : ""}.</small></p>`
    : "";
  // In the page itself, not a <noscript>: readers that turn pages into text often drop those. The app, once running,
  // replaces it (its Loading… links to the plain pages alone, ?plain=1); until then it's hidden a moment (no-app), so it
  // doesn't flash for people.
  const main = `<main class="no-app plain-canvas" style="font:16px/1.55 system-ui,sans-serif;max-width:46em;margin:2em auto;padding:0 16px">\n<p><small>The no-JavaScript version of Saseo is designed for accessibility and LLMs.</small></p>\n${plain.body}${forAi}\n</main>`;
  const head = mcp ? `<link rel="mcp" href="${esc(mcp.url)}" />\n</head>` : "</head>";
  return html
    .replace(/<title>[^<]*<\/title>/, `<title>${esc(plain.title)}</title>`)
    .replace("</head>", head)
    .replace(/<div id="root">[\s\S]*?<\/div>/, () => `<div id="root">\n${main}\n</div>`);
}
