// A linked page's map: what it is, then the threads a reader can follow through it, each a row of
// chunks in the page's order. A chunk is the page's own paragraphs; open it to read them. The kind
// of relation picks the shape: a case of a pattern hangs under it, a contrast is ⊣⊢ between them, one step
// after another is a story arrow, and what the page says joins two threads is a dashed line.
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Chunk, ChunkMap } from "../shared/canvas.ts";
import { withMath } from "./MathText.tsx";

type Lines = { thick: string[]; thin: string[]; heads: string[]; story: string[]; cross: { d: string; x: number; y: number; why: string }[]; vs: { x0: number; x1: number; y: number }[] };
/** ⊣⊢ between two side by side: each runs into its own wall, the walls face each other. */
const versusPath = (x0: number, x1: number, y: number) => {
  const x = (x0 + x1) / 2;
  return `M${x0} ${y} H${x - 6} M${x - 6} ${y - 18} V${y + 18} M${x1} ${y} H${x + 6} M${x + 6} ${y - 18} V${y + 18}`;
};
const NONE: Lines = { thick: [], thin: [], heads: [], story: [], cross: [], vs: [] };
const storyArrow = (x0: number, y: number, x1: number) => {
  const k = (x1 - x0) / 40;
  return [[0, 7], [26, 7], [26, 0], [40, 12], [26, 24], [26, 17], [0, 17]].map(([a, b]) => `${x0 + a * k},${y - 12 + b}`).join(" ");
};
const headDown = (x: number, y: number) => `${x - 5},${y - 8} ${x + 5},${y - 8} ${x},${y}`;
const headRight = (x: number, y: number) => `${x - 8},${y - 5} ${x - 8},${y + 5} ${x},${y}`;

/** How many threads start open: the rest are folded to a line each. */
const OPEN_AT_FIRST = 3;
/** Paragraph numbers as a reader sees them: "¶ 12", "¶ 12–14", "¶ 12, 20". */
const paraRange = (ps: number[]) => {
  const n = ps.map((p) => p + 1);
  const run = n.every((p, i) => i === 0 || p === n[i - 1] + 1);
  return `¶ ${run && n.length > 1 ? `${n[0]}–${n.at(-1)}` : n.slice(0, 3).join(", ")}${!run && n.length > 3 ? "…" : ""}`;
};
/** A paragraph as read: headings and pictures aside, markdown links as their words. */
const readable = (p: string) => p.replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").trim();

export function ChunkMapView(props: {
  map: ChunkMap;
  /** The page's paragraphs, as the map numbers them. */
  paras: string[];
  /** The reader's cards from each chunk, by its id. */
  lit: Record<string, string[]>;
  onFocusCard: (id: string) => void;
  onHeight: () => void;
}) {
  const { map, lit } = props;
  const byId = useMemo(() => new Map(map.chunks.map((c) => [c.id, c])), [map]);
  // Chunks in no thread are still the page's: they're a thread of their own, last.
  const threads = useMemo(() => {
    const inOne = new Set(map.threads.flatMap((t) => t.ids));
    const rest = map.chunks.filter((c) => !inOne.has(c.id)).map((c) => c.id);
    return [...map.threads, ...(rest.length ? [{ name: "Also on the page", ids: rest }] : [])];
  }, [map]);
  const [open, setOpen] = useState<Set<number>>(() => new Set(threads.map((_, i) => i).slice(0, OPEN_AT_FIRST)));
  const [reading, setReading] = useState<Set<string>>(new Set());
  const root = useRef<HTMLDivElement>(null);
  const [lines, setLines] = useState<Lines>(NONE);

  // Within a thread: a chunk the page calls a case of an earlier one hangs under it, as a set.
  const steps = (ids: string[]) => {
    const out: { head: string; cases: string[] }[] = [];
    for (const id of ids) {
      const of = map.links.find((l) => l.from === id && l.kind === "example of" && out.some((s) => s.head === l.to));
      if (of) out.find((s) => s.head === of.to)!.cases.push(id);
      else out.push({ head: id, cases: [] });
    }
    return out;
  };
  const threadsOf = useMemo(() => {
    const m = new Map<string, string[]>();
    threads.forEach((t) => t.ids.forEach((id) => m.set(id, [...(m.get(id) ?? []), t.name])));
    return m;
  }, [threads]);

  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const draw = () => {
      props.onHeight();
      const base = el.getBoundingClientRect();
      const k = el.offsetWidth / (base.width || 1);
      const rect = (e: Element) => {
        const r = e.getBoundingClientRect();
        return { x: (r.left - base.left) * k, y: (r.top - base.top) * k, w: r.width * k, h: r.height * k };
      };
      const box = (q: string) => {
        const e = el.querySelector(q);
        return e ? rect(e) : null;
      };
      const d: Lines = { thick: [], thin: [], heads: [], story: [], cross: [], vs: [] };
      const what = box(".cm-what .ol-label");
      const tag = box(".cm-shows > .sem-cat");
      const tags = [...el.querySelectorAll(".cm-thread-tag, .cm-fold")].map(rect);
      if (what && tag && tags.length) {
        const sx = tag.x + 14;
        d.thick.push(`M${what.x + 24} ${what.y + what.h} V${tag.y}`);
        const last = tags.at(-1)!;
        d.thick.push(`M${sx} ${tag.y + tag.h} V${last.y + last.h / 2}`);
        for (const t of tags) d.thin.push(`M${sx} ${t.y + t.h / 2} H${t.x - 2}`);
      }
      // Along each open thread.
      el.querySelectorAll<HTMLElement>(".cm-thread").forEach((row) => {
        const t = row.querySelector(".cm-thread-tag");
        const heads = [...row.querySelectorAll(":scope .cm-step > .cm-chunk")].map(rect);
        if (t && heads[0]) {
          const tb = rect(t);
          const y = Math.min(tb.y + tb.h / 2, heads[0].y + 30);
          d.thin.push(`M${tb.x + tb.w} ${y} H${heads[0].x - 2}`);
          d.heads.push(headRight(heads[0].x, y));
        }
        const ids = [...row.querySelectorAll<HTMLElement>(":scope .cm-step > .cm-chunk")].map((e) => e.dataset.chunk!);
        for (let i = 0; i + 1 < heads.length; i++) {
          const a = heads[i];
          const b = heads[i + 1];
          if (Math.abs(a.y - b.y) > 4) continue;
          const contrast = map.links.some((l) => l.kind === "contrasts with" && ((l.from === ids[i] && l.to === ids[i + 1]) || (l.to === ids[i] && l.from === ids[i + 1])));
          if (contrast) d.vs.push({ x0: a.x + a.w, x1: b.x, y: a.y + 30 });
          else d.story.push(storyArrow(a.x + a.w + 4, a.y + 30, b.x - 4));
        }
        // A pattern's cases hang from it.
        row.querySelectorAll(".cm-step").forEach((s) => {
          const h = s.querySelector(":scope > .cm-chunk");
          const cs = [...s.querySelectorAll(":scope > .cm-cases > .cm-chunk")].map(rect);
          if (!h || !cs.length) return;
          // A bus over each row of cases, a drop into each: the shape a pattern's cases are drawn with.
          const hb = rect(h);
          const x = hb.x + 14;
          const rows: (typeof cs)[] = [];
          for (const c of cs) {
            const row = rows.find((r) => Math.abs(r[0].y - c.y) < 4);
            if (row) row.push(c);
            else rows.push([c]);
          }
          d.thin.push(`M${x} ${hb.y + hb.h} V${rows.at(-1)![0].y - 12}`);
          for (const row of rows) {
            const busY = row[0].y - 12;
            const xs = row.map((c) => c.x + 30);
            d.thin.push(`M${x} ${busY} H${Math.max(...xs)}`);
            for (const cx of xs) {
              d.thin.push(`M${cx} ${busY} V${row[0].y - 8}`);
              d.heads.push(headDown(cx, row[0].y));
            }
          }
        });
      });
      // What the page says joins two open threads: from the first showing of each.
      const first = new Map<string, ReturnType<typeof rect>>();
      el.querySelectorAll<HTMLElement>(".cm-chunk[data-chunk]").forEach((e) => {
        if (!first.has(e.dataset.chunk!)) first.set(e.dataset.chunk!, rect(e));
      });
      const rowOf = new Map<string, number>();
      el.querySelectorAll<HTMLElement>(".cm-thread").forEach((row, r) => row.querySelectorAll<HTMLElement>(".cm-chunk[data-chunk]").forEach((e) => rowOf.has(e.dataset.chunk!) || rowOf.set(e.dataset.chunk!, r)));
      let n = 0;
      for (const l of map.links) {
        if (l.kind === "example of" || l.kind === "contrasts with" || n >= 8) continue;
        // From the cause, from the part, or from what's needed first, to the other.
        const [fromId, toId] = l.kind === "depends on" ? [l.to, l.from] : [l.from, l.to];
        const a = first.get(fromId);
        const b = first.get(toId);
        if (!a || !b || rowOf.get(fromId) === rowOf.get(toId)) continue;
        const down = a.y < b.y;
        const x0 = a.x + a.w / 2;
        const x1 = b.x + b.w / 2;
        const y0 = down ? a.y + a.h : a.y;
        const y1 = down ? b.y : b.y + b.h;
        const midY = (y0 + y1) / 2;
        d.cross.push({ d: `M${x0} ${y0} C${x0} ${midY}, ${x1} ${midY}, ${x1} ${y1 + (down ? -8 : 8)}`, x: (x0 + x1) / 2, y: midY, why: l.why || l.kind });
        d.heads.push(down ? headDown(x1, y1) : `${x1 - 5},${y1 + 8} ${x1 + 5},${y1 + 8} ${x1},${y1}`);
        n++;
      }
      setLines(d);
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(el);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, open, reading, lit]);

  const chunk = (c: Chunk, thread: string, small = false) => {
    const cards = lit[c.id] ?? [];
    const others = (threadsOf.get(c.id) ?? []).filter((t) => t !== thread);
    const isOpen = reading.has(c.id);
    return (
      <div key={c.id} className={`cm-chunk${small ? " small" : ""}${cards.length ? " lit" : ""}${isOpen ? " reading" : ""}`} data-chunk={c.id}>
        <button
          type="button"
          className="cm-title"
          title={isOpen ? "Close the page's words" : "Read it: the page's own words"}
          onClick={() => setReading((r) => (r.has(c.id) ? new Set([...r].filter((x) => x !== c.id)) : new Set([...r, c.id])))}
        >
          {withMath(c.title)}
        </button>
        {c.when && <div className="cm-when">{c.when}</div>}
        {!isOpen && c.gist && <div className="cm-gist">{withMath(c.gist)}</div>}
        {isOpen && (
          <div className="cm-words">
            {c.paras.map((p) => props.paras[p]).filter((p) => p && !p.startsWith("#") && readable(p)).slice(0, 8).map((p, i) => (
              <p key={i}>{withMath(readable(p))}</p>
            ))}
          </div>
        )}
        <div className="cm-from">
          <span>
            {paraRange(c.paras)}
            {c.section ? ` · ${c.section}` : ""}
          </span>
          {others.length > 0 && <span className="cm-also">also in {others.join(", ")}</span>}
          {cards.length > 0 && (
            <button type="button" className="link ol-cards" title="Go to the card you have from this part" onClick={() => props.onFocusCard(cards[0])}>
              {cards.length === 1 ? "Your card" : `${cards.length} of your cards`}
            </button>
          )}
        </div>
      </div>
    );
  };

  const toggle = (i: number) => setOpen((o) => (o.has(i) ? new Set([...o].filter((x) => x !== i)) : new Set([...o, i])));
  return (
    <div ref={root} className="cm-body">
      <div className="cm-what facet-what">
        <div className="sem-cat">What it is</div>
        <div className="ol-label">
          <div className="ol-name">{withMath(map.what.name)}</div>
          {map.what.words && <div className="ol-words">{withMath(map.what.words)}</div>}
        </div>
      </div>
      <div className="cm-shows facet-parts">
        <div className="sem-cat">
          What it shows: {threads.length} {threads.length === 1 ? "thread" : "threads"}
        </div>
        {threads.map((t, i) =>
          open.has(i) ? (
            <div key={i} className="cm-thread">
              <button type="button" className="cm-thread-tag" title="Fold this thread" onClick={() => toggle(i)}>
                {withMath(t.name)}
                <small>{t.ids.length} chunks · fold</small>
              </button>
              <div className="cm-steps">
                {steps(t.ids).map((s) => (
                  <div key={s.head} className="cm-step">
                    {byId.get(s.head) && chunk(byId.get(s.head)!, t.name)}
                    {s.cases.length > 0 && <div className="cm-cases">{s.cases.map((id) => byId.get(id) && chunk(byId.get(id)!, t.name, true))}</div>}
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <button key={i} type="button" className="cm-fold" title="Open this thread" onClick={() => toggle(i)}>
              ▸ {withMath(t.name)} · {t.ids.length}
            </button>
          ),
        )}
      </div>
      <svg className="ol-lines">
        {lines.thick.map((p, i) => (
          <path key={`k${i}`} d={p} className="ol-thick" />
        ))}
        {lines.thin.map((p, i) => (
          <path key={`n${i}`} d={p} className="ol-thin" />
        ))}
        {lines.heads.map((p, i) => (
          <polygon key={`h${i}`} points={p} className="ol-headp" />
        ))}
        {lines.story.map((p, i) => (
          <polygon key={`s${i}`} points={p} className="sem-story" />
        ))}
        {lines.vs.map((v, i) => (
          <path key={`v${i}`} d={versusPath(v.x0, v.x1, v.y)} className="cm-vs" />
        ))}
        {lines.cross.map((c, i) => (
          <g key={`c${i}`}>
            <path d={c.d} className="cm-cross" />
            <text x={c.x} y={c.y - 4} className="cm-cross-why" textAnchor="middle">
              {withMath(c.why)}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}
