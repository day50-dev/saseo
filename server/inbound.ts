// Email the librarian: a message to Saseo's address, with a PDF or a picture attached or a link in it, from
// someone's account address, lands on one of their canvases, with a reply when it's received and another
// when it's there. For the moments a file can be shared but not saved and uploaded (a phone, a school
// portal). The mail server hands each message over whole (MIME); this reads it and decides where it goes.
import { readFile } from "node:fs/promises";
import path from "node:path";
import PostalMime from "postal-mime";
import type { Endpoint } from "./config.ts";
import { chatJson } from "./llm.ts";

export interface InboundFile {
  name: string;
  type: string;
  bytes: Uint8Array;
}

export interface InboundMail {
  /** The sender's address, lowercased, and name. */
  from: string;
  fromName: string;
  subject: string;
  /** What they wrote, as text (the plain part, or the HTML part's words). */
  text: string;
  messageId: string;
  files: InboundFile[];
  /** Links in what they wrote, in order, at most five. */
  links: string[];
}

const MAX_LINKS = 5;

/** Reads one message as the mail server delivered it. */
export async function parseInbound(raw: Uint8Array | string): Promise<InboundMail> {
  const m = await PostalMime.parse(raw);
  const text = (m.text ?? (m.html ?? "").replace(/<[^>]+>/g, " ")).replace(/\r/g, "");
  // The words they wrote, not the earlier messages quoted under a reply.
  const own = text.split(/\n(?:On .{0,200} wrote:|-{2,} ?Original Message ?-{2,}|>)/)[0];
  const links = [...new Set([...own.matchAll(/https?:\/\/[^\s<>"')\]]+/g)].map((x) => x[0].replace(/[.,;:!?]+$/, "")))].slice(0, MAX_LINKS);
  return {
    from: (m.from?.address ?? "").trim().toLowerCase(),
    fromName: m.from?.name ?? "",
    subject: (m.subject ?? "").trim(),
    text: own.trim().slice(0, 4000),
    messageId: m.messageId ?? "",
    files: (m.attachments ?? [])
      .filter((a) => a.disposition !== "inline" || /^application\/pdf$/i.test(a.mimeType))
      .map((a) => ({ name: a.filename || "attachment", type: (a.mimeType || "").toLowerCase(), bytes: typeof a.content === "string" ? new TextEncoder().encode(a.content) : new Uint8Array(a.content) })),
    links,
  };
}

/** What a file is to the canvas: a PDF to read, a picture to put down, or something it can't use. */
export function fileKind(f: InboundFile): "pdf" | "image" | "other" {
  if (f.type === "application/pdf" || /\.pdf$/i.test(f.name)) return "pdf";
  if (/^image\/(png|jpe?g|gif|webp)$/.test(f.type)) return "image";
  return "other";
}

/** The shared secret the mail server's pipe sends, so nothing else can post mail in. Unset: closed. */
export async function inboundToken(dataDir: string): Promise<string | null> {
  if (process.env.INBOUND_TOKEN) return process.env.INBOUND_TOKEN;
  const t = await readFile(path.join(dataDir, "inbound-token"), "utf8").catch(() => "");
  return t.trim() || null;
}

export interface CanvasChoice {
  id: string;
  name: string;
}

/**
 * Which of their canvases they mean: the one they name, else the one they worked on last. Asked of the
 * model only when they wrote something that could name one; "new" when they ask for a new one, or have none.
 */
export async function chooseCanvas(llm: Endpoint | null, mail: Pick<InboundMail, "subject" | "text">, canvases: (CanvasChoice & { updatedAt: string })[]): Promise<CanvasChoice | "new"> {
  if (!canvases.length) return "new";
  const recent = canvases[0];
  const note = `${mail.subject}\n${mail.text}`.trim();
  if (!llm || note.replace(/https?:\/\/\S+/g, "").trim().length < 3) return recent;
  try {
    const r = await chatJson<{ canvas?: string }>(llm, [
      {
        role: "system",
        content: `Someone emailed a document to their study app. Which of their canvases do they want it on? They usually mean the one they worked on last (c1), unless they name another or ask for a new one.
Return JSON only: {"canvas": "c1"} (a canvas id below) or {"canvas": "new"}.`,
      },
      { role: "user", content: `Their canvases, most recent first:\n${canvases.slice(0, 30).map((c, i) => `c${i + 1}: ${c.name || "Untitled"}`).join("\n")}\n\nTheir email:\n${note.slice(0, 1500)}` },
    ]);
    if (r.canvas === "new") return "new";
    const n = Number(/^c(\d+)$/.exec(String(r.canvas ?? ""))?.[1]);
    return canvases[n - 1] ?? recent;
  } catch {
    return recent;
  }
}

/** The two replies: received, then done (or what went wrong). Plain text, signed by Saseo. */
export const replies = {
  received: (what: string[], canvas: string) =>
    `Got it: ${list(what)}. I'm putting ${what.length > 1 ? "them" : "it"} on ${canvas} now, and I'll write again when ${what.length > 1 ? "they're" : "it's"} there.\n\nSaseo`,
  nothing: () => "I got your email, but there was nothing in it I could put on a canvas. Attach a PDF or a picture, or include a link, and I'll add it.\n\nSaseo",
  done: (placed: string[], failed: string[], canvas: string, url: string) =>
    [
      placed.length ? `${capital(list(placed))} ${placed.length > 1 ? "are" : "is"} on ${canvas}:` : `I couldn't add anything to ${canvas}.`,
      placed.length ? url : "",
      failed.length ? `\nI couldn't add ${list(failed)}.` : "",
      "\nSaseo",
    ]
      .filter((l) => l !== "")
      .join("\n"),
};

const list = (xs: string[]) => (xs.length <= 1 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
