// Cluster charts: many things (the projects in a thread, the papers in a field, the items in a list) sorted
// into the kinds they fall into, for a large population, where seeing the clumps helps. A chart, not the
// shape language (AXIOMS 14d): each point is one of the things, placed by what it means (its embedding,
// flattened to two dimensions), colored by the group the model put it in.
//
// The model does the judging (which things the reader means, and how they divide, by the reader's lens);
// the code does the mechanics (reading a long text in pieces, the embeddings, the layout).
import type { ClusterChart } from "../shared/canvas.ts";
import { loadConfig } from "./config.ts";
import { chatJson } from "./llm.ts";
import { embed } from "./passages.ts";

const PIECE = 40_000;

const EXTRACT = `A reader on a study canvas asked for a cluster chart: many things, sorted into the kinds they fall into.
You get part of the material, and what they asked. List every one of the things they mean that appears in this part (in a
thread of people describing their projects, each project; in a list of papers, each paper), as written there, none left out
and none made up. Leave out the rest (replies, questions, asides, people talking about someone else's thing).
For each: its name (what it's called; or, unnamed, a few words saying what it is), one plain sentence saying what it is,
and its link when the material gives one.
Return JSON only: {"items": [{"name": "...", "what": "...", "url": "..." or null}]}`;

const GROUP = `A reader on a study canvas asked for a cluster chart: many things, sorted into the kinds they fall into.
You get what they asked, and the things, numbered. Divide them into the groups that answer it, by the lens they gave
(what the things do, who they're for, how they're made...; when they gave none, what the things are). Between 4 and 12
groups, each named in a few plain words by what puts its members together, with one sentence on what they share. Every
thing in exactly one group. Also a short title for the chart, and a one-sentence caption saying what it shows.
Return JSON only: {"title": "...", "caption": "...", "groups": [{"name": "...", "note": "...", "items": [numbers]}]}`;

interface Found {
  name: string;
  what: string;
  url?: string;
}

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** A long text in pieces of about `size` characters, cut between paragraphs. */
function pieces(text: string, size = PIECE): string[] {
  const out: string[] = [];
  let at = 0;
  while (at < text.length) {
    let end = Math.min(text.length, at + size);
    if (end < text.length) {
      const cut = text.lastIndexOf("\n\n", end);
      if (cut > at + size / 2) end = cut;
    }
    out.push(text.slice(at, end));
    at = end;
  }
  return out;
}

/** Runs `f` over `xs`, `n` at a time, in order. */
async function inTurns<T, R>(xs: T[], n: number, f: (x: T, i: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(xs.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, xs.length) }, async () => {
      while (next < xs.length) {
        const i = next++;
        out[i] = await f(xs[i], i);
      }
    }),
  );
  return out;
}

export async function makeCluster(request: string, material: string, onStage?: (stage: "reading" | "writing") => void): Promise<ClusterChart> {
  const config = await loadConfig();
  // The things, read out of the material a piece at a time, so a long thread is read whole.
  onStage?.("reading");
  const parts = pieces(material);
  const said = await inTurns(parts, 4, (part, i) =>
    chatJson<{ items?: unknown }>(config.llm, [
      { role: "system", content: EXTRACT },
      { role: "user", content: `They asked for: ${request}\n\nPart ${i + 1} of ${parts.length} of the material:\n${part}` },
    ]).catch(() => ({ items: [] })),
  );
  const seen = new Set<string>();
  const items: Found[] = [];
  for (const r of said) {
    for (const raw of Array.isArray(r.items) ? r.items : []) {
      const o = (raw ?? {}) as Record<string, unknown>;
      const name = str(o.name);
      const key = name.toLowerCase();
      if (!name || seen.has(key)) continue;
      seen.add(key);
      const url = str(o.url);
      items.push({ name, what: str(o.what), ...(/^https?:\/\//.test(url) ? { url } : {}) });
    }
  }
  if (items.length < 3) throw new Error(`Found ${items.length ? `only ${items.length} things` : "nothing"} to cluster in it.`);

  onStage?.("writing");
  const listing = items.map((it, i) => `${i + 1}. ${it.name}: ${it.what}`).join("\n");
  const g = await chatJson<{ title?: unknown; caption?: unknown; groups?: unknown }>(config.llm, [
    { role: "system", content: GROUP },
    { role: "user", content: `They asked for: ${request}\n\nThe things:\n${listing}` },
  ]);
  const groups: ClusterChart["groups"] = [];
  const groupOf = new Array<number>(items.length).fill(-1);
  for (const raw of Array.isArray(g.groups) ? g.groups : []) {
    const o = (raw ?? {}) as Record<string, unknown>;
    const name = str(o.name);
    if (!name) continue;
    const gi = groups.length;
    groups.push({ name, note: str(o.note) });
    for (const n of Array.isArray(o.items) ? o.items : []) {
      const i = Number(n) - 1;
      if (Number.isInteger(i) && i >= 0 && i < items.length && groupOf[i] < 0) groupOf[i] = gi;
    }
  }
  // Anything the model left out of every group is still shown, as such.
  if (groupOf.some((x) => x < 0)) {
    groups.push({ name: "Not grouped", note: "Left out of every group." });
    for (let i = 0; i < groupOf.length; i++) if (groupOf[i] < 0) groupOf[i] = groups.length - 1;
  }

  // Placed by meaning, read through the reader's lens; without embeddings, by group alone.
  const lens = `Instruct: Represent this for grouping it by: ${request}\nQuery: `;
  let at: [number, number][] | null = null;
  try {
    const vecs = await inTurns(items, 8, (it) => embed(`${lens}${it.name}: ${it.what}`));
    if (vecs.every((v): v is number[] => Array.isArray(v))) at = tsne(vecs as number[][]);
  } catch (e) {
    console.warn("cluster embeddings:", (e as Error).message);
  }
  const placed = at ? "meaning" : "group";
  at ??= byGroup(groupOf, groups.length);
  return {
    title: str(g.title) || request,
    ...(str(g.caption) ? { caption: str(g.caption) } : {}),
    placed,
    groups,
    items: items.map((it, i) => ({ ...it, group: groupOf[i], x: at![i][0], y: at![i][1] })),
  };
}

/** A small seeded random, so the same things are laid out the same way each time. */
function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Into [0, 1] on both axes, keeping the shape (the longer side spans 0 to 1). */
function normalize(pts: [number, number][]): [number, number][] {
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const span = Math.max(x1 - x0, y1 - y0) || 1;
  const ox = (1 - (x1 - x0) / span) / 2;
  const oy = (1 - (y1 - y0) / span) / 2;
  return pts.map(([x, y]) => [ox + (x - x0) / span, oy + (y - y0) / span]);
}

/** Without meanings to place by: each group a clump of its own, the clumps spread round the chart. */
function byGroup(groupOf: number[], n: number): [number, number][] {
  const rand = seeded(7);
  return normalize(
    groupOf.map((g) => {
      const a = (2 * Math.PI * g) / Math.max(1, n);
      const r = Math.sqrt(rand()) * 0.12;
      const t = rand() * 2 * Math.PI;
      return [Math.cos(a) * 0.4 + r * Math.cos(t), Math.sin(a) * 0.4 + r * Math.sin(t)];
    }),
  );
}

/**
 * t-SNE (van der Maaten and Hinton, 2008), exact: things close in meaning end up close on the chart. Fine for the
 * few hundred things a chart holds.
 */
export function tsne(vecs: number[][], iterations = 600): [number, number][] {
  const n = vecs.length;
  if (n < 4) return normalize(vecs.map((_, i) => [Math.cos(i), Math.sin(i)]));
  // Cosine distances between the (unit) vectors.
  const unit = vecs.map((v) => {
    const len = Math.sqrt(v.reduce((s, x) => s + x * x, 0)) || 1;
    return v.map((x) => x / len);
  });
  const D = new Float64Array(n * n);
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++) {
      let dot = 0;
      for (let k = 0; k < unit[i].length; k++) dot += unit[i][k] * unit[j][k];
      D[i * n + j] = D[j * n + i] = Math.max(0, 1 - dot);
    }
  // Each point's neighbours weighted to a set perplexity, by a search over its kernel's width.
  const perplexity = Math.min(30, Math.max(3, (n - 1) / 3));
  const target = Math.log(perplexity);
  const P = new Float64Array(n * n);
  for (let i = 0; i < n; i++) {
    let beta = 1;
    let lo = -Infinity;
    let hi = Infinity;
    for (let step = 0; step < 60; step++) {
      let sum = 0;
      let h = 0;
      for (let j = 0; j < n; j++) {
        if (j === i) continue;
        const p = Math.exp(-D[i * n + j] * beta);
        P[i * n + j] = p;
        sum += p;
      }
      sum ||= 1e-12;
      for (let j = 0; j < n; j++) {
        if (j === i) continue;
        const p = P[i * n + j] / sum;
        P[i * n + j] = p;
        if (p > 1e-12) h -= p * Math.log(p);
      }
      if (Math.abs(h - target) < 1e-4) break;
      if (h > target) {
        lo = beta;
        beta = hi === Infinity ? beta * 2 : (beta + hi) / 2;
      } else {
        hi = beta;
        beta = lo === -Infinity ? beta / 2 : (beta + lo) / 2;
      }
    }
  }
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++) {
      const p = Math.max((P[i * n + j] + P[j * n + i]) / (2 * n), 1e-12);
      P[i * n + j] = P[j * n + i] = p;
    }
  // Gradient descent, with early exaggeration, momentum and gains.
  const rand = seeded(42);
  const Y = Array.from({ length: n }, () => [(rand() - 0.5) * 1e-2, (rand() - 0.5) * 1e-2]);
  const V = Array.from({ length: n }, () => [0, 0]);
  const G = Array.from({ length: n }, () => [1, 1]);
  const Q = new Float64Array(n * n);
  const rate = Math.max(n / 12, 50);
  for (let it = 0; it < iterations; it++) {
    const exaggerate = it < 120 ? 12 : 1;
    const momentum = it < 250 ? 0.5 : 0.8;
    let qsum = 0;
    for (let i = 0; i < n; i++)
      for (let j = i + 1; j < n; j++) {
        const dx = Y[i][0] - Y[j][0];
        const dy = Y[i][1] - Y[j][1];
        const q = 1 / (1 + dx * dx + dy * dy);
        Q[i * n + j] = Q[j * n + i] = q;
        qsum += 2 * q;
      }
    for (let i = 0; i < n; i++) {
      let gx = 0;
      let gy = 0;
      for (let j = 0; j < n; j++) {
        if (j === i) continue;
        const q = Q[i * n + j];
        const m = (exaggerate * P[i * n + j] - q / qsum) * q;
        gx += 4 * m * (Y[i][0] - Y[j][0]);
        gy += 4 * m * (Y[i][1] - Y[j][1]);
      }
      for (const [d, g] of [
        [0, gx],
        [1, gy],
      ] as const) {
        G[i][d] = Math.sign(g) !== Math.sign(V[i][d]) ? G[i][d] + 0.2 : Math.max(0.01, G[i][d] * 0.8);
        V[i][d] = momentum * V[i][d] - rate * G[i][d] * g;
      }
    }
    for (let i = 0; i < n; i++) {
      Y[i][0] += V[i][0];
      Y[i][1] += V[i][1];
    }
  }
  return normalize(Y.map(([x, y]) => [x, y]));
}
