// Calls kept beside a canvas: each call's turns, so a call hung up by accident (or one from last week) can be
// referred to. A new call starts fresh; the librarian reads earlier ones when they're wanted ({"tool": "calls"}).
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { dataDir } from "./datadir.ts";

export type KeptCall = { id: string; started: number; turns: { role: "you" | "librarian"; text: string; at: number }[] };
const DIR = () => path.join(dataDir(), "calls");
const file = (cid: string) => path.join(DIR(), `${cid.replace(/[^\w-]/g, "")}.json`);
const KEEP = 30;

export async function keptCalls(cid: string): Promise<KeptCall[]> {
  try {
    return JSON.parse(await readFile(file(cid), "utf8")) as KeptCall[];
  } catch {
    return [];
  }
}

// One write at a time per canvas: two turns landing together don't lose one.
const writing = new Map<string, Promise<unknown>>();
/** Adds a turn (what they said, what it said back) to the call `callId`, started now if it's new. */
export function keepTurn(cid: string, callId: string, you: string, said: string) {
  const at = Date.now();
  const next = (writing.get(cid) ?? Promise.resolve()).then(async () => {
    const calls = await keptCalls(cid);
    let call = calls.find((c) => c.id === callId);
    if (!call) {
      call = { id: callId, started: at, turns: [] };
      calls.push(call);
    }
    call.turns.push({ role: "you", text: you, at });
    if (said) call.turns.push({ role: "librarian", text: said, at: Date.now() });
    await mkdir(DIR(), { recursive: true });
    await writeFile(file(cid), JSON.stringify(calls.slice(-KEEP)));
  });
  writing.set(cid, next.catch(() => {}));
  return next;
}

const ago = (ms: number) => {
  const m = Math.round(ms / 60000);
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 48 * 60 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`;
};

/** The calls before this one, for the glance: how many, and when the last one ended; "" when there are none. */
export function earlierBrief(calls: KeptCall[], callId: string, now = Date.now()): string {
  const before = calls.filter((c) => c.id !== callId && c.turns.length);
  if (!before.length) return "";
  const last = before.at(-1)!;
  return `Earlier calls on this canvas: ${before.length}, the last one ended ${ago(now - last.turns.at(-1)!.at)}. This call starts fresh; read them with {"tool": "calls"}.`;
}

/** The calls before this one, newest last, each with when it was and what was said. */
export function earlierCalls(calls: KeptCall[], callId: string, now = Date.now()): string {
  const before = calls.filter((c) => c.id !== callId && c.turns.length).slice(-5);
  if (!before.length) return "No earlier calls on this canvas.";
  return before
    .map((c) => `A call ${ago(now - c.started)} (${new Date(c.started).toISOString().slice(0, 16).replace("T", " ")} UTC):\n${c.turns.slice(-30).map((t) => `${t.role === "you" ? "Reader" : "You"}: ${t.text.slice(0, 600)}`).join("\n")}`)
    .join("\n\n");
}
