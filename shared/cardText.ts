// A card as plain text (Markdown), for copying out: what was asked, the explanation section by
// section in the card's own order, what was made, and where it came from.
import type { CardItem, Sem } from "./canvas.ts";

const REGISTER = { term: "Term of art", idiom: "Idiom", casual: "Informal", notation: "Loosened notation" } as const;

const SECTION: Record<"why" | "what" | "parts" | "here", string> = { why: "Why it exists", what: "What it is", parts: "Its parts", here: "How it's used here" };

function semMarkdown(sem: Sem, labels: Partial<Record<keyof typeof SECTION, string>> = {}): string[] {
  // A brief answer is its words, as it reads: no heading. What expands on it comes after.
  if (sem.shape === "brief") return [sem.what.gist, ""];
  if (sem.brief) return [sem.brief, "", ...semMarkdown({ ...sem, brief: undefined }, labels)];
  const out: string[] = [];
  const head = (k: keyof typeof SECTION) => `## ${labels[k] ?? SECTION[k]}`;
  for (const sec of sem.sections ?? [])
    out.push(`## ${sec.title}`, ...sec.items.map((t, i) => (sec.kind === "steps" ? `${i + 1}. ${t}` : sec.kind === "math" ? t : `- ${t}`)), "");
  if (sem.why.length) out.push(head("why"), ...sem.why.map((s, i) => `${i + 1}. ${s}`), "");
  if (sem.what.gist) out.push(head("what"), sem.what.gist, ...sem.what.details.map((d) => `- ${d}`), "");
  const parts = () => {
    if (!sem.parts.length) return;
    out.push(head("parts"), ...sem.parts.map((p) => `- **${p.symbol}**: ${p.meaning}${p.note ? ` (${p.note})` : ""}`));
    if (sem.together) out.push("", sem.together);
    out.push("");
  };
  // A kind reads as it's drawn: what makes one, examples, how to tell, then its neighbors.
  if (sem.shape !== "kind") parts();
  if (sem.here.length) out.push(head("here"), ...sem.here.map((s, i) => `${i + 1}. ${s}`), "");
  if (sem.examples?.is.length) out.push("## Examples", ...sem.examples.is.map((t) => `- ${t}`), "");
  if (sem.examples?.isnt.length) out.push("## Looks like one, isn't", ...sem.examples.isnt.map((t) => `- ${t}`), "");
  if (sem.tell?.length) out.push("## How to tell", ...sem.tell.map((t, i) => `${i + 1}. ${t}`), "");
  if (sem.shape === "kind") parts();
  if (sem.name) out.push(`**The name:** ${sem.name}`, "");
  return out;
}

export function cardMarkdown(card: CardItem, labels?: Partial<Record<keyof typeof SECTION, string>>): string {
  const out: string[] = [`# ${card.subject ?? card.selection ?? "Explanation"}`, ""];
  if (card.selection) out.push(`> ${card.selection.replace(/\n/g, "\n> ")}`, "");
  else if (card.transcription) out.push(`> ${card.transcription.replace(/\n/g, "\n> ")}`, "");
  if (card.register) out.push(`*${REGISTER[card.register.register]}:* ${card.register.means}`, "");
  if (card.sem) out.push(...semMarkdown(card.sem, labels ?? (card.outside?.line ? { parts: "What it takes for granted" } : card.sem.from ? { why: `Why ${card.sem.from} needs it`, here: `How ${card.sem.from} uses it` } : card.sem.shape === "kind" ? { what: "What makes one", parts: "Its neighbors" } : undefined)));
  else if (card.facets) out.push(...[card.facets.why, card.facets.what, card.facets.how].filter(Boolean).flatMap((t) => [t!, ""]));
  if (card.origin && !card.sem && card.pageText) out.push(card.pageText, "");
  if (card.work?.lines) {
    const w = card.work;
    out.push(
      ...(w.opening ? [w.opening, ""] : []),
      ...w.lines.map((l, i) => `${i + 1}. $${l.latex}$`),
      "",
      ...w.ideas.flatMap((d) => [`### ${d.name}`, ...[d.what, d.origin, d.note].filter((t): t is string => Boolean(t)), ""]),
      ...(w.invite ? [w.invite, ""] : []),
    );
  }
  const o = card.object;
  if (o) {
    if (o.type === "links") out.push(...o.links.map((l) => `- [${l.title || l.url}](${l.url})`));
    else if (o.type === "papers") out.push(...o.papers.map((p) => `- [${p.title}](${p.url}), ${p.authors.slice(0, 3).join(", ")} (${p.published})`));
    else if (o.type === "videos") out.push(...o.videos.map((v) => `- [${v.title}](${v.url})`));
    else if (o.type === "set") out.push(...o.entries.map((e) => `- **${e.title}**${e.subtitle ? `, ${e.subtitle}` : ""}${e.note ? `: ${e.note}` : ""}${e.url ? ` (${e.url})` : ""}`));
    else if (o.type === "gallery") out.push(...o.images.map((g) => `- ${g.caption}${g.when ? ` (${g.when})` : ""}: ${g.page}`));
    else if (o.type === "cluster")
      out.push(...o.groups.flatMap((g, gi) => [`### ${g.name}`, ...(g.note ? [g.note] : []), ...o.items.filter((it) => it.group === gi).map((it) => `- **${it.name}**: ${it.what}${it.url ? ` (${it.url})` : ""}`), ""]));
    else if (o.type === "table") out.push(`| ${o.columns.join(" | ")} |`, `| ${o.columns.map(() => "---").join(" | ")} |`, ...o.rows.map((r) => `| ${r.join(" | ")} |`));
    out.push("");
  }
  if (card.sources?.length) out.push("## Sources", ...card.sources.map((s) => `${s.n}. [${s.title || s.url}](${s.url})`), "");
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}
