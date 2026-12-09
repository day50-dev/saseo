// A collapsed card is an icon of what it folds: the card and everything below it, drawn at an eighth
// of their size inside its rectangle. It reads by its shapes, like an icon; zoomed in, it can be read
// word for word. The folded items are still drawn on the canvas, out of sight (`.mini-source`), and the
// miniature is a copy of them, made again whenever they change.
import { type RefObject, useLayoutEffect, useRef, useState } from "react";

export const MINI_SCALE = 1 / 8;

/**
 * The size on screen, as a share of life size, at which its words can be read. Smaller than that it's
 * drawn without them, by its shapes alone, like a map at a smaller scale (axioms 14, 14b).
 */
export const MINI_READABLE = 0.5;

/** The attribute that marks what a collapsed card holds: on each out-of-sight wrapper, the card's id. */
export const MINI_OF = "data-mini-of";

/** Each item's own lookup attribute, taken off the copies so the page still finds only the real one. */
const LOOKUPS = ["data-card-id", "data-note-id", "data-outline-id", "data-image-id", "data-card", "data-spot", "id"];

export function Miniature({ of, stage, version, onSize, wordless }: {
  of: string;
  /** Too small on screen to read: the shapes only. */
  wordless: boolean;
  stage: RefObject<HTMLElement | null>;
  /** Changes when what it folds changes (items added, moved, taken away): drawn again then. */
  version: string;
  onSize: (w: number, h: number) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const sized = useRef(onSize);
  sized.current = onSize;

  useLayoutEffect(() => {
    const root = stage.current;
    const b = box.current;
    if (!root || !b) return;
    const sources = () => Array.from(root.querySelectorAll<HTMLElement>(`[${MINI_OF}="${CSS.escape(of)}"]`));
    let frame = 0;
    const draw = () => {
      frame = 0;
      const els = sources().flatMap((s) => Array.from(s.children) as HTMLElement[]);
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const e of els) {
        if (!e.offsetWidth && !e.offsetHeight) continue; // the lines' layer: placed at the origin, sizeless
        x0 = Math.min(x0, e.offsetLeft);
        y0 = Math.min(y0, e.offsetTop);
        x1 = Math.max(x1, e.offsetLeft + e.offsetWidth);
        y1 = Math.max(y1, e.offsetTop + e.offsetHeight);
      }
      if (!els.length || !Number.isFinite(x0)) return void b.replaceChildren();
      const world = document.createElement("div");
      world.className = "mini-world";
      world.style.width = `${x1 - x0}px`;
      world.style.height = `${y1 - y0}px`;
      world.style.transform = `scale(${MINI_SCALE}) translate(${-x0}px, ${-y0}px)`;
      for (const e of els) {
        const c = e.cloneNode(true) as HTMLElement;
        for (const n of [c, ...Array.from(c.querySelectorAll<HTMLElement>(LOOKUPS.map((a) => `[${a}]`).join(",")))]) for (const a of LOOKUPS) n.removeAttribute(a);
        world.appendChild(c);
      }
      b.replaceChildren(world);
      const w = Math.ceil((x1 - x0) * MINI_SCALE);
      const h = Math.ceil((y1 - y0) * MINI_SCALE);
      setSize((s) => (s.w === w && s.h === h ? s : { w, h }));
      sized.current(w, h);
    };
    const later = () => void (frame ||= requestAnimationFrame(draw));
    draw();
    const watch = new MutationObserver(later);
    for (const s of sources()) watch.observe(s, { childList: true, subtree: true, characterData: true, attributes: true });
    // Pictures and fonts arriving change sizes without changing the page's structure.
    const resized = new ResizeObserver(later);
    for (const s of sources()) for (const e of Array.from(s.children)) resized.observe(e);
    return () => {
      cancelAnimationFrame(frame);
      watch.disconnect();
      resized.disconnect();
    };
  }, [of, stage, version]);

  return <div ref={box} className={`mini${wordless ? " wordless" : ""}`} style={{ width: size.w, height: size.h }} aria-hidden />;
}
