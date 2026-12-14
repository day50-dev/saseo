// The timeline as a tree, in the top third of the window like a waterfall, the canvas live below it: down, one row for each thing made, in the order it was made; across,
// a tree, each thing centred over its children, which cascade down and to the right (src/treeTimeline.ts). New days and long
// pauses are marked at the left. A click on something still on the canvas goes to it, below; on something taken off
// since, it shows the canvas as it was when that was made.
import { useEffect, useMemo, useRef } from "react";
import type { TimelineStep } from "../shared/canvas.ts";
import { withMath } from "./MathText.tsx";
import { DROP, layTree } from "./treeTimeline.ts";

const BOX_W = 240;
const BOX_H = 34;
const ROW = 42;
const GAP = 18;
const TIMES = 112;
const PAD = 16;

const KIND: Record<string, string> = { card: "card", page: "page", map: "map", pdf: "PDF", video: "video", picture: "picture", note: "note" };
const clock = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const dayOf = (iso: string) => new Date(iso).toDateString();
const dayName = (iso: string) => new Date(iso).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });

export function TimelineTree(props: {
  steps: TimelineStep[];
  /** Whether a thing is on the canvas now. */
  present: (id: string) => boolean;
  /** Go to something on the canvas. */
  onGo: (id: string) => void;
  /** What's picked on the canvas, marked here. */
  current?: string | null;
  /** Show the canvas as it was at a step (for something taken off since). */
  onShowPast: (step: TimelineStep) => void;
  onClose: () => void;
  /** The pointer over something here (null when it leaves), so its counterpart on the canvas can be lit. */
  onHover?: (id: string | null) => void;
}) {
  // Pen strokes aren't things made; everything else is.
  const rows = useMemo(() => layTree(props.steps.filter((s) => s.kind !== "ink"), BOX_W, GAP), [props.steps]);
  const at = new Map(rows.map((r) => [r.id, r]));
  const left = (r: { x: number }) => TIMES + PAD + r.x - BOX_W / 2;
  const top = (r: { row: number }) => PAD + r.row * ROW;
  const width = TIMES + PAD * 2 + Math.max(0, ...rows.map((r) => r.x + BOX_W / 2));
  const height = PAD * 2 + rows.length * ROW;
  // What's picked on the canvas comes into view here too.
  const scroll = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (props.current) scroll.current?.querySelector(`[data-id="${CSS.escape(props.current)}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
  }, [props.current]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && props.onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [props]);

  return (
    <div className="tree-tl" role="dialog" aria-label="The timeline as a tree" onPointerDown={(e) => e.stopPropagation()} onWheel={(e) => e.stopPropagation()}>
      {/* Just the tree: closed by this, by Esc, or from the clock's menu. */}
      <button type="button" className="tree-tl-close" onClick={props.onClose} title="Close the tree (Esc)" aria-label="Close the tree">
        <i className="bi bi-x-lg" aria-hidden />
      </button>
      {rows.length === 0 ? (
        <p className="muted small tl-empty">Nothing has been made here yet.</p>
      ) : (
        <div className="tree-tl-scroll" ref={scroll}>
          <div className="tree-tl-sheet" style={{ width, height }}>
            <svg className="tree-tl-lines" width={width} height={height} aria-hidden>
              {rows.map((r) => {
                const p = r.from ? at.get(r.from) : undefined;
                if (!p) return null;
                // Down from the parent's middle to the rail under it, across, and down its own drop into it.
                const x1 = left(p) + BOX_W / 2;
                const y1 = top(p) + BOX_H;
                const rail = y1 + (ROW - BOX_H) / 2;
                const x2 = left(r) + BOX_W / 2 + DROP;
                const y2 = top(r);
                // A map's line to its source is broken, as on the canvas; anything else came from it.
                return <path key={r.id} className={r.step.kind === "map" || r.step.kind === "note" ? "broken" : undefined} d={`M${x1} ${y1} V${rail} H${x2} V${y2}`} />;
              })}
            </svg>
            {rows.map((r, i) => {
              const prev = rows[i - 1]?.step;
              const newDay = !prev || dayOf(prev.at) !== dayOf(r.step.at);
              const pause = !newDay && prev && Date.parse(r.step.at) - Date.parse(prev.at) > 3 * 3600_000;
              return (
                <div key={`t${r.id}`} className="tree-tl-time" style={{ top: top(r) }}>
                  {newDay ? <strong>{dayName(r.step.at)}</strong> : pause ? <em>{Math.round((Date.parse(r.step.at) - Date.parse(prev!.at)) / 3600_000)} h later</em> : null}
                  <span>{clock(r.step.at)}</span>
                </div>
              );
            })}
            {rows.map((r) => {
              const here = props.present(r.id);
              return (
                <button
                  key={r.id}
                  type="button"
                  className={`tree-tl-box k-${r.step.kind ?? "card"}${here ? "" : " gone"}${props.current === r.id ? " on" : ""}`}
                  data-id={r.id}
                  style={{ left: left(r), top: top(r), width: BOX_W, height: BOX_H }}
                  title={`${r.step.label}${here ? "" : " (taken off since: click to see the canvas as it was then)"}`}
                  onClick={() => (here ? props.onGo(r.id) : props.onShowPast(r.step))}
                  onPointerEnter={() => props.onHover?.(here ? r.id : null)}
                  onPointerLeave={() => props.onHover?.(null)}
                >
                  <span className="tree-tl-kind">{KIND[r.step.kind ?? "card"] ?? r.step.kind}</span>
                  <span className="tree-tl-name">{withMath(r.step.label)}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
