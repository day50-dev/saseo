// Email the librarian, as work orders: each email that sends something is a job, kept with where it's
// got to, so a reply in the same thread ("what's up? it's been 30 seconds") is answered from the job's
// real status, and a job cut off by a restart still gets its last word. Kept in data/mail-jobs.json.
import { readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { DATA_DIR } from "./canvas.ts";
import type { Endpoint } from "./config.ts";
import { chatJson } from "./llm.ts";
import { newId } from "./canvas.ts";

export type JobState = "working" | "done" | "refused" | "failed";

export interface MailJob {
  id: string;
  /** The email that started it, and its sender. */
  messageId: string;
  from: string;
  subject: string;
  /** What they sent: file names and links. */
  sent: string[];
  state: JobState;
  /** Where it's got to, in plain words: "working out which canvas it's for". */
  step: string;
  canvas?: { id: string; name: string };
  url?: string;
  placed?: string[];
  failed?: string[];
  /** Why it was refused or failed, as told to them. */
  why?: string;
  started: string;
  updated: string;
}

const FILE = path.join(DATA_DIR, "mail-jobs.json");
const KEEP = 300;
let jobs: MailJob[] | null = null;
let writing = Promise.resolve();

async function all(): Promise<MailJob[]> {
  if (jobs) return jobs;
  try {
    jobs = JSON.parse(await readFile(FILE, "utf8")) as MailJob[];
  } catch {
    jobs = [];
  }
  return jobs;
}

function save(): Promise<void> {
  writing = writing.then(async () => {
    const tmp = `${FILE}.tmp`;
    await writeFile(tmp, JSON.stringify((jobs ?? []).slice(-KEEP), null, 1));
    await rename(tmp, FILE);
  });
  return writing;
}

export async function startJob(j: Pick<MailJob, "messageId" | "from" | "subject" | "sent">): Promise<MailJob> {
  const now = new Date().toISOString();
  const job: MailJob = { ...j, id: newId(), state: "working", step: "reading your email", started: now, updated: now };
  (await all()).push(job);
  await save();
  return job;
}

export async function updateJob(job: MailJob, patch: Partial<MailJob>): Promise<void> {
  Object.assign(job, patch, { updated: new Date().toISOString() });
  await save();
}

/** The job an email answers: the one whose email is in its thread (In-Reply-To, References). */
export async function jobInThread(ids: string[]): Promise<MailJob | undefined> {
  const want = new Set(ids.map(norm).filter(Boolean));
  if (!want.size) return undefined;
  return [...(await all())].reverse().find((j) => want.has(norm(j.messageId)));
}

const norm = (id: string) => id.trim().replace(/^<|>$/g, "").toLowerCase();

/** Jobs a restart cut off: they're told, never left waiting. */
export async function unfinishedJobs(): Promise<MailJob[]> {
  return (await all()).filter((j) => j.state === "working");
}

/** How long ago, said plainly: "40 seconds", "3 minutes". */
export function ago(iso: string, now = Date.now()): string {
  const s = Math.max(1, Math.round((now - Date.parse(iso)) / 1000));
  if (s < 90) return `${s} second${s === 1 ? "" : "s"}`;
  const m = Math.round(s / 60);
  if (m < 90) return `${m} minute${m === 1 ? "" : "s"}`;
  const h = Math.round(m / 60);
  return `${h} hour${h === 1 ? "" : "s"}`;
}

/** The job's status, in words, for them or for the model answering them. */
export function statusOf(j: MailJob, now = Date.now()): string {
  const what = j.sent.join(", ");
  if (j.state === "working") return `Still working on ${what}: ${j.step}. Started ${ago(j.started, now)} ago${j.canvas ? `, for "${j.canvas.name}"` : ""}; last step ${ago(j.updated, now)} ago.`;
  if (j.state === "done") return `Finished ${ago(j.updated, now)} ago. ${j.placed?.length ? `${j.placed.join(", ")} ${j.placed.length > 1 ? "are" : "is"} on "${j.canvas?.name}": ${j.url}` : "Nothing could be added."}${j.failed?.length ? ` Couldn't add ${j.failed.join(", ")}.` : ""}`;
  if (j.state === "refused") return `Not added: ${j.why ?? "it couldn't go on that canvas"}.`;
  return `It failed: ${j.why ?? "something went wrong"}.`;
}

/** What a reply in a job's thread is, as the model reads it: more to add, or something to answer. */
export interface ThreadReply {
  /** They're sending more to put on a canvas: a new job. */
  add: boolean;
  /** What to say back, about the job, when they're not just sending more. */
  reply: string;
}

/**
 * Someone wrote back in a job's thread. The model reads what they wrote, what's attached, and the job's
 * real status, and decides what it is: more to add (a new job), or something to answer about this one
 * ("what's up? it's been 30 seconds"), answered from the status. Without the model: anything attached is
 * more to add, and anything else gets the status.
 */
export async function readThreadReply(llm: Endpoint | null, job: MailJob, said: string, sent: string[]): Promise<ThreadReply> {
  const status = statusOf(job);
  const plain = { add: sent.length > 0, reply: `${status}\n\nSaseo` };
  if (!llm) return plain;
  try {
    const r = await chatJson<{ add?: unknown; reply?: unknown }>(llm, [
      {
        role: "system",
        content: `You are Saseo, a study app that takes email. Earlier this person emailed you something to put on one of their canvases; that's a job, and below is its real status. They've written back in the same thread. Decide what their email is.
"add": true if they're sending more things to put on a canvas (what's attached or linked is new material for it); false if they're asking or saying something about this job.
"reply": when add is false, your answer to them, from the status only: plain, direct and friendly, two or three short sentences. If it's still working, say what it's doing now and that you'll write when it's done. If they ask for something you can't do by email (move it, change it, undo it), say so, and that they can do it on the canvas. Never invent anything the status doesn't say. Don't sign it. When add is true, "".
Return JSON only: {"add": false, "reply": "..."}`,
      },
      {
        role: "user",
        content: `The job's status: ${status}\n\nAttached or linked in their new email: ${sent.length ? sent.join(", ") : "nothing"}\n\nWhat they wrote:\n${said.slice(0, 1500)}`,
      },
    ]);
    const add = r.add === true;
    const text = typeof r.reply === "string" ? r.reply.trim() : "";
    return { add, reply: `${text || status}\n\nSaseo` };
  } catch {
    return plain;
  }
}
