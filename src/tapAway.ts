// What's open (a menu, a row, a popup) closes on a tap somewhere else, never on a pan, a pinch or a drag: someone
// panning is looking for something, often to come back to what's open (the user, 2026-12-30: "if somebody does an
// actual tap on the outside then okay but if you're just panning around it shouldn't close").

/** How far a finger or mouse may move and still be a tap, in screen pixels. */
export const TAP_SLOP = 10;

let press: { x: number; y: number; id: number } | null = null;
let moved = false;
let fingers = 0;
if (typeof window !== "undefined") {
  window.addEventListener(
    "pointerdown",
    (e) => {
      fingers++;
      press = { x: e.clientX, y: e.clientY, id: e.pointerId };
      moved = fingers > 1;
    },
    true,
  );
  window.addEventListener(
    "pointermove",
    (e) => {
      if (press && e.pointerId === press.id && Math.hypot(e.clientX - press.x, e.clientY - press.y) > TAP_SLOP) moved = true;
    },
    true,
  );
  window.addEventListener("pointerup", () => (fingers = Math.max(0, fingers - 1)), true);
  // The browser took the touch for scrolling or zooming: a pan.
  window.addEventListener("pointercancel", () => ((fingers = Math.max(0, fingers - 1)), (moved = true)), true);
}

/** Whether the latest press was a tap: one finger, let go about where it began. */
export const wasTap = () => !moved;

/**
 * Calls `away` with the press when a tap ends, anywhere (the caller checks whether it was outside). Returns what
 * stops listening.
 */
export function onTapAway(away: (press: PointerEvent) => void): () => void {
  let down: PointerEvent | null = null;
  const d = (e: PointerEvent) => void (down = e);
  const u = (e: PointerEvent) => {
    const p = down;
    down = null;
    if (p && p.pointerId === e.pointerId && wasTap()) away(p);
  };
  window.addEventListener("pointerdown", d, true);
  window.addEventListener("pointerup", u, true);
  return () => {
    window.removeEventListener("pointerdown", d, true);
    window.removeEventListener("pointerup", u, true);
  };
}
