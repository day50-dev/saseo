// The shape language as the model is told it, read from the specification (docs/spec.html, "Told to the model"),
// so that what's decided there is what the model gets: decided rules as rules, proposed ones as experimental.
// The JSON form of each letter is mechanics and stays here.

import { readFileSync } from "node:fs";

const FORMS: Record<string, string> = {
  story: `{"letter":"story","from":"n1","to":"n2"}`,
  bus: `{"letter":"bus","from":"n1","to":["n2","n3"]}`,
  y: `{"letter":"y","from":["n2","n3"],"to":"n4"}`,
  fork: `{"letter":"fork","from":"n1","to":["n2","n3"]}`,
  describe: `{"letter":"describe","of":"n1","by":["n2"]}`,
  aside: `{"letter":"aside","of":"n1","by":["n2"]}`,
  steps: `{"letter":"steps","of":"n1","steps":["n2","n3"]}`,
  versus: `{"letter":"versus","a":"n1","b":"n2"}`,
  axis: `{"letter":"axis","at":[{"node":"n1","when":"1991"}]}`,
  return: `{"letter":"return","from":"n5","to":"n1"}`,
  correspond: `{"letter":"correspond","pairs":[["n1","n7"],["n2","n8"]]}`,
  hole: `{"letter":"hole","between":["n1","n2"],"says":"what the relation is"}`,
};

const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();

export interface Language {
  letters: { letter: string; means: string }[];
  decided: string[];
  proposed: string[];
}

/** The letters and rules marked in the specification's HTML. */
export function readLanguage(html: string): Language {
  const letters = [...html.matchAll(/<li data-letter="([a-z]+)">([\s\S]*?)<\/li>/g)].map((m) => ({ letter: m[1], means: text(m[2]) }));
  const rules = (status: string) => [...html.matchAll(new RegExp(`<li data-rule="${status}">([\\s\\S]*?)<\\/li>`, "g"))].map((m) => text(m[1]));
  return { letters, decided: rules("decided"), proposed: rules("proposed") };
}

/** The letters as the model is told them: each with its meaning and its JSON form. Only letters the code can read. */
export function lettersPrompt(l: Language, forms = true): string {
  const lines = l.letters.filter((x) => FORMS[x.letter]).map((x) => `- ${x.letter}: ${x.means}${forms ? ` ${FORMS[x.letter]}` : ""}`);
  return `The letters (the only ways two things may be joined):\n${lines.join("\n")}`;
}

/** The rules: decided ones, then proposed ones as experimental. */
export function rulesPrompt(l: Language): string {
  const out = [`Rules of the language:`, ...l.decided.map((r) => `- ${r}`)];
  if (l.proposed.length) out.push(`Proposed rules (experimental: follow them, and propose back where one doesn't fit):`, ...l.proposed.map((r) => `- ${r}`));
  return out.join("\n");
}

const SPEC = new URL("../docs/spec.html", import.meta.url);
let cached: Language | null = null;
/** The language from the specification, read once. */
export function language(): Language {
  if (!cached) cached = readLanguage(readFileSync(SPEC, "utf8"));
  return cached;
}
