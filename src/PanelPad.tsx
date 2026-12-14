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
 * The nearest of `others` from `from` in a direction: its middle within 60° of that way, nearest counting
 * sideways distance double, so straight across beats near but off to the side.
 */
export function nextWay<T extends { x: number; y: number; w: number; h: number }>(from: T, others: T[], way: Way): T | undefined {
  const cx = from.x + from.w / 2;
  const cy = from.y + from.h / 2;
  const [ux, uy] = way === "left" ? [-1, 0] : way === "right" ? [1, 0] : way === "up" ? [0, -1] : [0, 1];
  let best: T | undefined;
  let bs = Infinity;
  for (const o of others) {
    if (o === from) continue;
    const dx = o.x + o.w / 2 - cx;
    const dy = o.y + o.h / 2 - cy;
    const along = dx * ux + dy * uy;
    const side = Math.abs(dx * uy - dy * ux);
    if (along <= 0 || side > along * 1.73) continue;
    const score = along + 2 * side;
    if (score < bs) (bs = score), (best = o);
  }
  return best;
}
