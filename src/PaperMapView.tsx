// A paper's map: what rests on what. Only what the paper itself ties together is drawn, in layers:
// what a result uses sits above it, a proof above what it proves, a special case under its general
// statement, and every line says what it is. Whatever the paper doesn't tie to anything is listed
// plainly underneath, with no lines, because a line there would claim a connection that isn't made.
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Chunk, ChunkMap } from "../shared/canvas.ts";
import { layersOf, spineView } from "../shared/paperMap.ts";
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
  const [opened, setOpened] = useState<Set<string>>(new Set());
  // A paper that numbers its statements: its spine, opened a result at a time. Else what rests on what, all at once.
  const spine = useMemo(() => (map.main ? spineView(map, opened) : null), [map, opened]);
  const flat = useMemo(() => (map.main ? null : layersOf(map)), [map]);
  const layers = spine ? spine.layers : flat!.layers;
  const edges = useMemo(
    () => (spine ? spine.edges.map((e) => ({ up: e.used, down: e.by, word: e.word, why: e.why, contrast: false })) : flat!.edges),
    [spine, flat],
  );
  const alone = flat?.alone ?? [];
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
        if (a.y > b.y) {
          // What's used sits under what uses it (a spine): up from its top into the other's bottom.
          const x0 = a.x + a.w / 2;
          const y0 = a.y;
          const x1 = b.x + b.w / 2;
          const y1 = b.y + b.h;
          const m = (y0 + y1) / 2;
          out.push({ d: `M${x0} ${y0} C${x0} ${m}, ${x1} ${m}, ${x1} ${y1 + 8}`, head: `${x1 - 5},${y1 + 8} ${x1 + 5},${y1 + 8} ${x1},${y1}`, x: (x0 + x1) / 2, y: m, word: e.word, why: e.why, contrast: false });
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
  }, [edges, reading, lit, layers, opened]);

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
          {(c.proofs?.length ?? 0) > 1 && <span>proved {c.proofs!.length} ways</span>}
          {!plain && (spine?.folded.get(c.id) ?? 0) > 0 && (
            <button type="button" className="link pm-open" title="Show what the paper says this rests on" onClick={() => setOpened((o) => new Set([...o, c.id]))}>
              Rests on {spine!.folded.get(c.id)} ▾
            </button>
          )}
          {!plain && opened.has(c.id) && (
            <button type="button" className="link pm-open" title="Fold what this rests on" onClick={() => setOpened((o) => new Set([...o].filter((x) => x !== c.id)))}>
              Fold ▴
            </button>
          )}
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

  // A result, and under it, side by side, what it rests on: each in a column of its own, so lines stay short.
  const tree = (id: string): React.ReactNode => {
    const c = byId.get(id);
    if (!c) return null;
    const under = spine?.kids.get(id) ?? [];
    return (
      <div key={id} className="pm-tree">
        {chunk(c)}
        {under.length > 0 && <div className="pm-kids">{under.map(tree)}</div>}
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
          <div className="sem-cat">{spine ? "Its main result, and what it rests on" : "What rests on what"}</div>
          <div className={`pm-graph${spine ? " pm-spine" : ""}`} ref={graph}>
            {spine
              ? tree(map.main!)
              : layers.map((row, r) => (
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
            {lines.map(
              (l, i) =>
                l.word && (
                  <span key={i} className={`pm-word${l.contrast ? " vs" : ""}`} style={{ left: l.x, top: l.y }} title={l.why}>
                    {l.word}
                  </span>
                ),
            )}
          </div>
        </div>
      ) : (
        <p className="muted small pm-none">The paper doesn’t say how its parts rest on each other, so nothing is drawn between them.</p>
      )}
      {spine && spine.around.length > 0 && (
        <div className="pm-section facet-why">
          <div className="sem-cat">Around it</div>
          <div className="pm-alone">{spine.around.map((id) => byId.get(id) && chunk(byId.get(id)!, true))}</div>
        </div>
      )}
      {spine && spine.off.length > 0 && (
        <details className="pm-section pm-off facet-here">
          <summary className="sem-cat">
            {spine.off.length} more {spine.off.length === 1 ? "statement" : "statements"} the paper doesn’t tie to its main result
          </summary>
          <div className="pm-alone">{spine.off.map((id) => byId.get(id) && chunk(byId.get(id)!, true))}</div>
        </details>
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
