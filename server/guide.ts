// Saseo's guide (docs/GUIDE.md), for the librarian to look things up in when someone asks how to do something
// in Saseo itself. It's long, so it's searched: split at its "## " headings, each section scored by the words
// asked for, rarer words counting for more, a match in its title or its "Words:" line more than one in its text.
import { readFile, stat } from "node:fs/promises";
import path from "node:path";

export interface Section {
  title: string;
  words: string;
  text: string;
}

/** The guide's sections, from its markdown. */
export function sectionsOf(md: string): Section[] {
  return md
    .split(/^## /m)
    .slice(1)
    .map((part) => {
      const [head, ...rest] = part.split("\n");
      const body = rest.join("\n").trim();
      const w = body.match(/^Words:\s*(.*)$/m);
      return { title: head.trim(), words: w ? w[1].trim() : "", text: body.replace(/^Words:.*$/m, "").trim() };
    })
    .filter((s) => s.title);
}

// Words that say nothing about which section: asked in every question.
const SKIP = new Set(
  "a an and are as at be by can do does for from get go how i in into is it its me my of on or so that the then this to up use using what when where which with you your saseo here there there's want".split(" "),
);
/** A word, plainly: lower case, a plural's "s" and a verb's "ing" or "ed" off, so "cameras" finds "camera". */
const stem = (w: string) => w.replace(/(ing|ed|es|s)$/, "").replace(/(.)\1$/, "$1");
const tokens = (s: string) =>
  s
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 1 && !SKIP.has(w))
    .map(stem);

/** The sections that best answer `query`, best first. */
export function search(sections: Section[], query: string, n = 3): Section[] {
  const q = [...new Set(tokens(query))];
  if (!q.length) return [];
  const bags = sections.map((s) => ({ title: tokens(s.title), words: tokens(s.words), text: tokens(s.text) }));
  // A word in few sections says more than one in many.
  const idf = new Map(q.map((w) => [w, Math.log(1 + sections.length / (1 + bags.filter((b) => b.title.includes(w) || b.words.includes(w) || b.text.includes(w)).length))]));
  return sections
    .map((s, i) => {
      const b = bags[i];
      const score = q.reduce((sum, w) => sum + idf.get(w)! * ((b.title.includes(w) ? 3 : 0) + (b.words.includes(w) ? 2 : 0) + Math.min(3, b.text.filter((x) => x === w).length)), 0);
      return { s, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, n)
    .map((x) => x.s);
}

let cached: { at: number; sections: Section[] } | null = null;
/** The guide as it is now (read again when the file changes). */
export async function guide(file = path.resolve("docs", "GUIDE.md")): Promise<Section[]> {
  const { mtimeMs } = await stat(file).catch(() => ({ mtimeMs: -1 }));
  if (mtimeMs < 0) return [];
  if (cached?.at !== mtimeMs) cached = { at: mtimeMs, sections: sectionsOf(await readFile(file, "utf8")) };
  return cached.sections;
}

/** What the librarian is handed: the sections that match, whole, then every section's title, to ask for one by name. */
export function lookup(sections: Section[], t: { query?: unknown; section?: unknown }): string {
  if (!sections.length) return "The guide isn't available here.";
  const named = typeof t.section === "string" && t.section.trim() ? sections.find((s) => s.title.toLowerCase() === String(t.section).trim().toLowerCase()) : undefined;
  const found = named ? [named] : search(sections, String(t.query ?? t.section ?? ""));
  const shown = found.map((s) => `## ${s.title}\n${s.text}`).join("\n\n");
  const others = sections.filter((s) => !found.includes(s)).map((s) => s.title);
  return `${found.length ? shown : "Nothing in the guide matched those words."}\n\nThe guide's other sections (ask for one by its title): ${others.join("; ")}`;
}
