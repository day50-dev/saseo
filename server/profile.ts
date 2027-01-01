// What a reader has told Saseo about themselves, kept across their canvases, to pitch what it writes to
// them (see "Knowing the reader" in docs/BRAINSTORM.md). Before explaining, Saseo sometimes asks (what
// kind of explanation, what they know); their answer guides that card. The profile keeps the answers
// that hold beyond it, in plain words, each with the question it answers, on their profile page where they
// can say it's right or not. A model words it from the answers alone; nothing is guessed from what they read.
// Never a grade: what they know and why they're reading, not how well they're doing.
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { ProfileAssumption } from "../shared/canvas.ts";
import { actor, type CanvasStore, DATA_DIR, getCanvasInfo, newId, onCardDone } from "./canvas.ts";
import { loadConfig } from "./config.ts";
import { chatJson } from "./llm.ts";

/** Something the reader did or said that tells something about them. */
export interface Evidence {
  at: string;
  /** asked: words they had explained; told: an answer about themselves; goal: a goal they wrote; started: what they began from. */
  kind: "asked" | "told" | "goal" | "started";
  text: string;
  canvas?: string;
}

export interface Profile {
  /** What they wrote about themselves, in a paragraph of their own ("a topologist at Berkeley"): read first, as said. */
  said?: string;
  /** What they're after in general, not on one canvas: in their own words (AXIOMS 41). */
  goals?: { id: string; text: string }[];
  assumptions: ProfileAssumption[];
  /** What they said isn't so: never said again, in those words or others. */
  rejected: string[];
  /** Those, as they were shown when they said so: on their profile still, to say right after all. */
  wrong?: ProfileAssumption[];
  evidence: Evidence[];
  /** Evidence not yet taken into account. */
  fresh: number;
  updated?: string;
}

const EVIDENCE_KEPT = 200;
const MAX_ASSUMPTIONS = 12;

const dir = () => path.join(DATA_DIR, "profiles");
const fileOf = (user: string) => path.join(dir(), `${user.replace(/[^A-Za-z0-9_-]/g, "_")}.json`);
const empty = (): Profile => ({ assumptions: [], rejected: [], evidence: [], fresh: 0 });

export async function getProfile(user: string): Promise<Profile> {
  try {
    return { ...empty(), ...(JSON.parse(await readFile(fileOf(user), "utf8")) as Profile) };
  } catch {
    return empty();
  }
}

async function save(user: string, p: Profile) {
  await mkdir(dir(), { recursive: true });
  const f = fileOf(user);
  await writeFile(`${f}.tmp`, `${JSON.stringify(p, null, 2)}\n`, { mode: 0o600 });
  await rename(`${f}.tmp`, f);
}

// One change at a time per reader.
const queues = new Map<string, Promise<unknown>>();
function change<T>(user: string, fn: (p: Profile) => T | Promise<T>): Promise<T> {
  const run = (queues.get(user) ?? Promise.resolve()).then(async () => {
    const p = await getProfile(user);
    const out = await fn(p);
    await save(user, p);
    return out;
  });
  queues.set(user, run.catch(() => {}));
  return run;
}

const timers = new Map<string, ReturnType<typeof setTimeout>>();

/** Notes something the reader did; the assumptions are looked at again once there's enough, or it's quiet. */
export async function noteEvidence(user: string | undefined, e: Omit<Evidence, "at">): Promise<void> {
  if (!user || !e.text.trim()) return;
  await change(user, (p) => {
    p.evidence = [...p.evidence, { ...e, text: e.text.trim().slice(0, 300), at: new Date().toISOString() }].slice(-EVIDENCE_KEPT);
    if (e.kind === "told") p.fresh++;
  });
  // The profile is their answers: an answer is taken in at once; anything else is only kept.
  if (e.kind === "told") void reconsider(user);
}

const RECONSIDER = `You keep a short profile of one reader of Saseo, a place where people who got lost in something
(a lecture, a paper, a field) explore it on a canvas of explanation cards. Before explaining, Saseo sometimes asks the reader
a question (what kind of explanation they want, what they already know, why they're reading), and their answer guides that
explanation. The profile keeps those answers, so later explanations, on any canvas, are pitched the same way without asking again.
You get the questions the reader was asked and what they answered. Make the profile from their answers alone:
- Keep what they said about themselves: the kind of explanation they want, why they're reading, and how familiar they are
  with a topic, named with that topic ("Beginner in category theory", "Very familiar with diffusion models"). Leave out an
  answer that only fits that one explanation ("just the equation this time").
- Familiarity is as narrow as the answer, and stays that narrow: everyone is a beginner at something, a specialist most of
  all outside their specialty. "Very familiar with diffusion models" never becomes "expert in machine learning", and says
  nothing about the topic next door. Name the topic as specifically as their answer allows.
- Word each close to the reader's own answer, as a plain statement ("Wants the intuition before the formulas",
  "Knows linear algebra well"). Don't infer anything they didn't say; nothing from what they happened to read.
- If later answers say otherwise, the later one stands.
- Entries marked confirmed are the reader's: keep them word for word. Never assert anything they said is wrong (listed).
- At most ${MAX_ASSUMPTIONS}. None at all if they've answered nothing about themselves in general.
"basis" is the question and their answer, briefly ("Asked what kind of explanation: 'intuition first'").
Return JSON only: {"assumptions": [{"id": "<existing id, or omit for a new one>", "text": "...", "basis": "..."}]}`;

/** Has the model look at the assumptions again in the light of what the reader has done. */
export async function reconsider(user: string): Promise<void> {
  clearTimeout(timers.get(user));
  timers.delete(user);
  const p = await getProfile(user);
  if (!p.fresh) return;
  const lines = [
    p.assumptions.length
      ? `Current assumptions:\n${p.assumptions.map((a) => `- [${a.id}]${a.status === "confirmed" ? " (confirmed)" : ""} ${a.text} (basis: ${a.basis})`).join("\n")}`
      : "No assumptions yet.",
    p.rejected.length ? `The reader said these are wrong:\n${p.rejected.map((r) => `- ${r}`).join("\n")}` : "",
    // Only their answers: what they did (words explained, papers opened) is no answer about them.
    `What the reader answered when asked, oldest first:\n${p.evidence
      .filter((e) => e.kind === "told")
      .map((e) => `- ${e.at.slice(0, 10)}: ${e.text}`)
      .join("\n") || "(nothing yet)"}`,
  ].filter(Boolean);
  let out: { assumptions?: { id?: string; text?: string; basis?: string }[] };
  try {
    out = await chatJson((await loadConfig()).llm, [
      { role: "system", content: RECONSIDER },
      { role: "user", content: lines.join("\n\n") },
    ]);
  } catch (e) {
    console.warn("profile update failed:", (e as Error).message);
    return;
  }
  // An answer in a shape that can't be read is said, not taken for "nothing to keep".
  if (!Array.isArray(out.assumptions)) {
    console.warn(`profile: the model's answer had no assumptions list: ${JSON.stringify(out).slice(0, 400)}`);
    return;
  }
  const seen = p.evidence.length;
  await change(user, (q) => {
    const byId = new Map(q.assumptions.map((a) => [a.id, a]));
    const now = new Date().toISOString();
    const next: ProfileAssumption[] = [];
    for (const a of out.assumptions ?? []) {
      const text = String(a.text ?? "").trim().slice(0, 200);
      if (!text || q.rejected.includes(text)) continue;
      const was = a.id ? byId.get(a.id) : undefined;
      if (was?.status === "confirmed") continue; // kept below, as they confirmed it
      next.push({ id: was?.id ?? newId(), text, basis: String(a.basis ?? "").trim().slice(0, 200), status: "guess", at: was && was.text === text ? was.at : now });
    }
    // What they confirmed stays, whatever the model said.
    const confirmed = q.assumptions.filter((a) => a.status === "confirmed");
    q.assumptions = [...confirmed, ...next].slice(0, MAX_ASSUMPTIONS + confirmed.length);
    // Evidence that arrived while the model was thinking is still fresh.
    q.fresh = Math.max(0, q.evidence.length - seen);
    q.updated = now;
  });
}

/** The reader says an assumption is right (it's theirs now) or not (it's gone, and stays gone). */
export function judge(user: string, id: string, right: boolean): Promise<Profile> {
  return change(user, (p) => {
    // Said not right before, and right after all: back, as theirs.
    const was = (p.wrong ?? []).find((x) => x.id === id);
    if (was) {
      if (!right) return p;
      p.wrong = (p.wrong ?? []).filter((x) => x.id !== id);
      p.rejected = p.rejected.filter((t) => t !== was.text);
      p.assumptions = [...p.assumptions, { ...was, status: "confirmed" }];
      return p;
    }
    const a = p.assumptions.find((x) => x.id === id);
    if (!a) return p;
    if (right) a.status = "confirmed";
    else {
      p.assumptions = p.assumptions.filter((x) => x.id !== id);
      p.rejected = [...p.rejected, a.text].slice(-50);
      p.wrong = [...(p.wrong ?? []).filter((x) => x.text !== a.text), a].slice(-50);
    }
    return p;
  });
}

/** How long their own paragraph about themselves may be. */
export const SAID_MAX = 800;

/** What they say about themselves, in their own words; empty to take it back. */
export function setSaid(user: string, text: string): Promise<Profile> {
  return change(user, (p) => {
    const t = text.trim().slice(0, SAID_MAX);
    if (t) p.said = t;
    else delete p.said;
    return p;
  });
}

/** How long one goal of theirs may be, and how many they may keep. */
export const GOAL_MAX = 300;
export const GOALS_KEPT = 20;

/** A goal of theirs beyond any one canvas, in their own words. */
export function addGoal(user: string, text: string): Promise<Profile> {
  return change(user, (p) => {
    const t = text.trim().slice(0, GOAL_MAX);
    if (t) p.goals = [...(p.goals ?? []), { id: newId(), text: t }].slice(-GOALS_KEPT);
    return p;
  });
}

export function dropGoal(user: string, id: string): Promise<Profile> {
  return change(user, (p) => {
    p.goals = (p.goals ?? []).filter((g) => g.id !== id);
    if (!p.goals.length) delete p.goals;
    return p;
  });
}

/** Everything gathered about them, gone. */
export async function forgetProfile(user: string): Promise<void> {
  clearTimeout(timers.get(user));
  await (queues.get(user) ?? Promise.resolve());
  await rm(fileOf(user), { force: true });
}

/** An anonymous visitor signing up: what was gathered comes with them. */
export async function moveProfile(from: string, to: string): Promise<void> {
  const a = await getProfile(from);
  if (!a.evidence.length && !a.assumptions.length && !a.said && !a.goals?.length) return;
  await change(to, (b) => {
    b.said ??= a.said;
    if (a.goals?.length) b.goals = [...(b.goals ?? []), ...a.goals.filter((x) => !b.goals?.some((y) => y.text === x.text))].slice(-GOALS_KEPT);
    b.assumptions = [...b.assumptions, ...a.assumptions.filter((x) => !b.assumptions.some((y) => y.text === x.text))];
    b.rejected = [...new Set([...b.rejected, ...a.rejected])];
    b.evidence = [...a.evidence, ...b.evidence].sort((x, y) => x.at.localeCompare(y.at)).slice(-EVIDENCE_KEPT);
    b.fresh += a.fresh;
  });
  await forgetProfile(from);
}

/** What's assumed of the reader, for a prompt that writes for them: "" if nothing yet. */
export async function profileNotes(user: string | undefined): Promise<string> {
  if (!user) return "";
  const p = await getProfile(user);
  if (!p.assumptions.length && !p.said && !p.goals?.length) return "";
  const told = p.assumptions.filter((a) => a.status === "confirmed");
  const guessed = p.assumptions.filter((a) => a.status !== "confirmed");
  return [
    p.said ? `About the reader, in their own words:\n"""\n${p.said}\n"""` : "",
    p.goals?.length ? `What the reader is after in general, beyond this canvas, in their own words:\n${p.goals.map((g) => `- ${g.text}`).join("\n")}` : "",
    told.length ? `About the reader, which they've confirmed:\n${told.map((a) => `- ${a.text}`).join("\n")}` : "",
    guessed.length
      ? `About the reader, gathered from what they've explored before (likely, not certain; lean on it lightly):\n${guessed.map((a) => `- ${a.text}`).join("\n")}`
      : "",
    "Let this decide where you start and what you can take as known. Familiarity counts only for the topic it names: someone at home in one field is a beginner in the one next to it. Don't say it back to them. The goal, where there is one, comes first.",
  ]
    .filter(Boolean)
    .join("\n");
}

/** Whose profile work on a canvas is for: whoever asked for it, else the canvas's owner. */
export async function readerOf(store: CanvasStore): Promise<string | undefined> {
  return actor.getStore()?.id ?? (await getCanvasInfo(store.id))?.owner ?? "local";
}

// A card started from something the reader brought (a page, a paper, a question), not explained out of
// another card: what they began from. Words explained out of a card are noted when they're asked for.
onCardDone((store, id) => {
  void (async () => {
    const card = await store.findItem(id);
    if (card?.kind !== "card" || card.stage !== "done") return;
    const parent = await store.findItem(card.parentId);
    if (parent?.kind === "card") return;
    const what = [card.subject, card.topic && card.topic !== card.subject ? `(from ${card.topic})` : ""].filter(Boolean).join(" ");
    await noteEvidence(await readerOf(store), { kind: "started", text: what, canvas: store.id });
  })().catch((e) => console.warn("profile evidence failed:", (e as Error).message));
});
