// Revising a map: not drawn again from scratch, but the map as it stands, what checking it found wrong (with the
// evidence and the fixes proposed), the passages its boxes came from, and the same look-ups a cross-check has, to
// do better. What comes back is checked as a new map is (its form, then the language's rules) and replaces it.
import { cleanSpelling, type Spelling } from "../shared/spelling.ts";
import { type CanvasStore, onResume } from "./canvas.ts";
import { loadConfig } from "./config.ts";
import { GROW_CHARS, GROW_ROUNDS, growHost, growTools, LOOKS, lookups } from "./explain.ts";
import { chatJson, type Message } from "./llm.ts";
import { MARKUP_FORM, markupOf, readMarkup } from "./markup.ts";
import { drawingFaults, LETTER_MEANINGS, mapSourceText, RULES } from "./spelling.ts";

const REVISE = `You drew a map of a piece of writing in a small visual language, so that someone lost in it sees what it says and
how it is put together, at a glance. It has since been checked against the writing, and the check found problems.
Revise it: keep what's right, fix what was found wrong, and make it better where you can. Don't start over.

${LETTER_MEANINGS}

${RULES}

${MARKUP_FORM}

The letters' quotes weren't kept with the map, so each letter you keep or add needs its "because" again: words copied
exactly from the writing that state it (look them up if you need to).`;

const SCHEMA_NOTE = `Answer with JSON: either look-ups, as above, or {"map": "<map>…</map>"} with the whole revised map as XML.`;

/** Revises a map in place; while it works the map says so. Returns whether it was revised. */
export async function reviseMap(store: CanvasStore, id: string): Promise<boolean> {
  const item = await store.findItem(id);
  if (item?.kind !== "outline" || !item.spelled) return false;
  const done = () => store.edit(id, (now) => (now?.kind === "outline" ? { revising: undefined } : null));
  try {
    const read = await mapSourceText(store, item);
    const host = await growHost(store, id);
    if (!read || !host) return false;
    const was = item.spelled;
    const open = (item.checks ?? []).filter((c) => c.status === "open");
    const name = (k: string) => was.nodes.find((n) => n.id === k)?.name ?? k;
    const criticism = open.length
      ? open
          .map((c) => {
            const drawn = host.drawnFrom?.(c.at);
            return [`- On "${name(c.at)}" (${c.at}): ${c.problem}`, `  Evidence: ${c.evidence}`, `  Proposed: ${c.fix.join(" / ")}`, drawn ? `  Where in the writing it was drawn from:\n  ${drawn.replace(/\n/g, "\n  ")}` : ""].filter(Boolean).join("\n");
          })
          .join("\n")
      : "Nothing was found wrong; make it clearer and truer to the writing where you can.";
    const { items } = await store.getState();
    const look = lookups(store, id, host.card, items, host.sources, open.map((c) => c.problem).join(" "));
    const pdfs = items.filter((i) => i.kind === "image" && i.doc && !i.hidden);
    const talk: Message[] = [
      { role: "system", content: REVISE },
      {
        role: "user",
        content: [
          `Subject: ${item.title}`,
          `The map as it stands:\n${markupOf(was)}`,
          `What checking it found:\n${criticism}`,
          pdfs.length ? `PDFs on the canvas:\n${pdfs.map((d) => (d.kind === "image" && d.doc ? `${d.id}: "${d.doc.title}", ${d.doc.pages} pages` : "")).join("\n")}` : "",
          growTools(false, false),
          SCHEMA_NOTE,
        ]
          .filter(Boolean)
          .join("\n\n"),
      },
    ];
    const llm = (await loadConfig()).llm;
    const problemsOf = (xml: string) => {
      const r = readMarkup(xml);
      const rules = (r.raw?.narratives ?? []).flatMap((n, k) => drawingFaults(n, read.text).map((f) => `in the narrative "${n.purpose || k + 1}": ${f}`));
      return { raw: r.raw, problems: [...r.problems, ...rules] };
    };
    let best: ReturnType<typeof problemsOf> | null = null;
    let fixes = 0;
    for (let round = 0; round <= GROW_ROUNDS + 2; round++) {
      const raw = await chatJson<Record<string, unknown>>(llm, talk);
      if (typeof raw.map === "string" && raw.map.includes("<map")) {
        const got = problemsOf(raw.map);
        if (got.raw && (!best?.raw || got.problems.length < best.problems.length)) best = got;
        // What fails the checks goes back to be fixed, twice at most, keeping the best.
        if (!got.problems.length || fixes >= 2) break;
        fixes++;
        talk.push({ role: "assistant", content: JSON.stringify(raw) }, { role: "user", content: `Checking this map found:\n${got.problems.map((f) => `- ${f}`).join("\n")}\nFix exactly these, changing nothing else, and answer {"map": "…"} with the whole map again.` });
        continue;
      }
      const want = LOOKS.filter((k) => raw[k] !== undefined && raw[k] !== false && raw[k] !== "");
      const used = talk.reduce((n, m) => n + String(m.content).length, 0);
      const last = round + 1 >= GROW_ROUNDS || used >= GROW_CHARS;
      const then = last ? `Now answer {"map": "…"} with the revised map. No more looking things up.` : `Look up more if you need to, or answer {"map": "…"} with the revised map.`;
      const got = want.length ? (await Promise.all(want.map((k) => look(k, raw[k])))).filter(Boolean).join("\n\n") : `That was neither a map nor a look-up.`;
      talk.push({ role: "assistant", content: JSON.stringify(raw) }, { role: "user", content: `${got}\n\n${then}` });
    }
    const n = best?.raw?.narratives[0];
    const next: Spelling | null = n ? cleanSpelling({ ...n, glance: best!.raw!.glance || was.glance }, was.carry) : null;
    if (!next) {
      console.warn(`revising map ${id}: nothing usable came back`);
      await store.edit(id, (now) => (now?.kind === "outline" ? { revising: undefined, reviseError: "Couldn't do better this time. Try again?" } : null));
      return false;
    }
    // A box kept as it was keeps its place in the writing.
    for (const b of next.nodes) {
      const old = was.nodes.find((o) => o.id === b.id && o.name === b.name) ?? was.nodes.find((o) => o.name === b.name);
      if (old?.at) b.at = old.at;
    }
    console.log(`Revised map "${item.title.slice(0, 60)}": ${open.length} findings; ${best!.problems.length ? `${best!.problems.length} problems left` : "valid"}`);
    // Checked again from scratch: the findings were about the map it replaces.
    await store.edit(id, (now) => (now?.kind === "outline" ? { spelled: next, checks: undefined, checked: undefined, revising: undefined, reviseError: undefined } : null));
    return true;
  } catch (e) {
    console.warn(`revising map ${id} failed:`, (e as Error).message);
    await store.edit(id, (now) => (now?.kind === "outline" ? { revising: undefined, reviseError: "Couldn't do better this time. Try again?" } : null));
    return false;
  } finally {
    const now = await store.findItem(id);
    if (now?.kind === "outline" && now.revising) await done();
  }
}

// A revision a restart cut off (a deploy, say) goes on again by itself, rather than say "Revising it" for nothing.
onResume((store, items) => {
  for (const i of items) if (i.kind === "outline" && i.revising && !i.hidden) void reviseMap(store, i.id);
});
