// The tokens the model has written for each canvas: every streamed token of the work done for it (requests made
// on it, and the work they start), retries included, since those are spent too. Kept in one small file, written
// a few seconds after it changes.
import { AsyncLocalStorage } from "node:async_hooks";
import { readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";

// Beside the canvases (server/canvas.ts keeps them there), without importing it: the model client counts into this.
const FILE = () => path.join(process.env.LIBRARIAN_DATA ?? path.resolve("data"), "canvases", "tokens.json");
const on = new AsyncLocalStorage<string>();
let totals: Record<string, number> | null = null;
let loading: Promise<Record<string, number>> | null = null;
let pending: Record<string, number> = {};
let timer: NodeJS.Timeout | null = null;

const load = () =>
  (loading ??= readFile(FILE(), "utf8")
    .then((t) => JSON.parse(t) as Record<string, number>)
    .catch((): Record<string, number> => ({}))
    .then((t) => (totals = t)));

async function flush() {
  timer = null;
  const t = await load();
  for (const [id, n] of Object.entries(pending)) t[id] = (t[id] ?? 0) + n;
  pending = {};
  const tmp = `${FILE()}.tmp`;
  await writeFile(tmp, JSON.stringify(t));
  await rename(tmp, FILE());
}

/** Runs `job` with every model token it (and what it starts) streams counted to canvas `id`. */
export const spendingOn = <T>(id: string, job: () => Promise<T>) => on.run(id, job);

/** Counts `n` streamed tokens to the canvas the current work is for, if any. */
export function spent(n: number) {
  const id = on.getStore();
  if (!id || !n) return;
  pending[id] = (pending[id] ?? 0) + n;
  timer ??= setTimeout(() => void flush().catch((e) => console.warn(`tokens: ${e}`)), 5000);
}

/** The tokens written for canvas `id` so far. */
export async function spentOn(id: string): Promise<number> {
  const t = totals ?? (await load());
  return (t[id] ?? 0) + (pending[id] ?? 0);
}
