// A cluster chart on an object card (AXIOMS 14d: a chart, not the shape language): every thing a point, colored
// by its group, each group named where its points gather. Below it, the groups as a list, to read and to find
// a thing by. A point, or a name in the list, shows what that thing is.
import { useMemo, useState } from "react";
import type { ClusterChart } from "../shared/canvas.ts";

const W = 1000;
const H = 640;
const PAD = 36;
// Six colors; past six groups, the same colors again as rings, so no two groups look alike.
const colorOf = (g: number) => `var(--fig-${(g % 6) + 1})`;
const ringed = (g: number) => g >= 6;

const stop = (e: React.PointerEvent) => e.stopPropagation();

export function ClusterView({ chart }: { chart: ClusterChart }) {
  const [picked, setPicked] = useState<number | null>(null);
  const [lit, setLit] = useState<number | null>(null);
  const at = (x: number, y: number) => [PAD + x * (W - 2 * PAD), PAD + y * (H - 2 * PAD)] as const;

  // Each group's name goes where its points gather: the middle of them (the median, so a stray one doesn't pull it).
  const labels = useMemo(
    () =>
      chart.groups.map((g, gi) => {
        const mine = chart.items.filter((it) => it.group === gi);
        const mid = (v: number[]) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)] ?? 0.5;
        const [x, y] = at(mid(mine.map((it) => it.x)), mid(mine.map((it) => it.y)));
        return { ...g, gi, x, y: y - 12, n: mine.length };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [chart],
  );
  // Labels that would overlap are moved apart, up and down, until none do (their widths estimated from their length).
  const placedLabels = useMemo(() => {
    const ls = labels
      .filter((l) => l.n)
      .map((l) => {
        const w = (l.name.length + 5) * 9.8;
        return { ...l, w, x: Math.min(W - w / 2 - 6, Math.max(w / 2 + 6, l.x)) };
      });
    const LH = 26;
    for (let pass = 0; pass < 300; pass++) {
      let moved = false;
      ls.sort((a, b) => a.y - b.y);
      for (let i = 0; i < ls.length; i++)
        for (let j = i + 1; j < ls.length; j++) {
          const a = ls[i];
          const b = ls[j];
          const overlapX = Math.abs(a.x - b.x) < (a.w + b.w) / 2;
          const dy = b.y - a.y;
          if (overlapX && dy < LH) {
            const push = (LH - dy) / 2 + 0.5;
            a.y -= push;
            b.y += push;
            moved = true;
          }
        }
      for (const l of ls) l.y = Math.min(H - 8, Math.max(24, l.y));
      if (!moved) break;
    }
    return ls;
  }, [labels]);
  const dim = (g: number) => (lit !== null && lit !== g ? " dim" : "");
  const thing = picked !== null ? chart.items[picked] : null;

  return (
    <div className="figure figure-cluster" onPointerDown={stop}>
      <svg viewBox={`0 0 ${W} ${H}`} className="cluster-svg" role="img" aria-label={chart.title} onClick={() => setPicked(null)}>
        <rect className="fig-frame" x={0.5} y={0.5} width={W - 1} height={H - 1} rx={6} />
        {chart.items.map((it, i) => {
          const [x, y] = at(it.x, it.y);
          const c = colorOf(it.group);
          return (
            <circle
              key={i}
              className={`cluster-dot${dim(it.group)}${picked === i ? " picked" : ""}`}
              cx={x}
              cy={y}
              r={picked === i ? 8 : 5.5}
              fill={ringed(it.group) ? "var(--card)" : c}
              stroke={c}
              strokeWidth={ringed(it.group) ? 2.2 : 1}
              onClick={(e) => (e.stopPropagation(), setPicked(i))}
              onPointerEnter={() => setLit(it.group)}
              onPointerLeave={() => setLit(null)}
            >
              <title>{`${it.name}: ${it.what}`}</title>
            </circle>
          );
        })}
        {placedLabels.map((l) => (
          <text key={l.gi} className={`cluster-label${dim(l.gi)}`} x={l.x} y={l.y} textAnchor="middle" fill={colorOf(l.gi)}>
            {l.name} · {l.n}
          </text>
        ))}
        {thing && (() => {
          const [x, y] = at(thing.x, thing.y);
          return (
            <text className="cluster-name" x={x} y={y + 22} textAnchor={x > W - 160 ? "end" : x < 160 ? "start" : "middle"}>
              {thing.name}
            </text>
          );
        })()}
      </svg>
      {thing ? (
        <div className="cluster-thing">
          <span className="cluster-swatch" style={{ background: ringed(thing.group) ? "transparent" : colorOf(thing.group), borderColor: colorOf(thing.group) }} />
          <strong>{thing.name}</strong> <span className="muted">({chart.groups[thing.group]?.name})</span>: {thing.what}{" "}
          {thing.url && (
            <a href={thing.url} target="_blank" rel="noreferrer">
              {thing.url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")}
            </a>
          )}
        </div>
      ) : (
        <p className="small muted figure-caption">
          {chart.caption ? `${chart.caption} ` : ""}
          {chart.placed === "meaning" ? "Things close together are close in meaning." : "Only the groups mean anything here: where a point sits in its group doesn't."} Click a
          point to see what it is.
        </p>
      )}
      <ul className="cluster-groups">
        {labels.map((l) => (
          <li key={l.gi} className={dim(l.gi).trim()} onPointerEnter={() => setLit(l.gi)} onPointerLeave={() => setLit(null)}>
            <div className="cluster-group-head">
              <span className="cluster-swatch" style={{ background: ringed(l.gi) ? "transparent" : colorOf(l.gi), borderColor: colorOf(l.gi) }} />
              <strong>{l.name}</strong> <span className="muted small">{l.n}</span>
            </div>
            {l.note && <div className="small muted">{l.note}</div>}
            <div className="cluster-members">
              {chart.items.map((it, i) =>
                it.group === l.gi ? (
                  <button key={i} type="button" className={`link small${picked === i ? " on" : ""}`} onClick={() => setPicked(i)} title={it.what}>
                    {it.name}
                  </button>
                ) : null,
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
