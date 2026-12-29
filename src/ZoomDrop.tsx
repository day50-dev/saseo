// The zoom, one control wherever something zooms (the canvas's toolbar, a PDF's panel): its percent, pressed, drops
// down a slider to set it, with the way back to the start.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

export function ZoomDrop({ scale, min, max, onZoom, onReset, resetTitle }: { scale: number; min: number; max: number; onZoom: (scale: number) => void; onReset: () => void; resetTitle: string }) {
  const [at, setAt] = useState<{ top: number; left: number } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const drop = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!at) return;
    const away = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node) && !drop.current?.contains(e.target as Node)) setAt(null);
    };
    // Esc closes the slider only, not what it sits in (the PDF's panel, which Esc also closes).
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      setAt(null);
    };
    window.addEventListener("pointerdown", away, true);
    window.addEventListener("keydown", esc, true);
    return () => {
      window.removeEventListener("pointerdown", away, true);
      window.removeEventListener("keydown", esc, true);
    };
  }, [at]);
  // Evenly by ratio, not by percent: from 10% to 100% takes as much of the slider as from 100% to 1000%.
  const lo = Math.log(min);
  const hi = Math.log(max);
  return (
    <div className="zoom-drop" ref={ref}>
      <button
        type="button"
        className="link"
        title="Zoom"
        aria-haspopup="dialog"
        aria-expanded={!!at}
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setAt(at ? null : { top: r.bottom + 6, left: r.left + r.width / 2 });
        }}
      >
        {Math.round(scale * 100)}%
      </button>
      {at &&
        createPortal(
          <div className="zoom-drop-pop" role="dialog" aria-label="Zoom" ref={drop} style={{ top: at.top, left: at.left }}>
            <button type="button" className="link small" onClick={onReset} title={resetTitle}>
              Reset
            </button>
            <button type="button" className="link zoom-step" aria-label="Zoom in" title="Zoom in" onClick={() => onZoom(Math.min(max, scale * 1.25))}>
              <i className="bi bi-zoom-in" aria-hidden />
            </button>
            <input
              type="range"
              aria-label="Zoom"
              min={lo}
              max={hi}
              step={(hi - lo) / 200}
              value={Math.log(scale)}
              onChange={(e) => onZoom(Math.min(max, Math.max(min, Math.exp(Number(e.target.value)))))}
            />
            <button type="button" className="link zoom-step" aria-label="Zoom out" title="Zoom out" onClick={() => onZoom(Math.max(min, scale / 1.25))}>
              <i className="bi bi-zoom-out" aria-hidden />
            </button>
          </div>,
          document.body,
        )}
    </div>
  );
}
