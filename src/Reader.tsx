// Reading on a phone. A canvas keeps its geometry, so on a narrow screen a wide card runs off the
// edges and reading it means panning side to side. A tap on text in a card, a note or a map opens that
// passage in a reader over the canvas, at a comfortable size, laid out to the screen's width; the
// canvas underneath doesn't move. The passage is the largest part around the tap that's still a
// passage (a box with its lines, a section), not the whole card. It's a copy for reading, kept
// current while the original changes: its links work, and the canvas's controls stay on the canvas.
import { type RefObject, useEffect, useRef, useState } from "react";

/** About a screenful or two of reading: the most a passage holds before it's the card, not a passage. */
const PASSAGE_CHARS = 1500;
const TAP_MS = 450;
const TAP_SLOP = 10;
const ITEM = "[data-card-id], [data-note-id], [data-outline-id]";
/** What a tap on does something itself, so it isn't a tap to read. */
const ACTIVE = "button, a, input, textarea, select, label, summary, [contenteditable=true], .resize-handle, .port";

/** A phone: a coarse pointer on a narrow screen. */
export const isPhone = () =>
  typeof window !== "undefined" && Boolean(window.matchMedia?.("(pointer: coarse)").matches) && window.innerWidth < 768;

/** The passage a tap at `t` is in: the largest ancestor, inside its item, that's still a passage. */
export function passageAt(t: Element): HTMLElement | null {
  const item = t.closest<HTMLElement>(ITEM);
  if (!item) return null;
  let el = t instanceof HTMLElement ? t : t.parentElement;
  if (!el || !(el.innerText ?? "").trim()) return null;
  while (el.parentElement && el.parentElement !== item && item.contains(el.parentElement) && (el.parentElement.innerText ?? "").length <= PASSAGE_CHARS) el = el.parentElement;
  return el;
}

/**
 * Taps to read on a phone, on the canvas's stage. Returns the reader, to be drawn over the canvas;
 * `enabled` says whether a tap reads now (not while drawing in ink).
 */
export function useTapToRead(stage: RefObject<HTMLElement | null>, enabled: () => boolean) {
  const [passage, setPassage] = useState<HTMLElement | null>(null);
  const on = useRef(enabled);
  on.current = enabled;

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
      if (!s || e.pointerId !== s.id || Date.now() - s.at > TAP_MS || !isPhone() || !on.current()) return;
      if (s.target.closest(ACTIVE) || window.getSelection()?.toString()) return;
      const p = passageAt(s.target);
      if (p) setPassage(p);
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

  return passage ? <ReaderBox passage={passage} onClose={() => setPassage(null)} /> : null;
}

function ReaderBox({ passage, onClose }: { passage: HTMLElement; onClose: () => void }) {
  const body = useRef<HTMLDivElement>(null);
  // The tap that opened it is followed by the browser's click, at the same spot: that isn't a tap to close.
  const opened = useRef(Date.now());

  // The copy, made again whenever the original changes (a card still being written, a section drawn).
  useEffect(() => {
    const b = body.current;
    if (!b) return;
    const copy = () => {
      const c = passage.cloneNode(true) as HTMLElement;
      for (const x of Array.from(c.querySelectorAll("[id]"))) x.removeAttribute("id");
      // Reading only: the canvas's controls stay on the canvas, where they work.
      for (const x of Array.from(c.querySelectorAll("button, input, textarea, select, .port, .resize-handle"))) x.remove();
      c.removeAttribute("style");
      b.replaceChildren(c);
    };
    copy();
    const watch = new MutationObserver(copy);
    watch.observe(passage, { childList: true, subtree: true, characterData: true });
    return () => watch.disconnect();
  }, [passage]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);

  return (
    <div className="reader-backdrop" onClick={() => Date.now() - opened.current > 500 && onClose()}>
      <div className="reader" role="dialog" aria-label="Reading" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="reader-close" aria-label="Close" onClick={onClose}>
          <i className="bi bi-x-lg" aria-hidden />
        </button>
        <div className="reader-body" ref={body} />
      </div>
    </div>
  );
}
