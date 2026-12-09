// A collapsed card is an icon of what it folds: the card and everything below it, drawn at an eighth of
// their size inside its rectangle (axiom 14b).
//
// It's also how dozens of cards fit on a screen. Zoomed out (100% and below) the miniature is boxes only:
// each folded item an empty rectangle of its size, the lines between them, a picture as one small image.
// Nothing inside a card is drawn, and what it folds isn't on the page at all: labels hidden at small
// scales, as on a map. To measure those boxes, or zoomed in past 100% where what's in the cards is shown,
// the folded items are drawn live out of sight (`.mini-source`); zoomed in, they're brought into sight,
// scaled into the rectangle, themselves and not a copy: words to select, buttons and links that work.
import { type RefObject, useLayoutEffect, useRef, useState } from "react";

export const MINI_SCALE = 1 / 8;

/** The attribute that marks what a collapsed card holds: on each out-of-sight wrapper, the card's id. */
export const MINI_OF = "data-mini-of";

/** A miniature's still picture: its copy, and its size. */
export interface MiniShot {
  html: string;
  w: number;
  h: number;
}

/** Each item's own lookup attribute, taken off the copies so the page still finds only the real one. */
const LOOKUPS = ["data-card-id", "data-note-id", "data-outline-id", "data-image-id", "data-card", "data-spot", "id"];

/** How long what it folds has to be still before its picture is taken (pictures and diagrams arrive late). */
const SETTLE_MS = 1200;

/** A short fingerprint of a string: what a miniature folds, to know when its picture is out of date. */
export function hashOf(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return `${s.length}:${(h >>> 0).toString(36)}`;
}

/** Where an item says what it is: a card's title, a diagram's title, an image's name. */
const LABELS = ".card-head h3:not(:empty), .sem-title, .image-name";

/** A picture of a drawn canvas, small: it's shown at an eighth of its size (twice that, for sharpness). */
function stillOf(src: HTMLCanvasElement): string | undefined {
  if (!src.width || !src.height) return undefined;
  try {
    const k = Math.min(1, ((src.clientWidth || src.width) * MINI_SCALE * 2) / src.width);
    const small = document.createElement("canvas");
    small.width = Math.max(1, Math.round(src.width * k));
    small.height = Math.max(1, Math.round(src.height * k));
    small.getContext("2d")?.drawImage(src, 0, 0, small.width, small.height);
    return small.toDataURL("image/png");
  } catch {
    return undefined; // a canvas that can't be read
  }
}

/**
 * Boxes only: each item an empty rectangle where it is, with its own outline and tint; a picture (a PDF's page, an
 * image) one small image in its box; a player a dark frame. The lines' layer is kept whole: it's strokes.
 */
function boxesOf(els: HTMLElement[]): HTMLElement[] {
  return els.map((e) => {
    if (!e.offsetWidth && !e.offsetHeight) {
      const lines = e.cloneNode(true) as HTMLElement;
      for (const n of [lines, ...Array.from(lines.querySelectorAll<HTMLElement>(LOOKUPS.map((a) => `[${a}]`).join(",")))]) for (const a of LOOKUPS) n.removeAttribute(a);
      return lines;
    }
    // Its own look comes along (its class, its tint), but not what the page looks it up by.
    const box = document.createElement("div");
    for (const a of Array.from(e.attributes)) if (!LOOKUPS.includes(a.name)) box.setAttribute(a.name, a.value);
    Object.assign(box.style, {
      position: "absolute", left: `${e.offsetLeft}px`, top: `${e.offsetTop}px`,
      width: `${e.offsetWidth}px`, height: `${e.offsetHeight}px`, boxSizing: "border-box", transform: "",
    });
    // What it is, for its owner to name when it's pointed at (the words aren't drawn).
    const label = e.querySelector(LABELS)?.textContent?.replace(/\s+/g, " ").trim();
    if (label) {
      box.dataset.label = label;
      box.title = ""; // its owner says it; no tooltip on top
    }
    if (e.classList.contains("card-item")) return box; // a card: its outline, not what's in it
    const player = e.matches("video, iframe") || e.querySelector("video, iframe");
    const canvas = e instanceof HTMLCanvasElement ? e : e.querySelector("canvas");
    const pic = e instanceof HTMLImageElement ? e : Array.from(e.querySelectorAll("img")).find((i) => i.complete && i.naturalWidth && getComputedStyle(i).display !== "none");
    const src = player ? undefined : e.dataset.cover || pic?.currentSrc || pic?.src || (canvas ? stillOf(canvas) : undefined);
    if (player) box.classList.add("mini-media");
    else if (src) {
      const img = document.createElement("img");
      img.className = "mini-pic";
      img.alt = "";
      img.src = src;
      box.replaceChildren(img);
    }
    return box;
  });
}

export function Miniature({ of, stage, version, live, shot, onShot, onSize, wordless, onLabel }: {
  of: string;
  stage: RefObject<HTMLElement | null>;
  /** Changes when what it folds changes: drawn again then. */
  version: string;
  /** What it folds is on the page, to be measured (and, zoomed in, shown); else it's drawn from `shot`. */
  live: boolean;
  shot?: MiniShot;
  /** A picture, taken once what it folds has settled. */
  onShot: (shot: MiniShot) => void;
  onSize: (w: number, h: number) => void;
  /** At 100% and below: boxes only, nothing inside them. */
  wordless: boolean;
  /** A box pointed at: what it is (its owner shows it where its own title is), or null when it's left. */
  onLabel?: (label: string | null) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const cb = useRef({ onShot, onSize });
  cb.current = { onShot, onSize };
  const sized = (w: number, h: number) => {
    setSize((s) => (s.w === w && s.h === h ? s : { w, h }));
    cb.current.onSize(w, h);
  };

  // From its picture: nothing to watch.
  useLayoutEffect(() => {
    const b = box.current;
    if (live || !b || !shot) return;
    b.innerHTML = shot.html;
    sized(shot.w, shot.h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, shot]);

  // Live: measured from what it folds, again whenever that changes; its picture taken once it settles.
  useLayoutEffect(() => {
    const root = stage.current;
    const b = box.current;
    if (!live || !root || !b) return;
    const sources = () => Array.from(root.querySelectorAll<HTMLElement>(`[${MINI_OF}="${CSS.escape(of)}"]`));
    let frame = 0;
    let settle: ReturnType<typeof setTimeout> | undefined;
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
      const worldOf = (children: HTMLElement[]) => {
        const world = document.createElement("div");
        world.className = "mini-world";
        world.style.width = `${x1 - x0}px`;
        world.style.height = `${y1 - y0}px`;
        world.style.transform = `scale(${MINI_SCALE}) translate(${-x0}px, ${-y0}px)`;
        world.replaceChildren(...children);
        return world;
      };
      // Its picture is always the boxes: it's what's shown zoomed out.
      const boxes = worldOf(boxesOf(els));
      if (wordless) b.replaceChildren(boxes);
      else {
        // Zoomed in: the folded items themselves, scaled into the rectangle, to read and work in.
        b.replaceChildren();
        const at = b.getBoundingClientRect();
        const ref = sources()[0]?.parentElement ?? null; // the canvas's world, where the items are placed
        const k = b.offsetWidth ? at.width / b.offsetWidth : 1; // the canvas's zoom, on screen
        const from = ref?.getBoundingClientRect() ?? at;
        const owner = b.closest<HTMLElement>(".card-item, .image-mini");
        const z = (Number(owner?.style.zIndex) || 0) + 1;
        const place =
          `display: block; position: absolute; left: 0px; top: 0px; width: 0px; height: 0px; transform-origin: 0px 0px; visibility: visible; pointer-events: auto; z-index: ${z}; ` +
          `transform: translate(${(at.left - from.left) / k}px, ${(at.top - from.top) / k}px) scale(${MINI_SCALE}) translate(${-x0}px, ${-y0}px);`;
        for (const src of sources()) if (src.style.cssText !== place) src.style.cssText = place;
      }
      const w = Math.ceil((x1 - x0) * MINI_SCALE);
      const h = Math.ceil((y1 - y0) * MINI_SCALE);
      sized(w, h);
      clearTimeout(settle);
      settle = setTimeout(() => cb.current.onShot({ html: boxes.outerHTML, w, h }), SETTLE_MS);
    };
    const later = () => void (frame ||= requestAnimationFrame(draw));
    draw();
    const watch = new MutationObserver(later);
    for (const s of sources()) watch.observe(s, { childList: true, subtree: true, characterData: true, attributes: true });
    // The rectangle moving (its card dragged, the canvas rearranged) takes what's shown in it along.
    const owner = b.closest<HTMLElement>(".card-item, .image-mini");
    if (owner && !wordless) watch.observe(owner, { attributes: true, attributeFilter: ["style"] });
    // Pictures and fonts arriving change sizes without changing the page's structure.
    const resized = new ResizeObserver(later);
    for (const s of sources()) for (const e of Array.from(s.children)) resized.observe(e);
    if (owner && !wordless) resized.observe(owner);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(settle);
      for (const src of sources()) src.removeAttribute("style"); // out of sight again
      watch.disconnect();
      resized.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [of, stage, version, live, wordless]);

  const point = (e: { target: EventTarget }) => onLabel?.((e.target as HTMLElement).closest?.("[data-label]")?.getAttribute("data-label") ?? null);
  return <div ref={box} className="mini" onPointerOver={point} onPointerLeave={() => onLabel?.(null)} style={{ width: size.w, height: size.h }} aria-hidden />;
}
