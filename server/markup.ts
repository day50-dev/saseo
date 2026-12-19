// A map as markup: what the model writes, checked here by code (no model), what fails sent back to it to fix, and
// once valid turned into the boxes and letters kept today (a card per narrative) and thrown away (docs/spec.html, "Grammar": classic MVC;
// the markup is only the exchange). Rules of the language are checked by drawingFaults (server/spelling.ts).

import { XMLParser, XMLValidator } from "fast-xml-parser";
import type { Letter, Spelling } from "../shared/spelling.ts";

/** How a map is written, as the model is told it. */
export const MARKUP_FORM = `Write the map as XML. A map holds one or more narratives: each is one facet of the piece, its own card,
like one card in a deck of flash cards, and says one thing (one relationship among its boxes) with 3 to 8 boxes.
Each is named by its purpose ("Methods for normalizing values"), then holds its boxes and the letters that show
what they are and why each is there. Most pieces need one to three. The same thing may be a box in more than one
narrative; a box's id is its own within its narrative.
<map>
  <glance>one sentence: the whole piece's shape from far back</glance>
  <narrative purpose="what this card is for, in a few words">
    <box id="n1" name="2 to 8 words" quote="at most 10 words copied exactly from the notes' quotes for it">what it says, at most 20 words</box>
    <story from="n1" to="n2">wind drives the water</story>
    <bus from="n1" to="n2 n3">three kinds / of current</bus>
    <y from="n2 n3" to="n4">…</y>
    <fork from="n1" to="n2 n3">…</fork>
    <describe of="n1" by="n2">…</describe>
    <aside of="n1" by="n2">…</aside>
    <steps of="n1" steps="n2 n3 n4">…</steps>
    <versus a="n1" b="n2">…</versus>
    <axis><at box="n1" when="1991"/><at box="n2" when="1995"/></axis>
    <return from="n5" to="n1">…</return>
    <correspond><pair a="n1" b="n7"/><pair a="n2" b="n8"/></correspond>
    <hole between="n1 n2">what the relation is</hole>
  </narrative>
  <propose about="the rule or letter">what didn't fit, and what you'd propose</propose>
</map>
Inside each letter goes its "because": words copied exactly from the notes' quotes that state it, with no label
before them (for a shape seen across the whole, a few quoted words from each side, separated by " / "). Several
boxes in one attribute are separated by spaces. Use only the letters each narrative needs; leave out <propose>
when everything fit. Write the XML and nothing else.`;

/** One narrative: a facet of the piece, its own card, with its purpose, boxes and letters. */
export type RawNarrative = { purpose: string; nodes: Record<string, unknown>[]; letters: Record<string, unknown>[] };
type Raw = { narratives: RawNarrative[]; glance: string; proposals: { about: string; says: string }[] };

const LETTERS: Record<string, { one: string[]; many: string[] }> = {
  story: { one: ["from", "to"], many: [] },
  return: { one: ["from", "to"], many: [] },
  bus: { one: ["from"], many: ["to"] },
  fork: { one: ["from"], many: ["to"] },
  y: { one: ["to"], many: ["from"] },
  describe: { one: ["of"], many: ["by"] },
  aside: { one: ["of"], many: ["by"] },
  steps: { one: ["of"], many: ["steps"] },
  versus: { one: ["a", "b"], many: [] },
};
const IN_NARRATIVE = new Set([...Object.keys(LETTERS), "box", "axis", "correspond", "hole"]);

const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "", preserveOrder: true, trimValues: true, textNodeName: "#text" });

type Node = Record<string, unknown> & { ":@"?: Record<string, string> };
const nameOf = (n: Node) => Object.keys(n).find((k) => k !== ":@")!;
const kids = (n: Node) => (n[nameOf(n)] as Node[]) ?? [];
const textOf = (n: Node): string =>
  kids(n)
    .map((k) => (nameOf(k) === "#text" ? String(k["#text"]) : textOf(k)))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();

/** The map's XML out of a reply that may have words or a code fence around it. */
export function xmlIn(reply: string): string {
  const a = reply.indexOf("<map");
  const b = reply.lastIndexOf("</map>");
  return a >= 0 && b > a ? reply.slice(a, b + 6) : reply.trim();
}

/**
 * Reads a map's markup: the problems with its form (each said so the model can fix it), and what it says, in the
 * shape the boxes are kept in. Checks only form and references; the language's rules are drawingFaults'.
 */
export function readMarkup(reply: string): { problems: string[]; raw: Raw | null } {
  const xml = xmlIn(reply);
  const ok = XMLValidator.validate(xml);
  if (ok !== true) return { problems: [`the XML isn't well-formed: ${ok.err.msg} (line ${ok.err.line})`], raw: null };
  const top = (parser.parse(xml) as Node[]).filter((n) => nameOf(n) !== "#text" && nameOf(n) !== "?xml");
  if (top.length !== 1 || nameOf(top[0]) !== "map") return { problems: ["everything goes inside one <map> element"], raw: null };
  const problems: string[] = [];
  const raw: Raw = { narratives: [], glance: "", proposals: [] };
  for (const el of kids(top[0]).filter((n) => nameOf(n) !== "#text")) {
    const tag = nameOf(el);
    const a = el[":@"] ?? {};
    if (tag === "glance") raw.glance = textOf(el);
    else if (tag === "propose") raw.proposals.push({ about: a.about ?? "", says: textOf(el) });
    else if (tag === "narrative") {
      const n = readNarrative(el, raw.narratives.length + 1);
      problems.push(...n.problems);
      raw.narratives.push(n.narrative);
    } else if (IN_NARRATIVE.has(tag)) problems.push(`<${tag}> is outside a narrative: boxes and letters go inside a <narrative purpose="…">`);
    else problems.push(`<${tag}> isn't a letter of the language; if a relation needs a letter that isn't here, say so in <propose>`);
  }
  if (!raw.narratives.length) problems.push(`the map has no <narrative purpose="…">`);
  return { problems, raw };
}

/** One narrative's boxes and letters; its problems say which narrative they're in. */
function readNarrative(nar: Node, k: number): { problems: string[]; narrative: RawNarrative } {
  const purpose = (nar[":@"]?.purpose ?? "").trim();
  const where = purpose ? `in the narrative "${purpose}"` : `in narrative ${k}`;
  const problems: string[] = [];
  const say = (p: string) => problems.push(`${where}: ${p}`);
  if (!purpose) say(`a <narrative> needs purpose="…": what this card is for`);
  const out: RawNarrative = { purpose, nodes: [], letters: [] };
  const els = kids(nar).filter((n) => nameOf(n) !== "#text");
  const ids = new Set<string>();
  for (const el of els) {
    if (nameOf(el) !== "box") continue;
    const a = el[":@"] ?? {};
    if (!a.id || !a.name) say(`a <box> needs an id and a name: ${JSON.stringify(a)}`);
    else if (ids.has(a.id)) say(`two boxes have the id "${a.id}"; each box's id is its own`);
    else (ids.add(a.id), out.nodes.push({ id: a.id, name: a.name, says: textOf(el), quote: a.quote ?? "" }));
  }
  const refs = (el: string, attr: string, v: string | undefined, many: boolean): string[] => {
    const list = (v ?? "").split(/[\s,]+/).filter(Boolean);
    if (!list.length) say(`<${el}> needs ${attr}="…"`);
    else if (!many && list.length > 1) say(`<${el}> ${attr}="${v}" names one box, not several`);
    for (const id of list) if (!ids.has(id)) say(`<${el}> ${attr}="${v}": there's no box with the id "${id}" in this narrative`);
    return list;
  };
  for (const el of els) {
    const tag = nameOf(el);
    const a = el[":@"] ?? {};
    if (!IN_NARRATIVE.has(tag)) {
      say(tag === "narrative" || tag === "glance" || tag === "propose" ? `<${tag}> goes directly in <map>, not inside a narrative` : `<${tag}> isn't a letter of the language; if a relation needs a letter that isn't here, say so in <propose>`);
      continue;
    }
    if (tag === "box") continue;
    if (tag === "hole") out.letters.push({ letter: "hole", between: (a.between ?? "").split(/\s+/).filter(Boolean), says: textOf(el) });
    else if (tag === "axis") {
      const at = kids(el)
        .filter((x) => nameOf(x) === "at")
        .map((x) => ({ node: x[":@"]?.box ?? "", when: x[":@"]?.when ?? "" }));
      for (const x of at) if (!ids.has(x.node)) say(`<axis><at box="${x.node}">: there's no box with that id in this narrative`);
      if (!at.length) say(`<axis> holds <at box="…" when="…"/> for each box it places in time`);
      out.letters.push({ letter: "axis", at });
    } else if (tag === "correspond") {
      const pairs = kids(el)
        .filter((x) => nameOf(x) === "pair")
        .map((x) => [x[":@"]?.a ?? "", x[":@"]?.b ?? ""]);
      for (const p of pairs) for (const id of p) if (!ids.has(id)) say(`<correspond><pair>: there's no box with the id "${id}" in this narrative`);
      if (!pairs.length) say(`<correspond> holds a <pair a="…" b="…"/> for each pair`);
      out.letters.push({ letter: "correspond", pairs, because: textOf(el) });
    } else {
      const spec = LETTERS[tag];
      const l: Record<string, unknown> = { letter: tag, because: textOf(el).replace(/^because\s*:\s*/i, "") };
      for (const k2 of spec.one) l[k2] = refs(tag, k2, a[k2], false)[0];
      for (const k2 of spec.many) l[k2] = refs(tag, k2, a[k2], true);
      if (tag === "y" && (l.from as string[]).length < 2) say(`<y> joins several into one: from="…" names two or more boxes`);
      out.letters.push(l);
    }
  }
  if (!out.nodes.length) say("it has no <box>");
  return { problems, narrative: out };
}

/**
 * The narratives in markup still being written: everything up to the last element finished, closed off, so a
 * map is drawn as it's written (and redrawn as it grows). Its problems aren't counted: it isn't finished.
 */
export function sketchOf(soFar: string): RawNarrative[] {
  const a = soFar.indexOf("<map");
  if (a < 0) return [];
  let x = soFar.slice(a);
  const last = [...x.matchAll(/<\/[a-z]+>|\/>/g)].at(-1);
  if (!last) return [];
  x = x.slice(0, last.index! + last[0].length);
  for (const tag of ["correspond", "axis", "narrative"]) {
    const open = (x.match(new RegExp(`<${tag}[\\s>]`, "g")) ?? []).length;
    const shut = (x.match(new RegExp(`</${tag}>`, "g")) ?? []).length;
    if (open > shut) x += `</${tag}>`;
  }
  if (!x.includes("</map>")) x += "</map>";
  return readMarkup(x).raw?.narratives ?? [];
}

const attr = (v: string) => v.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
const body = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;");

/**
 * A map as it stands, written back as markup, for the model to work from when it revises it (server/revise.ts).
 * Letters' quotes aren't kept once a map is drawn, so they're written empty: the revision supplies them.
 */
export function markupOf(s: Spelling): string {
  const ids = (v: string[]) => v.join(" ");
  const letter = (l: Letter): string => {
    switch (l.letter) {
      case "story":
      case "return":
        return `<${l.letter} from="${l.from}" to="${l.to}"></${l.letter}>`;
      case "bus":
      case "fork":
        return `<${l.letter} from="${l.from}" to="${ids(l.to)}"></${l.letter}>`;
      case "y":
        return `<y from="${ids(l.from)}" to="${l.to}"></y>`;
      case "describe":
      case "aside":
        return `<${l.letter} of="${l.of}" by="${ids(l.by)}"></${l.letter}>`;
      case "steps":
        return `<steps of="${l.of}" steps="${ids(l.steps)}"></steps>`;
      case "versus":
        return `<versus a="${l.a}" b="${l.b}"></versus>`;
      case "axis":
        return `<axis>${l.at.map((a) => `<at box="${a.node}" when="${attr(a.when)}"/>`).join("")}</axis>`;
      case "correspond":
        return `<correspond>${l.pairs.map(([a, b]) => `<pair a="${a}" b="${b}"/>`).join("")}</correspond>`;
      case "hole":
        return `<hole between="${ids(l.between)}">${body(l.says)}</hole>`;
    }
  };
  return [
    `<map>`,
    `  <glance>${body(s.glance)}</glance>`,
    `  <narrative purpose="${attr(s.purpose ?? "")}">`,
    ...s.nodes.map((n) => `    <box id="${n.id}" name="${attr(n.name)}">${body(n.says)}</box>`),
    ...s.letters.map((l) => `    ${letter(l)}`),
    `  </narrative>`,
    `</map>`,
  ].join("\n");
}
