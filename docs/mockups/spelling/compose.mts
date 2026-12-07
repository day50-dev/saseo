// The 100,000-word view, by composition: each part has been spelled on its own; the whole is spelled from those
// spellings (each part's shape and main things) and the part's own sentences that name another part. Nothing is
// taken from the work's own overview of itself. The result is a text spell.mts then spells like any other.
// Run: node --import tsx docs/mockups/spelling/compose.mts <spellings dir> <parts dir> <out text.json>
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const [, , SPELLED, PARTS, OUT] = process.argv;
const out: string[] = [];
for (const n of readdirSync(SPELLED).filter((d) => /^\d+$/.test(d)).sort()) {
  const f = path.join(SPELLED, n, "v6.json");
  const part = JSON.parse(readFileSync(path.join(PARTS, `${n}.json`), "utf8")) as { text: string };
  const title = part.text.split("\n")[0].replace(/^Section \d+\.\s*/, "");
  if (!existsSync(f)) {
    out.push(`Part ${Number(n)}: ${title}\n(not spelled)`);
    continue;
  }
  const sp = JSON.parse(readFileSync(f, "utf8")) as { nodes: { name: string; says?: string }[]; glance?: string };
  // The part's own sentences that name another part: how it says it connects, in its words.
  const sentences = part.text
    .replace(/\s+/g, " ")
    .split(/(?<=[.;])\s+(?=[A-Z(])/)
    .filter((s) => [...s.matchAll(/\bSections?\s+(\d+)/g)].some((m) => Number(m[1]) !== Number(n)))
    .filter((s) => s.length < 400)
    .slice(0, 12);
  out.push(
    [
      `Part ${Number(n)}: ${title}`,
      `Its shape: ${sp.glance ?? ""}`,
      `Its main things:`,
      ...sp.nodes.slice(0, 15).map((x) => `- ${x.name}: ${x.says ?? ""}`),
      sentences.length ? `What it says about the other parts:\n${sentences.map((s) => `- ${s}`).join("\n")}` : "",
    ]
      .filter(Boolean)
      .join("\n"),
  );
}
writeFileSync(OUT, JSON.stringify({ text: out.join("\n\n"), pageOf: [] }));
console.log("wrote", OUT, out.length, "parts,", out.join("\n\n").length, "chars");
