// Background confirmation passes (AXIOMS 27). Once a canvas is quiet (nothing asked of it for a while, nothing
// being worked on), its cards and maps are cross-checked a few pieces at a time: the model, with the same look-ups as
// a grow, asked whether what each piece says, and how it's connected, is true. A finding is kept only if it comes
// with a suggested improvement; the piece is never rewritten (AXIOMS 3), the fix is offered beside it.
import type { CardItem, CrossCheck, Item } from "../shared/canvas.ts";
import { actor, type CanvasStore, canvasStore, newId } from "./canvas.ts";
import { loadConfig } from "./config.ts";
import { cardLine, GROW_CHARS, GROW_ROUNDS, growHost, growTools, LOOKS, lookups } from "./explain.ts";
import { chatJson, type Message } from "./llm.ts";

/** How long a canvas goes without a request before it's checked. */
const QUIET_MS = Number(process.env.LIBRARIAN_QUIET_MS) || 3 * 60_000;
/** How often quiet canvases are looked for. */
const TICK_MS = Number(process.env.LIBRARIAN_QUIET_TICK_MS) || 30_000;
/** Pieces checked together: one card's or map's worth at a time, so each is seen in its whole. */
const PER_PASS = 8;

/** When each canvas last had a request: only canvases worked on since the server started get checked. */
const lastAsked = new Map<string, number>();
export const asked = (cid: string) => lastAsked.set(cid, Date.now());

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** Something on the canvas still being made: checking waits until it's all done. */
const busy = (items: Item[]) =>
  items.some(
    (i) =>
      (i.kind === "card" && !i.hidden && i.stage !== "done" && i.stage !== "failed") ||
      ((i.kind === "card" || i.kind === "outline") && (i.ext ?? []).some((e) => e.status === "working")) ||
      (i.kind === "outline" && i.outlineState === "mapping"),
  );

/** The next card or map with pieces not yet checked, oldest first. */
async function nextHost(store: CanvasStore) {
  const { items } = await store.getState();
  if (busy(items)) return null;
  for (const i of items) {
    if ((i.kind !== "card" && i.kind !== "outline") || i.hidden) continue;
    if (i.kind === "card" && i.stage !== "done") continue;
    const host = await growHost(store, i.id);
    if (!host) continue;
    const done = new Set(i.checked ?? []);
    const left = host.pieces.filter(([k]) => !done.has(k));
    if (left.length) return { host, left: left.slice(0, PER_PASS) };
  }
  return null;
}

const CHECK = `You are a careful peer reviewer for a research canvas, checking work already on it for a curious reader who is not
a specialist. Below is a card or a map of a paper, and some of its pieces, each with its key. For each piece, find out
whether what it says, and how it's connected to what's around it, is true: look it up, in the paper, the canvas's
sources, or the web, rather than going on memory.
Return JSON only: {"findings": [{"at": "the piece's key", "problem": "what's wrong, in a sentence", "evidence": "what
shows it: the passage or page found, citing sources as [n] or pages as (p. n)", "fix": ["a line to add beside the
piece that sets it right", "..."]}]}.
The fix is the point: one to three short lines, each a sentence, that correct or complete the piece, resting on the
evidence. A doubt without a fix is not a finding. Where a piece holds, leave it out; {"findings": []} when all do.`;

/** Checks one pass of a card's or map's pieces, and keeps what was found, with its fixes. */
export async function crossCheck(store: CanvasStore, hostId: string, keys?: string[]) {
  const found = await nextHostFor(store, hostId, keys);
  if (!found) return;
  const { host, left } = found;
  const { items } = await store.getState();
  const look = lookups(store, host.id, host.card, items, host.sources, left.map(([, t]) => t).join(" "));
  const pdfs = items.filter((i) => i.kind === "image" && i.doc && !i.hidden);
  const lines = [
    `Subject: ${host.subject}`,
    `The whole of it:\n${host.whole}`,
    `The pieces to check:\n${left
      .map(([k, t]) => {
        const drawn = host.drawnFrom?.(k);
        return `- ${k}: ${t}${drawn ? `\n  Where in the paper it was drawn from:\n  ${drawn.replace(/\n/g, "\n  ")}` : ""}`;
      })
      .join("\n")}`,
    host.sources.length ? `Its sources:\n${host.sources.map((s) => `[${s.n}] ${s.title}: ${s.snippet}`).join("\n")}` : "",
    pdfs.length ? `PDFs on the canvas:\n${pdfs.map((d) => (d.kind === "image" && d.doc ? `${d.id}: "${d.doc.title}", ${d.doc.pages} pages` : "")).join("\n")}` : "",
  ].filter(Boolean);
  const talk: Message[] = [
    { role: "system", content: CHECK },
    { role: "user", content: `${lines.join("\n\n")}\n\n${growTools(false, false)}\nWhen you have what you need, return the findings.` },
  ];
  // Checking is judging: it thinks at medium at least, higher when the reader set it higher.
  const base = (await loadConfig()).llm;
  const llm = { ...base, effort: base.effort === "high" ? ("high" as const) : ("medium" as const) };
  const open = new Set(left.map(([k]) => k));
  let findings: CrossCheck[] | null = null;
  for (let round = 0; round <= GROW_ROUNDS; round++) {
    const raw = await chatJson<Record<string, unknown>>(llm, talk);
    if (Array.isArray(raw.findings)) {
      findings = raw.findings
        .map((f) => f as Record<string, unknown>)
        .map((f) => ({
          id: newId(),
          at: str(f.at),
          problem: str(f.problem).slice(0, 400),
          evidence: str(f.evidence).slice(0, 1200),
          fix: (Array.isArray(f.fix) ? f.fix : [f.fix]).map(str).filter(Boolean).slice(0, 3).map((t) => t.slice(0, 400)),
          status: "open" as const,
          when: new Date().toISOString(),
        }))
        // Kept only with a fix, for a piece that was checked: a doubt alone isn't worth showing.
        .filter((f) => open.has(f.at) && f.problem && f.fix.length);
      break;
    }
    const want = LOOKS.filter((k) => raw[k] !== undefined && raw[k] !== false && raw[k] !== "");
    const read = talk.reduce((n, m) => n + String(m.content).length, 0);
    const last = round + 1 >= GROW_ROUNDS || read >= GROW_CHARS;
    const then = last ? "Now return the findings. No more looking things up." : "Look up more if you need to, or return the findings.";
    const got = want.length ? (await Promise.all(want.map((k) => look(k, raw[k])))).filter(Boolean).join("\n\n") : `That was neither findings nor a look-up.`;
    talk.push({ role: "assistant", content: JSON.stringify(raw) }, { role: "user", content: `${got}\n\n${then}` });
  }
  // Checked, whatever was found. A pass that never came back with findings is tried again later, up to three times.
  const tryKey = `${host.id} ${[...open].join(" ")}`;
  if (!findings) {
    const n = (tries.get(tryKey) ?? 0) + 1;
    tries.set(tryKey, n);
    if (n < 3) return;
    console.warn("cross-check: no findings came back after three passes", host.id, [...open]);
  }
  tries.delete(tryKey);
  const kept = findings ?? [];
  await store.edit(host.id, (now) =>
    now?.kind === "card" || now?.kind === "outline" ? { checks: [...(now.checks ?? []), ...kept], checked: [...new Set([...(now.checked ?? []), ...open])] } : null,
  );
}

/** The pieces a pass checks: those named, or the next not yet checked. */
async function nextHostFor(store: CanvasStore, hostId: string, keys?: string[]) {
  const host = await growHost(store, hostId);
  if (!host) return null;
  const item = await store.findItem(hostId);
  const done = new Set(item && (item.kind === "card" || item.kind === "outline") ? (item.checked ?? []) : []);
  const left = host.pieces.filter(([k]) => (keys ? keys.includes(k) : !done.has(k))).slice(0, PER_PASS);
  return left.length ? { host, left } : null;
}

/** Cards looked at together for cards to join them to. */
const JOIN_PER_PASS = 6;

const JOIN = `Below are the cards on a reader's canvas, and some of them marked NEW. For each new card, is there another card on
the canvas it is the same as, or that it bears on so directly that a reader would want to see the two joined (by the
way, and also)? Join only what's really worth a line; most cards join nothing.
Return JSON only: {"joins": [["a new card's id", "the other card's id"], ...]}, or {"joins": []}.`;

/**
 * Once the canvas is quiet, cards not yet looked at are joined to the cards they're the same as or bear on, by the
 * cross-link (the user, 2027-01-01: "a latent check to connect cards after they're generated"). Not a card to the one it
 * came from or ones that came from it: those are joined already. Returns whether it asked the model.
 */
export async function joinPass(store: CanvasStore): Promise<boolean> {
  const { items } = await store.getState();
  if (busy(items)) return false;
  const cards = items.filter((i): i is CardItem => i.kind === "card" && !i.hidden && !i.sameAs && i.stage === "done" && Boolean(i.subject ?? i.selection ?? i.origin?.title));
  const fresh = cards.filter((c) => !c.joinLooked).slice(0, JOIN_PER_PASS);
  if (!fresh.length) return false;
  const look = async () => {
    for (const c of fresh) await store.edit(c.id, (now) => (now?.kind === "card" ? { joinLooked: true } : null));
  };
  if (cards.length < 2) return void (await look()), false;
  const isNew = new Set(fresh.map((c) => c.id));
  const byId = new Map(cards.map((c) => [c.id, c]));
  const kin = (a: CardItem, b: CardItem) =>
    a.parentId === b.id || b.parentId === a.id || (a.alsoFrom ?? []).some((f) => f.parentId === b.id) || (b.alsoFrom ?? []).some((f) => f.parentId === a.id) || (a.joined ?? []).includes(b.id) || (b.joined ?? []).includes(a.id);
  let joins: [string, string][] = [];
  try {
    const r = await chatJson<{ joins?: unknown }>((await loadConfig()).llm, [
      { role: "system", content: JOIN },
      { role: "user", content: cards.slice(-150).map((c) => `[${c.id}]${isNew.has(c.id) ? " NEW" : ""} ${cardLine(c)}`).join("\n") },
    ]);
    joins = (Array.isArray(r.joins) ? r.joins : []).filter((j): j is [string, string] => Array.isArray(j) && j.length === 2 && j.every((x) => typeof x === "string"));
  } catch {
    return true;
  }
  for (const [x, y] of joins) {
    const a = byId.get(x);
    const b = byId.get(y);
    if (!a || !b || a.id === b.id || kin(a, b)) continue;
    const from = isNew.has(a.id) ? a : b;
    const to = from === a ? b : a;
    await store.edit(from.id, (now) => (now?.kind === "card" && !(now.joined ?? []).includes(to.id) ? { joined: [...(now.joined ?? []), to.id] } : null));
  }
  await look();
  return true;
}

let running = false;
/** Passes that came back with nothing, by host and pieces. */
const tries = new Map<string, number>();

/** One pass on the quietest canvas that has something left to check. */
async function tick() {
  if (running) return;
  const now = Date.now();
  for (const [cid, at] of [...lastAsked].sort((a, b) => a[1] - b[1])) {
    if (now - at < QUIET_MS) continue;
    const store = await canvasStore(cid);
    if (!store) {
      lastAsked.delete(cid);
      continue;
    }
    // Cards joined first: a pass of that is this tick's work.
    running = true;
    try {
      if (await actor.run({ id: "librarian", name: "Saseo" }, () => joinPass(store))) return;
    } catch (err) {
      console.warn("join", cid, err);
    } finally {
      running = false;
    }
    const next = await nextHost(store);
    if (!next) {
      // All checked (or something's being made): looked at again after its next request.
      const { items } = await store.getState();
      if (!busy(items)) lastAsked.delete(cid);
      continue;
    }
    running = true;
    try {
      await actor.run({ id: "librarian", name: "Saseo" }, () => crossCheck(store, next.host.id));
    } catch (err) {
      console.warn("cross-check", cid, next.host.id, err);
    } finally {
      running = false;
    }
    return;
  }
}

export function startCrossChecks() {
  setInterval(() => void tick(), TICK_MS).unref();
}
