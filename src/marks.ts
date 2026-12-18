// Marks the words in a card that have already been explained (or are being explained right now),
// so a selection leaves a visible trace where it was made. Uses the CSS Custom Highlight API, which
// paints ranges without touching the DOM React owns; browsers without it just show no marks.

type Kind = "explained" | "explaining" | "highlighted";

/** Words in a card that have a card of their own: where they are (the piece, when known) and that card. */
export interface MarkFor {
  /** The card that explains them; "" while it's still on its way. */
  id: string;
  text: string;
  piece?: string;
}
type Link = { range: Range; id: string };

const owned = new Map<string, Record<Kind, Range[]>>();
const links = new Map<string, Link[]>();

function repaint(kind: Kind) {
  const reg = (CSS as unknown as { highlights?: Map<string, unknown> }).highlights;
  const H = (window as unknown as { Highlight?: new (...r: Range[]) => unknown }).Highlight;
  if (!reg || !H) return;
  const all = [...owned.values()].flatMap((o) => o[kind]);
  if (all.length) reg.set(kind, new H(...all));
  else reg.delete(kind);
}

/** The text under `roots` as one lowercase string with whitespace collapsed, and where each character came from. */
function flatten(roots: (Element | null)[]): { flat: string; from: { node: Text; at: number }[] } {
  const nodes: Text[] = [];
  for (const root of roots) {
    if (!root) continue;
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      // Rendered formulas don't read as their source; skip them.
      acceptNode: (n) => ((n.parentElement?.closest(".katex, button, .descend, .descend-wrap") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT)),
    });
    for (let n = walk.nextNode(); n; n = walk.nextNode()) nodes.push(n as Text);
  }
  let flat = "";
  const from: { node: Text; at: number }[] = [];
  for (const node of nodes) {
    const s = node.data;
    for (let i = 0; i < s.length; i++) {
      const space = /\s/.test(s[i]);
      if (space && (flat.endsWith(" ") || flat === "")) continue;
      flat += space ? " " : s[i].toLowerCase();
      from.push({ node, at: i });
    }
    if (!flat.endsWith(" ") && flat) {
      // Text nodes in different blocks still read as separate words.
      flat += " ";
      from.push({ node, at: s.length });
    }
  }
  return { flat, from };
}

function rangeOf(from: { node: Text; at: number }[], i: number, length: number): Range {
  const a = from[i];
  const b = from[i + length - 1];
  const r = document.createRange();
  r.setStart(a.node, a.at);
  r.setEnd(b.node, Math.min(b.at + 1, b.node.length));
  return r;
}

/** Every place the words appear under `roots`, in document order, ignoring case and differences in whitespace. */
export function findAll(roots: (Element | null)[], words: string, limit = 2000): Range[] {
  const p = words.replace(/\s+/g, " ").trim().toLowerCase();
  if (!p) return [];
  const { flat, from } = flatten(roots);
  const out: Range[] = [];
  for (let i = flat.indexOf(p); i >= 0 && out.length < limit; i = flat.indexOf(p, i + p.length)) out.push(rangeOf(from, i, p.length));
  return out;
}

/** Finds the first place each phrase appears in the text under `roots`, ignoring differences in whitespace. */
export function findPhrases(roots: (Element | null)[], phrases: string[]): Range[] {
  const { flat, from } = flatten(roots);
  const ranges: Range[] = [];
  for (const phrase of phrases) {
    const p = phrase.replace(/\s+/g, " ").trim().toLowerCase();
    if (p.length < 2) continue;
    const i = flat.indexOf(p);
    if (i < 0) continue;
    ranges.push(rangeOf(from, i, p.length));
  }
  return ranges;
}

/**
 * Finds each mark's words: in its piece when the mark says which (the first piece of that key
 * holding them), else anywhere in the card, as older cards are matched. Each found range links to
 * the card that explains it.
 */
export function findMarks(roots: (Element | null)[], marks: MarkFor[]): Link[] {
  const out: Link[] = [];
  for (const m of marks) {
    const scope = m.piece ? roots.flatMap((r) => (r ? Array.from(r.querySelectorAll(`[data-a="${m.piece}"]`)) : [])) : [];
    let found: Range[] = [];
    for (const el of scope) if ((found = findPhrases([el], [m.text])).length) break;
    if (!found.length) found = findPhrases(roots, [m.text]);
    if (found.length) out.push({ range: found[0], id: m.id });
  }
  return out;
}

/** The card a mark at this point on the screen links to, if any. */
export function linkAt(owner: string, x: number, y: number): string | undefined {
  for (const l of links.get(owner) ?? []) {
    if (!l.id) continue;
    for (const r of Array.from(l.range.getClientRects())) if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return l.id;
  }
  return undefined;
}

/**
 * Where on a card the words that `child` explains are: a box in the card's own units, from its
 * top-left (so it holds at any zoom). Null when they aren't found there.
 */
/** Where each spot was last found, by card and the card it led to: kept for when the card's words aren't built (far out,
 * a card is bare), as long as the card is the same width. */
const lastSpot = new Map<string, { w: number; at: { x: number; y: number; w: number; h: number } }>();

export function markSpot(owner: string, child: string): { x: number; y: number; w: number; h: number } | null {
  const el = document.querySelector<HTMLElement>(`.card-item[data-card-id="${CSS.escape(owner)}"]`);
  if (!el) return null;
  const key = `${owner}>${child}`;
  const kept = lastSpot.get(key);
  const l = links.get(owner)?.find((k) => k.id === child);
  const r = l?.range.getBoundingClientRect();
  const c = el.getBoundingClientRect();
  if (!l || !r || !c.width || (!r.width && !r.height)) return kept && kept.w === el.offsetWidth ? kept.at : null;
  const k = el.offsetWidth / c.width;
  const at = { x: (r.left - c.left) * k, y: (r.top - c.top) * k, w: r.width * k, h: r.height * k };
  lastSpot.set(key, { w: el.offsetWidth, at });
  return at;
}

/** Sets the marks one card owns, and what each links to. */
export function setMarks(owner: string, marks: Record<"explained" | "explaining", Link[]> & { highlighted?: Range[] }) {
  links.set(owner, [...marks.explained, ...marks.explaining]);
  owned.set(owner, { explained: marks.explained.map((l) => l.range), explaining: marks.explaining.map((l) => l.range), highlighted: marks.highlighted ?? [] });
  repaint("explained");
  repaint("explaining");
  repaint("highlighted");
}

export function clearMarks(owner: string) {
  owned.delete(owner);
  links.delete(owner);
  repaint("explained");
  repaint("explaining");
  repaint("highlighted");
}
