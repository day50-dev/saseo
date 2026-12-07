// A paper's map as logic, not page order: each link the paper states as a line from what is needed to
// what it's needed for, and the linked chunks in layers, each below everything it rests on.
import type { ChunkLink, ChunkMap } from "./canvas.ts";

/** A link as drawn: from what comes first in the logic to what it leads to, and what the line says. */
export interface Edge {
  up: string;
  down: string;
  word: string;
  why: string;
  contrast: boolean;
}

/** Each relation as a line pointing from what is needed to what it's needed for. */
export function edgeOf(l: ChunkLink): Edge {
  const e = (up: string, down: string, word: string, contrast = false) => ({ up, down, word, why: l.why, contrast });
  switch (l.kind) {
    case "proves":
      return e(l.from, l.to, "proves");
    case "depends on":
      return e(l.to, l.from, "used by");
    case "example of":
      return e(l.to, l.from, "special case");
    case "part of":
      return e(l.from, l.to, "part of");
    case "causes":
      return e(l.from, l.to, "leads to");
    case "contrasts with":
      return e(l.from, l.to, "vs", true);
  }
}

/**
 * The connected chunks in layers, each below everything it rests on, ordered within a layer to sit
 * under what leads into them; and the chunks nothing connects, in the paper's order.
 */
export function layersOf(map: ChunkMap): { layers: string[][]; edges: Edge[]; alone: string[] } {
  const edges = map.links.map(edgeOf);
  const order = new Map(map.chunks.map((c, i) => [c.id, i]));
  const linked = new Set(edges.flatMap((e) => [e.up, e.down]));
  const above = new Map<string, string[]>();
  for (const e of edges) if (!e.contrast) above.set(e.down, [...(above.get(e.down) ?? []), e.up]);
  // Longest path from the top; a cycle (the paper calling two things each other's case) is cut at a depth.
  const level = new Map<string, number>();
  const depth = (id: string, seen: Set<string>): number => {
    if (level.has(id)) return level.get(id)!;
    if (seen.has(id)) return 0;
    seen.add(id);
    const d = Math.max(-1, ...(above.get(id) ?? []).map((u) => depth(u, seen))) + 1;
    seen.delete(id);
    level.set(id, d);
    return d;
  };
  const ids = [...linked].sort((a, b) => order.get(a)! - order.get(b)!);
  for (const id of ids) depth(id, new Set());
  const layers: string[][] = [];
  for (const id of ids) (layers[level.get(id)!] ??= []).push(id);
  // Each layer under what leads into it: by where its parents sit, then the paper's order.
  const at = new Map<string, number>();
  layers.forEach((row, r) => {
    if (r > 0) {
      const pull = (id: string) => {
        const ps = (above.get(id) ?? []).filter((u) => at.has(u));
        return ps.length ? ps.reduce((n, u) => n + at.get(u)!, 0) / ps.length : Infinity;
      };
      row.sort((a, b) => pull(a) - pull(b) || order.get(a)! - order.get(b)!);
    }
    row.forEach((id, i) => at.set(id, (i + 0.5) / row.length));
  });
  const alone = map.chunks.filter((c) => !linked.has(c.id)).map((c) => c.id);
  return { layers: layers.filter(Boolean), edges, alone };
}

/**
 * A paper's spine as far as the reader has opened it: its main result on top, what it rests on under
 * it (the routes to it first), and under each opened result what that rests on. A result the paper
 * says two others use is shown once, at its first place. Also: how many of each result's supports are
 * still folded, the statements nothing leads to the main result from, and the prose around it.
 */
export function spineView(
  map: ChunkMap,
  opened: Set<string>,
): {
  layers: string[][];
  /** Each shown result's supports that are drawn under it (a result two others use is drawn under the first). */
  kids: Map<string, string[]>;
  edges: { used: string; by: string; word: string; why: string }[];
  folded: Map<string, number>;
  off: string[];
  around: string[];
} {
  const order = new Map(map.chunks.map((c, i) => [c.id, i]));
  const uses = new Map<string, string[]>();
  for (const l of map.links) if (l.kind === "depends on") uses.set(l.from, [...(uses.get(l.from) ?? []), l.to]);
  for (const [k, v] of uses) uses.set(k, v.sort((a, b) => order.get(a)! - order.get(b)!));
  const main = map.main!;
  const depth = new Map<string, number>([[main, 0]]);
  const kids = new Map<string, string[]>();
  const queue = [main];
  while (queue.length) {
    const x = queue.shift()!;
    if (x !== main && !opened.has(x)) continue;
    for (const u of uses.get(x) ?? [])
      if (!depth.has(u)) {
        depth.set(u, depth.get(x)! + 1);
        kids.set(x, [...(kids.get(x) ?? []), u]);
        queue.push(u);
      }
  }
  const layers: string[][] = [];
  for (const [id, d] of depth) (layers[d] ??= []).push(id);
  // Under what leads to them: by where the result that uses them sits, then the paper's order.
  const at = new Map<string, number>();
  layers.forEach((row, r) => {
    if (r > 0) {
      const pull = (id: string) => {
        const by = [...depth.keys()].filter((x) => at.has(x) && (uses.get(x) ?? []).includes(id));
        return by.length ? Math.min(...by.map((x) => at.get(x)!)) : Infinity;
      };
      row.sort((a, b) => pull(a) - pull(b) || order.get(a)! - order.get(b)!);
    }
    row.forEach((id, i) => at.set(id, r * 1000 + i));
  });
  const routes = new Map((map.routes ?? []).map((r) => [r.via, r.name]));
  const edges = map.links
    .filter((l) => l.kind === "depends on" && depth.has(l.from) && depth.has(l.to))
    .map((l) => ({ used: l.to, by: l.from, word: l.from === main && routes.has(l.to) ? routes.get(l.to)! : "", why: l.why }));
  const folded = new Map<string, number>();
  for (const id of depth.keys()) {
    const hidden = (uses.get(id) ?? []).filter((u) => !depth.has(u)).length;
    const all = (uses.get(id) ?? []).length;
    if (id !== main && all) folded.set(id, opened.has(id) ? 0 : hidden || all);
  }
  // Everything the main result rests on, however deep: the rest of the paper's statements are "off" the spine.
  const reach = new Set([main]);
  const walk = [main];
  while (walk.length) for (const u of uses.get(walk.pop()!) ?? []) if (!reach.has(u)) (reach.add(u), walk.push(u));
  const off = map.chunks.filter((c) => c.role !== "context" && !reach.has(c.id)).map((c) => c.id);
  const around = map.chunks.filter((c) => c.role === "context").map((c) => c.id);
  return { layers: layers.filter(Boolean), kids, edges, folded, off, around };
}
