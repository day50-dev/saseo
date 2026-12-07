// A map in the shape letters (docs/SHAPES.md): the source spelled by the model, laid out mechanically
// (shared/spelling.ts) and drawn with the letters and nothing else. The words are HTML, so math renders and
// text wraps; the strokes are SVG under them. Each box is measured as drawn and the layout redone with
// its real height. What has no letter yet (a return, a correspondence, a hole) is said in words below.
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { BOX_W, LINE_W, layoutSpelling, type Spelling } from "../shared/spelling.ts";
import { withMath } from "./MathText.tsx";

const estimate = (text: string, perLine: number, lineH: number) => Math.ceil(Math.max(1, text.length) / perLine) * lineH;

export function SpellingView({ spelling }: { spelling: Spelling }) {
  const byId = useMemo(() => new Map(spelling.nodes.map((n) => [n.id, n])), [spelling]);
  const [heights, setHeights] = useState<Record<string, number>>({});
  const [lineHeights, setLineHeights] = useState<Record<string, number>>({});
  const drawing = useMemo(
    () =>
      layoutSpelling(
        spelling,
        (id) => heights[id] ?? 24 + estimate(byId.get(id)?.name ?? "", 26, 19) + estimate(byId.get(id)?.says ?? "", 34, 17),
        (id) => lineHeights[id] ?? estimate(`${byId.get(id)?.name ?? ""}: ${byId.get(id)?.says ?? ""}`, 30, 17) + 6,
      ),
    [spelling, heights, lineHeights, byId],
  );
  const root = useRef<HTMLDivElement>(null);
  // Real heights, once drawn: the boxes' don't depend on where they are, so one pass settles it.
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const read = (sel: string, attr: string, have: Record<string, number>) => {
      const got: Record<string, number> = {};
      let changed = false;
      el.querySelectorAll<HTMLElement>(sel).forEach((b) => {
        const id = b.dataset[attr]!;
        got[id] = b.offsetHeight;
        if (Math.abs((have[id] ?? 0) - got[id]) > 1) changed = true;
      });
      return changed ? got : null;
    };
    const h = read(".sp-node", "node", heights);
    if (h) setHeights(h);
    const l = read(".sp-line", "line", lineHeights);
    if (l) setLineHeights(l);
  });

  return (
    <div className="sp-body" ref={root}>
      {spelling.glance && <p className="sp-glance">{withMath(spelling.glance)}</p>}
      <div className="sp-drawing" style={{ width: drawing.width, height: drawing.height }}>
        <svg className="sp-strokes" width={drawing.width} height={drawing.height} aria-hidden>
          {drawing.paths.map((p, i) => (
            <path key={`p${i}`} d={p.d} className={p.grey ? "sp-timeline" : "sp-line-stroke"} style={{ strokeWidth: p.w }} />
          ))}
          {drawing.shapes.map((s, i) => (
            <polygon key={`s${i}`} points={s.points} className={s.story ? "sem-story" : "sp-head"} />
          ))}
          {drawing.marks.map((m, i) => (
            <text key={`m${i}`} x={m.x} y={m.y} className="sp-mark" textAnchor="middle" style={{ fontSize: m.size }}>
              {m.text}
            </text>
          ))}
        </svg>
        {drawing.nodes.map((n) => {
          const node = byId.get(n.id)!;
          return (
            <div key={n.id} className="sp-node" data-node={n.id} style={{ left: n.x, top: n.y, width: BOX_W }}>
              {n.when && <div className="sp-when">{n.when}</div>}
              <div className="sp-name">{withMath(node.name)}</div>
              {node.says && <div className="sp-says">{withMath(node.says)}</div>}
            </div>
          );
        })}
        {drawing.lines.map((l) => {
          const node = byId.get(l.id)!;
          return (
            <div key={l.id} className="sp-line" data-line={l.id} style={{ left: l.x, top: l.y, width: LINE_W }}>
              <b>{withMath(node.name)}</b>
              {node.says ? <>: {withMath(node.says)}</> : null}
            </div>
          );
        })}
      </div>
      {drawing.notDrawn.length > 0 && (
        <div className="sp-notdrawn small muted">
          <div>Not drawn yet, since there's no shape for it yet:</div>
          <ul>
            {drawing.notDrawn.map((t, i) => (
              <li key={i}>{withMath(t)}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
