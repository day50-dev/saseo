// A paper's map as shapes, not lines with words on them. What a result is built from are its parts,
// side by side over a Y into it (one alone: a story arrow into it); a special case hangs off its
// general statement on an aside bend; two ways to the main result are a fork. So the map is a tree:
// each result over what it rests on, opened a result at a time. A result two others rest on is drawn
// under the first; nothing is joined by a line that says what it means.
import type { ChunkMap } from "./canvas.ts";

/** What each chunk rests on (its parts, in the paper's order), and the special cases of each. */
export function restsOn(map: ChunkMap): { parts: Map<string, string[]>; cases: Map<string, string[]> } {
  const order = new Map(map.chunks.map((c, i) => [c.id, i]));
  const parts = new Map<string, string[]>();
  const cases = new Map<string, string[]>();
  const add = (m: Map<string, string[]>, k: string, v: string) => {
    if (k === v || !order.has(k) || !order.has(v) || m.get(k)?.includes(v)) return;
    m.set(k, [...(m.get(k) ?? []), v]);
  };
  for (const l of map.links) {
    if (l.kind === "depends on") add(parts, l.from, l.to);
    // A proof, a piece, a cause: each is what the other is built from.
    else if (l.kind === "proves" || l.kind === "part of" || l.kind === "causes") add(parts, l.to, l.from);
    else if (l.kind === "example of") add(cases, l.to, l.from);
  }
  for (const m of [parts, cases]) for (const [k, v] of m) m.set(k, v.sort((a, b) => order.get(a)! - order.get(b)!));
  return { parts, cases };
}

export interface ShapeTree {
  /** The results drawn at the top, each over what it rests on. */
  roots: string[];
  /** A main result reached two or more ways: a fork from it into a column per way. */
  fork: { main: string; ways: { name: string; via: string }[] } | null;
  /** Each shown result's parts and cases that are drawn with it, as far as it's opened. */
  parts: Map<string, string[]>;
  cases: Map<string, string[]>;
  /** How many of a result's parts and cases are folded away; 0 when it's open. */
  folded: Map<string, number>;
  /** The paper's statements nothing ties into the map; and the prose around it. */
  off: string[];
  around: string[];
}

/** The tree as far as the reader has opened it. */
export function shapeTree(map: ChunkMap, opened: Set<string>): ShapeTree {
  const order = new Map(map.chunks.map((c, i) => [c.id, i]));
  const all = restsOn(map);
  const around = map.chunks.filter((c) => c.role === "context").map((c) => c.id);
  const ways = map.main ? (map.routes ?? []).filter((r) => order.has(r.via)) : [];
  const fork = map.main && ways.length >= 2 ? { main: map.main, ways } : null;
  let roots: string[];
  if (fork) roots = fork.ways.map((w) => w.via);
  else if (map.main) roots = [map.main];
  else {
    // Without a main result: every linked chunk nothing else rests on, in the paper's order.
    const under = new Set([...all.parts.values(), ...all.cases.values()].flat());
    const linked = new Set([...all.parts.keys(), ...all.cases.keys(), ...under]);
    roots = map.chunks.filter((c) => linked.has(c.id) && !under.has(c.id)).map((c) => c.id);
  }
  const shown = new Set(fork ? [fork.main, ...roots] : roots);
  const parts = new Map<string, string[]>();
  const cases = new Map<string, string[]>();
  const folded = new Map<string, number>();
  const queue = [...roots];
  while (queue.length) {
    const x = queue.shift()!;
    const ps = (all.parts.get(x) ?? []).filter((p) => !shown.has(p));
    const cs = (all.cases.get(x) ?? []).filter((c) => !shown.has(c));
    if (!ps.length && !cs.length) continue;
    if (!opened.has(x)) {
      folded.set(x, ps.length + cs.length);
      continue;
    }
    folded.set(x, 0);
    for (const p of ps) shown.add(p);
    for (const c of cs) shown.add(c);
    if (ps.length) parts.set(x, ps);
    if (cs.length) cases.set(x, cs);
    queue.push(...ps, ...cs);
  }
  // Everything reachable from the top, however deep: the rest of the paper's statements are off the map.
  const reach = new Set(fork ? [fork.main, ...roots] : roots);
  const walk = [...reach];
  while (walk.length) {
    const x = walk.pop()!;
    for (const y of [...(all.parts.get(x) ?? []), ...(all.cases.get(x) ?? [])]) if (!reach.has(y)) (reach.add(y), walk.push(y));
  }
  const off = map.chunks.filter((c) => c.role !== "context" && !reach.has(c.id)).map((c) => c.id);
  off.sort((a, b) => order.get(a)! - order.get(b)!);
  return { roots, fork, parts, cases, folded, off, around };
}
