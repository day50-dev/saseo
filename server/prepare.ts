// From what someone brought to the first card (AXIOMS 20: the model decides, with the tools to find out). A link is
// read; then, before anything is drawn from it, the model decides what it takes to answer them: the page may be
// enough, or it reads more first, as a person would: a repository's files, the paper its code implements, pages it
// links to, a search. What it read is added to the reading, each under its own heading, and drawn with the rest;
// the card says what was read and why.
import type { CardItem } from "../shared/canvas.ts";
import type { CanvasStore } from "./canvas.ts";
import { loadConfig } from "./config.ts";
import { search } from "./explain.ts";
import { chatJson, type Message } from "./llm.ts";
import { pageLinks, readPage } from "./pages.ts";
import { repoFile, repoOf, repoTree } from "./repo.ts";

/** Rounds of looking before it must decide. */
const ROUNDS = 8;
/** The most of one page or file added to the reading. */
const EACH = 40_000;

export const PREPARE = `Someone has just brought a link to their canvas. Before a card is drawn from it, decide what it takes to answer
them well, the way a careful research assistant would before writing anything. The page alone may be enough. Or you
may need to read more first: the files of a code repository that do the work, the paper the code implements, a page
it links to, what a search turns up. Read what answering them needs, and nothing for show: each thing you read is
drawn on their card.
You can look, several at once, round after round; you'll be given what comes back:
- {"read": "url"}: the whole of a web page (a paper's abstract page, documentation, a page this one links to).
- {"search": "query"}: the web: titles and snippets of what's found.
- {"files": true}: a repository's list of files (only for a code repository).
- {"file": "path"}: one file of the repository, by its path in the list.
When you've decided, return {"use": ["each url or file path you read that the card should be drawn from"], "why": "one
plain sentence for them: what you read besides the page and why; or why the page is enough"}. "use": [] means the
page alone is enough. Return JSON only.`;

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const fenced = (path: string, text: string) => `\`\`\`${path.split(".").pop() ?? ""}\n${text.replace(/\n\s*\n/g, "\n \n").trim()}\n\`\`\``;

/** Decides what to read besides the linked page, reads it, and adds it to the card's reading. */
export async function prepare(store: CanvasStore, cardId: string, ask?: string) {
  const card = (await store.findItem(cardId)) as CardItem | undefined;
  if (card?.kind !== "card" || card.origin?.kind !== "page" || !card.pageText) return;
  const url = card.origin.url;
  const repo = repoOf(url);
  await store.update(cardId, { prepared: { status: "working" } });
  const goals = ((await store.getState()).goals ?? []).filter((g) => g.by === "you" && g.status === "open");
  const links = await pageLinks(url).catch(() => []);
  const talk: Message[] = [
    { role: "system", content: PREPARE },
    {
      role: "user",
      content: [
        ask ? `What they said with it: "${ask}"` : "They brought the link without saying anything more.",
        goals.length ? `What they're after on this canvas:\n${goals.map((g) => `- ${g.text}`).join("\n")}` : "",
        `The link: ${url}${repo ? ` (a code repository: ${repo.owner}/${repo.name})` : ""}`,
        `The page, "${card.origin.title ?? card.subject}":\n${card.pageText.slice(0, 30_000)}`,
        links.length ? `Links on the page:\n${links.map((l) => `- ${l.text}: ${l.url}`).join("\n")}` : "",
      ]
        .filter(Boolean)
        .join("\n\n"),
    },
  ];
  const llm = (await loadConfig()).llm;
  // Everything read, by the url or path the model gives back to use it.
  const read = new Map<string, { title: string; url: string; text: string }>();
  const look = async (key: string, v: unknown): Promise<string> => {
    try {
      if (key === "read") {
        const page = await readPage(str(v));
        read.set(str(v), { title: page.title, url: page.url, text: page.text.slice(0, EACH) });
        read.set(page.url, read.get(str(v))!);
        return `You read "${page.title}" (${page.url}):\n${page.text.slice(0, EACH)}`;
      }
      if (key === "search") {
        const found = await search(str(v));
        return found.length ? `You searched for "${str(v)}":\n${found.map((f) => `- ${f.title} (${f.url}): ${f.snippet}`).join("\n")}` : `Nothing found for "${str(v)}".`;
      }
      if (key === "files") return repo ? `The repository's files:\n${await repoTree(repo)}` : "This link isn't a code repository.";
      if (key === "file") {
        if (!repo) return "This link isn't a code repository.";
        const f = await repoFile(repo, str(v));
        read.set(f.path, { title: f.path, url: f.url, text: fenced(f.path, f.text.slice(0, EACH)) });
        return `You read ${f.path}:\n${f.text}`;
      }
      return "";
    } catch (e) {
      return `Couldn't ${key} ${str(v) || ""}: ${e instanceof Error ? e.message : String(e)}`;
    }
  };
  let decided: { use: string[]; why: string } | null = null;
  for (let round = 0; round <= ROUNDS && !decided; round++) {
    const raw = await chatJson<Record<string, unknown>>(llm, talk);
    if (Array.isArray(raw.use)) {
      decided = { use: raw.use.map(str).filter(Boolean), why: str(raw.why).slice(0, 400) };
      break;
    }
    const wants = Object.entries(raw).flatMap(([k, v]) => (["read", "search", "files", "file"].includes(k) ? (Array.isArray(v) ? v.map((x) => [k, x] as const) : [[k, v] as const]) : []));
    const got = wants.length ? (await Promise.all(wants.slice(0, 6).map(([k, v]) => look(k, v)))).filter(Boolean).join("\n\n") : "That was neither a look nor a decision.";
    const last = round + 1 >= ROUNDS;
    talk.push({ role: "assistant", content: JSON.stringify(raw) }, { role: "user", content: `${got}\n\n${last ? "Now decide: return use and why." : "Look further, or decide."}` });
  }
  if (!decided) {
    await store.update(cardId, { prepared: { status: "failed", why: "Couldn't decide what else to read; the page is drawn on its own." } });
    return;
  }
  // What it chose and hadn't read yet (it may decide from the page and the list of files alone) is read now.
  const known = (u: string) => [...read.values()].some((x) => [x.url, x.title].some((k) => k === u || k.endsWith(`/${u.replace(/^\.?\/+/, "")}`)));
  for (const u of decided.use.slice(0, 12)) if (!read.has(u) && !known(u)) await look(/^https?:\/\//.test(u) ? "read" : "file", u);
  // What it chose, in the order it gave, each once: named by its url, its path, or the end of either.
  const all = [...new Set(read.values())];
  const norm = (x: string) => x.replace(/^\.?\/+/, "").replace(/\/+$/, "");
  const find = (u: string) =>
    read.get(u) ?? all.find((x) => [x.url, x.title].some((k) => norm(k) === norm(u) || norm(k).endsWith(`/${norm(u)}`) || norm(u).endsWith(`/${norm(k)}`)));
  const used = [...new Map(decided.use.map(find).filter((x): x is NonNullable<typeof x> => Boolean(x)).map((x) => [x.url, x])).values()];
  if (decided.use.length && !used.length) console.warn("prepare: none of what it chose was read", decided.use, all.map((x) => x.url));
  const now = (await store.findItem(cardId)) as CardItem | undefined;
  if (now?.kind !== "card") return;
  await store.update(cardId, {
    ...(used.length ? { pageText: `${now.pageText ?? ""}\n\n${used.map((u) => `## ${u.title}\n\n${u.text}`).join("\n\n")}` } : {}),
    prepared: { status: "done", why: decided.why, read: used.map((u) => ({ title: u.title, url: u.url })) },
  });
}
