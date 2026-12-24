// Tidy up, by the links the canvas already has: a card opened from another goes to its right, in the order they were
// (top to bottom), with room for the lines between; a card on how two things relate goes centered under the two; then
// nothing overlaps (whatever does goes down past what's above it). What the learner placed by hand stays put, and
// what hangs from it is laid out from where it is.

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface TidyNode {
  id: string;
  /** The card or picture it was opened from, if any. */
  parent?: string;
  /** For a card on how two things relate: the two. */
  relates?: [string, string];
  /** Placed by the learner: not moved. */
  pinned?: boolean;
}

/** Room for the line from a card into what was opened from it. */
export const TIDY_ACROSS = 120;
/** Between cards one above the other. */
export const TIDY_DOWN = 40;
/** Between two things and the card on how they relate, under them. */
export const TIDY_UNDER = 80;

export function tidyLayout(boxes: Map<string, Box>, nodes: TidyNode[]): Map<string, Box> {
  const pos = new Map([...boxes].map(([id, b]) => [id, { ...b }]));
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const isRelation = (n: TidyNode | undefined) => Boolean(n?.relates && n.relates.every((r) => pos.has(r)));
  const movable = (id: string) => {
    const n = byId.get(id);
    return Boolean(n && !n.pinned && pos.has(id));
  };
  // Who hangs from whom: only what's free to move, opened from something on the canvas.
  const kids = new Map<string, string[]>();
  for (const n of nodes) {
    if (!movable(n.id) || isRelation(n) || !n.parent || !pos.has(n.parent) || n.parent === n.id) continue;
    kids.set(n.parent, [...(kids.get(n.parent) ?? []), n.id]);
  }
  // In the order they are now, top to bottom: the order their lines leave the card in, near enough.
  for (const list of kids.values()) list.sort((a, b) => pos.get(a)!.y - pos.get(b)!.y || pos.get(a)!.x - pos.get(b)!.x);

  const placed = new Set<string>();
  /** Lays out what hangs from `id` to its right; returns the bottom of it all. */
  const hang = (id: string): number => {
    placed.add(id);
    const me = pos.get(id)!;
    let bottom = me.y + me.h;
    let y = me.y;
    for (const k of kids.get(id) ?? []) {
      if (placed.has(k)) continue;
      const b = pos.get(k)!;
      b.x = me.x + me.w + TIDY_ACROSS;
      b.y = y;
      const end = hang(k);
      y = end + TIDY_DOWN;
      bottom = Math.max(bottom, end);
    }
    return bottom;
  };
  const hangingFrom = new Set([...kids.values()].flat());
  const roots = [...pos.keys()].filter((id) => !hangingFrom.has(id) && !isRelation(byId.get(id))).sort((a, b) => pos.get(a)!.y - pos.get(b)!.y || pos.get(a)!.x - pos.get(b)!.x);
  for (const r of roots) hang(r);

  // How two things relate: centered under the two, past the lower of them.
  const relations = nodes.filter((n) => isRelation(n) && movable(n.id)).sort((a, b) => pos.get(a.id)!.y - pos.get(b.id)!.y);
  for (const n of relations) {
    const [a, b] = n.relates!.map((r) => pos.get(r)!);
    const me = pos.get(n.id)!;
    me.x = Math.round((a.x + a.w / 2 + b.x + b.w / 2) / 2 - me.w / 2);
    me.y = Math.max(a.y + a.h, b.y + b.h) + TIDY_UNDER;
    hang(n.id);
  }

  // Then nothing overlaps: top to bottom, whatever overlaps something above it goes down past it, and so does
  // everything that hangs from it (it keeps its place beside what it came from).
  const below = (id: string, seen = new Set<string>()): string[] => {
    if (seen.has(id)) return [];
    seen.add(id);
    return [id, ...(kids.get(id) ?? []).flatMap((k) => below(k, seen))];
  };
  for (let pass = 0; pass < 2000; pass++) {
    const order = [...pos.entries()].sort((p, q) => p[1].y - q[1].y || p[1].x - q[1].x);
    let fixed = false;
    outer: for (let i = 0; i < order.length; i++)
      for (let j = i + 1; j < order.length; j++) {
        const [, a] = order[i];
        const [bid, b] = order[j];
        if (a.x < b.x + b.w && b.x < a.x + a.w && b.y < a.y + a.h + TIDY_DOWN && movable(bid)) {
          const dy = a.y + a.h + TIDY_DOWN - b.y;
          for (const m of below(bid)) if (movable(m)) pos.get(m)!.y += dy;
          fixed = true;
          break outer;
        }
      }
    if (!fixed) break;
  }
  return pos;
}
