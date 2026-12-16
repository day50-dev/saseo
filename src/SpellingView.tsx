// A map in the shape letters (docs/SHAPES.md): the source spelled by the model, laid out mechanically
// (shared/spelling.ts) and drawn with the letters and nothing else. The words are HTML, so math renders and
// text wraps; the strokes are SVG under them. Each box is measured as drawn and the layout redone with
// its real height. What has no letter yet (a return, a correspondence, a hole) is said in words below.
import { EXPLAIN_EVENT } from "./Reader.tsx";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { BOX_W, LINE_W, layoutSpelling, type Spelling } from "../shared/spelling.ts";
import type { Extension } from "../shared/canvas.ts";
import { GrowButton, Grown, type GrowRequest } from "./Grow.tsx";
import { withMath } from "./MathText.tsx";

const GROWN_W = 380;
const clockOf = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
const estimate = (text: string, perLine: number, lineH: number) => Math.ceil(Math.max(1, text.length) / perLine) * lineH;

/**
 * `onExplain`: a card explaining these words (selected in a box, or a whole box from its +), with the box
 * they're in as their context; `clientY` is where on the screen they are.
 */
export function SpellingView({
  spelling,
  ext = [],
  lit,
  onFocusCard,
  onExplain,
  onGrow,
  onUngrow,
  onShow,
  onPortDown,
  onSourceAt,
}: {
  spelling: Spelling;
  /** Shapes grown from its boxes, as on a card. */
  ext?: Extension[];
  onExplain?: (text: string, context: string, clientY: number, node?: string) => void;
  /** The boxes your cards came from, and those cards. */
  lit?: Record<string, string[]>;
  onFocusCard?: (id: string) => void;
  /** A map is a card: each box has the card's + and grows the same shapes under it. */
  onGrow?: (r: GrowRequest) => void;
  onUngrow?: (extId: string) => void;
  onShow?: (cardId: string) => void;
  /** A box is a card too: its circle, dragged to another box, a card or a picture, asks how they're related. */
  onPortDown?: (node: string, e: React.PointerEvent) => void;
  /** A box's bookmark: where it's said in the source (its page, or its moment), to go and look. */
  onSourceAt?: (at: { para: number; page?: number; t?: number }) => void;
}) {
  const [picked, setPicked] = useState<{ text: string; context: string; node?: string; x: number; y: number; clientY: number } | null>(null);
  const byId = useMemo(() => new Map(spelling.nodes.map((n) => [n.id, n])), [spelling]);
  const [heights, setHeights] = useState<Record<string, number>>({});
  const [lineHeights, setLineHeights] = useState<Record<string, number>>({});
  const drawing = useMemo(
    () =>
      layoutSpelling(
        spelling,
        (id) => heights[id] ?? 24 + estimate(byId.get(id)?.name ?? "", 26, 19) + estimate(byId.get(id)?.says ?? "", 34, 17),
        (id) => lineHeights[id] ?? estimate(`${byId.get(id)?.name ?? ""}: ${byId.get(id)?.says ?? ""}`, 30, 17) + 6,
        // A box with something grown in it gets room for it, rather than squeezing it into a narrow column.
        (id) => (ext.some((e) => e.at === id) ? GROWN_W : BOX_W),
      ),
    [spelling, heights, lineHeights, byId, ext],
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

  const contextOf = (el: Element | null | undefined) => {
    const id = el?.closest<HTMLElement>("[data-node], [data-line]");
    const n = byId.get(id?.dataset.node ?? id?.dataset.line ?? "");
    return n ? `${n.name}: ${n.says}` : "";
  };
  const nodeOf = (el: Element | null | undefined) => {
    const id = el?.closest<HTMLElement>("[data-node], [data-line]");
    return id?.dataset.node ?? id?.dataset.line;
  };
  // Words selected in a box: offer to explain them, just under where they sit.
  const onMouseUp = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest(".descend, .grow-btn")) return;
    offer();
  };
  // On a touch screen a selection is a long press and its handles, with no mouse-up after: it's offered
  // once the selection stops changing.
  // One listener for as long as the map is here (it redraws often, which mustn't cancel the wait), calling
  // the latest offer.
  const offerRef = useRef<() => void>(() => {});
  const explains = Boolean(onExplain);
  useEffect(() => {
    if (!explains || !window.matchMedia?.("(pointer: coarse)").matches) return;
    let t: ReturnType<typeof setTimeout> | undefined;
    const change = () => {
      clearTimeout(t);
      t = setTimeout(() => offerRef.current(), 350);
    };
    document.addEventListener("selectionchange", change);
    return () => {
      clearTimeout(t);
      document.removeEventListener("selectionchange", change);
    };
  }, [explains]);
  const offer = () => {
    const sel = window.getSelection();
    const text = sel && !sel.isCollapsed ? sel.toString().replace(/\s+/g, " ").trim() : "";
    const drawingEl = root.current?.querySelector<HTMLElement>(".sp-drawing");
    const anchor = sel?.anchorNode instanceof Element ? sel.anchorNode : sel?.anchorNode?.parentElement;
    if (!text || !drawingEl || !anchor || !drawingEl.contains(anchor)) return setPicked(null);
    const r = sel!.getRangeAt(0).getBoundingClientRect();
    const box = drawingEl.getBoundingClientRect();
    const scale = box.width / drawingEl.offsetWidth || 1;
    setPicked({ text: text.slice(0, 300), context: contextOf(anchor), node: nodeOf(anchor), x: (r.left - box.left) / scale, y: (r.bottom - box.top) / scale + 6, clientY: r.top });
  };
  offerRef.current = offer;
  // Words picked in the phone's reader, from a box of this map: explained as if selected here.
  const explainRef = useRef(onExplain);
  explainRef.current = onExplain;
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const asked = (e: Event) => {
      const text = (e as CustomEvent<{ text: string }>).detail?.text?.trim();
      const node = e.target instanceof Element ? e.target : null;
      if (!text || !node || !explainRef.current) return;
      e.stopPropagation();
      explainRef.current(text.slice(0, 300), contextOf(node), node.getBoundingClientRect().top, nodeOf(node));
    };
    el.addEventListener(EXPLAIN_EVENT, asked);
    return () => el.removeEventListener(EXPLAIN_EVENT, asked);
  });

  // A box's name, and after it where it's said: a bookmark to the PDF's page or the video's moment, kept on the line
  // of the name's last word so it never wraps onto a line of its own.
  const nameOf = (node: Spelling["nodes"][number]) => {
    const mark =
      onSourceAt && node.at && (node.at.page !== undefined || node.at.t !== undefined) ? (
        <button
          type="button"
          className="link sp-at"
          title={node.at.page !== undefined ? `Where it's said: page ${node.at.page} of the PDF` : "Where it's said in the video: play from here"}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => onSourceAt(node.at!)}
        >
          {`[${node.at.page !== undefined ? node.at.page : clockOf(node.at.t!)}]`}
        </button>
      ) : null;
    if (!mark) return withMath(node.name);
    // A name with math in it isn't cut (its math must stay whole): the mark simply follows it.
    if (/\\\(/.test(node.name)) return <>{withMath(node.name)} {mark}</>;
    const cut = node.name.trimEnd().lastIndexOf(" ");
    return (
      <>
        {cut > 0 ? withMath(node.name.slice(0, cut + 1)) : null}
        <span className="sp-name-end">
          {cut > 0 ? node.name.slice(cut + 1).trimEnd() : withMath(node.name)}
          {"\u00a0"}
          {mark}
        </span>
      </>
    );
  };

  return (
    <div className="sp-body" ref={root} onMouseUp={onExplain ? onMouseUp : undefined}>
      {/* What this narrative is for: one facet of the source, its own card. */}
      {spelling.purpose && <h3 className="sp-purpose">{withMath(spelling.purpose)}</h3>}
      {spelling.glance && <p className="sp-glance">{withMath(spelling.glance)}</p>}
      <div className="sp-drawing" style={{ width: drawing.width, height: drawing.height }}>
        <svg className="sp-strokes" width={drawing.width} height={drawing.height} aria-hidden>
          {drawing.paths.map((p, i) => (
            <path key={`p${i}`} d={p.d} className={p.grey ? "sp-timeline" : p.dot ? "sp-rung" : "sp-line-stroke"} style={{ strokeWidth: p.w }} />
          ))}
          {drawing.rings.map((r, i) => (
            <circle key={`r${i}`} cx={r.x} cy={r.y} r={4.5} className="sp-ring" />
          ))}
          {drawing.shapes.map((s, i) => (
            <polygon key={`s${i}`} points={s.points} className={s.story ? "sem-story" : "sp-head"} />
          ))}
          {drawing.marks.map((m, i) => (
            <text key={`m${i}`} x={m.x} y={m.y} className="sp-mark" textAnchor="middle" style={{ fontSize: m.size, ...(m.plain ? { fontWeight: 400 } : {}) }}>
              {m.text}
            </text>
          ))}
        </svg>
        {drawing.nodes.map((n) => {
          const node = byId.get(n.id)!;
          return (
            <div key={n.id} className={`sp-node${lit?.[n.id]?.length ? " lit" : ""}`} data-node={n.id} style={{ left: n.x, top: n.y, width: n.w }}>
              {onGrow && <span className="sp-grow"><GrowButton at={n.id} onGrow={onGrow} below={false} /></span>}
              {onPortDown && <div className="port sp-port" title="Drag to another box, a card or a picture to ask how they are related" onPointerDown={(e) => onPortDown(n.id, e)} />}
              {n.when && <div className="sp-when">{n.when}</div>}
              <div className="sp-name">{nameOf(node)}</div>
              {node.says && <div className="sp-says">{withMath(node.says)}</div>}
              {lit?.[n.id]?.length && onFocusCard ? (
                <button type="button" className="link sp-cards" title="Go to the card you have from this box" onClick={() => onFocusCard(lit[n.id][0])}>
                  {lit[n.id].length === 1 ? "Your card" : `${lit[n.id].length} of your cards`}
                </button>
              ) : null}
              {onGrow && onUngrow && <Grown ext={ext} at={n.id} render={withMath} onGrow={onGrow} onRemove={onUngrow} onShow={onShow} />}
            </div>
          );
        })}
        {drawing.lines.map((l) => {
          const node = byId.get(l.id)!;
          return (
            <div key={l.id} className={`sp-line${lit?.[l.id]?.length ? " lit" : ""}`} data-line={l.id} style={{ left: l.x, top: l.y, width: LINE_W }}>
              {onGrow && <span className="sp-grow"><GrowButton at={l.id} onGrow={onGrow} below={false} /></span>}
              {onPortDown && <div className="port sp-port" title="Drag to another box, a card or a picture to ask how they are related" onPointerDown={(e) => onPortDown(l.id, e)} />}
              <b>{nameOf(node)}</b>
              {node.says ? <>: {withMath(node.says)}</> : null}
              {lit?.[l.id]?.length && onFocusCard ? (
                <button type="button" className="link sp-cards" title="Go to the card you have from this box" onClick={() => onFocusCard(lit[l.id][0])}>
                  {lit[l.id].length === 1 ? "Your card" : `${lit[l.id].length} of your cards`}
                </button>
              ) : null}
              {onGrow && onUngrow && <Grown ext={ext} at={l.id} render={withMath} onGrow={onGrow} onRemove={onUngrow} onShow={onShow} />}
            </div>
          );
        })}
        {picked && onExplain && (
          <button
            type="button"
            className="descend sp-explain"
            style={{ left: picked.x, top: picked.y }}
            onMouseDown={(e) => e.preventDefault()}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => {
              const p = picked;
              setPicked(null);
              window.getSelection()?.removeAllRanges();
              onExplain(p.text, p.context, p.clientY, p.node);
            }}
          >
            Explain “{picked.text.length > 60 ? `${picked.text.slice(0, 60)}…` : picked.text}”
          </button>
        )}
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
