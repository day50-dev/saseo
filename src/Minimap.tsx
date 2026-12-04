// The minimap: the whole canvas, small, in the corner, with the part on screen outlined. Click or
// drag on it to look somewhere else; nothing on the canvas moves.
import { useEffect, useRef, useState, type RefObject } from "react";

export interface MiniBox {
  id: string;
  kind: "card" | "image" | "note";
  x: number;
  y: number;
  w: number;
  h: number;
  /** The color the reader gave it, shown in the map too. */
  tint?: string | null;
}

const W = 200;
const H = 140;
const PAD = 6;

export function Minimap({
  boxes,
  view,
  stageRef,
  selected,
  onCenter,
}: {
  boxes: MiniBox[];
  view: { x: number; y: number; scale: number };
  stageRef: RefObject<HTMLDivElement | null>;
  selected?: string | null;
  /** Put this point of the canvas in the middle of the screen. */
  onCenter: (x: number, y: number) => void;
}) {
  const [stage, setStage] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setStage({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setStage({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, [stageRef]);
  // The map's frame is set when a drag starts, so it holds still under the pointer.
  const held = useRef<{ x0: number; y0: number; k: number; w: number; h: number } | null>(null);

  if (!boxes.length || !stage.w) return null;
  const seen = { x: -view.x / view.scale, y: -view.y / view.scale, w: stage.w / view.scale, h: stage.h / view.scale };
  const all = [...boxes, seen];
  const x0 = Math.min(...all.map((b) => b.x));
  const y0 = Math.min(...all.map((b) => b.y));
  const x1 = Math.max(...all.map((b) => b.x + b.w));
  const y1 = Math.max(...all.map((b) => b.y + b.h));
  const k = Math.min((W - 2 * PAD) / Math.max(1, x1 - x0), (H - 2 * PAD) / Math.max(1, y1 - y0));
  // As wide or as tall as the canvas needs, no more.
  const live = { x0, y0, k, w: Math.ceil((x1 - x0) * k + 2 * PAD), h: Math.ceil((y1 - y0) * k + 2 * PAD) };
  const f = held.current ?? live;
  const sx = (x: number) => PAD + (x - f.x0) * f.k;
  const sy = (y: number) => PAD + (y - f.y0) * f.k;

  const go = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    onCenter(f.x0 + (e.clientX - r.left - PAD) / f.k, f.y0 + (e.clientY - r.top - PAD) / f.k);
  };
  return (
    <div className="minimap" onPointerDown={(e) => e.stopPropagation()} onWheel={(e) => e.stopPropagation()}>
      <svg
        width={f.w}
        height={f.h}
        role="img"
        aria-label="Map of the whole canvas; click to look there"
        onPointerDown={(e) => {
          held.current = live;
          e.currentTarget.setPointerCapture(e.pointerId);
          go(e);
        }}
        onPointerMove={(e) => held.current && go(e)}
        onPointerUp={() => (held.current = null)}
        onPointerCancel={() => (held.current = null)}
      >
        {boxes.map((b) => (
          <rect key={b.id} className={`mm-${b.kind} ${b.id === selected ? "mm-selected" : ""}`} data-tint={b.tint ?? undefined} x={sx(b.x)} y={sy(b.y)} width={Math.max(2, b.w * f.k)} height={Math.max(2, b.h * f.k)} rx={1} />
        ))}
        <rect className="mm-seen" x={sx(seen.x)} y={sy(seen.y)} width={seen.w * f.k} height={seen.h * f.k} />
      </svg>
    </div>
  );
}
