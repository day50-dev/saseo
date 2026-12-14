// A cluster chart on an object card (AXIOMS 14d: a chart, not the shape language): every thing a point, colored
// by its group, each group named beside its clump. It zooms (its buttons, a pinch, or a click on a group's name)
// and pans by dragging; dots keep their size on screen as it zooms, so a crowded clump opens up. A Find box marks
// the things whose name or description has the words. A point, or a name in the list, shows what that thing is,
// with Explain and its link.
import { useEffect, useMemo, useRef, useState } from "react";
import type { ClusterChart } from "../shared/canvas.ts";

const W = 1000;
const H = 640;
const PAD = 40;
const R = 5.5;
/** Dots are spread until none covers another, so every one can be clicked. */
const GAP = 2 * R + 2;
const FONT = 16;
const ZOOM_MAX = 12;
// Six colors; past six groups, the same colors again as rings, so no two groups look alike.
const colorOf = (g: number) => `var(--fig-${(g % 6) + 1})`;
const ringed = (g: number) => g >= 6;

type Box = { x0: number; y0: number; x1: number; y1: number };
type View = { x: number; y: number; w: number };
const FULL: View = { x: 0, y: 0, w: W };

/** Points pushed apart until no two are closer than GAP (a grid keeps it quick for hundreds). */
function spread(pts: { x: number; y: number }[]): { x: number; y: number }[] {
  const p = pts.map((q) => ({ ...q }));
  for (let pass = 0; pass < 120; pass++) {
    const grid = new Map<string, number[]>();
    p.forEach((q, i) => {
      const k = `${Math.floor(q.x / GAP)},${Math.floor(q.y / GAP)}`;
      const cell = grid.get(k);
      if (cell) cell.push(i);
      else grid.set(k, [i]);
    });
    let moved = false;
    p.forEach((a, i) => {
      const gx = Math.floor(a.x / GAP);
      const gy = Math.floor(a.y / GAP);
      for (let dx = -1; dx <= 1; dx++)
        for (let dy = -1; dy <= 1; dy++)
          for (const j of grid.get(`${gx + dx},${gy + dy}`) ?? []) {
            if (j <= i) continue;
            const b = p[j];
            let ex = b.x - a.x;
            let ey = b.y - a.y;
            let d = Math.hypot(ex, ey);
            if (d >= GAP) continue;
            if (d < 1e-6) {
              // Exactly on top of each other: parted in a direction of their own.
              const t = (i * 2.399963) % (2 * Math.PI);
              ex = Math.cos(t);
              ey = Math.sin(t);
              d = 1;
            }
            const push = (GAP - d) / 2 + 0.01;
            a.x -= (ex / d) * push;
            a.y -= (ey / d) * push;
            b.x += (ex / d) * push;
            b.y += (ey / d) * push;
            moved = true;
          }
    });
    if (!moved) break;
  }
  return p;
}

const stop = (e: React.PointerEvent) => e.stopPropagation();

/** A group's name on one line, or on two when long, split at the space nearest its middle, so it takes less room. */
function linesOf(name: string): string[] {
  if (name.length <= 24) return [name];
  const mid = name.length / 2;
  let at = -1;
  for (let i = 0; i < name.length; i++) if (name[i] === " " && (at < 0 || Math.abs(i - mid) < Math.abs(at - mid))) at = i;
  return at < 0 ? [name] : [name.slice(0, at), name.slice(at + 1)];
}

export function ClusterView({ chart, onExplain }: { chart: ClusterChart; onExplain?: (text: string, context: string, clientY: number) => void }) {
  const [picked, setPicked] = useState<number | null>(null);
  const [lit, setLit] = useState<number | null>(null);
  const [find, setFind] = useState("");
  const [view, setView] = useState<View>(FULL);
  const [open, setOpen] = useState<Set<number>>(new Set());
  const svg = useRef<SVGSVGElement>(null);
  const k = W / view.w;

  // Where each thing is drawn: placed by the chart, then spread so none hides another.
  const pts = useMemo(() => {
    const base = chart.items.map((it) => ({ x: PAD + it.x * (W - 2 * PAD), y: PAD + it.y * (H - 2 * PAD) }));
    const p = spread(base);
    // Spreading can push the edge ones out: the whole is fitted back inside, keeping its shape.
    const xs = p.map((q) => q.x);
    const ys = p.map((q) => q.y);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const s = Math.min((W - 2 * PAD) / (x1 - x0 || 1), (H - 2 * PAD) / (y1 - y0 || 1), 1);
    const ox = PAD + (W - 2 * PAD - (x1 - x0) * s) / 2;
    const oy = PAD + (H - 2 * PAD - (y1 - y0) * s) / 2;
    return p.map((q) => ({ x: ox + (q.x - x0) * s, y: oy + (q.y - y0) * s }));
  }, [chart]);

  const q = find.trim().toLowerCase();
  const hits = useMemo(() => (q ? new Set(chart.items.flatMap((it, i) => (`${it.name} ${it.what}`.toLowerCase().includes(q) ? [i] : []))) : null), [q, chart]);

  const boxOf = (ids: number[]): Box | null => {
    if (!ids.length) return null;
    const xs = ids.map((i) => pts[i].x);
    const ys = ids.map((i) => pts[i].y);
    return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
  };
  const members = useMemo(() => chart.groups.map((_, gi) => chart.items.flatMap((it, i) => (it.group === gi ? [i] : []))), [chart]);

  // Each group's name goes beside its clump, where it covers the fewest dots and no other name: above, below, or to
  // either side. Placed again as it zooms, since names keep their size on screen.
  const labels = useMemo(() => {
    const f = FONT / k;
    const placed: (Box & { gi: number; x: number; y: number; anchor: "middle" | "start" | "end"; lines: string[] })[] = [];
    const order = members.map((m, gi) => ({ gi, n: m.length })).filter((g) => g.n).sort((a, b) => b.n - a.n);
    for (const { gi } of order) {
      const b = boxOf(members[gi])!;
      const lines = linesOf(`${chart.groups[gi].name} · ${members[gi].length}`);
      const w = Math.max(...lines.map((l) => l.length)) * f * 0.58;
      const h = f * 1.25 * lines.length;
      const cx = (b.x0 + b.x1) / 2;
      const cy = (b.y0 + b.y1) / 2;
      const m = (R + 4) / k;
      // Spots all round the clump, against its edge or a little out from it: the closest one clear of dots and other
      // names wins, so a name is always plainly its clump's.
      type Try = { x: number; y: number; anchor: "middle" | "start" | "end"; box: Box; far: number };
      const tries: Try[] = [];
      const reachX = (b.x1 - b.x0) / 2 + w * 0.7;
      const reachY = (b.y1 - b.y0) / 2 + h * 2.5;
      for (let dy = -reachY; dy <= reachY; dy += h / 3)
        for (let dx = -reachX; dx <= reachX; dx += w / 8) {
          const x = cx + dx;
          const y = cy + dy;
          const box = { x0: x - w / 2, x1: x + w / 2, y0: y - h / 2, y1: y + h / 2 };
          // How far the name is from the clump's edge, in lines.
          const gx = Math.max(0, box.x0 - b.x1, b.x0 - box.x1) / h;
          const gy = Math.max(0, box.y0 - b.y1, b.y0 - box.y1) / h;
          tries.push({ x, y: y - h / 2 + f * 0.95, anchor: "middle", box, far: Math.hypot(gx, gy) });
        }
      const cost = (t: Try) => {
        const r = t.box;
        let c = t.far * 3;
        for (const p of pts) if (p.x > r.x0 - R && p.x < r.x1 + R && p.y > r.y0 - R && p.y < r.y1 + R) c += 8;
        for (const o of placed) if (r.x0 < o.x1 && o.x0 < r.x1 && r.y0 < o.y1 && o.y0 < r.y1) c += 1000;
        if (r.x0 < 0 || r.x1 > W || r.y0 < 0 || r.y1 > H) c += 500;
        return c;
      };
      const best = tries.reduce((a, t) => (cost(t) < cost(a) ? t : a));
      placed.push({ ...best.box, gi, x: best.x, y: best.y, anchor: best.anchor, lines });
    }
    return placed;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [members, pts, k]);

  /** Zooms to a box (a group, or what was found), with room around it. */
  const zoomTo = (b: Box | null) => {
    if (!b) return;
    const w = Math.min(W, Math.max(W / ZOOM_MAX, (b.x1 - b.x0) * 1.5 + 80, ((b.y1 - b.y0) * 1.5 + 80) * (W / H)));
    setView(w >= W ? FULL : { x: (b.x0 + b.x1) / 2 - w / 2, y: (b.y0 + b.y1) / 2 - (w * H) / W / 2, w });
  };
  /** Zooms by `f` about a point of the chart (its middle, by default). */
  const zoomBy = (f: number, at?: { x: number; y: number }) =>
    setView((v) => {
      const w = Math.min(W, Math.max(W / ZOOM_MAX, v.w / f));
      if (w >= W) return FULL;
      const p = at ?? { x: v.x + v.w / 2, y: v.y + (v.w * H) / W / 2 };
      const s = w / v.w;
      return { x: p.x - (p.x - v.x) * s, y: p.y - (p.y - v.y) * s, w };
    });
  const toChart = (clientX: number, clientY: number) => {
    const r = svg.current!.getBoundingClientRect();
    return { x: view.x + ((clientX - r.left) / r.width) * view.w, y: view.y + ((clientY - r.top) / r.height) * ((view.w * H) / W) };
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
  // Dragging pans; a click without dragging picks what's under it.
  const drag = useRef<{ x: number; y: number; v: View; moved: boolean } | null>(null);

  /** Picked from the list: the chart zooms in on it and comes into view, so it's plain where it is. */
  const showFromList = (i: number) => {
    setPicked(i);
    const p = pts[i];
    zoomTo({ x0: p.x - 60, y0: p.y - 40, x1: p.x + 60, y1: p.y + 40 });
    svg.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  };
  const dim = (g: number, i?: number) => (hits ? (i !== undefined && hits.has(i) ? "" : " dim") : lit !== null && lit !== g ? " dim" : "");
  const thing = picked !== null ? chart.items[picked] : null;
  const showName = (i: number) => picked === i || (hits !== null && hits.size <= 12 && hits.has(i));

  return (
    <div className="figure figure-cluster" onPointerDown={stop}>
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
          <button type="button" onClick={() => zoomBy(1 / 1.6)} disabled={view.w >= W} title="Zoom out" aria-label="Zoom out">
            <i className="bi bi-zoom-out" aria-hidden />
          </button>
          <button type="button" onClick={() => setView(FULL)} disabled={view.w >= W} title="See it all" aria-label="See it all">
            <i className="bi bi-arrows-fullscreen" aria-hidden />
          </button>
          <button type="button" onClick={() => zoomBy(1.6)} disabled={view.w <= W / ZOOM_MAX + 1} title="Zoom in (or pinch; drag to move around)" aria-label="Zoom in">
            <i className="bi bi-zoom-in" aria-hidden />
          </button>
        </span>
      </div>
      <svg
        ref={svg}
        viewBox={`${view.x} ${view.y} ${view.w} ${(view.w * H) / W}`}
        className={`cluster-svg${view.w < W ? " zoomed" : ""}`}
        role="img"
        aria-label={chart.title}
        onPointerDown={(e) => {
          drag.current = { x: e.clientX, y: e.clientY, v: view, moved: false };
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
          // A click: on a dot, that thing; on a group's name, zoom to the group; elsewhere, let go.
          const under = document.elementFromPoint(e.clientX, e.clientY);
          const dot = under?.closest("[data-i]");
          const label = under?.closest("[data-g]");
          if (dot) setPicked(Number(dot.getAttribute("data-i")));
          else if (label) zoomTo(boxOf(members[Number(label.getAttribute("data-g"))]));
          else setPicked(null);
        }}
        onDoubleClick={(e) => zoomBy(2, toChart(e.clientX, e.clientY))}
      >
        <rect className="fig-frame" x={0.5} y={0.5} width={W - 1} height={H - 1} rx={6} vectorEffect="non-scaling-stroke" />
        {chart.items.map((it, i) => {
          const c = colorOf(it.group);
          const p = pts[i];
          return (
            <circle
              key={i}
              data-i={i}
              className={`cluster-dot${dim(it.group, i)}${picked === i ? " picked" : ""}${hits?.has(i) ? " hit" : ""}`}
              cx={p.x}
              cy={p.y}
              r={(picked === i ? R + 2.5 : R) / k}
              fill={ringed(it.group) ? "var(--card)" : c}
              stroke={c}
              strokeWidth={(ringed(it.group) ? 2.2 : 1) / k}
              onPointerEnter={() => setLit(it.group)}
              onPointerLeave={() => setLit(null)}
            >
              <title>{`${it.name}: ${it.what}`}</title>
            </circle>
          );
        })}
        {labels.map((l) => (
          <text
            key={l.gi}
            data-g={l.gi}
            className={`cluster-label${hits ? " dim" : lit !== null && lit !== l.gi ? " dim" : ""}`}
            x={l.x}
            y={l.y}
            textAnchor={l.anchor}
            fill={colorOf(l.gi)}
            style={{ fontSize: FONT / k, strokeWidth: 5 / k }}
          >
            <title>Zoom to this group</title>
            {l.lines.map((line, n) => (
              <tspan key={n} x={l.x} dy={n ? (FONT / k) * 1.2 : 0}>
                {line}
              </tspan>
            ))}
          </text>
        ))}
        {chart.items.map((it, i) =>
          showName(i) ? (
            <text key={`n${i}`} className="cluster-name" x={pts[i].x} y={pts[i].y + (R + 15) / k} textAnchor="middle" style={{ fontSize: 14 / k, strokeWidth: 5 / k }}>
              {it.name}
            </text>
          ) : null,
        )}
      </svg>
      {thing ? (
        <div className="cluster-thing">
          <div>
            <span className="cluster-swatch" style={{ background: ringed(thing.group) ? "transparent" : colorOf(thing.group), borderColor: colorOf(thing.group) }} />
            <strong>{thing.name}</strong> <span className="muted">({chart.groups[thing.group]?.name})</span>: {thing.what}
          </div>
          <div className="cluster-thing-actions">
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
      ) : (
        <p className="small muted figure-caption">
          {chart.caption ? `${chart.caption} ` : ""}
          {chart.placed === "meaning" ? "Each group is a clump; things close together are close in meaning." : "Only the groups mean anything here: where a point sits in its group doesn't."} Click a
          point to see what it is.
        </p>
      )}
      <div className="cluster-groups">
        {members.map((m, gi) => {
          const shown = hits ? m.filter((i) => hits.has(i)) : m;
          if (!shown.length) return null;
          const list = open.has(gi) || hits ? shown : shown.slice(0, 8);
          return (
            <section key={gi} className={hits ? "" : dim(gi).trim()} onPointerEnter={() => setLit(gi)} onPointerLeave={() => setLit(null)}>
              <h4>
                <span className="cluster-swatch" style={{ background: ringed(gi) ? "transparent" : colorOf(gi), borderColor: colorOf(gi) }} />
                {chart.groups[gi].name} <span className="muted small">{hits ? `${shown.length} of ${m.length}` : m.length}</span>
              </h4>
              {chart.groups[gi].note && <p className="small muted">{chart.groups[gi].note}</p>}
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
                <button type="button" className="link small" onClick={() => setOpen((s) => new Set(s).add(gi))}>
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
