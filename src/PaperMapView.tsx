// A paper's map: what rests on what. Only what the paper itself ties together is drawn, in layers:
// what a result uses sits above it, a proof above what it proves, a special case under its general
// statement, and every line says what it is. Whatever the paper doesn't tie to anything is listed
// plainly underneath, with no lines, because a line there would claim a connection that isn't made.
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Chunk, ChunkMap } from "../shared/canvas.ts";
import { layersOf } from "../shared/paperMap.ts";
import { withMath } from "./MathText.tsx";

type Line = { d: string; head: string; x: number; y: number; word: string; why: string; contrast: boolean };

export function PaperMapView(props: {
  map: ChunkMap;
  /** The reader's cards from each chunk, by its id. */
  lit: Record<string, string[]>;
  onFocusCard: (id: string) => void;
}) {
  const { map, lit } = props;
  const byId = useMemo(() => new Map(map.chunks.map((c) => [c.id, c])), [map]);
  const { layers, edges, alone } = useMemo(() => layersOf(map), [map]);
  const [reading, setReading] = useState<Set<string>>(new Set());
  const [lines, setLines] = useState<Line[]>([]);
  const graph = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = graph.current;
    if (!el) return;
    const draw = () => {
      const base = el.getBoundingClientRect();
      const k = el.offsetWidth / (base.width || 1);
      const box = (id: string) => {
        const e = el.querySelector(`[data-chunk="${id}"]`);
        if (!e) return null;
        const r = e.getBoundingClientRect();
        return { x: (r.left - base.left) * k, y: (r.top - base.top) * k, w: r.width * k, h: r.height * k };
      };
      const out: Line[] = [];
      for (const e of edges) {
        const a = box(e.up);
        const b = box(e.down);
        if (!a || !b) continue;
        if (Math.abs(a.y - b.y) < 4) {
          // Side by side: straight across, from the nearer edges.
          const [l, r] = a.x < b.x ? [a, b] : [b, a];
          const y = (Math.max(l.y, r.y) + Math.min(l.y + l.h, r.y + r.h)) / 2;
          const x0 = l.x + l.w;
          const x1 = r.x;
          out.push({ d: `M${x0} ${y} H${x1 - (e.contrast ? 0 : 8)}`, head: e.contrast ? "" : `${x1 - 8},${y - 5} ${x1 - 8},${y + 5} ${x1},${y}`, x: (x0 + x1) / 2, y, word: e.word, why: e.why, contrast: e.contrast });
          continue;
        }
        const x0 = a.x + a.w / 2;
        const y0 = a.y + a.h;
        const x1 = b.x + b.w / 2;
        const y1 = b.y;
        const m = (y0 + y1) / 2;
        out.push({ d: `M${x0} ${y0} C${x0} ${m}, ${x1} ${m}, ${x1} ${y1 - (e.contrast ? 0 : 8)}`, head: e.contrast ? "" : `${x1 - 5},${y1 - 8} ${x1 + 5},${y1 - 8} ${x1},${y1}`, x: (x0 + x1) / 2, y: m, word: e.word, why: e.why, contrast: e.contrast });
      }
      setLines(out);
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(el);
    return () => ro.disconnect();
  }, [edges, reading, lit, layers]);

  const chunk = (c: Chunk, plain = false) => {
    const cards = lit[c.id] ?? [];
    const open = reading.has(c.id);
    return (
      <div key={c.id} className={`cm-chunk pm-chunk${plain ? " plain" : ""}${cards.length ? " lit" : ""}${open ? " reading" : ""}`} data-chunk={plain ? undefined : c.id}>
        <button
          type="button"
          className="cm-title"
          title={open ? "Close the paper's words" : "Read it: the paper's own words"}
          onClick={() => setReading((r) => (r.has(c.id) ? new Set([...r].filter((x) => x !== c.id)) : new Set([...r, c.id])))}
        >
          {withMath(c.title)}
        </button>
        {!open && c.gist && <div className="cm-gist">{withMath(c.gist)}</div>}
        {open && (
          <div className="cm-words">
            {(c.words ?? []).map((p, i) => (
              <p key={i}>{withMath(p)}</p>
            ))}
          </div>
        )}
        <div className="cm-from">
          {c.page !== undefined && <span>p. {c.page}</span>}
          {c.section && <span>{withMath(c.section)}</span>}
          {cards.length > 0 && (
            <button type="button" className="link ol-cards" title="Go to the card you have from this part" onClick={() => props.onFocusCard(cards[0])}>
              {cards.length === 1 ? "Your card" : `${cards.length} of your cards`}
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="cm-body pm-body">
      <div className="cm-what facet-what">
        <div className="sem-cat">What it shows</div>
        <div className="ol-label">
          <div className="ol-name">{withMath(map.what.name)}</div>
          {map.what.words && <div className="ol-words">{withMath(map.what.words)}</div>}
        </div>
      </div>
      {layers.length > 0 ? (
        <div className="pm-section facet-parts">
          <div className="sem-cat">What rests on what</div>
          <div className="pm-graph" ref={graph}>
            {layers.map((row, r) => (
              <div key={r} className="pm-layer">
                {row.map((id) => byId.get(id) && chunk(byId.get(id)!))}
              </div>
            ))}
            <svg className="ol-lines">
              {lines.map((l, i) => (
                <g key={i}>
                  <path d={l.d} className={l.contrast ? "cm-cross" : "pm-line"} />
                  {l.head && <polygon points={l.head} className="ol-headp" />}
                </g>
              ))}
            </svg>
            {lines.map((l, i) => (
              <span key={i} className={`pm-word${l.contrast ? " vs" : ""}`} style={{ left: l.x, top: l.y }} title={l.why}>
                {l.word}
              </span>
            ))}
          </div>
        </div>
      ) : (
        <p className="muted small pm-none">The paper doesn’t say how its parts rest on each other, so nothing is drawn between them.</p>
      )}
      {alone.length > 0 && (
        <div className="pm-section facet-here">
          <div className="sem-cat">Not tied to the rest by the paper</div>
          <div className="pm-alone">{alone.map((id) => byId.get(id) && chunk(byId.get(id)!, true))}</div>
        </div>
      )}
    </div>
  );
}
