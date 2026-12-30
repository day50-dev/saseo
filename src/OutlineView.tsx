// A map of a source on the canvas: its shape among plain labels, drawn with the same shapes as a
// card's (category tags, a bus into the steps, story arrows for their order, a Y into where it
// lands). The reader's cards light the labels they came from; a step opens onto its own map.
import { ActionButton } from "./ActionButton.tsx";
import { ProblemText } from "./ProblemText.tsx";
import { CloseButton } from "./CloseButton.tsx";
import { CheckMarks } from "./CheckMarks.tsx";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { clock as timeIn, type OutlineItem, type OutlineLabel, type Tint } from "../shared/canvas.ts";
import { ChunkMapView } from "./ChunkMapView.tsx";
import { PaperMapView } from "./PaperMapView.tsx";
import { SpellingView } from "./SpellingView.tsx";
import { ChatBox, HeadTools, MaxPage, PanelSpot } from "./Card.tsx";
import { QualityGlyph, THINKING_LEVELS, ThinkingMeter, type ThinkingLevel } from "./Qualities.tsx";
import type { GrowRequest } from "./Grow.tsx";
import { withMath } from "./MathText.tsx";

const clock = (t: number) => {
  const s = Math.max(0, Math.floor(t));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
};

/** Where a label's part starts, as a reader finds it. */
export const placeOf = (unit: OutlineItem["unit"], at: number) => (unit === "page" ? `p. ${at}` : clock(at));

type Lines = { thick: string[]; thin: string[]; heads: string[]; story: string[] };
const NONE: Lines = { thick: [], thin: [], heads: [], story: [] };

/** A story arrow from (x0, y) to (x1, y), or downward when `down`: the shape a card's order is drawn with. */
const storyArrow = (x0: number, y: number, x1: number) => {
  const k = (x1 - x0) / 40;
  return [[0, 7], [26, 7], [26, 0], [40, 12], [26, 24], [26, 17], [0, 17]].map(([a, b]) => `${x0 + a * k},${y - 12 + b}`).join(" ");
};
const headDown = (x: number, y: number) => `${x - 5},${y - 8} ${x + 5},${y - 8} ${x},${y}`;

export function OutlineView(props: {
  item: OutlineItem;
  /** The cards that came from each label's part, by its key. */
  lit: Record<string, string[]>;
  /** Steps already opened onto their own maps. */
  opened: Set<string>;
  z: number | undefined;
  selected: boolean;
  moving: boolean;
  onGrab: (e: React.PointerEvent) => void;
  /** Pointer down on its spot on the canvas while it's in the panel. */
  onSpotGrab?: (e: React.PointerEvent) => void;
  /** Its size as drawn: its height, and its width (a paper's map grows as it's opened). */
  onHeight: (h: number, w: number) => void;
  onOpen: (key: string) => void;
  onRetry: () => void;
  /** Revise it: the map as it is, what checking it found, tried again to do better. */
  onRevise?: (thinking?: ThinkingLevel) => void;
  onRemove: () => void;
  /** A map has a card's controls: fold, bookmark, link, copy and color. */
  onToggleCollapse: () => void;
  onBookmark?: () => void;
  onTint?: (tint: Tint | null) => void;
  /** Shown in the classic view, as a page of its own filling the window, until put back. */
  maximized?: boolean;
  onMaximize?: () => void;
  onFocusCard: (id: string) => void;
  /** A card explaining words on the map (selected, or a whole box from its +), with their box as context. */
  onExplain?: (text: string, context: string, clientY: number, node?: string) => void;
  /** Goes to where a box is said in the source: the PDF at its page, or the video at its moment. */
  onSourceAt?: (at: { para: number; page?: number; t?: number }) => void;
  /** A map's boxes your cards came from: box, the cards. */
  mapLit?: Record<string, string[]>;
  /** A map is a card: its boxes grow shapes as a card's pieces do. */
  onGrow?: (r: GrowRequest) => void;
  onUngrow?: (extId: string) => void;
  /** Takes or sets aside a cross-check's fix. */
  onCheck?: (checkId: string, action: "add" | "dismiss") => Promise<unknown>;
  /** Asking the map, as a card is asked. */
  onAsk?: (text: string) => void;
  /** A map is a card: its circle, dragged to a card or picture, asks how they're related. */
  onPortDown?: (e: React.PointerEvent) => void;
  /** Each of its boxes has the circle too. */
  onNodePortDown?: (node: string, e: React.PointerEvent) => void;
  /** For a linked page's map: the page's paragraphs, which its chunks are made of. */
  paras?: string[];
  /** Its size on the canvas, as the canvas knows it: its spot there while it's in the panel. */
  spot?: { w: number; h: number };
}) {
  const { item, lit } = props;
  const o = item.outline;
  const root = useRef<HTMLDivElement>(null);
  const [lines, setLines] = useState<Lines>(NONE);
  // Its size on the canvas, kept while it's in the panel so its spot there stays the same size.
  const size = useRef({ w: item.w, h: item.h ?? 400 });

  // The lines between the labels, measured where the labels are laid out.
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const draw = () => {
      // In the classic view it's a page: its size there isn't its size on the canvas.
      if (!props.maximized) {
        size.current = { w: el.offsetWidth, h: el.offsetHeight };
        props.onHeight(el.offsetHeight, el.offsetWidth);
      }
      if (!o) return setLines(NONE);
      // In the panel the lines are drawn in its body, which scrolls under the head: measured from the body's top, scrolled or not.
      const body = props.maximized ? (el.querySelector(":scope > .card-body") as HTMLElement | null) : null;
      const at = (body ?? el).getBoundingClientRect();
      const base = body ? { left: at.left - body.scrollLeft, top: at.top - body.scrollTop, width: at.width } : at;
      const k = el.offsetWidth / (el.getBoundingClientRect().width || 1);
      const box = (q: string) => {
        const e = el.querySelector(q);
        if (!e) return null;
        const r = e.getBoundingClientRect();
        return { x: (r.left - base.left) * k, y: (r.top - base.top) * k, w: r.width * k, h: r.height * k };
      };
      const d: Lines = { thick: [], thin: [], heads: [], story: [] };
      // Why it exists leads to what it is.
      const why = box(".ol-why");
      const what = box(".ol-what");
      if (why && what && o.why.length) d.story.push(storyArrow(why.x + why.w + 8, why.y + 52, what.x - 8));
      // What it is, down into what it shows: a bus over each row of steps, a drop into each.
      const whatLabel = box('[data-key="what"]');
      const shows = box(".ol-shows .sem-cat");
      const steps = o.steps.map((_, i) => box(`[data-key="step-${i}"]`)).filter((b): b is NonNullable<typeof b> => !!b);
      if (whatLabel && shows && steps.length) {
        const tx = shows.x + 14;
        // Down out of what it is, below the top row, across to the tag.
        const topBottom = Math.max(whatLabel.y + whatLabel.h, why ? why.y + why.h : 0);
        const mid = (topBottom + shows.y) / 2;
        d.thick.push(`M${whatLabel.x + 24} ${whatLabel.y + whatLabel.h} V${mid} H${tx} V${shows.y}`);
        const rows: (typeof steps)[] = [];
        for (const s of steps) {
          const row = rows.find((r) => Math.abs(r[0].y - s.y) < 4);
          if (row) row.push(s);
          else rows.push([s]);
        }
        const lastBus = rows.at(-1)![0].y - 18;
        d.thick.push(`M${tx} ${shows.y + shows.h} V${lastBus}`);
        for (const row of rows) {
          const busY = row[0].y - 18;
          const cs = row.map((s) => s.x + Math.min(s.w / 2, 60));
          d.thick.push(`M${tx} ${busY} H${Math.max(...cs)}`);
          cs.forEach((cx, i) => {
            d.thin.push(`M${cx} ${busY} V${row[i].y - 8}`);
            d.heads.push(headDown(cx, row[i].y));
          });
          // One after the next, across the row.
          for (let i = 0; i + 1 < row.length; i++) d.story.push(storyArrow(row[i].x + row[i].w + 3, row[i].y + 22, row[i + 1].x - 3));
        }
        // The last row adds up to where it lands: a Y into it.
        const landsTag = box(".ol-lands .sem-cat");
        if (landsTag) {
          const last = rows.at(-1)!;
          const jx = landsTag.x + landsTag.w / 2;
          const jy = landsTag.y - 22;
          for (const s of last) d.thin.push(`M${s.x + s.w / 2} ${s.y + s.h} L${jx} ${jy}`);
          d.thin.push(`M${jx} ${jy} V${landsTag.y - 8}`);
          d.heads.push(headDown(jx, landsTag.y));
        }
      }
      setLines(d);
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(el);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [o, lit, props.opened, props.maximized]);

  const label = (key: string, l: OutlineLabel, step = false) => {
    const cards = lit[key] ?? [];
    return (
      <div key={key} className={`ol-label${cards.length ? " lit" : ""}`} data-key={key}>
        <div className="ol-name">{withMath(l.name)}</div>
        {l.words && <div className="ol-words">{withMath(l.words)}</div>}
        <div className="ol-meta">
          <span>{placeOf(item.unit, l.at)}</span>
          {cards.length > 0 && (
            <button type="button" className="link ol-cards" title="Go to the card you have from this part" onClick={() => props.onFocusCard(cards[0])}>
              {cards.length === 1 ? "Your card" : `${cards.length} of your cards`}
            </button>
          )}
          {step && (
            <button type="button" className="link ol-open" title={props.opened.has(key) ? "Go to this part's map" : "Map this part from its own text"} onClick={() => props.onOpen(key)}>
              {props.opened.has(key) ? "Its map" : "Map this part"}
            </button>
          )}
        </div>
      </div>
    );
  };

  // A page's chunks come section by section: it's stuck only when no section has finished for a while.
  const since = item.mapProgress?.at ?? item.at;
  const stale = item.outlineState === "mapping" && Date.now() - Date.parse(since) > (item.under ? 4 : 8) * 60_000;
  const range =
    item.span.to <= 0 || !item.under
      ? ""
      : item.unit === "page"
        ? item.span.atTo === undefined
          ? `p. ${item.span.atFrom} to the end`
          : item.span.atTo === item.span.atFrom
            ? `p. ${item.span.atFrom}`
            : `pp. ${item.span.atFrom}–${item.span.atTo}`
        : `${placeOf("time", item.span.atFrom)}–${item.span.atTo === undefined ? "end" : placeOf("time", item.span.atTo)}`;
  const page = (
    <div
      ref={root}
      // A map in the shape letters is a card, and looks like one: its boxes sit on it, not loose on the canvas.
      className={`outline-item${item.unit === "para" ? " chunk-map" : ""}${item.spelled || (!item.under && !item.outline && !item.chunked) ? " spelled-map" : ""}${props.selected ? " selected" : ""}${props.moving ? " moving" : ""}${item.collapsed ? " collapsed" : ""}`}
      data-outline-id={item.id}
      data-tint={item.tint ?? undefined}
      // A paper's map is as wide as what's opened in it, never narrower than it was made.
      style={{ left: item.x, top: item.y, ...(item.spelled ? { minWidth: 420, width: "max-content" } : item.chunked?.paper ? { minWidth: item.w, width: "max-content" } : { width: item.w }), zIndex: props.z }}
    >
      <div
        className="ol-head"
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest("button, a")) return;
          props.onGrab(e);
        }}
        title="Drag to move the map"
      >
        {/* The controls on the top row, as on a card; the title on its own row under them. */}
        <span className="card-tools">
          <HeadTools
            id={item.id}
            noun="map"
            collapsed={item.collapsed}
            bookmarked={item.bookmarked}
            tint={item.tint ?? undefined}
            copy={() => mapText(item)}
            onToggleCollapse={props.onToggleCollapse}
            onBookmark={props.onBookmark}
            onTint={props.onTint}
            maximized={props.maximized}
            onMaximize={props.onMaximize}
            extra={
              <>
          {props.onRevise && item.outlineState === "done" && item.spelled && <ReviseBox item={item} onRevise={props.onRevise} />}
              </>
            }
          />
        </span>
        {/* In the classic view, × closes the view, as it would a window: the map stays on the canvas. */}
        {props.maximized ? (
          <CloseButton onClick={() => props.onMaximize?.()} label="Close the panel" title="Close the panel (Esc)" />
        ) : (
          <ActionButton kind="remove" title="Remove this map (Ctrl+Z brings it back)" label="Remove this map" onClick={props.onRemove} />
        )}
        <span className="ol-name-row">
          <span className="ol-kind">{item.under ? "Map of a part" : "Map"}</span>
          <span className="ol-title">{withMath(item.title)}</span>
          {range && <span className="ol-range">{range}</span>}
        </span>
      </div>
      {!item.collapsed && (
        <div className="card-body">
      {item.outlineState === "mapping" && !stale && (item.under ? <p className="muted small ol-status">Mapping it from the source’s own text…</p> : <MapProgress item={item} />)}
      {item.revising && <p className="muted small ol-status"><span className="spinner" /> Revising this map from what checking found…</p>}
      {item.reviseError && !item.revising && (
        <p className="fail small ol-status">
          {item.reviseError} {props.onRevise && <button type="button" className="link" onClick={() => props.onRevise!()}>Try again</button>}
        </p>
      )}
      {(item.outlineState === "failed" || stale) && (
        <div className="fail small ol-status">
          {stale ? "This map didn’t finish." : <ProblemText text={item.outlineError ?? ""} />} <button type="button" className="link" onClick={props.onRetry}>Try again</button>
        </div>
      )}
      {/* While it's made, its sketch is drawn as it's written; its boxes are worked once it's done (their ids can still change). */}
      {item.spelled && (item.outlineState === "mapping" ? <SpellingView spelling={item.spelled} /> : <SpellingView spelling={item.spelled} ext={item.ext} lit={props.mapLit} onFocusCard={props.onFocusCard} onExplain={props.onExplain} onGrow={props.onGrow} onUngrow={props.onUngrow} onShow={props.onFocusCard} onPortDown={props.onNodePortDown} onSourceAt={props.onSourceAt} />)}
      {item.spelled && item.outlineState !== "mapping" && props.onCheck && <CheckMarks checks={item.checks} root={root} render={withMath} onAct={props.onCheck} />}
      {item.spelled && item.outlineState !== "mapping" && props.onAsk && (
        <div className="sp-chat" onPointerDown={(e) => e.stopPropagation()}>
          <ChatBox card={item} sources={item.sources ?? []} onAsk={props.onAsk} onFocus={props.onFocusCard} />
        </div>
      )}
      {item.chunked?.paper && <PaperMapView map={item.chunked} lit={lit} onFocusCard={props.onFocusCard} />}
      {item.chunked && !item.chunked.paper && <ChunkMapView map={item.chunked} paras={props.paras ?? []} lit={lit} onFocusCard={props.onFocusCard} onHeight={() => {}} />}
      {o && (
        <div className="ol-body">
          <div className="ol-top">
            {o.why.length > 0 && (
              <div className="ol-col ol-why facet-why">
                <div className="sem-cat">Why it exists</div>
                {o.why.map((l, i) => label(`why-${i}`, l))}
              </div>
            )}
            <div className="ol-col ol-what facet-what">
              <div className="sem-cat">What it is</div>
              {label("what", o.what)}
            </div>
          </div>
          {o.steps.length > 0 && (
            <div className="ol-shows facet-parts">
              <div className="sem-cat">What it shows</div>
              <div className="ol-steps" style={{ gridTemplateColumns: `repeat(${Math.min(3, o.steps.length)}, minmax(0, 1fr))` }}>
                {o.steps.map((l, i) => label(`step-${i}`, l, true))}
              </div>
            </div>
          )}
          {o.lands && (
            <div className="ol-lands facet-here">
              <div className="sem-cat">Where it lands</div>
              {label("lands", o.lands)}
            </div>
          )}
        </div>
      )}
      {o && (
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
        </svg>
      )}
        </div>
      )}
      {/* Its circle, on the map itself, not in its body. */}
      {!item.collapsed && item.spelled && item.outlineState !== "mapping" && props.onPortDown && (
        <div className="port port-right" title="Drag to a card, a picture or another map to ask how they are related" onPointerDown={props.onPortDown} />
      )}
    </div>
  );
  return props.maximized ? (
    <>
      <PanelSpot x={item.x} y={item.y} w={props.spot?.w ?? size.current.w} h={props.spot?.h ?? size.current.h} title={item.title} onGrab={props.onSpotGrab} />
      <MaxPage title={item.title} onRestore={props.onMaximize}>
        {page}
      </MaxPage>
    </>
  ) : (
    page
  );
}

/**
 * A map being made takes minutes, so it shows what's being learned as it goes: the three readings, what
 * they find (the piece's main things, and why it has its shape), what they agreed on, and then the boxes
 * as they're drawn, with a clock.
 */
function MapProgress({ item }: { item: OutlineItem }) {
  const p = item.mapProgress;
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, []);
  const secs = Math.max(0, Math.round((Date.now() - Date.parse(p?.started ?? item.at)) / 1000));
  const clock = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;
  const readings = Math.min(p?.done ?? 0, 3);
  const drawing = p?.drawing !== undefined;
  // The reading that's found the most, for its main things; every reading's sense of the shape, once.
  const found = p?.found ?? [];
  const main = found.reduce<string[]>((a, f) => (f.main.length > a.length ? f.main : a), []);
  const why = [...new Set(found.flatMap((f) => f.why))].slice(0, 3);
  // A video with no transcript is listened to first, then mapped.
  if (p?.hearing && !p.parts) {
    const { upTo, of } = p.hearing;
    return (
      <div className="map-progress ol-status" role="status">
        <div className="mp-head">
          <span className="spinner" />
          <span className="mp-step">Listening to the video first{of ? `: ${timeIn(Math.min(upTo, of))} of ${timeIn(of)}` : "…"}</span>
          <span className="mp-clock">{clock}</span>
        </div>
        <div className="mp-note">It has no transcript, so Saseo hears it once. Then it's mapped.</div>
      </div>
    );
  }
  // Made from a notes sheet: each part's notes as they're written, then its shape, its boxes, the check.
  if (p?.parts) {
    const parts = p.parts;
    const read = parts.filter((x) => x.done).length;
    const step =
      p.phase === "checking"
        ? "Checking the drawing"
        : p.phase === "drawing"
          ? "Drawing it in shapes, from the notes"
          : p.phase === "shape"
            ? "Finding its shape in the notes"
            : `Reading it part by part, taking notes: ${read} of ${parts.length} parts`;
    return (
      <div className="map-progress ol-status" role="status">
        <div className="mp-head">
          <span className="spinner" />
          <span className="mp-step">{step}</span>
          <span className="mp-clock">{clock}</span>
        </div>
        {p.words && p.phase === "notes" ? <div className="mp-note">{p.words.toLocaleString()} words, in {parts.length} parts.</div> : null}
        {p.resumed ? <div className="mp-note">The server restarted partway, so this started again. The parts already read are kept.</div> : null}
        {p.phase === "drawing" || p.phase === "checking" ? (
          <>
            {p.agreed?.length ? (
              <div className="mp-block">
                <div className="mp-label">Its shape</div>
                {p.agreed.map((w, i) => (
                  <p key={i} className="mp-why">{withMath(w)}</p>
                ))}
              </div>
            ) : null}
            <div className="mp-block">
              <div className="mp-label">{p.drawing?.length ? "Its boxes so far" : "Laying out its boxes…"}</div>
              <div className="mp-chips">
                {p.drawing?.map((n, i) => (
                  <span key={i} className="mp-chip">{withMath(n)}</span>
                ))}
              </div>
            </div>
          </>
        ) : (
          <div className="mp-block mp-sheet">
            <div className="mp-label">Notes</div>
            {parts.map((x, i) => (
              <div key={i} className="mp-part">
                <div className="mp-part-title">
                  {x.done ? <i className="bi bi-check2" aria-hidden /> : <span className="spinner" />} {withMath(x.title)}
                </div>
                {x.notes.length > 0 && (
                  <div className="mp-chips">
                    {x.notes.map((n, k) => (
                      <span key={k} className="mp-chip">{withMath(n)}</span>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }
  return (
    <div className="map-progress ol-status" role="status">
      <div className="mp-head">
        <span className="spinner" />
        <span className="mp-step">
          {!p
            ? "Starting…"
            : drawing
              ? "Drawing it in shapes"
              : `Reading it three times at once, for its shape: ${readings} of 3 done`}
        </span>
        <span className="mp-clock">{clock}</span>
      </div>
      {p?.words && !drawing ? <div className="mp-note">{p.words.toLocaleString()} words. This takes a few minutes.</div> : null}
      {drawing ? (
        <>
          {p?.agreed?.length ? (
            <div className="mp-block">
              <div className="mp-label">The readings agree on its shape</div>
              {p.agreed.map((w, i) => (
                <p key={i} className="mp-why">{withMath(w)}</p>
              ))}
            </div>
          ) : null}
          <div className="mp-block">
            <div className="mp-label">{p?.drawing?.length ? "Its boxes so far" : "Laying out its boxes…"}</div>
            <div className="mp-chips">
              {p?.drawing?.map((n, i) => (
                <span key={i} className="mp-chip">{withMath(n)}</span>
              ))}
            </div>
          </div>
        </>
      ) : (
        <>
          {main.length > 0 && (
            <div className="mp-block">
              <div className="mp-label">Its main things, so far</div>
              <div className="mp-chips">
                {main.map((n, i) => (
                  <span key={i} className="mp-chip">{withMath(n)}</span>
                ))}
              </div>
            </div>
          )}
          {why.length > 0 && (
            <div className="mp-block">
              <div className="mp-label">Its shape, as the readings see it</div>
              {why.map((w, i) => (
                <p key={i} className="mp-why">{withMath(w)}</p>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** A map as text, for Copy: its title, then each narrative's purpose and its boxes, "name: what it says". */
export function mapText(item: OutlineItem): string {
  const out = [`# ${item.title}`];
  const maps = item.spelled ? [item.spelled] : [];
  for (const sp of maps) {
    if (sp.purpose) out.push("", `## ${sp.purpose}`);
    if (sp.glance) out.push("", sp.glance);
    out.push("", ...sp.nodes.map((n) => `- ${n.name}${n.says ? `: ${n.says}` : ""}${n.at?.page !== undefined ? ` [${n.at.page}]` : ""}`));
  }
  const o = item.outline;
  if (o) {
    const line = (l: OutlineLabel) => `- ${l.name}${l.words ? `: ${l.words}` : ""}`;
    if (o.why.length) out.push("", "## Why it exists", ...o.why.map(line));
    out.push("", "## What it is", line(o.what));
    if (o.steps.length) out.push("", "## What it shows", ...o.steps.map(line));
    if (o.lands) out.push("", "## Where it lands", line(o.lands));
  }
  return out.join("\n");
}

/** A map's Revise: a box first, with how hard it thinks for this revision, starting where the account has it. */
function ReviseBox({ item, onRevise }: { item: OutlineItem; onRevise: (thinking?: ThinkingLevel) => void }) {
  const [open, setOpen] = useState(false);
  const [thinkingNow, setThinkingNow] = useState<ThinkingLevel>("off");
  const [thinkTo, setThinkTo] = useState<ThinkingLevel | undefined>();
  useEffect(() => {
    if (!open) return;
    let live = true;
    fetch("/api/me/thinking")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => live && THINKING_LEVELS.includes(d?.thinking) && setThinkingNow(d.thinking))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [open]);
  const open_ = item.checks?.filter((c) => c.status === "open").length ?? 0;
  return (
    <span className="redo-wrap">
      <button
        type="button"
        className={`icon-btn map-revise-btn${open ? " on" : ""}${item.revising ? " on revising" : ""}`}
        title={item.revising ? "Revising it…" : `Revise this map${open_ ? ` (${open_})` : ""}`}
        aria-label="Revise this map"
        aria-expanded={open}
        disabled={Boolean(item.revising)}
        onClick={() => (setThinkTo(undefined), setOpen(!open))}
      >
        <i className="bi bi-arrow-repeat" aria-hidden />
        <span className="menu-word">Revise</span>
      </button>
      <QualityGlyph thinking={item.thinking} working={Boolean(item.revising)} onOpen={() => (setThinkTo(undefined), setOpen(true))} />
      {open && (
        <form
          className="redo-confirm"
          role="dialog"
          aria-label="Revise this map"
          onPointerDown={(e) => e.stopPropagation()}
          onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
          onSubmit={(e) => {
            e.preventDefault();
            setOpen(false);
            onRevise(thinkTo);
          }}
        >
          <ThinkingMeter at={thinkingNow} to={thinkTo} setTo={setThinkTo} />
          <span className="redo-confirm-actions">
            <button type="button" className="secondary" onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button type="submit" autoFocus>
              Revise
            </button>
          </span>
        </form>
      )}
    </span>
  );
}
