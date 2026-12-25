// A pad in the panel's top row, as on a game controller: ‹ and › on either side, up and down stacked between. Each
// goes to the nearest thing that way on the canvas and opens it in the panel, so reading moves across the canvas
// without going back to it. Alt and the arrow keys do the same (not while typing, where Alt-arrows move by words).
import { createContext, useContext, useEffect, useRef } from "react";

export type Way = "left" | "up" | "down" | "right";
export const PanelNav = createContext<{ can: (w: Way) => boolean; go: (w: Way) => void } | null>(null);

const ICON: Record<Way, string> = { left: "bi-caret-left-fill", up: "bi-caret-up-fill", down: "bi-caret-down-fill", right: "bi-caret-right-fill" };

export function PanelPad() {
  const nav = useContext(PanelNav);
  const now = useRef(nav);
  now.current = nav;
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const way = ({ ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down" } as const)[e.key as "ArrowLeft"];
      if (!way || !e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if ((e.target as HTMLElement)?.closest?.("input, textarea, [contenteditable]")) return;
      // Alt-left and Alt-right are otherwise the browser's Back and Forward.
      e.preventDefault();
      if (now.current?.can(way)) now.current.go(way);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  if (!nav) return null;
  const b = (w: Way) => (
    <button type="button" className={`pad-${w}`} disabled={!nav.can(w)} onClick={() => nav.go(w)} title={`The next thing ${w === "left" || w === "right" ? `to the ${w}` : w === "up" ? "above" : "below"} (Alt+${{ left: "←", right: "→", up: "↑", down: "↓" }[w]})`} aria-label={`Go ${w}`}>
      <i className={`bi ${ICON[w]}`} aria-hidden />
    </button>
  );
  return (
    <span className="panel-pad" role="group" aria-label="Go to the next thing on the canvas">
      {b("left")}
      <span className="pad-mid">
        {b("up")}
        {b("down")}
      </span>
      {b("right")}
    </span>
  );
}

/**
 * The nearest of `others` from `from` in a direction, edge to edge, not middle to middle: a tall map goes right to
 * what's beside its top as readily as to what's beside its bottom, and back. Only what's past that edge counts,
 * within 60° of the way, nearest counting the sideways gap (none where their spans share any) double, so straight
 * across beats near but off to the side.
 */
export function nextWay<T extends { x: number; y: number; w: number; h: number }>(from: T, others: T[], way: Way): T | undefined {
  const flat = way === "left" || way === "right";
  // Along the way: where `from` ends; across it: the span it covers.
  const edge = way === "left" ? -from.x : way === "right" ? from.x + from.w : way === "up" ? -from.y : from.y + from.h;
  const [lo, hi] = flat ? [from.y, from.y + from.h] : [from.x, from.x + from.w];
  const sign = way === "left" || way === "up" ? -1 : 1;
  let best: T | undefined;
  let bs = Infinity;
  for (const o of others) {
    if (o === from) continue;
    // Past the edge: its middle beyond it. How far: from that edge to its own nearer edge.
    const mid = sign * (flat ? o.x + o.w / 2 : o.y + o.h / 2) - edge;
    if (mid <= 0) continue;
    const near = flat ? (sign > 0 ? o.x : -(o.x + o.w)) : sign > 0 ? o.y : -(o.y + o.h);
    const along = Math.max(0, near - edge);
    // Sideways: the gap between its span and `from`'s, none where they share any.
    const [olo, ohi] = flat ? [o.y, o.y + o.h] : [o.x, o.x + o.w];
    const side = ohi < lo ? lo - ohi : olo > hi ? olo - hi : 0;
    if (side > Math.max(along, mid) * 1.73) continue;
    const score = along + 2 * side;
    if (score < bs) (bs = score), (best = o);
  }
  return best;
}
