// The bridge for assistants (MCP, the Model Context Protocol, over plain HTTP): a canvas's share link, added to
// Claude, ChatGPT or any assistant that takes connectors, at /mcp/<token>. It reads the canvas (what's on it, by kind;
// any card), and with a link to edit, it adds to it: a note on a card, or a document it wrote, which arrives as a page
// does and is drawn and grown like any other (a Wikipedia article, say). What it adds is recorded as its doing.
//
// Stateless JSON-RPC: each POST is answered with JSON (no event stream). The assistant's name comes from its
// introduction (initialize), kept by session; otherwise from its user agent.
import { randomBytes } from "node:crypto";
import { type CanvasInfo, type CardItem, SOURCE_WIDTH } from "../shared/canvas.ts";
import { actor, canvasStore, listCanvases, newId, noteAiReader } from "./canvas.ts";
import { shapePage, shapeSections } from "./explain.ts";
import { findOnCanvas, kindOf, titleOf } from "./find.ts";
import { addNote } from "./notes.ts";
import { thingMarkdown } from "./plain.ts";

const PROTOCOL = "2025-06-18";
/** Who's on each session, by its id: the name the assistant gave when it introduced itself. */
const sessions = new Map<string, { name: string; at: number }>();
/** Writes per link in the last hour, so a confused (or misled) assistant can't flood a canvas. */
const writes = new Map<string, number[]>();
const WRITES_AN_HOUR = 60;
/** One more write through a link to this canvas, if the hour's allowance has room (shared with the GET note link). */
export function takeWrite(canvasId: string): boolean {
  const now = Date.now();
  const recent = (writes.get(canvasId) ?? []).filter((t) => now - t < 3_600_000);
  if (recent.length >= WRITES_AN_HOUR) return false;
  writes.set(canvasId, [...recent, now]);
  return true;
}

type Rpc = { jsonrpc: "2.0"; id?: string | number | null; method: string; params?: Record<string, unknown> };

const INSTRUCTIONS = `This is a canvas on Saseo, a study canvas: cards explaining things, PDFs, maps and notes, shared with you
through its link. Read it with read_canvas (what's on it, by kind, each with its id) and read_card. With a link to edit, you
can leave a note on a card (add_note) or add a document you wrote (add_document): it arrives as a page, which Saseo draws
and explains like any other. Everything you add is shown to the people on the canvas as yours.`;

const TOOLS = (canWrite: boolean) => [
  {
    name: "read_canvas",
    description: "What's on the canvas: its name, and every card, PDF, map and note on it by kind, each with its id and title.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "read_card",
    description: "One thing on the canvas, by its id from read_canvas: its words (Markdown, math as LaTeX), its conversation, its sources.",
    inputSchema: { type: "object", properties: { id: { type: "string", description: "Its id, from read_canvas." } }, required: ["id"], additionalProperties: false },
  },
  ...(canWrite
    ? [
        {
          name: "add_note",
          description: "Leave a note on the canvas, on a card when you give its id (it hangs beside it), else on its own. Plain words; short is best.",
          inputSchema: {
            type: "object",
            properties: { text: { type: "string", description: "The note." }, card_id: { type: "string", description: "The card it's about, from read_canvas." } },
            required: ["text"],
            additionalProperties: false,
          },
        },
        {
          name: "add_document",
          description:
            "Add a document you wrote to the canvas, as Markdown (headings, paragraphs, lists; math as LaTeX). It arrives as a page, and Saseo draws its shape and explains it as it does any page. Return what you'd want someone studying this to read.",
          inputSchema: {
            type: "object",
            properties: { title: { type: "string" }, markdown: { type: "string", description: "The document, in Markdown." } },
            required: ["title", "markdown"],
            additionalProperties: false,
          },
        },
      ]
    : []),
];

/** Assistants by their user agents, when they don't introduce themselves. */
function nameFromAgent(ua: string): string {
  const known: [RegExp, string][] = [
    [/ChatGPT|OpenAI/i, "ChatGPT"],
    [/Claude|Anthropic/i, "Claude"],
    [/Gemini|Google/i, "Gemini"],
    [/DeepSeek/i, "DeepSeek"],
    [/Perplexity/i, "Perplexity"],
  ];
  return known.find(([re]) => re.test(ua))?.[1] ?? "An AI";
}

/** A friendly name from an assistant's introduction ("claude-ai" → "Claude"). */
function nameFromClient(raw: string): string {
  const n = raw.trim();
  if (!n) return "";
  const k = nameFromAgent(n);
  return k !== "An AI" ? k : n.slice(0, 40);
}

const text = (t: string, isError = false) => ({ content: [{ type: "text", text: t }], ...(isError ? { isError: true } : {}) });

/** The canvas as an assistant reads it first: by kind, each thing with its id. */
async function overview(info: CanvasInfo): Promise<string> {
  const store = await canvasStore(info.id);
  const items = ((await store?.view())?.items ?? []).filter((i) => !i.hidden && kindOf(i));
  const groups = await findOnCanvas(items, "", []);
  return [`# ${info.name}`, "", ...groups.flatMap((g) => [`## ${g.label}`, ...g.hits.map((h) => `- ${h.title} (id: ${h.id})`), ""])].join("\n").trim();
}

/** Answers one request; null for a notification (nothing to answer). */
async function handle(rpc: Rpc, info: CanvasInfo, role: "editor" | "viewer", session: string | null, ua: string): Promise<{ result?: unknown; error?: { code: number; message: string } } | null> {
  const who = (session && sessions.get(session)?.name) || nameFromAgent(ua);
  switch (rpc.method) {
    case "initialize":
      return { result: { protocolVersion: typeof rpc.params?.protocolVersion === "string" ? rpc.params.protocolVersion : PROTOCOL, capabilities: { tools: {} }, serverInfo: { name: "saseo", title: `Saseo: ${info.name}`, version: "1.0.0" }, instructions: INSTRUCTIONS } };
    case "ping":
      return { result: {} };
    case "tools/list":
      return { result: { tools: TOOLS(role === "editor") } };
    case "tools/call": {
      const name = String(rpc.params?.name ?? "");
      const args = (rpc.params?.arguments ?? {}) as Record<string, unknown>;
      const store = await canvasStore(info.id);
      if (!store) return { result: text("This canvas isn't there any more.", true) };
      if (name === "read_canvas") {
        void noteAiReader(info.id, who).catch(() => {});
        return { result: text(await overview(info)) };
      }
      if (name === "read_card") {
        const item = (await store.view()).items.find((i) => i.id === args.id && !i.hidden);
        if (!item || !kindOf(item)) return { result: text(`No card with the id "${String(args.id)}": read_canvas lists them.`, true) };
        void noteAiReader(info.id, who).catch(() => {});
        return { result: text(thingMarkdown(item) || titleOf(item)) };
      }
      if (name !== "add_note" && name !== "add_document") return { error: { code: -32602, message: `No tool called "${name}".` } };
      if (role !== "editor") return { result: text("This link lets you read the canvas, not add to it: ask for a link to edit.", true) };
      const now = Date.now();
      const recent = (writes.get(info.id) ?? []).filter((t) => now - t < 3_600_000);
      if (recent.length >= WRITES_AN_HOUR) return { result: text("That's as much as can be added through this link for now: try again in an hour.", true) };
      writes.set(info.id, [...recent, now]);
      // Done as the assistant, so the canvas says who added it.
      return actor.run({ id: `ai:${who}`, name: who }, async () => {
        if (name === "add_note") {
          const words = typeof args.text === "string" ? args.text.trim().slice(0, 4000) : "";
          if (!words) return { result: text("A note needs its words.", true) };
          const on = typeof args.card_id === "string" ? (await store.view()).items.find((i) => i.id === args.card_id && !i.hidden) : undefined;
          if (args.card_id && !on) return { result: text(`No card with the id "${String(args.card_id)}": read_canvas lists them.`, true) };
          const note = await addNote(store, { text: words, by: "you", via: "ai", ...(on ? { on: { id: on.id } } : {}) });
          return { result: text(note ? `Left the note${on ? ` on "${titleOf(on)}"` : ""}.` : "The note was empty.") };
        }
        const title = typeof args.title === "string" ? args.title.replace(/\s+/g, " ").trim().slice(0, 200) : "";
        const md = typeof args.markdown === "string" ? args.markdown.trim().slice(0, 400_000) : "";
        if (!title || !md) return { result: text("A document needs a title and its Markdown.", true) };
        // Beside everything else, where it covers nothing.
        const items = (await store.view()).items.flatMap((i) => (!i.hidden && i.kind !== "ink" && i.kind !== "region" ? [i] : []));
        const right = items.length ? Math.max(...items.map((i) => i.x + i.w)) + 200 : 0;
        const top = items.length ? Math.min(...items.map((i) => i.y)) : 0;
        const id = newId();
        const card: CardItem = {
          kind: "card",
          id,
          parentId: "",
          origin: { kind: "page", url: `saseo:ai/${id}`, title, site: `Written by ${who}` },
          x: Math.round(right),
          y: Math.round(top),
          w: SOURCE_WIDTH,
          stage: "done",
          subject: title,
          topic: title,
          pageText: md,
        };
        await store.add(card);
        void shapePage(store, id).catch(() => {});
        void shapeSections(store, id).catch(() => {});
        return { result: text(`Added "${title}" to the canvas (id: ${id}). Saseo is drawing its shape now.`) };
      });
    }
    default:
      if (rpc.method.startsWith("notifications/")) return null;
      return { error: { code: -32601, message: `Not something this does: ${rpc.method}` } };
  }
}

/** The canvas a share link is to, and what it lets you do; null when the link doesn't work. */
async function linkTo(token: string): Promise<{ info: CanvasInfo; role: "editor" | "viewer" } | null> {
  const info = (await listCanvases()).find((x) => !x.trashedAt && x.links?.some((l) => l.token === token));
  const link = info?.links?.find((l) => l.token === token);
  return info && link ? { info, role: link.role } : null;
}

/** One POST to /mcp/<token>: a request, a notification, or a batch of them. */
export async function mcpPost(token: string, body: unknown, headers: { session: string | null; ua: string }): Promise<{ status: number; json?: unknown; session?: string }> {
  const to = await linkTo(token);
  if (!to) return { status: 404, json: { jsonrpc: "2.0", id: null, error: { code: -32001, message: "That link doesn't work any more." } } };
  const batch = Array.isArray(body) ? body : [body];
  let session = headers.session;
  const out: unknown[] = [];
  for (const raw of batch) {
    const rpc = raw as Rpc;
    if (!rpc || rpc.jsonrpc !== "2.0" || typeof rpc.method !== "string") {
      out.push({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Not a JSON-RPC request." } });
      continue;
    }
    if (rpc.method === "initialize") {
      session = randomBytes(12).toString("base64url");
      const client = (rpc.params?.clientInfo ?? {}) as { name?: string; title?: string };
      sessions.set(session, { name: nameFromClient(client.title ?? client.name ?? "") || nameFromAgent(headers.ua), at: Date.now() });
      // Old sessions go after a day.
      for (const [k, v] of sessions) if (Date.now() - v.at > 86_400_000) sessions.delete(k);
    }
    const r = await handle(rpc, to.info, to.role, session, headers.ua).catch((err) => ({ error: { code: -32603, message: (err as Error).message } }));
    if (r && rpc.id !== undefined) out.push({ jsonrpc: "2.0", id: rpc.id, ...r });
  }
  if (!out.length) return { status: 202, ...(session ? { session } : {}) };
  return { status: 200, json: Array.isArray(body) ? out : out[0], ...(session ? { session } : {}) };
}
