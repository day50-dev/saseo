// A map as markup: what the model writes, checked here by code (no model), what fails sent back to it to fix, and
// once valid turned into the boxes and letters kept today and thrown away (docs/spec.html, "Grammar": classic MVC;
// the markup is only the exchange). Rules of the language are checked by drawingFaults (server/spelling.ts).

import { XMLParser, XMLValidator } from "fast-xml-parser";

/** How a map is written, as the model is told it. */
export const MARKUP_FORM = `Write the map as XML, one element per box and per letter, inside <map>:
<map>
  <glance>one sentence: its shape from far back</glance>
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
  <propose about="the rule or letter">what didn't fit, and what you'd propose</propose>
</map>
Inside each letter goes its "because": words copied exactly from the notes' quotes that state it, with no label
before them (for a shape seen across the whole, a few quoted words from each side, separated by " / "). Several
boxes in one attribute are separated by spaces. Use only the letters this piece needs; leave out <propose>
when everything fit. Write the XML and nothing else.`;

type Raw = { nodes: Record<string, unknown>[]; letters: Record<string, unknown>[]; glance: string; proposals: { about: string; says: string }[] };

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
const KNOWN = new Set([...Object.keys(LETTERS), "glance", "box", "axis", "correspond", "hole", "propose"]);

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
  const raw: Raw = { nodes: [], letters: [], glance: "", proposals: [] };
  const els = kids(top[0]).filter((n) => nameOf(n) !== "#text");
  const ids = new Set<string>();
  for (const el of els) {
    if (nameOf(el) !== "box") continue;
    const a = el[":@"] ?? {};
    if (!a.id || !a.name) problems.push(`a <box> needs an id and a name: ${JSON.stringify(a)}`);
    else if (ids.has(a.id)) problems.push(`two boxes have the id "${a.id}"; each box's id is its own`);
    else (ids.add(a.id), raw.nodes.push({ id: a.id, name: a.name, says: textOf(el), quote: a.quote ?? "" }));
  }
  const refs = (el: string, attr: string, v: string | undefined, many: boolean): string[] => {
    const list = (v ?? "").split(/[\s,]+/).filter(Boolean);
    if (!list.length) problems.push(`<${el}> needs ${attr}="…"`);
    else if (!many && list.length > 1) problems.push(`<${el}> ${attr}="${v}" names one box, not several`);
    for (const id of list) if (!ids.has(id)) problems.push(`<${el}> ${attr}="${v}": there's no box with the id "${id}"`);
    return list;
  };
  for (const el of els) {
    const tag = nameOf(el);
    const a = el[":@"] ?? {};
    if (!KNOWN.has(tag)) {
      problems.push(`<${tag}> isn't a letter of the language; if a relation needs a letter that isn't here, say so in <propose>`);
      continue;
    }
    if (tag === "box") continue;
    if (tag === "glance") raw.glance = textOf(el);
    else if (tag === "propose") raw.proposals.push({ about: a.about ?? "", says: textOf(el) });
    else if (tag === "hole") raw.letters.push({ letter: "hole", between: (a.between ?? "").split(/\s+/).filter(Boolean), says: textOf(el) });
    else if (tag === "axis") {
      const at = kids(el)
        .filter((k) => nameOf(k) === "at")
        .map((k) => ({ node: k[":@"]?.box ?? "", when: k[":@"]?.when ?? "" }));
      for (const x of at) if (!ids.has(x.node)) problems.push(`<axis><at box="${x.node}">: there's no box with that id`);
      if (!at.length) problems.push(`<axis> holds <at box="…" when="…"/> for each box it places in time`);
      raw.letters.push({ letter: "axis", at });
    } else if (tag === "correspond") {
      const pairs = kids(el)
        .filter((k) => nameOf(k) === "pair")
        .map((k) => [k[":@"]?.a ?? "", k[":@"]?.b ?? ""]);
      for (const p of pairs) for (const id of p) if (!ids.has(id)) problems.push(`<correspond><pair>: there's no box with the id "${id}"`);
      if (!pairs.length) problems.push(`<correspond> holds a <pair a="…" b="…"/> for each pair`);
      raw.letters.push({ letter: "correspond", pairs, because: textOf(el) });
    } else {
      const spec = LETTERS[tag];
      const l: Record<string, unknown> = { letter: tag, because: textOf(el).replace(/^because\s*:\s*/i, "") };
      for (const k of spec.one) l[k] = refs(tag, k, a[k], false)[0];
      for (const k of spec.many) l[k] = refs(tag, k, a[k], true);
      if (tag === "y" && (l.from as string[]).length < 2) problems.push(`<y> joins several into one: from="…" names two or more boxes`);
      raw.letters.push(l);
    }
  }
  if (!raw.nodes.length) problems.push("the map has no <box>");
  return { problems, raw };
}
