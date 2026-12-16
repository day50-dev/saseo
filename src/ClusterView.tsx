// A cluster chart on an object card (AXIOMS 14d: a chart, not the shape language). Each group is a unit: its name,
// always just above its clump, the clump packed so no dot covers another. The units start where their meaning puts
// them and are pushed apart until none overlaps, the chart growing taller when it needs the room, so a name is
// plainly its clump's by where it is, not only by its color.
//
// Split, beside a group's name, has the model divide it into the kinds among its things (with "Everything else" when
// the rest don't share one); a split group's clump is then its kinds' clumps, whose names show as it's zoomed into.
// A click on a group's name goes into it (containment shown by zoom, AXIOMS 14c): only its things. It zooms
// (buttons, a pinch) and pans by dragging; Find marks what has the words; a picked thing offers Explain and its link.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ClusterChart } from "../shared/canvas.ts";

const W = 1000;
const PAD = 30;
const R = 5.5;
/** Dots in a clump sit this far apart, centre to centre, so every one can be clicked. */
const GAP = 2 * R + 3;
const FONT = 16;
/** A kind's name inside a split group: small, shown once zoomed in far enough to read it. */
const SUB_FONT = 7;
/** The Split button beside a group's name on the chart. */
const PILL_W = 40;
const ZOOM_MAX = 12;
// Six colors; past six, the same colors again as rings, so no two units look alike.
const colorOf = (g: number) => `var(--fig-${(g % 6) + 1})`;
const ringed = (g: number) => g >= 6;
/** Units this close (in the chart's units) count as neighbors, and never share a color. */
const NEAR = 120;

type Box = { x0: number; y0: number; x1: number; y1: number };
type View = { x: number; y: number; w: number };
/** A group, or a kind it was split into, at any depth; its path is "2", "2.1", "2.1.0", ... */
type Unit = { name: string; note: string; ids: number[]; path: string; parts?: Unit[]; pill?: boolean };
/** A name on the chart: `u` the outermost unit it's in, `depth` how far down (0 for a group's own name). */
type Label = { x: number; y: number; lines: string[]; u: number; w: number; path: string; depth: number };
/** A name's size: a group's; its kinds' smaller, and theirs smaller again, each shown once zoomed in to read. */
const fontAt = (depth: number) => (depth ? SUB_FONT * 0.6 ** (depth - 1) : FONT);
type Laid = { at: Map<number, { x: number; y: number }>; labels: Label[]; W: number; H: number };

/** A name on one line, or on two when long, split at the space nearest its middle. */
function linesOf(name: string): string[] {
  if (name.length <= 24) return [name];
  const mid = name.length / 2;
  let at = -1;
  for (let i = 0; i < name.length; i++) if (name[i] === " " && (at < 0 || Math.abs(i - mid) < Math.abs(at - mid))) at = i;
  return at < 0 ? [name] : [name.slice(0, at), name.slice(at + 1)];
}

/** Spots for n dots packed in a disc, nearest the middle first (a hexagonal lattice). */
function hexSpots(n: number): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  const rows = Math.ceil(Math.sqrt(n)) + 2;
  for (let r = -rows; r <= rows; r++)
    for (let c = -rows; c <= rows; c++) out.push({ x: (c + (r % 2 ? 0.5 : 0)) * GAP, y: r * GAP * 0.866 });
  return out.sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y)).slice(0, n);
}

/**
 * Lays the units out: each a clump with its name above, started where its things' meaning puts it, then pushed
 * apart from the others until none overlaps; too wide for the chart, squeezed across and pushed apart up and down.
 * A unit that has been split is a clump of its kinds' clumps, laid out the same way at a smaller size, their names
 * small, to be read once zoomed in.
 */
function layout(units: Unit[], items: ClusterChart["items"], depth = 0): Laid {
  const top = depth === 0;
  const font = fontAt(depth);
  const pad = top ? PAD : 0;
  const boxes = units.map((u) => {
    const lines = linesOf(`${u.name} · ${u.ids.length}`);
    const lw = Math.max(...lines.map((l) => l.length)) * font * 0.6 + (u.pill ? ((PILL_W + 8) * font) / FONT : 0);
    const lh = lines.length * font * 1.2;
    const cx = u.ids.reduce((s, i) => s + items[i].x, 0) / (u.ids.length || 1);
    const cy = u.ids.reduce((s, i) => s + items[i].y, 0) / (u.ids.length || 1);
    const inner = u.parts ? layout(u.parts, items, depth + 1) : null;
    const spots = inner ? [] : hexSpots(u.ids.length);
    const rc = inner ? 0 : Math.max(0, ...spots.map((s) => Math.hypot(s.x, s.y))) + R + 2;
    const cw = inner ? inner.W : 2 * rc;
    const ch = inner ? inner.H : 2 * rc;
    const m = top ? 24 : (8 * font) / SUB_FONT;
    return { spots, rc, inner, lines, lw, lh, cw, ch, w: Math.max(cw, lw) + m, h: lh + 8 + ch + m, x: cx, y: cy, m };
  });
  // A group's kinds: packed in rows, biggest first, about as wide as tall, so they read as one clump.
  if (!top) {
    const width = Math.max(...boxes.map((b) => b.w), Math.sqrt(boxes.reduce((s, b) => s + b.w * b.h, 0)) * 1.1);
    const order = boxes.map((_, i) => i).sort((a, b) => units[b].ids.length - units[a].ids.length);
    const rows: number[][] = [[]];
    let used = 0;
    for (const i of order) {
      if (used + boxes[i].w > width && rows[rows.length - 1].length) (rows.push([]), (used = 0));
      rows[rows.length - 1].push(i);
      used += boxes[i].w;
    }
    let y = 0;
    for (const row of rows) {
      const rw = row.reduce((s, i) => s + boxes[i].w, 0);
      const rh = Math.max(...row.map((i) => boxes[i].h));
      let x = (width - rw) / 2;
      for (const i of row) {
        boxes[i].x = x + boxes[i].w / 2;
        boxes[i].y = y + boxes[i].h / 2;
        x += boxes[i].w;
      }
      y += rh;
    }
  }
  const width = top ? W : Math.max(...boxes.map((b) => b.x + b.w / 2)) - Math.min(...boxes.map((b) => b.x - b.w / 2));
  // Where they start: their meanings' middles, stretched to fill the chart (inside one group they sit close
  // together, and would otherwise only be pushed apart up and down, into a column).
  if (top && boxes.length > 1) {
    const xs = boxes.map((b) => b.x);
    const ys = boxes.map((b) => b.y);
    const [ax, bx, ay, by] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    boxes.forEach((b, i) => {
      // All in one spot: round a ring instead.
      const fx = bx - ax > 1e-6 ? (b.x - ax) / (bx - ax) : 0.5 + 0.4 * Math.cos((2 * Math.PI * i) / boxes.length);
      const fy = by - ay > 1e-6 ? (b.y - ay) / (by - ay) : 0.5 + 0.4 * Math.sin((2 * Math.PI * i) / boxes.length);
      b.x = pad + fx * (width - 2 * pad);
      b.y = fy * width * 0.6;
    });
  } else if (top && boxes.length) {
    boxes[0].x = width / 2;
    boxes[0].y = 0;
  }
  const resolve = (upDownOnly: boolean) => {
    for (let pass = 0; pass < 400; pass++) {
      let moved = false;
      for (let i = 0; i < boxes.length; i++)
        for (let j = i + 1; j < boxes.length; j++) {
          const a = boxes[i];
          const b = boxes[j];
          const ox = (a.w + b.w) / 2 - Math.abs(a.x - b.x);
          const oy = (a.h + b.h) / 2 - Math.abs(a.y - b.y);
          if (ox <= 0 || oy <= 0) continue;
          moved = true;
          if (!upDownOnly && ox < oy) {
            const s = (a.x < b.x ? -1 : 1) * (ox / 2 + 0.5);
            a.x += s;
            b.x -= s;
          } else {
            const s = (a.y < b.y || (a.y === b.y && i < j) ? -1 : 1) * (oy / 2 + 0.5);
            a.y += s;
            b.y -= s;
          }
        }
      if (!moved) break;
    }
  };
  // Kept within the chart's width (walls at its sides) and pulled in toward the middle a little at a time,
  // pushed apart each time: they settle into rows as tight as they go, who's near whom kept.
  const walls = () => {
    for (const b of boxes) b.x = Math.min(width - pad - b.w / 2, Math.max(pad + b.w / 2, b.x));
  };
  if (top) walls();
  if (top) resolve(false);
  for (let step = 0; step < 60 && top && boxes.length > 1; step++) {
    const my = boxes.reduce((s, b) => s + b.y, 0) / boxes.length;
    for (const b of boxes) {
      b.x += (width / 2 - b.x) * 0.02;
      b.y += (my - b.y) * 0.1;
    }
    resolve(false);
    walls();
  }
  // Whatever the walls pushed back into each other is parted up and down.
  if (top) resolve(true);
  // Moved into the chart: centred across, down from the top.
  const x0 = Math.min(...boxes.map((b) => b.x - b.w / 2));
  const x1 = Math.max(...boxes.map((b) => b.x + b.w / 2));
  const y0 = Math.min(...boxes.map((b) => b.y - b.h / 2));
  const y1 = Math.max(...boxes.map((b) => b.y + b.h / 2));
  const dx = (width - (x1 - x0)) / 2 - x0;
  const dy = pad - y0;
  const at = new Map<number, { x: number; y: number }>();
  const labels: Laid["labels"] = [];
  boxes.forEach((b, u) => {
    const top_ = b.y - b.h / 2 + dy + b.m / 2;
    const cx = b.x + dx;
    labels.push({ x: cx, y: top_ + font, lines: b.lines, u, w: b.lw, path: units[u].path, depth });
    if (b.inner) {
      // Its kinds' clumps, below its name.
      const ox = cx - b.inner.W / 2;
      const oy = top_ + b.lh + 8;
      for (const [i, p] of b.inner.at) at.set(i, { x: ox + p.x, y: oy + p.y });
      for (const l of b.inner.labels) labels.push({ ...l, x: ox + l.x, y: oy + l.y, u });
      return;
    }
    const cy = top_ + b.lh + 8 + b.rc;
    // Each thing to the free spot nearest where its meaning puts it in the clump, the most central first.
    const ids = units[u].ids;
    const mx = ids.reduce((s, i) => s + items[i].x, 0) / (ids.length || 1);
    const my = ids.reduce((s, i) => s + items[i].y, 0) / (ids.length || 1);
    const reach = Math.max(1e-6, ...ids.map((i) => Math.hypot(items[i].x - mx, items[i].y - my)));
    const free = b.spots.map((s) => ({ ...s, used: false }));
    const want = ids.map((i) => ({ i, x: ((items[i].x - mx) / reach) * (b.rc - R), y: ((items[i].y - my) / reach) * (b.rc - R) }));
    want.sort((p, q) => Math.hypot(p.x, p.y) - Math.hypot(q.x, q.y));
    for (const w of want) {
      let best = 0;
      let bd = Infinity;
      free.forEach((s, n) => {
        if (s.used) return;
        const d = Math.hypot(s.x - w.x, s.y - w.y);
        if (d < bd) {
          bd = d;
          best = n;
        }
      });
      free[best].used = true;
      at.set(w.i, { x: cx + free[best].x, y: cy + free[best].y });
    }
  });
  if (!top) return { at, labels, W: width, H: y1 - y0 };
  return { at, labels, W, H: boxes.length ? Math.max(W * 0.3, y1 - y0 + 2 * PAD) : W * 0.3 };
}

/**
 * Colors for the units once they're placed, as a map is colored: no two that sit near each other share one (the
 * most crowded first, each taking the first color its neighbors haven't; rings only when all six are taken nearby).
 */
function paint(laid: Laid, n: number, unitOf: Map<number, number>): number[] {
  const box = Array.from({ length: n }, () => ({ x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity }));
  const grow = (u: number, x0: number, y0: number, x1: number, y1: number) => {
    const b = box[u];
    (b.x0 = Math.min(b.x0, x0)), (b.y0 = Math.min(b.y0, y0)), (b.x1 = Math.max(b.x1, x1)), (b.y1 = Math.max(b.y1, y1));
  };
  for (const l of laid.labels) if (!l.depth) grow(l.u, l.x - l.w / 2, l.y - FONT, l.x + l.w / 2, l.y + (l.lines.length - 1) * FONT * 1.2);
  const near = (a: (typeof box)[number], b: (typeof box)[number]) => Math.max(a.x0 - b.x1, b.x0 - a.x1, a.y0 - b.y1, b.y0 - a.y1) < NEAR;
  for (const [i, p] of laid.at) {
    const u = unitOf.get(i);
    if (u !== undefined) grow(u, p.x - R, p.y - R, p.x + R, p.y + R);
  }
  const nbrs = box.map((a, i) => box.flatMap((b, j) => (i !== j && near(a, b) ? [j] : [])));
  const out = new Array<number>(n).fill(-1);
  for (const u of [...nbrs.keys()].sort((a, b) => nbrs[b].length - nbrs[a].length)) {
    const taken = new Set(nbrs[u].map((v) => out[v]));
    let c = 0;
    while (taken.has(c)) c++;
    out[u] = c;
  }
  return out;
}

const stop = (e: React.PointerEvent) => e.stopPropagation();

export function ClusterView({
  chart,
  onExplain,
  onSplit,
  onGo,
  land,
  splitFrom = 4,
}: {
  chart: ClusterChart;
  onExplain?: (text: string, context: string, clientY: number) => void;
  onSplit?: (path: string) => Promise<void>;
  /** For a chart of the canvas's own cards: goes to the one picked. */
  onGo?: (ref: string) => void;
  /** Each group drawn as a country, its land round its things, its border its color (a canvas's borders). */
  land?: boolean;
  /** How many things a group needs before it can be split. */
  splitFrom?: number;
}) {
  const [focus, setFocus] = useState<number | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const [lit, setLit] = useState<number | null>(null);
  const [find, setFind] = useState("");
  const [view, setView] = useState<View | null>(null);
  const [open, setOpen] = useState<Set<number>>(new Set());
  const [chosen, setChosen] = useState<string | null>(null);
  const [peek, setPeek] = useState<{ path: string; x: number; y: number } | null>(null);
  const fig = useRef<HTMLDivElement>(null);
  const [asked, setAsked] = useState<Set<string>>(new Set());
  const svg = useRef<SVGSVGElement>(null);
  const [px, setPx] = useState(W);
  useEffect(() => {
    const el = svg.current!;
    const ro = new ResizeObserver(() => setPx(el.getBoundingClientRect().width || W));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // What's shown: every group; or, gone into one, its things, as the kinds it was split into. A split group (or
  // kind) holds its kinds, at any depth; one not yet split has Split beside its name.
  const split = focus !== null ? chart.splits?.[String(focus)] : undefined;
  const units: (Unit & { color: number })[] = useMemo(() => {
    const build = (path: string, name: string, note: string, ids: number[]): Unit => {
      const sp = chart.splits?.[path];
      const parts = sp?.groups.map((g, si) => build(`${path}.${si}`, g.name, g.note, ids.filter((_, n) => sp.of[n] === si))).filter((u) => u.ids.length);
      return { name, note, ids, path, parts: parts && parts.length > 1 ? parts : undefined, pill: !sp && Boolean(onSplit) && ids.length >= splitFrom };
    };
    const tree = chart.groups.map((g, gi) => ({ ...build(String(gi), g.name, g.note, chart.items.flatMap((it, i) => (it.group === gi ? [i] : []))), color: gi })).filter((u) => u.ids.length);
    if (focus === null) return tree;
    const t = tree.find((u) => u.color === focus);
    if (!t) return [];
    return t.parts ? t.parts.map((p) => ({ ...p, color: focus })) : [t];
  }, [chart, focus, onSplit, splitFrom]);
  const byPath = useMemo(() => {
    const m = new Map<string, Unit>();
    const walk = (u: Unit) => (m.set(u.path, u), u.parts?.forEach(walk));
    units.forEach(walk);
    return m;
  }, [units]);
  const laid = useMemo(() => layout(units, chart.items), [units, chart.items]);
  const H = laid.H;
  const v = view ?? { x: 0, y: 0, w: W };
  const k = W / v.w;
  const unitOf = useMemo(() => {
    const m = new Map<number, number>();
    units.forEach((u, ui) => u.ids.forEach((i) => m.set(i, ui)));
    return m;
  }, [units]);
  useEffect(() => {
    setView(null);
    setPicked(null);
    setLit(null);
    setOpen(new Set());
    setPeek(null);
    setChosen(null);
  }, [focus, split]);

  // Each unit's color, from where it sits; the groups' colors kept from the top, for the way back in.
  const hue = useMemo(() => paint(laid, units.length, unitOf), [laid, units.length, unitOf]);
  const groupHue = useRef(new Map<number, number>());
  if (focus === null) units.forEach((u, ui) => groupHue.current.set(u.color, hue[ui]));
  const q = find.trim().toLowerCase();
  const hits = useMemo(() => (q ? new Set([...unitOf.keys()].filter((i) => `${chart.items[i].name} ${chart.items[i].what}`.toLowerCase().includes(q))) : null), [q, chart, unitOf]);

  const boxOf = (ids: number[]): Box | null => {
    const ps = ids.map((i) => laid.at.get(i)).filter((p): p is { x: number; y: number } => Boolean(p));
    if (!ps.length) return null;
    return { x0: Math.min(...ps.map((p) => p.x)), y0: Math.min(...ps.map((p) => p.y)), x1: Math.max(...ps.map((p) => p.x)), y1: Math.max(...ps.map((p) => p.y)) };
  };
  /** Zooms to a box (a group, or what was found), with room around it. */
  const zoomTo = (b: Box | null) => {
    if (!b) return;
    const w = Math.min(W, Math.max(W / ZOOM_MAX, (b.x1 - b.x0) * 1.5 + 80, ((b.y1 - b.y0) * 1.5 + 80) * (W / H)));
    setView(w >= W ? null : { x: (b.x0 + b.x1) / 2 - w / 2, y: (b.y0 + b.y1) / 2 - (w * H) / W / 2, w });
  };
  /** Zooms by `f` about a point of the chart (its middle, by default). */
  const zoomBy = (f: number, at?: { x: number; y: number }) =>
    setView((now) => {
      const cur = now ?? { x: 0, y: 0, w: W };
      const w = Math.min(W, Math.max(W / ZOOM_MAX, cur.w / f));
      if (w >= W) return null;
      const p = at ?? { x: cur.x + cur.w / 2, y: cur.y + (cur.w * H) / W / 2 };
      const s = w / cur.w;
      return { x: p.x - (p.x - cur.x) * s, y: p.y - (p.y - cur.y) * s, w };
    });
  const toChart = (clientX: number, clientY: number) => {
    const r = svg.current!.getBoundingClientRect();
    return { x: v.x + ((clientX - r.left) / r.width) * v.w, y: v.y + ((clientY - r.top) / r.height) * ((v.w * H) / W) };
  };
  // A pinch (Ctrl and the wheel) zooms about the pointer; the plain wheel stays the page's.
  const zoomNow = useRef({ zoomBy, toChart });
  zoomNow.current = { zoomBy, toChart };
  useEffect(() => {
    const el = svg.current!;
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      zoomNow.current.zoomBy(Math.exp(-e.deltaY / 250), zoomNow.current.toChart(e.clientX, e.clientY));
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, []);
  const drag = useRef<{ x: number; y: number; v: View; moved: boolean } | null>(null);
  // Each Split button just after its group's count, at the end of the name's last line, wherever the type puts it.
  useLayoutEffect(() => {
    for (const g of svg.current!.querySelectorAll<SVGGElement>("[data-split]")) {
      const line = g.previousElementSibling?.lastElementChild as SVGTSpanElement | null;
      if (!line?.getBBox) continue;
      const b = line.getBBox();
      const sc = Number(g.dataset.scale) || 1;
      const x = b.x + b.width + 6 * sc;
      g.querySelector("rect")?.setAttribute("x", String(x));
      g.querySelector("text")?.setAttribute("x", String(x + (PILL_W * sc) / 2));
    }
  });

  /** Picked from the list: the chart zooms in on it and comes into view, so it's plain where it is. */
  const showFromList = (i: number) => {
    setPicked(i);
    const p = laid.at.get(i);
    if (p) zoomTo({ x0: p.x - 60, y0: p.y - 40, x1: p.x + 60, y1: p.y + 40 });
    svg.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  };
  /** A click on a kind's name picks it, and it stays picked: lit on the chart, alone in the list, till let go. */
  const choose = (path: string) => setChosen((c) => (c === path ? null : path));
  /** A click on a unit's name: at the top, into that group; inside a group, that kind picked. */
  const openUnit = (ui: number) => {
    if (focus === null) setFocus(units[ui].color);
    else choose(units[ui].path);
  };
  const chosenUnit = chosen ? byPath.get(chosen) : undefined;
  // What's picked, narrowed by Find when both are in play.
  const sel = useMemo(() => {
    if (!chosenUnit) return hits;
    const ids = new Set(chosenUnit.ids);
    return hits ? new Set([...hits].filter((i) => ids.has(i))) : ids;
  }, [chosenUnit, hits]);
  // Hovering a kind's name: its things lit, the rest dimmed, and their names listed beside it.
  const peekIds = peek ? new Set(byPath.get(peek.path)?.ids ?? []) : null;
  const dim = (ui: number, i?: number) =>
    peekIds ? (i !== undefined && peekIds.has(i) ? "" : " dim") : sel ? (i !== undefined && sel.has(i) ? "" : " dim") : lit !== null && lit !== ui ? " dim" : "";
  const thing = picked !== null ? chart.items[picked] : null;
  const showName = (i: number) => picked === i || (hits !== null && hits.size <= 12 && hits.has(i));
  /** A group or kind being split, by this reader or another. */
  const splittingOf = (path: string) => (chart.splitting ?? []).map(String).includes(path) || asked.has(path);
  const askSplit = (path: string) => {
    if (!onSplit || splittingOf(path)) return;
    setAsked((s) => new Set(s).add(path));
    void onSplit(path).finally(() =>
      setAsked((s) => {
        const n = new Set(s);
        n.delete(path);
        return n;
      }),
    );
  };
  // A kind's name shows once it would be big enough on screen to read.
  const readable = (depth: number) => !depth || fontAt(depth) * k * (px / W) >= 10.5;
  const swatch = (c: number) => <span className="cluster-swatch" style={{ background: ringed(c) ? "transparent" : colorOf(c), borderColor: colorOf(c) }} />;

  return (
    <div className="figure figure-cluster" ref={fig} onPointerDown={stop}>
      {focus !== null && (
        <div className="cluster-trail">
          <button type="button" className="link" onClick={() => setFocus(null)}>
            ‹ All groups
          </button>
          {swatch(groupHue.current.get(focus) ?? focus)}
          <strong>{chart.groups[focus].name}</strong>
          <span className="muted small">{chart.items.filter((it) => it.group === focus).length}</span>
        </div>
      )}
      <div className="cluster-tools">
        <form
          className="cluster-find"
          onSubmit={(e) => {
            e.preventDefault();
            if (hits?.size) zoomTo(boxOf([...hits]));
          }}
        >
          <input
            value={find}
            onChange={(e) => setFind(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") (setFind(""), e.currentTarget.blur());
            }}
            placeholder="Find"
            aria-label="Find in this chart"
            title="Find by name or description; Enter zooms to what's found"
          />
          {hits && <span className="muted small">{hits.size ? `${hits.size} found` : "Not found"}</span>}
        </form>
        <span className="cluster-zoom">
          <button type="button" onClick={() => zoomBy(1 / 1.6)} disabled={!view} title="Zoom out" aria-label="Zoom out">
            <i className="bi bi-zoom-out" aria-hidden />
          </button>
          <button type="button" onClick={() => setView(null)} disabled={!view} title="See it all" aria-label="See it all">
            <i className="bi bi-arrows-fullscreen" aria-hidden />
          </button>
          <button type="button" onClick={() => zoomBy(1.6)} disabled={v.w <= W / ZOOM_MAX + 1} title="Zoom in (or pinch; drag to move around)" aria-label="Zoom in">
            <i className="bi bi-zoom-in" aria-hidden />
          </button>
        </span>
      </div>
      <svg
        ref={svg}
        viewBox={`${v.x} ${v.y} ${v.w} ${(v.w * H) / W}`}
        className={`cluster-svg${view ? " zoomed" : ""}`}
        role="img"
        aria-label={focus === null ? chart.title : chart.groups[focus].name}
        onPointerDown={(e) => {
          drag.current = { x: e.clientX, y: e.clientY, v, moved: false };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          const dx = e.clientX - d.x;
          const dy = e.clientY - d.y;
          if (!d.moved && Math.hypot(dx, dy) < 4) return;
          d.moved = true;
          if (d.v.w >= W) return;
          const s = d.v.w / svg.current!.getBoundingClientRect().width;
          setView({ ...d.v, x: d.v.x - dx * s, y: d.v.y - dy * s });
        }}
        onPointerUp={(e) => {
          const d = drag.current;
          drag.current = null;
          if (!d || d.moved) return;
          // A click: on a dot, that thing; on a name, that group; elsewhere, let go.
          const under = document.elementFromPoint(e.clientX, e.clientY);
          const dot = under?.closest("[data-i]");
          const pill = under?.closest("[data-split]");
          const label = under?.closest("[data-path]");
          if (dot) setPicked(Number(dot.getAttribute("data-i")));
          else if (pill) askSplit(pill.getAttribute("data-split")!);
          else if (label?.getAttribute("data-depth") === "0") openUnit(Number(label.getAttribute("data-u")));
          else if (label) choose(label.getAttribute("data-path")!);
          else setPicked(null);
        }}
        onDoubleClick={(e) => zoomBy(2, toChart(e.clientX, e.clientY))}
      >
        {land &&
          units.map((u, ui) => {
            // A country: a disc round each of its things, merged; drawn twice, the border's color under the land's.
            const pts = u.ids.flatMap((i) => (laid.at.has(i) ? [laid.at.get(i)!] : []));
            const c = colorOf(hue[ui]);
            const r = GAP * 1.2;
            return (
              <g key={`land${ui}`} className="cluster-land" aria-hidden>
                {pts.map((p, n) => (
                  <circle key={`b${n}`} cx={p.x} cy={p.y} r={r + 1.6 / k} fill={c} />
                ))}
                {pts.map((p, n) => (
                  <circle key={`f${n}`} cx={p.x} cy={p.y} r={r} fill={`color-mix(in srgb, ${c} 16%, var(--bg))`} />
                ))}
              </g>
            );
          })}
        {[...laid.at.entries()].map(([i, p]) => {
          const ui = unitOf.get(i)!;
          const c = hue[ui];
          return (
            <circle
              key={i}
              data-i={i}
              data-unit={ui}
              className={`cluster-dot${dim(ui, i)}${picked === i ? " picked" : ""}${hits?.has(i) ? " hit" : ""}`}
              cx={p.x}
              cy={p.y}
              r={(picked === i ? R + 2.5 : R) / k}
              fill={ringed(c) ? "var(--card)" : colorOf(c)}
              stroke={colorOf(c)}
              strokeWidth={(ringed(c) ? 2.2 : 1) / k}
              onPointerEnter={() => setLit(ui)}
              onPointerLeave={() => setLit(null)}
            >
              <title>{`${chart.items[i].name}: ${chart.items[i].what}`}</title>
            </circle>
          );
        })}
        {laid.labels.map((l) => {
          if (!readable(l.depth)) return null;
          const u = byPath.get(l.path)!;
          const off = lit !== null && lit !== l.u ? " dim" : "";
          const font = fontAt(l.depth);
          const sc = font / FONT;
          // The Split button just after the count, on the name's last line; the name centred with it.
          const pill = u.pill;
          const tx = pill ? l.x - ((PILL_W + 8) * sc) / 2 : l.x;
          const busy = pill && splittingOf(l.path);
          const lastY = l.y + (l.lines.length - 1) * font * 1.2;
          const goesIn = focus === null && l.depth === 0;
          return (
            <g key={l.path}>
              <text
                data-u={l.u}
                data-path={l.path}
                data-depth={l.depth}
                className={`cluster-label${l.depth ? " cluster-kind" : ""}${chosen === l.path ? " chosen" : hits ? " dim" : off}`}
                onPointerEnter={(e) => {
                  if (goesIn) return;
                  const r = e.currentTarget.getBoundingClientRect();
                  const f = fig.current!.getBoundingClientRect();
                  setPeek({ path: l.path, x: r.left + r.width / 2 - f.left, y: r.top - f.top });
                }}
                onPointerLeave={() => setPeek(null)}
                x={tx}
                y={l.y}
                textAnchor="middle"
                fill={l.depth ? undefined : colorOf(hue[l.u])}
                style={{ fontSize: font, strokeWidth: 5 * Math.max(sc, 0.5) }}
              >
                <title>{goesIn ? "Go into this group" : "Pick these; click again to let go"}</title>
                {l.lines.map((line, n) => (
                  <tspan key={n} x={tx} dy={n ? font * 1.2 : 0}>
                    {line}
                  </tspan>
                ))}
              </text>
              {pill && (
                <g data-split={l.path} data-scale={sc} className={`cluster-pill${busy ? " busy" : ""}${hits ? " dim" : off}`} role="button" aria-label={`Split ${u.name}`}>
                  <title>{busy ? "Splitting…" : "Have the model divide these into the kinds among them"}</title>
                  <rect x={l.x + l.w / 2 - PILL_W * sc} y={lastY - font + sc} width={PILL_W * sc} height={(FONT + 3) * sc} rx={((FONT + 3) * sc) / 2} style={{ strokeWidth: sc }} />
                  <text x={l.x + l.w / 2 - (PILL_W * sc) / 2} y={lastY - 1.5 * sc} textAnchor="middle" style={{ fontSize: 11 * sc }}>
                    {busy ? "…" : "Split"}
                  </text>
                </g>
              )}
            </g>
          );
        })}
        {[...laid.at.entries()].map(([i, p]) =>
          showName(i) ? (
            <text key={`n${i}`} className="cluster-name" x={p.x} y={p.y + (R + 15) / k} textAnchor="middle" style={{ fontSize: 14 / k, strokeWidth: 5 / k }}>
              {chart.items[i].name}
            </text>
          ) : null,
        )}
      </svg>
      {peek &&
        (() => {
          const kind = byPath.get(peek.path);
          if (!kind) return null;
          const shown = kind.ids.slice(0, 14);
          return (
            <div className="cluster-peek" style={{ left: peek.x, top: peek.y }} aria-hidden>
              <strong>{kind.name}</strong>
              <ul>
                {shown.map((i) => (
                  <li key={i}>{chart.items[i].name}</li>
                ))}
              </ul>
              {kind.ids.length > shown.length && <span className="muted small">and {kind.ids.length - shown.length} more; click the name to pick them</span>}
            </div>
          );
        })()}
      {thing ? (
        <div className="cluster-thing">
          <div>
            {swatch(hue[unitOf.get(picked!) ?? 0] ?? 0)}
            <strong>{thing.name}</strong> <span className="muted">({chart.groups[thing.group]?.name})</span>: {thing.what}
          </div>
          <div className="cluster-thing-actions">
            {onGo && thing.ref && (
              <button type="button" className="small" onClick={() => onGo(thing.ref!)}>
                Go to it
              </button>
            )}
            {onExplain && (
              <button type="button" className="secondary small" onClick={(e) => onExplain(thing.name, `${thing.name}: ${thing.what}`, e.clientY)}>
                Explain
              </button>
            )}
            {thing.url && (
              <a href={/^https?:\/\//.test(thing.url) ? thing.url : `https://${thing.url}`} target="_blank" rel="noreferrer">
                {thing.url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")}
              </a>
            )}
            <button type="button" className="link small" onClick={() => setPicked(null)}>
              Close
            </button>
          </div>
        </div>
      ) : chosenUnit ? null : (
        <p className="small muted figure-caption">
          {focus === null
            ? `${chart.caption ? `${chart.caption} ` : ""}Click a group's name to go into it; click a point to see what it is.`
            : split
              ? "Split into the kinds among its things. Click a point to see what it is."
              : "Click a point to see what it is."}
        </p>
      )}
      {chosenUnit && (
        <p className="small figure-caption cluster-chosen-bar">
          Picked: <strong>{chosenUnit.name}</strong> <span className="muted">{sel?.size ?? chosenUnit.ids.length}</span>
          <button type="button" className="link small" onClick={() => setChosen(null)}>
            Show all
          </button>
        </p>
      )}
      <div className="cluster-groups">
        {units.map((u, ui) => {
          const shown = sel ? u.ids.filter((i) => sel.has(i)) : u.ids;
          if (!shown.length) return null;
          const list = open.has(ui) || sel ? shown : shown.slice(0, 8);
          return (
            <section key={ui} className={sel ? "" : dim(ui).trim()} onPointerEnter={() => setLit(ui)} onPointerLeave={() => setLit(null)}>
              <h4>
                {focus === null ? (
                  <button type="button" className="link cluster-open" onClick={() => openUnit(ui)} title="Go into this group">
                    {swatch(hue[ui])}
                    {u.name}
                  </button>
                ) : (
                  <>
                    {swatch(hue[ui])}
                    {u.name}
                  </>
                )}{" "}
                <span className="muted small">{sel ? `${shown.length} of ${u.ids.length}` : u.ids.length}</span>
                {u.pill && (
                  <button type="button" className="link small cluster-split" disabled={splittingOf(u.path)} onClick={() => askSplit(u.path)} title="Have the model divide these into the kinds among them">
                    {splittingOf(u.path) ? (
                      <>
                        <span className="spinner" /> Splitting…
                      </>
                    ) : (
                      "Split"
                    )}
                  </button>
                )}
              </h4>
              {u.note && <p className="small muted">{u.note}</p>}
              <ul>
                {list.map((i) => (
                  <li key={i}>
                    <button type="button" className={`cluster-member${picked === i ? " on" : ""}`} onClick={() => showFromList(i)} title={chart.items[i].what}>
                      <span className="cluster-member-name">{chart.items[i].name}</span>
                      <span className="cluster-member-what">{chart.items[i].what}</span>
                    </button>
                  </li>
                ))}
              </ul>
              {shown.length > list.length && (
                <button type="button" className="link small" onClick={() => setOpen((s) => new Set(s).add(ui))}>
                  All {shown.length}
                </button>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
