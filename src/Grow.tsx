// Growing an explanation's diagram from any piece of it: pick a shape from the shape language
// (or say what you want and the librarian picks), and it grows right there. Each piece
// of what grows can grow in turn.
import { ActionButton } from "./ActionButton.tsx";
import { ProblemText } from "./ProblemText.tsx";
import { onTapAway } from "./tapAway.ts";
import { Fragment, type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { withMath } from "./MathText.tsx";

/** The most parts side by side before they stack in rows. */
const PARTS_PER_ROW = 4;
/** A part's column narrower than this reads as a ribbon of short lines: fewer to a row instead… */
const PART_MIN_WIDTH = 200;
/** …once it's this tall: a short part in a narrow column is fine. */
const NARROW_TALL = 150;
import type { Extension, ExtensionShape } from "../shared/canvas.ts";

type Render = (text: string) => ReactNode;

/** `said`: the words a button stands for, kept on the card as what the reader asked. */
export type GrowRequest = { at: string; shape?: ExtensionShape; ask?: string; said?: string; focus?: string };

const SHAPES: { shape: ExtensionShape; label: string; hint: string; icon: ReactNode }[] = [
  { shape: "aside", label: "Say more", hint: "An aside: a few lines off to the side about this", icon: <AsideIcon /> },
  { shape: "why", label: "Why?", hint: "A path of reasons that ends here: since… so…", icon: <PathIcon /> },
  { shape: "then", label: "Then what?", hint: "A path of what follows from this", icon: <PathIcon down /> },
  { shape: "steps", label: "Steps", hint: "How it's done, as numbered steps", icon: <StepsIcon /> },
  { shape: "parts", label: "Break it down", hint: "The parts it's made of, and what they add up to", icon: <PartsIcon /> },
  { shape: "split", label: "Two ways", hint: "Two ways to the same end, or two cases", icon: <SplitIcon /> },
  { shape: "example", label: "For example", hint: "One concrete example, worked through", icon: <ExampleIcon /> },
];

/**
 * The + on a piece. Opened, it's a wide row under the piece's line, where what grows will go, pushing what follows
 * down: the shapes as shortcuts on top, a long box for your own question under them, with Add inside it. It still goes away when you click
 * elsewhere. `below` off (a map's box, a section's heading), it floats over the card instead.
 */
export function GrowButton({
  at,
  onGrow,
  title = "Grow more from this",
  below = true,
  onNote,
}: {
  at: string;
  onGrow: (r: GrowRequest) => void;
  title?: string;
  below?: boolean;
  /** Given, the menu also offers a note of your own about this piece: its words, and where it is. */
  onNote?: (words: string, clientY: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const [focus, setFocus] = useState("");
  const box = useRef<HTMLSpanElement>(null);
  const row = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node) && !row.current?.contains(e.target as Node)) setOpen(false);
    };
    const stopAway = onTapAway(away);
    return stopAway;
  }, [open]);

  const grow = (r: Omit<GrowRequest, "at">) => {
    onGrow({ at, ...r, ...(focus ? { focus } : {}) });
    setOpen(false);
  };
  const note = onNote
    ? () => {
        const piece = box.current?.closest<HTMLElement>("[data-a], [data-x], [data-node]");
        const words = (piece?.innerText ?? "").replace(/\+\s*$/, "").replace(/\s+/g, " ").trim();
        onNote(focus || words.slice(0, 2000), box.current?.getBoundingClientRect().top ?? 0);
        setOpen(false);
      }
    : undefined;

  return (
    <>
    <span className={`grow ${open ? "open" : ""}`} ref={box} onPointerDown={(e) => e.stopPropagation()}>
      <button
        type="button"
        className="grow-btn"
        title={title}
        // Keep a selection inside the piece: those words become what to grow about.
        onMouseDown={(e) => {
          e.preventDefault();
          const sel = window.getSelection();
          const piece = box.current?.closest("[data-a], [data-x]");
          const text = sel && !sel.isCollapsed && piece?.contains(sel.anchorNode) ? sel.toString().replace(/\s+/g, " ").trim() : "";
          setFocus(text.slice(0, 200));
        }}
        onClick={() => setOpen(!open)}
      >
        +
      </button>
      {open && !below && <GrowMenu focus={focus} onGrow={grow} onNote={note} onClose={() => setOpen(false)} />}
    </span>
    {open && below && (
      <div className="grow-row" ref={row} onPointerDown={(e) => e.stopPropagation()}>
        <GrowMenu focus={focus} onGrow={grow} onNote={note} onClose={() => setOpen(false)} wide />
      </div>
    )}
    </>
  );
}

/**
 * What can grow from a piece: the shapes, or what the reader says they want. With words picked in the piece, it's
 * about those words; `lead` goes first among the choices (a card of their own, from a selection).
 */
export function GrowMenu({
  focus,
  onGrow,
  lead,
  onAsk,
  autoFocus = true,
  render,
  wide = false,
  shapes = true,
  onNote,
  onClose,
}: {
  focus?: string;
  onGrow: (r: Omit<GrowRequest, "at">) => void;
  lead?: ReactNode;
  /** Given, what's typed is a question for the librarian in the card's conversation, not something to grow. */
  onAsk?: (question: string) => void;
  /** Off for picked words: taking the focus would drop the selection they're shown on. */
  autoFocus?: boolean;
  /** Draws the words (their math) as the card does. */
  render?: Render;
  /** Laid out as a row under the piece: the shapes as shortcuts on top, then the long box, in the reader's hand, with Add inside it. */
  wide?: boolean;
  /** Off for picked words: shapes grow from a piece, at its +; words get what's done with words (`lead`). */
  shapes?: boolean;
  /** Given, a note of your own, after the shapes. */
  onNote?: () => void;
  /** Given, a Cancel that closes the menu, for when it opened by mistake. */
  onClose?: () => void;
}) {
  const cancel = onClose && (
    <button type="button" className="grow-cancel" onClick={onClose}>
      Cancel
    </button>
  );
  const [ask, setAsk] = useState("");
  const send = () => {
    if (!ask.trim()) return;
    if (onAsk) onAsk(ask.trim());
    else onGrow({ ask: ask.trim() });
  };
  if (wide)
    return (
      <span className="grow-menu wide" role="menu">
        {focus && (
          <span className="grow-focus">
            About <span className="grow-circle">{aboutWords(focus)}</span>
          </span>
        )}
        <span className="grow-shapes">
          {lead}
          {SHAPES.map((s) => (
            <button key={s.shape} type="button" role="menuitem" title={s.hint} onClick={() => onGrow({ shape: s.shape, said: s.label })}>
              {s.icon}
              {s.label}
            </button>
          ))}
          {onNote && (
            <button type="button" role="menuitem" title="Leave a note of your own about this" onClick={onNote}>
              <NoteIcon />
              Note
            </button>
          )}
        </span>
        <span className="grow-say-box">
        <textarea
          className="grow-say"
          autoFocus={autoFocus}
          rows={2}
          value={ask}
          onChange={(e) => setAsk(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              send();
            }
          }}
          placeholder="Your own question"
        />
        {/* Cancel then Add, together at the box's bottom right, as a dialog's buttons are. */}
        <span className="grow-say-acts">
          {onClose && (
            <button type="button" className="grow-cancel" onClick={onClose}>
              Cancel
            </button>
          )}
          <button type="button" className="primary grow-say-add" disabled={!ask.trim()} onClick={send}>
            Add
          </button>
        </span>
        </span>
      </span>
    );
  return (
    <span className="grow-menu" role="menu">
      {focus && (
        <span className="grow-focus">
          About <span className="grow-circle">{aboutWords(focus)}</span>
        </span>
      )}
      <span className="grow-shapes">
        {lead}
        {shapes &&
          SHAPES.map((s) => (
            <button key={s.shape} type="button" role="menuitem" title={s.hint} onClick={() => onGrow({ shape: s.shape, said: s.label })}>
              {s.icon}
              {s.label}
            </button>
          ))}
        {onNote && (
          <button type="button" role="menuitem" title="Leave a note of your own about this" onClick={onNote}>
            <NoteIcon />
            Note
          </button>
        )}
        {cancel}
      </span>
      <form
        className="grow-ask"
        onSubmit={(e) => {
          e.preventDefault();
          if (!ask.trim()) return;
          if (onAsk) onAsk(ask.trim());
          else onGrow({ ask: ask.trim() });
        }}
      >
        <input autoFocus={autoFocus} value={ask} onChange={(e) => setAsk(e.target.value)} placeholder={onAsk ? "Or ask about it…" : "Or say what you want here…"} />
      </form>
    </span>
  );
}

/** Everything grown at one piece, drawn in its shape, each piece growable in turn. */
export function Grown({
  ext,
  at,
  from,
  render,
  onGrow,
  onRemove,
  onShow,
}: {
  ext: Extension[];
  at: string;
  /** When drawn away from its piece (under a row of parts): the piece's name, to say where it grew from. */
  from?: string;
  render: Render;
  onGrow: (r: GrowRequest) => void;
  onRemove: (id: string) => void;
  /** Goes to a card made for an ask (the videos it found). */
  onShow?: (cardId: string) => void;
}) {
  const here = ext.filter((e) => e.at === at);
  if (!here.length) return null;
  // A piece of a grown shape: its text, its +, and whatever has grown from it (unless that is
  // drawn elsewhere, as for narrow boxes in a row).
  const piece = (key: string, text: string, className = "", grownHere = true) => (
    <div className={`grown-piece ${className}`} data-x={key}>
      {render(text)}
      <GrowButton at={key} onGrow={onGrow} />
      {grownHere && <Grown ext={ext} at={key} render={render} onGrow={onGrow} onRemove={onRemove} onShow={onShow} />}
    </div>
  );
  const below = (key: string, name: string) => <Grown ext={ext} at={key} from={name} render={render} onGrow={onGrow} onRemove={onRemove} onShow={onShow} />;
  return (
    <>
      {here.map((e) => (
        <div key={e.id} className={`grown grown-shape-${e.shape} ${e.status}`}>
          <ActionButton kind="remove" className="grown-remove" title="Take this away" onClick={() => onRemove(e.id)} />
          {e.focus && (
            <div className="grown-about">
              About <span className="grow-circle">{aboutWords(e.focus)}</span>
            </div>
          )}
          {from && (
            <div className="grown-from">
              From <span className="grow-circle">{from}</span>
            </div>
          )}
          {/* What the reader asked of it, in their hand: their words, or the words the button they used stands for. */}
          {(e.ask || e.said) && <AskedLine e={e} onGrow={onGrow} onRemove={onRemove} />}
          {e.status === "working" ? (
            <div className="grown-working">
              <span className="spinner" /> {e.ask ? "Working out how best to answer…" : `Growing ${SHAPES.find((s) => s.shape === e.shape)?.label.toLowerCase()}…`}
            </div>
          ) : e.status === "failed" ? (
            <div className="grown-failed">
              Couldn't grow this{e.error ? <>: <ProblemText text={e.error} /></> : "."}{" "}
              <button
                type="button"
                className="link"
                onClick={() => {
                  onRemove(e.id);
                  onGrow({ at: e.at, shape: e.shape, ask: e.ask, said: e.said, focus: e.focus });
                }}
              >
                Try again
              </button>
            </div>
          ) : e.made ? (
            // Asked for a thing, not words: it's on its own card, hung from this piece.
            <div className="grown-made">
              <span>{e.items?.[0]}</span>
              {onShow && (
                <button type="button" className="link" onPointerDown={(ev) => ev.stopPropagation()} onClick={() => onShow(e.made!)}>
                  Show ↗
                </button>
              )}
            </div>
          ) : (
            <Shape e={e} piece={piece} below={below} render={render} />
          )}
        </div>
      ))}
    </>
  );
}

/**
 * What the reader asked of a piece, in their hand. Clicked, it opens in the ordinary font to be corrected (a typo,
 * a better word); asked again, what grew from the old wording is replaced by what grows from the new.
 */
function AskedLine({ e, onGrow, onRemove }: { e: Extension; onGrow: (r: GrowRequest) => void; onRemove: (id: string) => void }) {
  const words = e.ask ?? e.said ?? "";
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(words);
  const send = () => {
    const t = text.trim();
    setEditing(false);
    if (!t || t === words) return;
    onRemove(e.id);
    onGrow({ at: e.at, ask: t, ...(e.focus ? { focus: e.focus } : {}) });
  };
  if (!editing)
    return (
      <div
        className="grown-ask editable"
        role="button"
        tabIndex={0}
        title="Click to change what you asked"
        onPointerDown={(ev) => ev.stopPropagation()}
        onClick={() => (setText(words), setEditing(true))}
        onKeyDown={(ev) => ev.key === "Enter" && (setText(words), setEditing(true))}
      >
        {words}
      </div>
    );
  return (
    <span className="grow-say-box grown-ask-edit" onPointerDown={(ev) => ev.stopPropagation()}>
      <textarea
        className="grow-say"
        autoFocus
        rows={1}
        value={text}
        onChange={(ev) => setText(ev.target.value)}
        onFocus={(ev) => ev.currentTarget.setSelectionRange(ev.currentTarget.value.length, ev.currentTarget.value.length)}
        onKeyDown={(ev) => {
          if (ev.key === "Escape") setEditing(false);
          if (ev.key === "Enter" && !ev.shiftKey) {
            ev.preventDefault();
            send();
          }
        }}
      />
      <button type="button" className="primary grow-say-add" disabled={!text.trim() || text.trim() === words} onClick={send}>
        Ask again
      </button>
    </span>
  );
}

/** One block of a restructured page, drawn in its shape; its pieces grow like any other. */
export function ShapeBlock({
  block,
  ext,
  render,
  onGrow,
  onRemove,
  onShow,
  extra,
  onTakeOut,
}: {
  block: Extension;
  ext: Extension[];
  render: Render;
  onGrow: (r: GrowRequest) => void;
  onRemove: (id: string) => void;
  onShow?: (cardId: string) => void;
  /** Shown beside the block's label: where on the page it came from. */
  extra?: ReactNode;
  /** A thing dragged out of a box and let go there: the reader cares about it, so it becomes a card. */
  onTakeOut?: (thing: string, box: string, clientX: number, clientY: number) => void;
}) {
  const piece = (key: string, text: string, className = "", grownHere = true) => (
    <div className={`grown-piece ${className}`} data-x={key}>
      {render(text)}
      <GrowButton at={key} onGrow={onGrow} />
      {grownHere && <Grown ext={ext} at={key} render={render} onGrow={onGrow} onRemove={onRemove} onShow={onShow} />}
    </div>
  );
  const below = (key: string, name: string) => <Grown ext={ext} at={key} from={name} render={render} onGrow={onGrow} onRemove={onRemove} onShow={onShow} />;
  return (
    <div className={`grown grown-shape-${block.shape} page-block`}>
      <Shape e={block} piece={piece} below={below} render={render} onTakeOut={onTakeOut} />
      {/* After the block, so the page's words it opens push what follows down. */}
      {extra}
    </div>
  );
}

/**
 * A horizontal category: a bus into each part, a Y-connector into what they add up to. At most four
 * side by side, more in rows of even length; and fewer to a row whenever a part doesn't fit its
 * column (a wide formula, a long name) or its column gets too narrow to read, measured as drawn.
 */
function PartsRows({ e, k, piece, below, render }: { e: Extension; k: (rest: string) => string; render: Render; piece: (key: string, text: string, className?: string, grownHere?: boolean) => ReactNode; below: (key: string, name: string) => ReactNode }) {
  const parts = e.parts ?? [];
  const [most, setMost] = useState(PARTS_PER_ROW);
  const root = useRef<HTMLDivElement>(null);
  const rows = Math.ceil(parts.length / most) || 1;
  const per = Math.ceil(parts.length / rows) || 1;
  const rowsOf = Array.from({ length: rows }, (_, r) => parts.map((p, i) => [p, i] as const).slice(r * per, r * per + per));
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const check = () => {
      if (per <= 1) return;
      const cells = [...el.querySelectorAll<HTMLElement>(":scope > .grown-parts-row > .grown-part")];
      const wide = (c: HTMLElement) => c.scrollWidth > c.clientWidth + 1 || [...c.querySelectorAll<HTMLElement>(".katex-display")].some((m) => m.scrollWidth > m.clientWidth + 1);
      if (cells.some((c) => wide(c) || (c.clientWidth < PART_MIN_WIDTH && c.offsetHeight > NARROW_TALL))) setMost(per - 1);
    };
    check();
    // Only a change of width matters (rows changing change the height): wider, the parts get room
    // again; narrower, fewer fit.
    let width = el.clientWidth;
    const ro = new ResizeObserver(() => {
      if (el.clientWidth === width) return;
      const grew = el.clientWidth > width;
      width = el.clientWidth;
      if (grew && most < PARTS_PER_ROW) setMost(PARTS_PER_ROW);
      else check();
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [per, most, parts.length]);
  return (
    <div className="grown-parts" ref={root}>
      <div className="grown-label">{e.label ? render(e.label) : `Has ${parts.length} parts`}</div>
      {rowsOf.map((row, r) => (
        <div key={r} className="grown-parts-row" style={{ gridTemplateColumns: `repeat(${per}, minmax(0, 1fr))` }}>
          {row.map(([p, i]) => (
            <div key={i} className="grown-part">
              {piece(k(`p${i}`), `${p.name}${p.note ? `: ${p.note}` : ""}`, "", false)}
            </div>
          ))}
        </div>
      ))}
      {e.together && (
        <>
          {/* Stretched to the row's width, its strokes kept as drawn (not stretched with it): the lines meeting, a stem
              of the same weight, then the arrowhead, as the Y's plate draws it (the user, 2026-12-30). */}
          <svg className="grown-y" viewBox="0 0 100 20" preserveAspectRatio="none" aria-hidden>
            {/* From each part in the last row, never from an empty place in it. */}
            {Array.from({ length: rowsOf[rowsOf.length - 1]?.length ?? 0 }, (_, i) => (
              <line key={i} x1={((i + 0.5) / per) * 100} y1="0" x2="50" y2="11" vectorEffect="non-scaling-stroke" />
            ))}
            <line x1="50" y1="11" x2="50" y2="20" vectorEffect="non-scaling-stroke" />
          </svg>
          <svg className="grown-y-head" viewBox="0 0 10 8" aria-hidden>
            <path d="M0 0H10L5 8z" />
          </svg>
          {piece(k("t"), e.together, "grown-together")}
        </>
      )}
      {parts.map((p, i) => (
        <div key={i}>{below(k(`p${i}`), p.name)}</div>
      ))}
    </div>
  );
}

function Shape({
  e,
  piece,
  below,
  render,
  onTakeOut,
}: {
  e: Extension;
  piece: (key: string, text: string, className?: string, grownHere?: boolean) => ReactNode;
  below: (key: string, name: string) => ReactNode;
  render: Render;
  onTakeOut?: (thing: string, box: string, clientX: number, clientY: number) => void;
}) {
  const k = (rest: string) => `x${e.id}.${rest}`;
  switch (e.shape) {
    case "aside":
    case "example":
      // The aside bend: off to the side of the piece, then down to each line.
      return (
        <div className="grown-aside-col">
          {e.shape === "example" && <div className="grown-label">For example</div>}
          {(e.items ?? []).map((t, i) => (
            <div key={i} className="grown-aside-row">
              <AsideArrow />
              {piece(k(String(i)), t)}
            </div>
          ))}
        </div>
      );
    case "box":
      // A box of things: members, not descriptions, run together; one taken out is cared about.
      return <ThingsBox e={e} render={render} onTakeOut={onTakeOut} />;
    case "facts":
      // Descriptions: a bus down the side, an arrow to each line.
      return (
        <div className="grown-facts">
          {e.label && <div className="grown-label">{render(e.label)}</div>}
          <div className="grown-facts-col">
            {(e.items ?? []).map((t, i) => (
              <div key={i} className="grown-fact">
                <span className="grown-fact-arrow" aria-hidden />
                {piece(k(String(i)), t)}
              </div>
            ))}
          </div>
        </div>
      );
    case "why":
    case "then":
      // A path: a story arrow into the first step, a bended arrow into each next one.
      return (
        <div className="grown-path">
          <div className="grown-label">{e.label ? render(e.label) : e.shape === "why" ? "Why" : "Then"}</div>
          <StoryArrow />
          {(e.items ?? []).map((t, i) => (
            // Each step's hook starts just inside the first letter of the step before it: its stem is 3px into
            // its 20px icon, and the words follow 4px after, so each level sits 27px in from the last.
            <div key={i} className="grown-path-step" style={{ marginLeft: i ? 27 * i - 24 : 0 }}>
              {i > 0 && <BendArrow />}
              {piece(k(String(i)), t)}
            </div>
          ))}
        </div>
      );
    case "steps":
      // A procedure: the label, the angular bend, a numeral per step.
      return (
        <div className="grown-steps">
          <div className="grown-label">{e.label ? render(e.label) : `${e.items?.length ?? 0} steps`}</div>
          {(e.items ?? []).map((t, i) => (
            <div key={i} className="grown-step">
              <span className="grown-numeral">{i + 1}</span>
              {piece(k(String(i)), t)}
            </div>
          ))}
        </div>
      );
    case "parts":
      return <PartsRows e={e} k={k} piece={piece} below={below} render={render} />;
    case "split":
      // A bifurcation: the label, a fork, a column per way.
      return (
        <div className="grown-split">
          <div className="grown-label grown-split-label">{e.label ? render(e.label) : "Two ways"}</div>
          <ForkArrow />
          <div className="grown-split-row">
            {(e.branches ?? []).map((b, j) => (
              <div key={j} className={`grown-branch ${j === 0 ? "left" : "right"}`}>
                <div className="grown-branch-head" data-x={k(`b${j}`)}>
                  {render(b.label)}
                </div>
                {b.items.map((t, i) => (
                  <div key={i}>{piece(k(`b${j}.${i}`), t)}</div>
                ))}
              </div>
            ))}
          </div>
        </div>
      );
  }
}

/** How far a thing is pulled before it's lifted out of the box, not just pressed. */
const LIFT = 6;

/**
 * A box of things (AXIOMS 35): its label over it, the things inside run together. A thing pulled out of the
 * box and let go outside it is one the reader cares about: it becomes a card where it's let go.
 */
function ThingsBox({ e, render, onTakeOut }: { e: Extension; render: Render; onTakeOut?: (thing: string, box: string, clientX: number, clientY: number) => void }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [lifted, setLifted] = useState<{ i: number; x: number; y: number } | null>(null);
  const items = e.items ?? [];
  const label = e.label ?? "";
  const grab = (i: number) => (ev: React.PointerEvent<HTMLSpanElement>) => {
    if (!onTakeOut || ev.button !== 0) return;
    ev.stopPropagation();
    // A press here starts a lift, not a selection: the browser would otherwise select from here to where it's let go.
    ev.preventDefault();
    window.getSelection()?.removeAllRanges();
    const el = ev.currentTarget;
    el.setPointerCapture(ev.pointerId);
    const sx = ev.clientX;
    const sy = ev.clientY;
    let up = false;
    const move = (m: PointerEvent) => {
      if (!up && Math.hypot(m.clientX - sx, m.clientY - sy) < LIFT) return;
      up = true;
      setLifted({ i, x: m.clientX, y: m.clientY });
    };
    const done = (u: PointerEvent) => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", done);
      el.removeEventListener("pointercancel", cancel);
      setLifted(null);
      const r = boxRef.current?.getBoundingClientRect();
      const outside = r && (u.clientX < r.left || u.clientX > r.right || u.clientY < r.top || u.clientY > r.bottom);
      if (up && outside) onTakeOut(items[i], label, u.clientX, u.clientY);
    };
    const cancel = () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", done);
      el.removeEventListener("pointercancel", cancel);
      setLifted(null);
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", done);
    el.addEventListener("pointercancel", cancel);
  };
  return (
    <div className="grown-box-of">
      {e.label && <div className="grown-label">{render(e.label)}</div>}
      <div ref={boxRef} className="grown-box">
        {items.map((t, i) => (
          <Fragment key={i}>
            <span className={`grown-thing${lifted?.i === i ? " lifting" : ""}${onTakeOut ? " can-take" : ""}`} title={onTakeOut ? "Drag it out to make it a card" : undefined} onPointerDown={grab(i)}>
              {render(t)}
            </span>
            {i < items.length - 1 && <span className="grown-thing-sep">, </span>}
          </Fragment>
        ))}
      </div>
      {lifted &&
        createPortal(
          <div className="grown-thing-lifted" style={{ left: lifted.x, top: lifted.y }}>
            {render(items[lifted.i])}
          </div>,
          document.body,
        )}
    </div>
  );
}

// ---- The shapes' arrows, drawn small ----

export function AsideArrow() {
  return (
    <svg className="grown-arrow aside" viewBox="0 0 24 20" aria-hidden>
      <path d="M2 0 Q2 12 14 12 H18" />
      <path d="M18 8 L23 12 L18 16 z" className="head" />
    </svg>
  );
}

function BendArrow() {
  return (
    <svg className="grown-arrow bend" viewBox="0 0 22 22" aria-hidden>
      <path d="M3 0 Q3 13 15 13" />
      <path d="M14 9 L20 13 L14 17 z" className="head" />
    </svg>
  );
}

export function StoryArrow() {
  return (
    <svg className="grown-story" viewBox="0 0 20 14" aria-hidden>
      <path d="M6 0 H14 V6 H19 L10 14 L1 6 H6 z" />
    </svg>
  );
}

export function ForkArrow() {
  return (
    <svg className="grown-fork" viewBox="0 0 60 22" aria-hidden>
      <path d="M30 0 V6 Q30 14 18 16" />
      <path d="M30 6 Q30 14 42 16" />
      <path d="M19 12 L12 17 L20 20 z" className="head" />
      <path d="M41 12 L48 17 L40 20 z" className="head" />
    </svg>
  );
}

// ---- The palette's icons ----

/** The words something is about: shortened unless they hold math (cut, it wouldn't draw), drawn as the card draws them. */
/** The words it's about, in their circle: plain, their math drawn, but no term's underline in it (one look, the circle). */
function aboutWords(words: string) {
  const math = /\\[([]|\$/.test(words);
  const short = !math && words.length > 40 ? `${words.slice(0, 40)}…` : words;
  return withMath(short);
}

/** A card of its own, in the shapes' hand: for Add card beside them. */
export function AddCardIcon() {
  return (
    <svg className="grow-icon" viewBox="0 0 20 16" aria-hidden>
      <path d="M3 2 H17 V14 H3 z M10 5 V11 M7 8 H13" />
    </svg>
  );
}

/** The way to a card that's already there. */
export function GoToCardIcon() {
  return (
    <svg className="grow-icon" viewBox="0 0 20 16" aria-hidden>
      <path d="M3 2 H11 M3 2 V14 H17 V9 M9 9 L17 2 M12 2 H17 V7" />
    </svg>
  );
}

function AsideIcon() {
  return (
    <svg className="grow-icon" viewBox="0 0 20 16" aria-hidden>
      <path d="M2 3 H9 M9 3 Q12 3 12 7 V13 M12 13 H18" />
    </svg>
  );
}

function PathIcon({ down = false }: { down?: boolean }) {
  return (
    <svg className="grow-icon" viewBox="0 0 20 16" aria-hidden>
      {down ? <path d="M3 2 Q3 7 8 7 M8 7 Q10 7 10 10 Q10 13 15 13" /> : <path d="M15 2 Q15 7 10 7 Q7 7 7 10 Q7 13 3 13" />}
    </svg>
  );
}

function StepsIcon() {
  return (
    <svg className="grow-icon" viewBox="0 0 20 16" aria-hidden>
      <path d="M4 2 V14 M4 4 H9 M4 9 H9 M4 14 H9 M12 4 H18 M12 9 H18 M12 14 H16" />
    </svg>
  );
}

function PartsIcon() {
  return (
    <svg className="grow-icon" viewBox="0 0 20 16" aria-hidden>
      <path d="M10 1 V4 M3 4 H17 M3 4 V7 M10 4 V7 M17 4 V7 M3 10 L10 14 L17 10" />
    </svg>
  );
}

function SplitIcon() {
  return (
    <svg className="grow-icon" viewBox="0 0 20 16" aria-hidden>
      <path d="M10 1 V5 Q10 9 4 12 M10 5 Q10 9 16 12" />
    </svg>
  );
}

function ExampleIcon() {
  return (
    <svg className="grow-icon" viewBox="0 0 20 16" aria-hidden>
      <path d="M3 3 H17 V13 H3 z M6 7 H14 M6 10 H11" />
    </svg>
  );
}

/** Highlighting words: a marker's tip over the line it leaves. */
export function HighlightIcon() {
  return (
    <svg className="grow-icon" viewBox="0 0 20 16" aria-hidden>
      <path d="M3 14 H17 M7 11 L12 3 L15 5 L10 12 z" />
    </svg>
  );
}

/** A note of your own: a sheet with a corner turned. */
export function NoteIcon() {
  return (
    <svg className="grow-icon" viewBox="0 0 20 16" aria-hidden>
      <path d="M4 2 H16 V10 L12 14 H4 z M12 14 V10 H16 M7 6 H13 M7 9 H10" />
    </svg>
  );
}

/** What words mean: an open book. */
export function DefineIcon() {
  return (
    <svg className="grow-icon" viewBox="0 0 20 16" aria-hidden>
      <path d="M2 3 Q6 2 10 4 Q14 2 18 3 V13 Q14 12 10 14 Q6 12 2 13 z M10 4 V14" />
    </svg>
  );
}
