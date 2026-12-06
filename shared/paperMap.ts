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
