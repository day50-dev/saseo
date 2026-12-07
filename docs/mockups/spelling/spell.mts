// Spell a piece of writing in the letters of docs/SHAPES.md, and nothing else. The model chooses which letters
// the content needs and where; there are no slots to fill. A relation no letter says is a hole, named, not drawn.
// Variants:
//   direct    the text straight to a spelling
//   twopass   first an open reading (topics, how they connect), then the spelling from the text and that reading
// Run: node --import tsx docs/mockups/spelling/spell.mts <text.json> <title> <outdir> <variant>
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { loadConfig } from "../../../server/config.ts";
import { chatJson, chatStream } from "../../../server/llm.ts";

const [, , SRC, TITLE, OUT, VARIANT = "direct"] = process.argv;
mkdirSync(OUT, { recursive: true });
const { text } = JSON.parse(readFileSync(SRC, "utf8")) as { text: string };
const llm = { ...(await loadConfig()).llm, timeoutSeconds: 1800 };

const LETTERS = `The letters (the only ways two things may be joined):
- story: one leads to the next (then, therefore, causes). {"letter":"story","from":"n1","to":"n2"}
- bus: one opens into its parts or kinds (the three types, the five causes, the chapters). {"letter":"bus","from":"n1","to":["n2","n3"]}
- y: several together make one. {"letter":"y","from":["n2","n3"],"to":"n4"}
- fork: one leads two or more separate ways to the same end: alternative routes, methods, or outcomes, never parts or kinds
  (those are a bus). {"letter":"fork","from":"n1","to":["n2","n3"]}
  When the ways arrive at that end, they join with a y into it, never as separate story arrows.
- describe: what a thing is, said in lines under it. {"letter":"describe","of":"n1","by":["n2"]}
- aside: said in passing beside a thing: a remark, an example, a case of it. {"letter":"aside","of":"n1","by":["n2"]}
- steps: do these in this order: a procedure, or the ordered steps of one proof. {"letter":"steps","of":"n1","steps":["n2","n3"]}
- versus: two set against each other; neither leads to the other. {"letter":"versus","a":"n1","b":"n2"}
- axis: placed in time. {"letter":"axis","at":[{"node":"n1","when":"1991"}]}
- return: the content itself loops: a cycle closes, an induction or recursion calls back to the same problem one size
  smaller, an ending restates the opening fact with its meaning changed. Not "relates to something earlier".
  {"letter":"return","from":"n5","to":"n1"}
- correspond: one structure mapped onto another, pair by pair. {"letter":"correspond","pairs":[["n1","n7"],["n2","n8"]]}
- hole: a relation the writing really has that none of these letters says. {"letter":"hole","between":["n1","n2"],"says":"what the relation is"}`;

const SYSTEM = `You'll spell a piece of writing in a small visual language, so that someone lost in it sees its structure at a glance.

Nodes are the things the writing is made of, in its own terms: each holds what that thing actually says (a claim, an event,
a step, a character's move), not a description of a section ("Introduction", "Discusses X" are wrong).

${LETTERS}

Rules:
- Use only these letters. Use the ones this piece needs, as many or few times as it needs them, and none it doesn't.
  There is no required top, no required sections, no standard outline: the structure comes from this piece.
- An arrow you can't justify from the writing is wrong; leave it out. A missing arrow says something too.
- If the writing has a relation none of the letters says, use a hole and say what it is.
- Keep it to what someone needs to see the structure: roughly 8 to 25 nodes.

Return JSON only:
{"nodes":[{"id":"n1","name":"2 to 8 words","says":"at most 20 words: what it actually says"}], "letters":[...], "glance":"one sentence: what its shape looks like from far back"}`;

// Version 2: every letter must quote the words that state it; fewer kinds; no document order as story.
const SYSTEM2 = `You'll spell a piece of writing in a small visual language, so that someone lost in it sees what it says and how it is
put together, at a glance.

Nodes are what the writing is made of, at the size a reader would name them: an event, a claim, a step, a character's move, an
idea. Not a sentence, not a section. Each holds what it actually says, in plain words. Never a description of the text
("Introduction", "The essay discusses X", "Research method" are wrong). 6 to 18 nodes.

${LETTERS}
A correspond pair may map onto something the reader already knows that isn't in the text: give that node "outside": true.

Rules:
- Every letter needs the writing's own words that state it: put them in "because" (at most 20 words, copied exactly).
  No words in the text state it, no letter.
- story means something happens, follows, or causes something IN WHAT THE WRITING IS ABOUT. The order the writing is
  arranged in ("then it turns to", "next section") is never a story arrow.
- return only when the writing itself comes back round to something earlier, and says so.
- Use the few kinds of letter this piece really needs. Most pieces need 3 to 6 kinds. Using a letter to look thorough is wrong.
- A relation the writing really has that no letter says is a hole: say what it is.

Return JSON only:
{"nodes":[{"id":"n1","name":"2 to 8 words","says":"at most 20 words","outside":false}], "letters":[{"letter":"story","from":"n1","to":"n2","because":"..."}], "glance":"one sentence: its shape from far back"}`;

// Version 3: first the one or two letters that carry the piece (its shape), then the spelling built on that skeleton.
const CARRY = `Read this piece of writing in full. Someone lost in it needs to see its shape at a glance.

${LETTERS}

Which one or two of these letters carry this piece, its overall shape, the way a radical carries a Chinese character?
Over which of its main things? Name its main things too (3 to 8), each by what it actually says, not by section.
A shape can be stated outright, or only seen across the whole (two passages that mirror each other, a list of things each
read two ways); both count.
Return JSON only:
{"carry":[{"letter":"fork","over":["main thing","main thing"],"why":"one sentence"}],"main":[{"name":"2 to 8 words","says":"at most 20 words"}]}`;

const SYSTEM3 = (carry: string) => `You'll spell a piece of writing in a small visual language, so that someone lost in it sees what it says and how
it is put together, at a glance.

Its shape has already been found; build on it:
${carry}

Nodes are what the writing is made of, at the size a reader would name them: an event, a claim, a step, a move, an idea.
Not a sentence, not a section. Each holds what it actually says. Never a description of the text. 6 to 15 nodes.

${LETTERS}
A correspond pair may map onto something the reader already knows that isn't in the text: give that node "outside": true.

Rules:
- Start from the carrying letters above, over the main things; then add only the detail a lost reader needs.
- Each letter gets "because": the writing's own words that state it (at most 20, copied exactly), or for a shape seen
  across the whole (correspond, versus, y, bus), a few words from each side it joins.
- story means something happens, follows or causes something in what the writing is about. The order of the text is
  never a story arrow. A chain of more than 5 story arrows means you're retelling, not showing the shape: group it.
- Use only the kinds of letter this piece needs, and never two letters that say the same thing about the same nodes.
- A relation no letter says is a hole: say what it is.

Return JSON only:
{"nodes":[{"id":"n1","name":"2 to 8 words","says":"at most 20 words","outside":false}], "letters":[{"letter":"...","because":"..."}], "glance":"one sentence: its shape from far back"}`;

const reading = async () => {
  const f = path.join(OUT, "reading.md");
  if (existsSync(f)) return readFileSync(f, "utf8");
  const r = await chatStream(llm, [
    {
      role: "system",
      content: `Read this piece of writing in full. Someone is trying to understand it and is lost. Say, in its own terms:
1. What are its topics? As many or as few as it really has, each with what it actually says.
2. How do they connect? However they really do: in time, by cause, by contrast, as cases of one thing, as steps, as a reversal,
   as a retelling of something else, anything. Plainly and specifically.
Don't fill a standard outline.`,
    },
    { role: "user", content: `${TITLE}\n\n${text}` },
  ], () => {});
  const out = r.replace(/^[\s\S]*<\/think>\s*/, "").trim();
  writeFileSync(f, out);
  return out;
};

const t0 = Date.now();
const read = VARIANT === "twopass" ? await reading() : "";
type Carry = { carry?: { letter: string; over: string[]; why: string }[]; main?: unknown[] };
const askCarry = () => chatJson<Carry>(llm, [{ role: "system", content: CARRY }, { role: "user", content: `${TITLE}\n\n${text}` }], () => {});
let carry = "";
if (VARIANT === "v3" || VARIANT === "v4") carry = JSON.stringify(await askCarry(), null, 1);
if (VARIANT === "v6") {
  // Three independent tries, counted letter by letter: a letter named by at least two of them carries the piece.
  const tries = await Promise.all([askCarry(), askCarry(), askCarry()]);
  const count = new Map<string, number>();
  for (const t of tries) for (const l of new Set((t.carry ?? []).map((x) => x.letter))) count.set(l, (count.get(l) ?? 0) + 1);
  const won = [...count.entries()].filter(([, n]) => n >= 2).map(([l]) => l);
  const carried = won.map((l) => tries.flatMap((t) => t.carry ?? []).find((x) => x.letter === l)!);
  writeFileSync(path.join(OUT, "v6-votes.json"), JSON.stringify({ count: Object.fromEntries(count), won, tries }, null, 1));
  carry = JSON.stringify({ carry: carried, main: tries[0].main }, null, 1) + `\nEvery one of these carrying letters must appear in the spelling: ${won.join(", ")}.`;
}
if (VARIANT === "v5") {
  // Three independent tries; the carrying letters most of them name win, and the try that names them is kept.
  const tries = await Promise.all([askCarry(), askCarry(), askCarry()]);
  const key = (c: Carry) => (c.carry ?? []).map((x) => x.letter).sort().join("+");
  const votes = new Map<string, number>();
  for (const t of tries) votes.set(key(t), (votes.get(key(t)) ?? 0) + 1);
  const won = [...votes.entries()].sort((a, b) => b[1] - a[1])[0][0];
  writeFileSync(path.join(OUT, "v5-votes.json"), JSON.stringify({ votes: Object.fromEntries(votes), tries }, null, 1));
  carry = JSON.stringify(tries.find((t) => key(t) === won), null, 1);
}
if (carry) writeFileSync(path.join(OUT, "v3-carry.json"), carry);
const spelled = await chatJson<{ nodes?: { id: string; name: string; says?: string }[]; letters?: Record<string, unknown>[]; glance?: string }>(
  llm,
  [
    { role: "system", content: ["v3", "v4", "v5", "v6"].includes(VARIANT) ? SYSTEM3(carry) : VARIANT.startsWith("v2") ? SYSTEM2 : SYSTEM },
    { role: "user", content: `${TITLE}\n\n${text}${read ? `\n\n---\nA reading of it, to help:\n${read}` : ""}` },
  ],
  () => {},
);
writeFileSync(path.join(OUT, `${VARIANT}.json`), JSON.stringify(spelled, null, 1));

// The spelling as text, letter by letter, so it can be read and judged before anything is drawn.
const nodes = new Map((spelled.nodes ?? []).map((n) => [n.id, n]));
const nm = (id: unknown) => (typeof id === "string" && nodes.has(id) ? `[${nodes.get(id)!.name}${(nodes.get(id) as { outside?: boolean }).outside ? " (outside)" : ""}]` : `[?${String(id)}]`);
const list = (v: unknown) => (Array.isArray(v) ? v.map(nm).join(" + ") : nm(v));
const lines = (spelled.letters ?? []).map((l) => {
  const why = l.because ? `\n      “${String(l.because)}”` : "";
  return show(l) + why;
});
function show(l: Record<string, unknown>): string {
  switch (l.letter) {
    case "story": return `${nm(l.from)} ⇒ ${nm(l.to)}`;
    case "bus": return `${nm(l.from)} ┬ ${list(l.to)}`;
    case "y": return `${list(l.from)} ⋎ ${nm(l.to)}`;
    case "fork": return `${nm(l.from)} ⑂ ${list(l.to)}`;
    case "describe": return `${nm(l.of)} ⟋ ${list(l.by)}`;
    case "aside": return `${nm(l.of)} ⤷ ${list(l.by)}`;
    case "steps": return `${nm(l.of)} ① ${list(l.steps)}`;
    case "versus": return `${nm(l.a)} vs ${nm(l.b)}`;
    case "axis": return `axis: ${(Array.isArray(l.at) ? l.at : []).map((a: { node: string; when: string }) => `${a.when} ${nm(a.node)}`).join(" · ")}`;
    case "return": return `${nm(l.from)} ↺ ${nm(l.to)}`;
    case "correspond": return `correspond: ${(Array.isArray(l.pairs) ? l.pairs : []).map((p: string[]) => `${nm(p[0])}≈${nm(p[1])}`).join(", ")}`;
    case "hole": return `HOLE ${list(l.between)}: ${String(l.says)}`;
    default: return `?? ${JSON.stringify(l)}`;
  }
}
const counts = Object.entries((spelled.letters ?? []).reduce<Record<string, number>>((a, l) => ((a[String(l.letter)] = (a[String(l.letter)] ?? 0) + 1), a), {}))
  .map(([k, v]) => `${k} ${v}`).join(", ");
writeFileSync(
  path.join(OUT, `${VARIANT}.txt`),
  `${TITLE} (${VARIANT}, ${Math.round((Date.now() - t0) / 1000)} s)\nGlance: ${spelled.glance ?? ""}\nLetters used: ${counts}\n\nNodes:\n${(spelled.nodes ?? []).map((n) => `  [${n.name}] ${n.says ?? ""}`).join("\n")}\n\nSpelling:\n${lines.map((l) => `  ${l}`).join("\n")}\n`,
);
console.log(path.join(OUT, `${VARIANT}.txt`), `${Math.round((Date.now() - t0) / 1000)} s`);
