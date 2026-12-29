// A reference's parts (title, authors, where and when) when the patterns in shared/paperrefs.ts can't tell them
// apart: read by the model, with a schema, and kept, so each entry is asked about once (the user, 2026-12-29:
// patterns first, they're fast; where they fail, a structured query gets it for real).
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { DATA_DIR } from "./canvas.ts";
import { loadConfig } from "./config.ts";
import { chatJson } from "./llm.ts";

export interface RefParts {
  title: string;
  authors: string;
  rest: string;
}

const READ = `This is one entry from a paper's reference list. Split it into its parts, copying the words as written:
"title": the title of the work; "authors": who wrote it, as written (a person's names, or an organization);
"rest": everything else (venue, publisher, web address, year). Use "" for a part the entry doesn't have.`;

const SCHEMA = {
  type: "object",
  properties: { title: { type: "string" }, authors: { type: "string" }, rest: { type: "string" } },
  required: ["title", "authors", "rest"],
};

const file = () => path.join(DATA_DIR, "references-parts.json");
const key = (entry: string) => entry.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim().slice(0, 400);
let cache: Record<string, RefParts | null> | null = null;
async function kept(): Promise<Record<string, RefParts | null>> {
  if (cache) return cache;
  cache = await readFile(file(), "utf8").then((t) => JSON.parse(t) as Record<string, RefParts | null>, () => ({}));
  return cache;
}
async function keep(entry: string, parts: RefParts | null) {
  const all = await kept();
  all[key(entry)] = parts;
  await mkdir(DATA_DIR, { recursive: true });
  await writeFile(`${file()}.tmp`, JSON.stringify(all));
  await rename(`${file()}.tmp`, file());
}

/** The model's reading of an entry, if it has been read before; never asks. */
export async function keptParts(entry: string): Promise<RefParts | null | undefined> {
  return (await kept())[key(entry)];
}

const going = new Map<string, Promise<RefParts | null>>();

/** The entry's parts, or null when it has no title to tell apart. */
export async function referenceParts(entry: string): Promise<RefParts | null> {
  const k = key(entry);
  const all = await kept();
  if (k in all) return all[k];
  let job = going.get(k);
  if (!job) {
    job = (async () => {
      const r = await chatJson<Partial<RefParts>>((await loadConfig()).llm, [{ role: "system", content: READ }, { role: "user", content: entry }], undefined, SCHEMA);
      const s = (v: unknown) => (typeof v === "string" ? v.trim() : "");
      const parts = { title: s(r.title).replace(/\.$/, ""), authors: s(r.authors), rest: s(r.rest) };
      // Only a title that's really in the entry: the model reads it out, it doesn't write one.
      const flat = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
      const ok = parts.title.length >= 3 && flat(entry).includes(flat(parts.title));
      await keep(entry, ok ? parts : null).catch(() => {});
      return ok ? parts : null;
    })().finally(() => going.delete(k));
    going.set(k, job);
  }
  return job;
}
