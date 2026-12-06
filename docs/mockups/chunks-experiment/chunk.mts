// Experiment: can a long page be cut into chunks that stand alone, and can the chunks be related?
// Reads the page as Saseo does, chunks each top-level section, then relates all the chunks.
import { writeFileSync } from "node:fs";
import { paragraphs } from "/home/chris/code/librarian/shared/canvas.ts";
import { loadConfig } from "/home/chris/code/librarian/server/config.ts";
import { chatJson } from "/home/chris/code/librarian/server/llm.ts";
import { readPage } from "/home/chris/code/librarian/server/pages.ts";

const URL_ = process.argv[2] ?? "https://en.wikipedia.org/wiki/Breakup_of_Yugoslavia";
const OUT = process.argv[3] ?? ".";
const page = await readPage(URL_);
const paras = paragraphs(page.text);
writeFileSync(`${OUT}/paras.json`, JSON.stringify(paras, null, 1));
console.log(page.title, paras.length, "paragraphs", page.text.length, "chars");

// Top-level sections: from one "## " heading to the next.
const sections: { title: string; from: number; to: number }[] = [];
paras.forEach((p, i) => {
  if (/^##\s/.test(p) && !/^###/.test(p)) {
    if (sections.length) sections.at(-1)!.to = i;
    sections.push({ title: p.replace(/^#+\s*/, ""), from: i, to: paras.length });
  }
});
if (!sections.length || sections[0].from > 0) sections.unshift({ title: "(lead)", from: 0, to: sections[0]?.from ?? paras.length });
const skip = /^(See also|References|Citations|Sources|Further reading|External links|Notes)/i;

const CHUNK = `You cut one section of a long page into chunks a reader can take one at a time.
A chunk is one thing that stands on its own: an idea, a mechanism, an example, a finding, an event, a person's part
in it. Not a paragraph: a chunk may be part of a paragraph or span several. Make one chunk for about every 1,500
characters of text, and never split one thing in two to make more: a short section may be a single chunk.

Return JSON only:
{"chunks": [{"title": "2 to 6 words", "gist": "at most 20 plain words: what happened or what it is",
  "kind": "context" | "idea" | "mechanism" | "example" | "finding" | "event" | "actor" | "result",
  "when": "a year or range if the text gives one, else \\"\\"",
  "who": ["the people, parties, republics or groups it's about, by short name"],
  "paras": [paragraph numbers it comes from]}]}
Use only what the text says.`;

type Chunk = { id: string; section: string; title: string; gist: string; kind: string; when: string; who: string[]; paras: number[] };
const chunks: Chunk[] = [];
const llm = (await loadConfig()).llm;
for (const s of sections) {
  if (skip.test(s.title)) continue;
  const text = paras.slice(s.from, s.to).map((p, k) => `[${s.from + k}] ${p}`).join("\n");
  const t0 = Date.now();
  const r = await chatJson<{ chunks: Omit<Chunk, "id" | "section">[] }>(llm, [
    { role: "system", content: CHUNK },
    { role: "user", content: `Page: ${page.title}\nSection: ${s.title}\n\n${text}` },
  ]);
  for (const c of r.chunks ?? []) chunks.push({ ...c, id: `c${chunks.length + 1}`, section: s.title });
  console.log(`${s.title}: ${r.chunks?.length ?? 0} chunks, ${text.length} chars, ${((Date.now() - t0) / 1000).toFixed(0)}s`);
}
writeFileSync(`${OUT}/chunks.json`, JSON.stringify(chunks, null, 1));

const RELATE = `Below are the chunks of one long page, each with an id. Say how they relate, so a reader can see the
page as connected pieces instead of a long scroll.

Return JSON only:
{"links": [{"from": "id", "to": "id", "kind": "causes" | "part of" | "example of" | "depends on" | "contrasts with",
  "why": "at most 10 words"}],
 "threads": [{"name": "2 to 5 words", "ids": ["id", ...]}]}
- links: only relations the page itself states, in its own words ("because", "drives", "is an example of", "led to",
  "unlike"). Coming next on the page is not a relation: the reading order is already shown, so never link two chunks
  just because one follows the other. Fewer good links beat many guessed ones; most chunks have none.
  "causes" is cause to effect; "part of" is a piece of something larger; "depends on" is needs-to-understand-first.
- threads: 3 to 7 lines a reader could follow through the page (a place, a person, a process, a theme),
  each a few chunks in their order. A chunk may be in more than one thread.`;
const t0 = Date.now();
const rel = await chatJson<{ links: unknown[]; threads: unknown[] }>(llm, [
  { role: "system", content: RELATE },
  { role: "user", content: chunks.map((c) => `${c.id} [${c.section}] (${c.kind}${c.when ? `, ${c.when}` : ""}) ${c.title}: ${c.gist}`).join("\n") },
]);
writeFileSync(`${OUT}/relations.json`, JSON.stringify(rel, null, 1));
console.log(`relations: ${rel.links?.length} links, ${rel.threads?.length} threads, ${((Date.now() - t0) / 1000).toFixed(0)}s`);
