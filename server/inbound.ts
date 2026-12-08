// Email the librarian: a message to Saseo's address, with a PDF or a picture attached or a link in it, from
// someone's account address, lands on one of their canvases, with a reply when it's received and another
// when it's there. For the moments a file can be shared but not saved and uploaded (a phone, a school
// portal). The mail server hands each message over whole (MIME); this reads it and decides where it goes.
import { readFile } from "node:fs/promises";
import path from "node:path";
import PostalMime from "postal-mime";
import { imageSize } from "./gallery.ts";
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
  /** The emails this one answers (In-Reply-To, then References), for finding the job it's about. */
  thread: string[];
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
    thread: [m.inReplyTo ?? "", ...(m.references ?? "").split(/\s+/)].map((x) => x.trim()).filter(Boolean),
    // Attached, or in the body: a phone's mail app puts a picture inline. Only the little inline ones
    // (a signature's logo, an icon, a tracking pixel) are left out.
    files: (m.attachments ?? [])
      .map((a) => ({ name: a.filename || "attachment", type: (a.mimeType || "").toLowerCase(), bytes: typeof a.content === "string" ? new TextEncoder().encode(a.content) : new Uint8Array(a.content), inline: a.disposition === "inline" }))
      .filter((f) => !f.inline || !tiny(f))
      .map(({ inline: _, ...f }) => f),
    links,
  };
}

/** An inline picture too small to be what they meant to send: under 120 pixels both ways. */
function tiny(f: InboundFile): boolean {
  if (!/^image\//.test(f.type)) return false;
  const size = imageSize(Buffer.from(f.bytes));
  return Boolean(size && size.w < 120 && size.h < 120);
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

/** What an email asks for, as the model read it. */
export interface MailAsk {
  /** A canvas's id as they wrote it (any canvas, theirs or not), else one of theirs ("c2"), else "new". */
  canvas: string;
}

/**
 * Which canvas they mean, read by the model from what they wrote: a canvas they name by its id (the
 * + Add menu tells them to put "Add to canvas <id>" in the subject, but they may say it any way), else
 * one of theirs by name, else the one they worked on last; "new" when they ask for one. Without the
 * model, their most recent canvas.
 */
export async function readAsk(llm: Endpoint | null, mail: Pick<InboundMail, "subject" | "text">, canvases: CanvasChoice[]): Promise<MailAsk> {
  const fallback = { canvas: canvases.length ? "c1" : "new" };
  if (!llm) return fallback;
  try {
    const r = await chatJson<{ canvas?: unknown }>(llm, [
      {
        role: "system",
        content: `Someone emailed a document, a picture or a link to their study app, Saseo, to put on one of their canvases. Read what they wrote and say which canvas they mean.
A canvas id is 8 letters and digits, like 3fa2b91c. If they name one ("add to canvas 3fa2b91c", "for 3fa2b91c", a saseo.app/c/3fa2b91c link), answer with that id exactly as written, whether or not it's in their list.
Otherwise pick from their canvases below by what they say (c1 is the one they worked on last, and what they usually mean), or "new" if they ask for a new canvas${canvases.length ? "" : " (they have none, so without an id it's \"new\")"}.
Return JSON only: {"canvas": "3fa2b91c"} or {"canvas": "c1"} or {"canvas": "new"}.`,
      },
      {
        role: "user",
        content: `${canvases.length ? `Their canvases, most recent first:\n${canvases.slice(0, 30).map((c, i) => `c${i + 1}: ${c.name || "Untitled"}`).join("\n")}` : "They have no canvases of their own."}\n\nSubject: ${mail.subject.slice(0, 300)}\n\n${mail.text.slice(0, 1500)}`,
      },
    ]);
    const canvas = String(r.canvas ?? "").trim();
    return canvas ? { canvas } : fallback;
  } catch {
    return fallback;
  }
}

/** Something already on the canvas, as the model is shown it. */
export interface Landmark {
  ref: string;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export type Side = "right" | "left" | "below" | "above";

/** Where it goes, and anything they said that belongs beside it. */
export interface Placement {
  near?: Landmark;
  side: Side;
  /** Their own words about what they sent, worth keeping on the canvas as a note; empty when there are none. */
  note: string;
}

/**
 * Where on the canvas they want it ("put it to the right", "next to the lecture", "under my notes on
 * pass@k"), and any words of theirs that belong beside it, read by the model. Without instructions, to
 * the right of everything.
 */
export async function readPlacement(llm: Endpoint | null, mail: Pick<InboundMail, "subject" | "text">, sent: string[], landmarks: Landmark[]): Promise<Placement> {
  const plain: Placement = { side: "right", note: "" };
  if (!llm || !`${mail.subject}\n${mail.text}`.replace(/https?:\/\/\S+/g, "").trim()) return plain;
  try {
    const r = await chatJson<{ near?: unknown; side?: unknown; note?: unknown }>(llm, [
      {
        role: "system",
        content: `Someone emailed things to put on their study canvas. Read what they wrote and say where they want them, and whether they wrote anything that belongs on the canvas beside them.
"near": the ref of the thing on the canvas they want it next to (from the list), or "" for the canvas as a whole.
"side": "right", "left", "below" or "above" that thing (or the whole canvas). Without instructions: "right" of the whole canvas.
"note": their own words about what they sent that are worth keeping beside it (why they sent it, what to look at, a question they have), kept as they wrote them. Not instructions to the app (where to put it, which canvas), not greetings or signatures. "" when there are none.
Return JSON only: {"near": "", "side": "right", "note": ""}.`,
      },
      {
        role: "user",
        content: `On the canvas:\n${landmarks.length ? landmarks.slice(0, 60).map((l) => `${l.ref}: ${l.label}`).join("\n") : "(nothing yet)"}\n\nWhat they sent: ${sent.join(", ")}\n\nSubject: ${mail.subject.slice(0, 300)}\n\n${mail.text.slice(0, 1500)}`,
      },
    ]);
    const side = (["right", "left", "below", "above"] as const).find((x) => x === r.side) ?? "right";
    const near = landmarks.find((l) => l.ref === String(r.near ?? ""));
    const note = typeof r.note === "string" ? r.note.trim().slice(0, 1000) : "";
    return { near, side, note };
  } catch {
    return plain;
  }
}

/** The top-left corner for what's being added, given where it should go and what's there. */
export function placeAt(p: Placement, landmarks: Landmark[], gap = 200, width = 900, height = 900): { x: number; y: number } {
  const box = p.near ?? bounds(landmarks);
  if (!box) return { x: 0, y: 0 };
  if (p.side === "left") return { x: box.x - gap - width, y: box.y };
  if (p.side === "below") return { x: box.x, y: box.y + box.h + gap };
  if (p.side === "above") return { x: box.x, y: box.y - gap - height };
  return { x: box.x + box.w + gap, y: box.y };
}

function bounds(ls: Landmark[]) {
  if (!ls.length) return null;
  const x = Math.min(...ls.map((l) => l.x));
  const y = Math.min(...ls.map((l) => l.y));
  return { x, y, w: Math.max(...ls.map((l) => l.x + l.w)) - x, h: Math.max(...ls.map((l) => l.y + l.h)) - y };
}

/**
 * The replies, so a sender is never left wondering: received, at once; then one of done, why not, or that
 * something went wrong. Plain text, signed by Saseo.
 */
export const replies = {
  received: (what: string[]) =>
    `Got it: ${list(what)}. I'm reading your email to see where ${what.length > 1 ? "they go" : "it goes"}, and I'll write again in a few minutes when ${what.length > 1 ? "they're" : "it's"} on your canvas, or if I can't add ${what.length > 1 ? "them" : "it"}.\n\nSaseo`,
  failed: (what: string[]) => `Something went wrong on my end, and ${list(what)} didn't make it onto a canvas. Sending it again may work.\n\nSaseo`,
  notYours: (from: string) =>
    `I didn't add anything: that canvas belongs to another account, and it isn't shared with ${from} to change. Send it from the address of the account that owns it, or have its owner share it with ${from} (Share, on the canvas).\n\nSaseo`,
  noCanvas: (from: string) =>
    `I didn't add anything: there's no Saseo account for ${from}, and I couldn't tell which canvas this is for. On the canvas you want it on, open + Add, then By email: it shows the canvas's id. Put that in the subject.\n\nSaseo`,
  nothing: (unusable: string[]) =>
    `I got your email, but there was nothing in it I could put on a canvas${unusable.length ? `: I can't use ${list(unusable)}` : ""}. I take PDFs, pictures (PNG, JPEG, GIF or WebP) and links. Send one of those and I'll add it.\n\nSaseo`,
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
