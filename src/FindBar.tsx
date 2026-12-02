// Find on the canvas, opened with /. Every place the words appear is marked as they're typed; Enter (or
// the arrows) goes to the next one, zoomed in to read, and Shift+Enter to the one before. Places in a
// closed section count too: going to one opens it.
import { useEffect, useRef, useState } from "react";
import { findAll } from "./marks";

interface View {
  x: number;
  y: number;
  scale: number;
}

/** How close in it goes to show a place: readable, with room around it. */
const READ_AT = 1.25;
const ITEMS = "[data-card-id], [data-note-id], [data-image-id]";

type Reg = Map<string, unknown>;
const highlights = () => (CSS as unknown as { highlights?: Reg }).highlights;
const HighlightCtor = () => (window as unknown as { Highlight?: new (...r: Range[]) => { priority: number } }).Highlight;

function paint(name: string, ranges: Range[], priority = 0) {
  const reg = highlights();
  const H = HighlightCtor();
  if (!reg || !H) return;
  if (!ranges.length) return void reg.delete(name);
  const h = new H(...ranges);
  h.priority = priority;
  reg.set(name, h);
}

/** Shown, or in a section that's closed (and opens when it's gone to). */
const reachable = (r: Range) => r.getClientRects().length > 0 || !!r.startContainer.parentElement?.closest("details:not([open])");

/** In the canvas's reading order: things higher up first, then left to right, and each one's words in order. */
function inOrder(ranges: Range[]): Range[] {
  const where = new Map<Element | null, DOMRect>();
  const keyed = ranges.map((r, i) => {
    const item = r.startContainer.parentElement?.closest(ITEMS) ?? null;
    if (!where.has(item)) where.set(item, item ? item.getBoundingClientRect() : new DOMRect());
    return { r, i, at: where.get(item)! };
  });
  keyed.sort((a, b) => a.at.top - b.at.top || a.at.left - b.at.left || a.i - b.i);
  return keyed.map((k) => k.r);
}

export function FindBar({
  world,
  stage,
  view,
  setView,
  changed,
  onClose,
}: {
  world: () => Element | null;
  stage: () => HTMLElement | null;
  view: View;
  setView: (v: View) => void;
  /** Changes when the canvas does, so the places are found again. */
  changed: unknown;
  onClose: () => void;
}) {
  const [words, setWords] = useState("");
  const [found, setFound] = useState<Range[]>([]);
  const [at, setAt] = useState(-1);
  const input = useRef<HTMLInputElement>(null);
  const viewNow = useRef(view);
  viewNow.current = view;
  const gliding = useRef(0);

  // / again while it's open: back to the words, selected.
  useEffect(() => {
    const again = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.target === input.current) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      e.preventDefault();
      input.current?.focus();
      input.current?.select();
    };
    window.addEventListener("keydown", again);
    return () => window.removeEventListener("keydown", again);
  }, []);

  // Found again as the words change (a moment after typing stops) and when the canvas changes.
  useEffect(() => {
    const t = window.setTimeout(() => {
      const all = words.trim() ? inOrder(findAll([world()], words).filter(reachable)) : [];
      setFound(all);
      setAt((i) => (i >= all.length ? all.length - 1 : i));
    }, 120);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [words, changed]);
  // A new search starts before its first place.
  useEffect(() => setAt(-1), [words]);

  useEffect(() => {
    paint("find", found);
    paint("find-now", at >= 0 && found[at] ? [found[at]] : [], 1);
  }, [found, at]);
  useEffect(
    () => () => {
      paint("find", []);
      paint("find-now", []);
      cancelAnimationFrame(gliding.current);
    },
    [],
  );

  /** Moves the view so the place is in the middle, at a size to read it. */
  const show = (r: Range) => {
    for (let d = r.startContainer.parentElement?.closest("details:not([open])"); d; d = d.parentElement?.closest("details:not([open])")) (d as HTMLDetailsElement).open = true;
    requestAnimationFrame(() => {
      const el = stage();
      const b = r.getBoundingClientRect();
      if (!el || (!b.width && !b.height)) return;
      const s = el.getBoundingClientRect();
      const from = viewNow.current;
      const wx = (b.left + b.width / 2 - s.left - from.x) / from.scale;
      const wy = (b.top + b.height / 2 - s.top - from.y) / from.scale;
      const to = { scale: READ_AT, x: s.width / 2 - wx * READ_AT, y: s.height / 2 - wy * READ_AT };
      // A short glide, so it's clear which way it went.
      cancelAnimationFrame(gliding.current);
      const start = performance.now();
      const step = (now: number) => {
        const k = Math.min(1, (now - start) / 260);
        const e = 1 - (1 - k) ** 3;
        // The place stays where it's headed on screen while the zoom changes.
        const scale = from.scale + (to.scale - from.scale) * e;
        const sx = b.left + b.width / 2 - s.left + (s.width / 2 - (b.left + b.width / 2 - s.left)) * e;
        const sy = b.top + b.height / 2 - s.top + (s.height / 2 - (b.top + b.height / 2 - s.top)) * e;
        setView({ scale, x: sx - wx * scale, y: sy - wy * scale });
        if (k < 1) gliding.current = requestAnimationFrame(step);
      };
      gliding.current = requestAnimationFrame(step);
    });
  };

  const go = (by: 1 | -1) => {
    if (!found.length) return;
    const i = at < 0 ? (by > 0 ? 0 : found.length - 1) : (at + by + found.length) % found.length;
    setAt(i);
    show(found[i]);
  };

  return (
    <div className="find-bar" role="search" onPointerDown={(e) => e.stopPropagation()}>
      <input
        ref={input}
        autoFocus
        value={words}
        placeholder="Find on this canvas"
        aria-label="Find on this canvas"
        onChange={(e) => setWords(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            go(e.shiftKey ? -1 : 1);
          } else if (e.key === "Escape") onClose();
        }}
      />
      <span className="find-count muted small" aria-live="polite">
        {!words.trim() ? "" : !found.length ? "None" : at < 0 ? `${found.length} found` : `${at + 1} of ${found.length}`}
      </span>
      <button type="button" className="icon-btn" title="The one before (Shift+Enter)" aria-label="Previous" disabled={!found.length} onClick={() => go(-1)}>
        ↑
      </button>
      <button type="button" className="icon-btn" title="The next one (Enter)" aria-label="Next" disabled={!found.length} onClick={() => go(1)}>
        ↓
      </button>
      <button type="button" className="icon-btn" title="Close (Esc)" aria-label="Close" onClick={onClose}>
        ×
      </button>
    </div>
  );
}
