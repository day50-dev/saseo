// Emphasis (spec OPEN-27): in the background, the few words on each card that matter most for this reader, judged
// from the goals they've set and what's known of them, each with why. Often nothing: a card that has nothing to do
// with what they're after gets no marks, and saying so is a full answer. Judged again for every card when their goals
// change, and for each new card as it's finished. The card's words are never changed; the marks lie over them.
import type { CardItem, Emphasis, Goal } from "../shared/canvas.ts";
import { actor, type CanvasStore, getCanvasInfo, onCardDone } from "./canvas.ts";
import { loadConfig } from "./config.ts";
import { growHost } from "./explain.ts";
import { chatJson } from "./llm.ts";
import { profileNotes } from "./profile.ts";

/** The most marks a card carries: emphasis that's everywhere is nowhere. */
const MOST = 4;

export const EMPHASIZE = `You mark what matters most for one reader on a card they're studying, the way they'd underline it themselves.
You're given what they're after (their goals, in their own words), anything known about them, and the card's pieces,
each with its key.
Mark only words that bear directly on their goals: what they'll need, what would surprise them given where they're
coming from, or what's easy to get wrong for their purpose. Each mark is the exact words, copied from one piece, a
phrase rather than a whole piece, with why it matters for THEM in one plain sentence that names the goal it serves.
Most pieces get no mark. If nothing on the card bears on their goals, mark nothing: {"marks": []} is a complete and
often correct answer. Never mark something only because it's important in general.
Return JSON only: {"marks": [{"at": "the piece's key", "words": "exact words from that piece", "why": "one sentence"}]}`;

const SCHEMA = {
  type: "object",
  properties: {
    marks: {
      type: "array",
      maxItems: MOST,
      items: { type: "object", properties: { at: { type: "string" }, words: { type: "string" }, why: { type: "string" } }, required: ["at", "words", "why"] },
    },
  },
  required: ["marks"],
};

/** The reader's own open goals, outermost first: guesses of the librarian's don't decide emphasis. */
const theirGoals = (goals: Goal[] = []) => goals.filter((g) => g.by === "you" && g.status === "open");

/** What emphasis is judged from: their goals and what's known of them. "" when they've set no goal. */
async function basis(store: CanvasStore): Promise<{ key: string; text: string }> {
  const goals = theirGoals((await store.getState()).goals);
  if (!goals.length) return { key: "", text: "" };
  // Whose canvas it is: the pass runs in the background, as the librarian, so not whoever is acting now.
  const notes = await profileNotes((await getCanvasInfo(store.id))?.owner ?? "local");
  const text = [`What the reader is after, in their own words:\n${goals.map((g) => `- ${g.text}`).join("\n")}`, notes].filter(Boolean).join("\n\n");
  return { key: text, text };
}

/** Marks one card for the reader as they are now (or takes its marks away when they've set no goal). */
export async function emphasize(store: CanvasStore, cardId: string) {
  const item = await store.findItem(cardId);
  if (item?.kind !== "card" || item.hidden || item.stage !== "done" || !item.sem) return;
  const { key, text } = await basis(store);
  if (!key) {
    if (item.emphasis) await store.edit(cardId, (now) => (now?.kind === "card" ? { emphasis: undefined } : null));
    return;
  }
  if (item.emphasis?.for === key) return;
  const host = await growHost(store, cardId);
  if (!host) return;
  const pieces = new Map(host.pieces);
  const raw = await chatJson<{ marks?: unknown }>(
    (await loadConfig()).llm,
    [
      { role: "system", content: EMPHASIZE },
      { role: "user", content: `${text}\n\nThe card: ${host.subject}\nIts pieces:\n${host.pieces.map(([k, t]) => `- ${k}: ${t}`).join("\n")}` },
    ],
    undefined,
    SCHEMA,
  );
  const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  // Kept only where the words really are in the piece named, and there's a reason.
  const marks = (Array.isArray(raw.marks) ? raw.marks : [])
    .map((m) => m as Record<string, unknown>)
    .map((m) => ({ at: str(m.at), words: str(m.words).slice(0, 200), why: str(m.why).slice(0, 300) }))
    .filter((m) => m.words && m.why && pieces.get(m.at)?.includes(m.words))
    .slice(0, MOST);
  const emphasis: Emphasis = { for: key, marks, when: new Date().toISOString() };
  // Judged for the goals as they were when it started: if they've changed since, it waits for the next pass.
  if ((await basis(store)).key !== key) return;
  await store.edit(cardId, (now) => (now?.kind === "card" ? { emphasis } : null));
}

const queues = new Map<string, Promise<unknown>>();

/** Queues work on a canvas one piece at a time, in the background, as the librarian. */
function later(store: CanvasStore, job: () => Promise<void>) {
  const prev = queues.get(store.id) ?? Promise.resolve();
  const next = prev.then(() => actor.run({ id: "librarian", name: "Saseo" }, job)).catch((e) => console.warn("emphasis failed:", (e as Error).message));
  queues.set(store.id, next);
  return next;
}

/** Every card on the canvas judged again for the reader's goals as they are now: after they set or change one. */
export function emphasizeCanvas(store: CanvasStore) {
  return later(store, async () => {
    const { items } = await store.getState();
    for (const c of items.filter((i): i is CardItem => i.kind === "card" && !i.hidden && i.stage === "done")) {
      try {
        await emphasize(store, c.id);
      } catch (e) {
        console.warn("emphasis:", c.id, (e as Error).message);
      }
    }
  });
}

onCardDone((store, id) => void later(store, () => emphasize(store, id)));
