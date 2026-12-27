// A stand-in for the language model and the speech servers: an OpenAI-compatible endpoint that
// answers from rules the test sets ("when the system prompt says X, reply Y") and records every
// request, so tests can check both what Librarian does with an answer and what it asked.
import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";

export interface Asked {
  /** Asked to give its answer by calling answer(). */
  tool?: boolean;
  /** The tools it was offered (answer(), with its schema). */
  tools?: unknown;
  /** The system prompt. */
  system: string;
  /** The last user message, as text. */
  user: string;
  messages: { role: string; content: unknown }[];
  stream: boolean;
  /** Asked for JSON mode (response_format). */
  json: boolean;
  /** How hard it was asked to think (reasoning_effort), if it was. */
  effort?: string;
}

type Reply = string | object | ((a: Asked) => string | object | undefined | Promise<string | object | undefined>);

const text = (content: unknown): string =>
  typeof content === "string"
    ? content
    : Array.isArray(content)
      ? content.map((p) => (p && typeof p === "object" && "text" in p ? String((p as { text: unknown }).text) : "")).join("\n")
      : "";

const body = (req: IncomingMessage): Promise<Buffer> =>
  new Promise((resolve) => {
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => resolve(Buffer.concat(chunks)));
  });

export async function fakeLlm() {
  const rules: { match: RegExp; reply: Reply; times: number }[] = [];
  const asked: Asked[] = [];
  const heard: Buffer[] = [];
  const spoken: string[] = [];
  let transcript = "what is an eigenvector";
  let refuseJson = false;
  // The decision model (System One): answers a yes/no question about a state.
  let decide: ((state: Record<string, unknown>, instructions: string) => number) | null = null;
  const decided: Record<string, unknown>[] = [];
  // A stand-in Wikipedia: article summaries by title, and what a search finds.
  const wiki = new Map<string, object>();
  const wikiSearch = new Map<string, string>();
  // Other languages' editions of an article, by its English title: each language's title and opening ("en" is the English one's).
  const editions = new Map<string, Record<string, { title: string; text: string }>>();
  // A stand-in Wikimedia Commons: what an image search finds, and the pictures themselves (PNG headers of a size).
  let commons: { file: string; description: string; date?: string; w: number; h: number }[] = [];
  // A stand-in arXiv search and Crossref: what any search finds.
  let arxivFound: { id: string; title: string; authors: string[]; published: string }[] = [];
  let crossrefFound: { DOI: string; title: string; authors: string[]; year: number }[] = [];
  // A stand-in OpenAlex: a work's open copies, by DOI.
  const openalex = new Map<string, { pdf_url?: string; landing_page_url?: string }[]>();
  type Work = { id: string; display_name: string; publication_year?: number; cited_by_count?: number; doi?: string; referenced_works?: string[] };
  let works: Work[] = [];
  let openalexRefusals = 0;
  // Texts sent to the stand-in embeddings endpoint, in order.
  const embedded: string[] = [];

  const server = createServer(async (req, res) => {
    const raw = await body(req);
    const json = (status: number, v: unknown) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(v));
    };
    if (req.url === "/v1/models") return json(200, { data: [{ id: "fake-model" }] });
    // Embeddings (Ollama-style): a word-hashing vector, so texts sharing words come out close.
    if (req.url === "/api/embeddings") {
      const prompt = String(JSON.parse(raw.toString()).prompt ?? "");
      embedded.push(prompt);
      const v = Array(64).fill(0);
      for (const w of prompt.replace(/^Instruct:.*\nQuery: /s, "").toLowerCase().match(/[a-z]{3,}/g) ?? []) {
        let h = 0;
        for (const ch of w) h = (h * 31 + ch.charCodeAt(0)) % 64;
        v[h] += 1;
      }
      return json(200, { embedding: v });
    }
    if (req.url?.startsWith("/arxiv/query")) {
      res.writeHead(200, { "content-type": "application/atom+xml" });
      const entry = (p: (typeof arxivFound)[number]) =>
        `<entry><id>http://arxiv.org/abs/${p.id}v1</id><title>${p.title}</title><summary>-</summary><published>${p.published}</published>${p.authors.map((a) => `<author><name>${a}</name></author>`).join("")}<arxiv:primary_category term="cs.CV"/></entry>`;
      return res.end(
        `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom" xmlns:opensearch="http://a9.com/-/spec/opensearch/1.1/" xmlns:arxiv="http://arxiv.org/schemas/atom"><opensearch:totalResults>${arxivFound.length}</opensearch:totalResults>${arxivFound.map(entry).join("")}</feed>`,
      );
    }
    if (req.url?.startsWith("/openalex/works?")) {
      if (openalexRefusals > 0) {
        openalexRefusals--;
        return json(429, { error: "too many requests" });
      }
      const q = new URL(req.url, "http://x").searchParams;
      const f = q.get("filter") ?? "";
      const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
      let out = works;
      if (q.get("search")) out = works.filter((w) => words(w.display_name).includes(words(q.get("search")!)));
      else if (f.startsWith("openalex_id:")) out = works.filter((w) => f.slice(12).split("|").includes(w.id.replace("https://openalex.org/", "")));
      else if (f.startsWith("cites:")) out = works.filter((w) => w.referenced_works?.some((r) => r.endsWith(f.slice(6))));
      if (q.get("sort") === "cited_by_count:desc") out = [...out].sort((a, b) => (b.cited_by_count ?? 0) - (a.cited_by_count ?? 0));
      return json(200, { results: out });
    }
    if (req.url?.startsWith("/openalex/works/doi:")) {
      const locs = openalex.get(decodeURIComponent(req.url.slice("/openalex/works/doi:".length)).toLowerCase());
      return locs ? json(200, { best_oa_location: locs[0] ?? null, locations: locs }) : json(404, { error: "not found" });
    }
    if (req.url?.startsWith("/crossref/works"))
      return json(200, { message: { items: crossrefFound.map((c) => ({ DOI: c.DOI, title: [c.title], author: c.authors.map((a) => ({ given: "", family: a })), issued: { "date-parts": [[c.year]] } })) } });
    if (req.url === "/transcribe") {
      heard.push(raw);
      return json(200, { text: transcript });
    }
    if (req.url === "/v1/audio/speech") {
      spoken.push(String(JSON.parse(raw.toString() || "{}").input ?? ""));
      res.writeHead(200, { "content-type": "audio/wav" });
      return res.end(Buffer.from("RIFF0000WAVEfake"));
    }
    if (req.url?.startsWith("/api/rest_v1/page/media-list/")) {
      const title = decodeURIComponent(req.url.slice("/api/rest_v1/page/media-list/".length)).replace(/_/g, " ");
      return json(200, { items: (wiki.get(title) as { media?: unknown[] } | undefined)?.media ?? [] });
    }
    if (req.url?.startsWith("/api/rest_v1/page/summary/")) {
      const title = decodeURIComponent(req.url.slice("/api/rest_v1/page/summary/".length)).replace(/_/g, " ");
      const page = wiki.get(title);
      return page ? json(200, page) : json(404, { type: "https://mediawiki.org/wiki/HyperSwitch/errors/not_found" });
    }
    if (req.url?.startsWith("/img/")) {
      const [w, h] = (req.url.match(/(\d+)x(\d+)/) ?? ["", "800", "600"]).slice(1).map(Number);
      const png = Buffer.alloc(64);
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(png);
      png.writeUInt32BE(13, 8);
      png.write("IHDR", 12, "ascii");
      png.writeUInt32BE(w, 16);
      png.writeUInt32BE(h, 20);
      // Different pictures have different bytes, so each is kept as its own asset.
      png.write(req.url.slice(0, 40), 24, "ascii");
      res.writeHead(200, { "content-type": "image/png" });
      return res.end(png);
    }
    if (req.url?.startsWith("/w/api.php") && new URL(req.url, "http://x").searchParams.get("generator") === "search") {
      const pages = Object.fromEntries(
        commons.map((c, i) => [
          String(i + 1),
          {
            title: `File:${c.file}`,
            index: i + 1,
            imageinfo: [
              {
                url: `${url}/img/${c.w}x${c.h}/${encodeURIComponent(c.file)}`,
                mime: "image/png",
                width: c.w,
                height: c.h,
                descriptionurl: `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(c.file)}`,
                extmetadata: { ImageDescription: { value: c.description }, ...(c.date ? { DateTimeOriginal: { value: c.date } } : {}), LicenseShortName: { value: "Public domain" } },
              },
            ],
          },
        ]),
      );
      return json(200, { query: { pages } });
    }
    // Hugging Face's Daily Papers feed, for the Papers page.
    if (req.url?.startsWith("/api/daily_papers")) {
      return json(200, [
        { title: "A Paper About Closure Phases", summary: "Abstract.", numComments: 2, thumbnail: "", organization: { fullname: "A Lab" }, paper: { id: "2612.00001", title: "A Paper About Closure Phases", ai_summary: "Phases that cancel the noise.", upvotes: 12, authors: [{ name: "A" }, { name: "B" }] } },
        { title: "Not On arXiv", paper: { id: "not-an-id", title: "Not On arXiv", upvotes: 99 } },
        { title: "A Smaller Paper", paper: { id: "2612.00002", title: "A Smaller Paper", summary: "Abstract two.", upvotes: 3, authors: [] } },
      ]);
    }
    // An edition's opening, or an English article's languages: "/ru/w/api.php" is the Russian edition.
    const ed = req.url?.match(/^\/(?:([a-z-]+)\/)?w\/api\.php/);
    const edq = ed ? new URL(req.url!, "http://x").searchParams : null;
    if (ed && edq && /extracts|langlinks/.test(edq.get("prop") ?? "")) {
      const lang = ed[1] ?? "en";
      const asked = edq.get("titles") ?? "";
      if (/langlinks/.test(edq.get("prop")!)) {
        const e = editions.get(asked);
        if (!e) return json(200, { query: { pages: { "-1": { title: asked, missing: "" } } } });
        const langlinks = Object.entries(e).filter(([l]) => l !== "en").map(([l, v]) => ({ lang: l, url: `https://${l}.wikipedia.org/wiki/${encodeURIComponent(v.title)}`, "*": v.title }));
        return json(200, { query: { pages: { "1": { title: asked, fullurl: `https://en.wikipedia.org/wiki/${encodeURIComponent(asked)}`, langlinks } } } });
      }
      const found = [...editions.values()].map((e) => e[lang]).find((v) => v?.title === asked);
      return json(200, { query: { pages: { "1": { title: asked, extract: found?.text ?? "" } } } });
    }
    if (req.url?.startsWith("/w/api.php")) {
      const q = new URL(req.url, "http://x").searchParams.get("srsearch") ?? "";
      const hit = [...wikiSearch].find(([k]) => q.toLowerCase().includes(k.toLowerCase()))?.[1];
      return json(200, { query: { search: hit ? [{ title: hit }] : [] } });
    }
    if (req.url === "/v1/systemone") {
      const b = JSON.parse(raw.toString());
      decided.push(b.state);
      if (!decide) return json(500, { error: "fake decision model has no rule" });
      // A choice is answered with the number the rule gives, as its key ("2"); a yes or no, with its probability.
      if (b.questions.q.type === "choice") return json(200, { answers: { q: { choice: String(decide(b.state, b.questions.q.instructions)), confidence: 0.9 } } });
      return json(200, { answers: { q: { noul: decide(b.state, b.questions.q.instructions) } } });
    }
    if (req.url !== "/v1/chat/completions") return json(404, { error: "not here" });
    const b = JSON.parse(raw.toString());
    const messages = b.messages as Asked["messages"];
    const a: Asked = {
      system: text(messages.find((m) => m.role === "system")?.content),
      user: text([...messages].reverse().find((m) => m.role === "user")?.content),
      messages,
      stream: Boolean(b.stream),
      json: b.response_format?.type === "json_object" || b.tool_choice?.function?.name === "answer",
      tool: b.tool_choice?.function?.name === "answer",
      tools: b.tools,
      ...(b.reasoning_effort ? { effort: String(b.reasoning_effort) } : {}),
    };
    // A server without tools (or JSON mode) says so; Saseo asks again without them.
    if (a.tool && refuseJson) return json(400, { error: "tools are not supported" });
    if (b.response_format && refuseJson) return json(400, { error: "response_format is not supported" });
    asked.push(a);
    const hay = `${a.system}\n${a.user}`;
    for (const r of rules) {
      if (r.times === 0 || !r.match.test(hay)) continue;
      const out = typeof r.reply === "function" ? await r.reply(a) : r.reply;
      if (out === undefined) continue;
      if (r.times > 0) r.times--;
      const content = typeof out === "string" ? out : JSON.stringify(out);
      // Asked to answer by calling answer(): the answer comes as the call's arguments.
      if (a.tool) return json(200, { choices: [{ message: { role: "assistant", content: null, tool_calls: [{ type: "function", function: { name: "answer", arguments: content } }] } }] });
      return json(200, { choices: [{ message: { role: "assistant", content } }] });
    }
    json(500, { error: `fake model has no rule for: ${a.system.slice(0, 80)} / ${a.user.slice(0, 80)}` });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  return {
    url,
    asked,
    heard,
    spoken,
    /** Answer requests matching `match` (system prompt + last user message) with `reply`; newest rules win. */
    on(match: RegExp, reply: Reply, times = -1) {
      rules.unshift({ match, reply, times });
    },
    /** Answer requests for JSON mode with a 400, as servers without it do. */
    refuseJsonMode(on = true) {
      refuseJson = on;
    },
    /** What the speech recogniser hears next. */
    hears(words: string) {
      transcript = words;
    },
    reset() {
      rules.length = 0;
      asked.length = 0;
      decide = null;
      decided.length = 0;
      commons = [];
    },
    /** What the stand-in arXiv search finds, for any search. */
    arxivFinds(list: typeof arxivFound) {
      arxivFound = list;
    },
    /** A work's open copies in the stand-in OpenAlex, by its DOI. */
    openAccess(doi: string, locations: { pdf_url?: string; landing_page_url?: string }[]) {
      openalex.set(doi.toLowerCase(), locations);
    },
    /** The stand-in OpenAlex's works (searched by title, by id, and by what they cite). */
    openalexWorks(list: Work[]) {
      works = list;
    },
    /** The stand-in OpenAlex refuses the next n searches (429), as a busy source does. */
    openalexRefuse(n: number) {
      openalexRefusals = n;
    },
    /** What the stand-in Crossref finds, for any search. */
    crossrefFinds(list: typeof crossrefFound) {
      crossrefFound = list;
    },
    /** Adds an article to the stand-in Wikipedia; `found by` words that search finds it with. */
    wikiPage(title: string, page: object, foundBy?: string) {
      wiki.set(title, { type: "standard", title, ...page });
      if (foundBy) wikiSearch.set(foundBy, title);
    },
    /** An article in several languages: its English title, found by `foundBy`, and each language's title and opening. */
    wikiEditions(title: string, byLang: Record<string, { title: string; text: string }>, foundBy: string) {
      editions.set(title, byLang);
      wikiSearch.set(foundBy, title);
    },
    /** What the stand-in Commons finds for any image search. */
    commonsImages(list: typeof commons) {
      commons = list;
    },
    /** Answers the decision model's yes/no questions: the probability of yes, from the state. */
    onDecide(fn: (state: Record<string, unknown>, instructions: string) => number) {
      decide = fn;
    },
    /** States the decision model was asked about. */
    decided,
    /** Texts sent for embedding. */
    embedded,
    /** Requests whose system prompt or user message matches. */
    askedFor(match: RegExp) {
      return asked.filter((a) => match.test(`${a.system}\n${a.user}`));
    },
    close: () => new Promise<void>((r) => server.close(() => r())),
  };
}

export type FakeLlm = Awaited<ReturnType<typeof fakeLlm>>;
