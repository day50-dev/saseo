// Reading on a phone. A canvas keeps its geometry, so on a narrow screen a wide card runs off the
// edges and reading it means panning side to side. A tap on text (or a picture) in a card, a note or a map opens that
// passage in a reader over the canvas, at a comfortable size, laid out to the screen's width; the
// canvas underneath doesn't move. The passage is the largest part around the tap that's still a
// passage (a box with its lines, a section), not the whole card. It's a copy for reading, kept
// current while the original changes: its links work, and the canvas's controls stay on the canvas.
import { CloseButton } from "./CloseButton.tsx";
import { TAP_SLOP, wasTap } from "./tapAway.ts";
import { type RefObject, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { GrowMenu, type GrowRequest } from "./Grow.tsx";

/**
 * Asks the card or map holding an element to explain some words of it, as if they'd been selected there:
 * `detail.text` is the words. Sent on the element (it bubbles); the card or map listens for it.
 */
export const EXPLAIN_EVENT = "saseo:explain";

/**
 * Asks the card holding a piece to grow from it, as its + would: `detail` is what was asked (a shape, or the reader's
 * own words). Sent on the piece in the original (it bubbles); the card listens for it.
 */
export const GROW_EVENT = "saseo:grow";
/** A marked word tapped in the reader: the card shows its menu for it, in the reader (detail: host, top, left). */
export const PICK_EVENT = "saseo:pick";
/** A piece of a card that can be grown from: a line of its shapes, or of what was grown. */
const PIECE = "[data-a], [data-x]";
const keyOf = (el: HTMLElement) => el.dataset.a ?? el.dataset.x ?? "";
/** The piece in the original by its key, if it has a + of its own there (a heading or the title doesn't). */
function growable(passage: HTMLElement, key: string): HTMLElement | null {
  const esc = CSS.escape(key);
  const el = passage.matches(`[data-a="${esc}"], [data-x="${esc}"]`) ? passage : passage.querySelector<HTMLElement>(`[data-a="${esc}"], [data-x="${esc}"]`);
  return el?.querySelector(":scope > .grow, :scope > .from-page > .grow") ? el : null;
}

/** About a screenful or two of reading: the most a passage holds before it's the card, not a passage. */
const PASSAGE_CHARS = 1500;
const TAP_MS = 450;
const ITEM = "[data-card-id], [data-note-id], [data-outline-id]";
/** What a tap on does something itself, so it isn't a tap to read. */
const ACTIVE = "button, a, input, textarea, select, label, summary, [contenteditable=true], .resize-handle, .port, .sem-term, .sem-standin, .glossed";

/** When a finger last let go of the panel after dragging it: a lift just after isn't a tap on what's under it. */
let draggedAt = 0;
export const sheetLetGo = () => void (draggedAt = Date.now());
/** When a tap last opened something to read: the canvas doesn't also take that tap to open the panel. */
let readAt = 0;
export const justRead = () => Date.now() - readAt < 400;

/** A phone: a coarse pointer on a narrow screen. */
export const isPhone = () =>
  typeof window !== "undefined" && Boolean(window.matchMedia?.("(pointer: coarse)").matches) && window.innerWidth < 768;

/** The passage a tap at `t` is in: the largest ancestor, inside its item, that's still a passage. */
export function passageAt(t: Element): HTMLElement | null {
  const item = t.closest<HTMLElement>(ITEM);
  if (!item) return null;
  // A picture is its own passage: the figure it's in, with its caption, shown at the screen's width.
  const pic = t.closest("img, picture") ? (t.closest<HTMLElement>("figure") ?? t.closest<HTMLElement>("img, picture")) : null;
  if (pic && item.contains(pic)) return pic;
  // A note's byline (who, when) isn't reading: a tap there is a tap on the note, and its words are read.
  if (t.closest(".note-meta")) return item.querySelector<HTMLElement>(".note-text");
  let el = t instanceof HTMLElement ? t : t.parentElement;
  if (!el || !(el.innerText ?? "").trim()) return null;
  // A heading read alone is only its name: what it heads is read, however long (the user, 2026-12-29: "not very useful").
  const heading = el.closest<HTMLElement>("h1, h2, h3, h4, h5, h6");
  if (heading) {
    // Up past a row that holds only the heading and its controls, to what has words of its own beside it.
    let sec = heading.parentElement;
    const more = (e: HTMLElement) => [...e.children].some((c) => !c.contains(heading) && !c.matches("button, a") && ((c as HTMLElement).innerText ?? "").trim());
    while (sec && sec !== item && item.contains(sec) && !more(sec)) sec = sec.parentElement;
    if (sec && sec !== item && item.contains(sec)) return sec;
  }
  while (el.parentElement && el.parentElement !== item && item.contains(el.parentElement) && (el.parentElement.innerText ?? "").length <= PASSAGE_CHARS) el = el.parentElement;
  return el;
}

/**
 * The sections either side of a passage on its card: the ones of the same kind (a page's blocks, a card's sections,
 * a map's boxes), in reading order, not counting one inside another; null at either end.
 */
export function neighbours(p: HTMLElement): { prev: HTMLElement | null; next: HTMLElement | null } {
  const item = p.closest<HTMLElement>(ITEM);
  const kind = p.classList[0];
  const text = (e: HTMLElement) => Boolean((e.innerText ?? "").trim());
  let all: HTMLElement[] = [];
  if (item && kind) {
    const found = [...item.querySelectorAll<HTMLElement>(`.${CSS.escape(kind)}`)].filter(text);
    all = found.filter((e) => !found.some((o) => o !== e && o.contains(e)));
  }
  if (!all.includes(p)) all = p.parentElement ? ([...p.parentElement.children] as HTMLElement[]).filter((e) => e === p || text(e)) : [p];
  const i = all.indexOf(p);
  return { prev: all[i - 1] ?? null, next: all[i + 1] ?? null };
}

/** What a passage is part of on its card: the nearest part around it that holds more; null when it's the card. */
export function parentOf(p: HTMLElement): HTMLElement | null {
  const item = p.closest<HTMLElement>(ITEM);
  const len = (p.innerText ?? "").trim().length;
  for (let e = p.parentElement; e && item && e !== item && item.contains(e); e = e.parentElement) if ((e.innerText ?? "").trim().length > len) return e;
  return null;
}

/**
 * Taps to read on a phone, on the canvas's stage. Returns the reader, to be drawn over the canvas;
 * `enabled` says whether a tap reads now (not while drawing in ink).
 */
export function useTapToRead(stage: RefObject<HTMLElement | null>, enabled: () => boolean, readHeads: () => boolean = () => true, onQuestion: (cardId: string) => void = () => {}) {
  const [passage, setPassage] = useState<HTMLElement | null>(null);
  const question = useRef(onQuestion);
  question.current = onQuestion;
  const on = useRef(enabled);
  on.current = enabled;
  const heads = useRef(readHeads);
  heads.current = readHeads;

  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    let start: { x: number; y: number; at: number; id: number; target: Element } | null = null;
    let fingers = 0;
    const down = (e: PointerEvent) => {
      if (e.pointerType !== "touch") return;
      fingers++;
      start = fingers === 1 ? { x: e.clientX, y: e.clientY, at: Date.now(), id: e.pointerId, target: e.target as Element } : null;
    };
    const move = (e: PointerEvent) => {
      if (start && e.pointerId === start.id && Math.hypot(e.clientX - start.x, e.clientY - start.y) > TAP_SLOP) start = null;
    };
    const up = (e: PointerEvent) => {
      if (e.pointerType !== "touch") return;
      fingers = Math.max(0, fingers - 1);
      const s = start;
      start = null;
      if (!s || e.pointerId !== s.id || Date.now() - s.at > TAP_MS || Date.now() - draggedAt < 800 || !isPhone() || !on.current()) return;
      if (s.target.closest(ACTIVE) || window.getSelection()?.toString()) return;
      // A card's or a map's title is for opening the whole of it, in the panel: read alone it's only the title (the user,
      // 2026-12-29: "why would anybody want to just do that").
      if (s.target.closest(".card-head, .ol-head")) return;
      if (s.target.closest(".sem-title") && !heads.current()) return;
      const p = passageAt(s.target);
      // A question waiting on the reader is answered with its choices, which a copy to read can't hold: its card opens
      // in the panel instead, where they work (the user, 2026-12-31: "I can't see the options").
      const ask = s.target.closest<HTMLElement>(".ask") ?? p?.querySelector<HTMLElement>(".ask");
      const card = ask?.closest<HTMLElement>("[data-card-id]")?.dataset.cardId;
      if (card) return void ((readAt = Date.now()), question.current(card));
      // Only words to read: a passage with none (or none drawn) would open an empty box nobody tapped for.
      if (p && p.innerText.trim()) (readAt = Date.now()), setPassage(p);
    };
    const cancel = () => ((start = null), (fingers = 0));
    el.addEventListener("pointerdown", down, true);
    el.addEventListener("pointermove", move, true);
    el.addEventListener("pointerup", up, true);
    el.addEventListener("pointercancel", cancel, true);
    return () => {
      el.removeEventListener("pointerdown", down, true);
      el.removeEventListener("pointermove", move, true);
      el.removeEventListener("pointerup", up, true);
      el.removeEventListener("pointercancel", cancel, true);
    };
  }, [stage]);

  return passage ? <ReaderBox passage={passage} onClose={() => setPassage(null)} onGo={setPassage} /> : null;
}

function ReaderBox({ passage, onClose, onGo }: { passage: HTMLElement; onClose: () => void; onGo: (p: HTMLElement) => void }) {
  const body = useRef<HTMLDivElement>(null);
  // The tap that opened it is followed by the browser's click, at the same spot: that isn't a tap to close.
  const opened = useRef(Date.now());
  // A line tapped here opens the +'s row right under it (the tap is the +): the piece's key, and where the row goes.
  const [growAt, setGrowAt] = useState<string | null>(null);
  const [host, setHost] = useState<HTMLElement | null>(null);
  const growAtRef = useRef(growAt);
  growAtRef.current = growAt;
  /** Puts the row's place under the tapped line in the copy (again, whenever the copy is made again). */
  const placeRow = () => {
    const b = body.current;
    if (!b) return;
    for (const x of Array.from(b.querySelectorAll(".reader-grow-host, .reader-growing"))) x.classList.contains("reader-grow-host") ? x.remove() : x.classList.remove("reader-growing");
    const key = growAtRef.current;
    const esc = key ? CSS.escape(key) : "";
    const piece = key ? b.querySelector<HTMLElement>(`[data-a="${esc}"], [data-x="${esc}"]`) : null;
    if (!piece) return setHost(null);
    piece.classList.add("reader-growing");
    const h = document.createElement("div");
    h.className = "grow-row reader-grow-host";
    piece.appendChild(h);
    setHost(h);
  };
  useEffect(placeRow, [growAt]);
  // To the section before or after this one on the card: from the top, with no row open.
  const near = neighbours(passage);
  const up = parentOf(passage);
  const box = useRef<HTMLDivElement>(null);
  const go = (to: HTMLElement | null) => {
    if (!to) return;
    setGrowAt(null);
    onGo(to);
    box.current?.scrollTo({ top: 0 });
  };
  // The same node in the original, by the path of child positions from the copy's root.
  const original = (n: Node): Element => {
    const b = body.current;
    const path: number[] = [];
    for (let x: Node | null = n; x && b && x !== b.firstChild; x = x.parentNode) path.unshift(Array.prototype.indexOf.call(x.parentNode?.childNodes ?? [], x));
    let there: Node | null = passage;
    for (const i of path) there = there?.childNodes[i] ?? null;
    return there instanceof Element ? there : (there?.parentElement ?? passage);
  };
  // Closed, or on to another passage: a word's menu shown here goes with it.
  useEffect(() => () => void passage.dispatchEvent(new CustomEvent(PICK_EVENT, { bubbles: true, detail: {} })), [passage]);
  const tapped = (e: React.MouseEvent) => {
    const t = e.target as Element;
    // A link does what it does on the card (a figure or page opens the PDF on the canvas), not the plain address the
    // copy is left with: the copy has none of the canvas's handling. Closed, so what it opened is in view.
    const link = t.closest("a");
    if (link && body.current?.contains(link)) {
      e.preventDefault();
      const there = original(link).closest("a");
      onClose();
      (there ?? link).click();
      return;
    }
    // A section's heading: the section opens (or closes) on the card itself, which builds its contents only once
    // opened there; the copy here follows. Opened only here, it would be empty (the user, 2026-12-28).
    const sum = t.closest("summary");
    if (sum && body.current?.contains(sum)) {
      e.preventDefault();
      const there = original(sum).closest("details");
      if (there) there.open = !there.open;
      return;
    }
    // A marked word: its menu, as on the canvas, here at the word.
    const word = t.closest(".sem-term, .sem-standin, .glossed");
    const host = box.current;
    if (word && host && body.current?.contains(word) && !window.getSelection()?.toString()) {
      const r = word.getBoundingClientRect();
      const h = host.getBoundingClientRect();
      original(word).dispatchEvent(new CustomEvent(PICK_EVENT, { bubbles: true, detail: { host, top: r.bottom - h.top + host.scrollTop + 6, left: Math.max(8, r.left - h.left - 10) } }));
      return;
    }
    passage.dispatchEvent(new CustomEvent(PICK_EVENT, { bubbles: true, detail: {} }));
    // Not the browser's click that follows the tap that opened it, nor a selection, a link or the row itself.
    // Nor a pan: only a tap opens or closes a row.
    if (!wasTap() || Date.now() - opened.current < 500 || window.getSelection()?.toString() || t.closest(".grow-row, a, button")) return;
    const piece = t.closest<HTMLElement>(PIECE);
    if (!piece || !body.current?.contains(piece)) return;
    const key = keyOf(piece);
    if (!growable(passage, key)) return;
    setGrowAt((was) => (was === key ? null : key));
  };
  const grow = (r: Omit<GrowRequest, "at">) => {
    const there = growAt ? growable(passage, growAt) : null;
    setGrowAt(null);
    there?.dispatchEvent(new CustomEvent(GROW_EVENT, { bubbles: true, detail: r }));
  };

  // The copy, made again whenever the original changes (a card still being written, a section drawn).
  useEffect(() => {
    const b = body.current;
    if (!b) return;
    const copy = () => {
      const c = passage.cloneNode(true) as HTMLElement;
      for (const x of Array.from(c.querySelectorAll("[id]"))) x.removeAttribute("id");
      // The canvas's controls are hidden here (CSS), not removed: the copy keeps the original's shape
      // node for node, so words selected in it can be found in the original (Explain, below).
      c.removeAttribute("style");
      b.replaceChildren(c);
      // Nothing to read once the canvas's controls are hidden (a tap on a card's row of buttons): no empty reader.
      if (!b.innerText.trim()) return onClose();
      if (growAtRef.current) placeRow();
    };
    copy();
    const watch = new MutationObserver(copy);
    watch.observe(passage, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["open"] });
    return () => watch.disconnect();
  }, [passage]);

  // Words selected here are offered Explain, as on the canvas: it's the original's own Explain, on the
  // same words found in the original, so the card it makes lands on the canvas as usual.
  const [picked, setPicked] = useState<string | null>(null);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    const change = () => {
      clearTimeout(t);
      t = setTimeout(() => {
        const sel = window.getSelection();
        const b = body.current;
        const text = sel && !sel.isCollapsed ? sel.toString().replace(/\s+/g, " ").trim() : "";
        setPicked(text && b && sel!.anchorNode && b.contains(sel!.anchorNode) ? text.slice(0, 300) : null);
      }, 250);
    };
    document.addEventListener("selectionchange", change);
    return () => {
      clearTimeout(t);
      document.removeEventListener("selectionchange", change);
    };
  }, []);
  const explain = () => {
    const sel = window.getSelection();
    const b = body.current;
    const anchor = sel?.anchorNode;
    if (!picked || !b?.firstChild || !anchor || !b.contains(anchor)) return;
    // The same node in the original, by the path of child positions from the passage's root.
    const path: number[] = [];
    for (let n: Node | null = anchor; n && n !== b.firstChild; n = n.parentNode) path.unshift(Array.prototype.indexOf.call(n.parentNode?.childNodes ?? [], n));
    let there: Node | null = passage;
    for (const i of path) there = there?.childNodes[i] ?? null;
    const el = there instanceof Element ? there : (there?.parentElement ?? passage);
    sel?.removeAllRanges();
    onClose();
    el.dispatchEvent(new CustomEvent(EXPLAIN_EVENT, { bubbles: true, detail: { text: picked } }));
  };

  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);

  return (
    <div className="reader-backdrop" onClick={() => wasTap() && Date.now() - opened.current > 500 && onClose()}>
      <div className="reader" ref={box} role="dialog" aria-label="Reading" onClick={(e) => e.stopPropagation()}>
        {/* Its buttons stay at the top as the words scroll under them: closing is never a scroll back up away (the user, 2026-12-28). */}
        <div className="reader-top">
        <span className="reader-nav">
          <button type="button" aria-label="What it's part of" title="What it's part of" disabled={!up} onClick={() => go(up)}>
            <i className="bi bi-chevron-up" aria-hidden />
          </button>
          <button type="button" aria-label="Previous section" disabled={!near.prev} onClick={() => go(near.prev)}>
            <i className="bi bi-chevron-left" aria-hidden />
          </button>
          <button type="button" aria-label="Next section" disabled={!near.next} onClick={() => go(near.next)}>
            <i className="bi bi-chevron-right" aria-hidden />
          </button>
        </span>
        <CloseButton onClick={onClose} className="reader-close" />
        </div>
        <div className="reader-body" ref={body} onClick={tapped} />
        {host && createPortal(<GrowMenu onGrow={grow} onClose={() => setGrowAt(null)} wide />, host)}
        {picked && (
          <button type="button" className="reader-explain" onMouseDown={(e) => e.preventDefault()} onClick={explain}>
            Explain “{picked.length > 40 ? `${picked.slice(0, 40)}…` : picked}”
          </button>
        )}
      </div>
    </div>
  );
}
