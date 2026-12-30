// Cross-checks on a card's or map's pieces (AXIOMS 27): a small mark on each piece a background check found a problem
// with. Opened, it says what's wrong, what shows it, and the fix it suggests; the fix is added beside the piece only if
// the reader takes it (the piece itself stays as it was, AXIOMS 3).
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import type { CrossCheck } from "../shared/canvas.ts";
import { nextLevel } from "./OnTop.tsx";

/** A piece on the page by its key: a map's box, a card's piece, or something grown. */
const pieceEl = (root: HTMLElement, key: string) => {
  const k = CSS.escape(key);
  return root.querySelector<HTMLElement>(`[data-node="${k}"], [data-a="${k}"], [data-x="${k}"]`);
};

export function CheckMarks({
  checks,
  root,
  render,
  onAct,
}: {
  checks: CrossCheck[] | undefined;
  root: RefObject<HTMLElement | null>;
  render: (text: string) => ReactNode;
  onAct: (checkId: string, action: "add" | "dismiss") => Promise<unknown>;
}) {
  const open = (checks ?? []).filter((c) => c.status === "open");
  // Where each mark goes: its piece, found whenever the card draws it (it may draw its pieces after it mounts).
  // After the commit, not during it: the card's own ref (an ancestor of this) is set only once its children are.
  const [spots, setSpots] = useState<Map<string, HTMLElement>>(new Map());
  const key = open.map((c) => `${c.id}@${c.at}`).join(" ");
  useEffect(() => {
    const r = root.current;
    if (!r) return;
    const want = (checks ?? []).filter((c) => c.status === "open");
    const place = () => {
      const next = new Map<string, HTMLElement>();
      for (const c of want) {
        const el = pieceEl(r, c.at);
        if (!el) continue;
        let spot = el.querySelector<HTMLElement>(`:scope > .check-spot[data-check="${CSS.escape(c.id)}"]`);
        if (!spot) {
          spot = document.createElement("span");
          spot.className = "check-spot";
          spot.dataset.check = c.id;
          el.prepend(spot);
        }
        next.set(c.id, spot);
      }
      // Marks no longer wanted (taken, set aside) go.
      for (const s of r.querySelectorAll<HTMLElement>(".check-spot")) if (![...next.values()].includes(s)) s.remove();
      setSpots((was) => (was.size === next.size && [...next].every(([k, v]) => was.get(k) === v) ? was : next));
    };
    place();
    const watch = new MutationObserver(() => {
      if (want.some((c) => !r.querySelector(`.check-spot[data-check="${CSS.escape(c.id)}"]`) && pieceEl(r, c.at))) place();
    });
    watch.observe(r, { childList: true, subtree: true });
    return () => watch.disconnect();
    // `key` stands for the open checks and where they are.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, root]);
  return (
    <>
      {open.map((c) => {
        const spot = spots.get(c.id);
        return spot ? createPortal(<CheckMark check={c} render={render} onAct={onAct} />, spot, c.id) : null;
      })}
    </>
  );
}

function CheckMark({ check, render, onAct }: { check: CrossCheck; render: (text: string) => ReactNode; onAct: (checkId: string, action: "add" | "dismiss") => Promise<unknown> }) {
  const [at, setAt] = useState<{ x: number; y: number; z: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const mark = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  // Open, it stays with its mark as the canvas pans and zooms or the panel scrolls.
  useEffect(() => {
    if (!at) return;
    let frame = 0;
    const follow = () => {
      const m = mark.current, p = pop.current;
      if (m && p) {
        const r = m.getBoundingClientRect();
        p.style.left = `${Math.max(8, Math.min(r.left, innerWidth - 400))}px`;
        // Under its mark, but kept on the screen: low on a phone, it rises so its buttons can be reached.
        p.style.top = `${Math.max(8, Math.min(r.bottom + 6, innerHeight - p.offsetHeight - 8))}px`;
      }
      frame = requestAnimationFrame(follow);
    };
    frame = requestAnimationFrame(follow);
    return () => cancelAnimationFrame(frame);
  }, [at]);
  useEffect(() => {
    if (!at) return;
    const key = (e: KeyboardEvent) => e.key === "Escape" && setAt(null);
    const away = (e: PointerEvent) => !(e.target as HTMLElement).closest?.(".check-pop, .check-mark") && setAt(null);
    window.addEventListener("keydown", key);
    // Caught on its way down: the panel stops a press from going further, and a tap there is outside this too.
    window.addEventListener("pointerdown", away, true);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("pointerdown", away, true);
    };
  }, [at]);
  const act = async (action: "add" | "dismiss") => {
    setBusy(true);
    try {
      await onAct(check.id, action);
      setAt(null);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <button
        ref={mark}
        type="button"
        className="check-mark"
        title="A cross-check found something here: open it to see the suggested fix"
        aria-label="Cross-check: suggested fix"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          const r = e.currentTarget.getBoundingClientRect();
          setAt(at ? null : { x: Math.min(r.left, innerWidth - 400), y: r.bottom + 6, z: nextLevel() });
        }}
      >
        <i className="bi bi-patch-exclamation" aria-hidden />
      </button>
      {at &&
        createPortal(
          <div ref={pop} className="check-pop" role="dialog" aria-label="Cross-check" style={{ left: Math.max(8, at.x), top: at.y, zIndex: at.z }} onPointerDown={(e) => e.stopPropagation()} onWheel={(e) => e.stopPropagation()}>
            <div className="check-pop-head">
              <i className="bi bi-patch-exclamation" aria-hidden /> Cross-check
            </div>
            <p className="check-problem">{render(check.problem)}</p>
            {check.evidence && <p className="check-evidence muted small">{render(check.evidence)}</p>}
            <div className="check-fix">
              <div className="muted small">Suggested fix, added beside it:</div>
              {check.fix.map((t, i) => (
                <p key={i}>{render(t)}</p>
              ))}
            </div>
            <div className="check-actions">
              <button type="button" className="primary" disabled={busy} onClick={() => void act("add")}>
                <i className="bi bi-plus-lg" aria-hidden /> Add the fix
              </button>
              <button type="button" className="secondary" disabled={busy} onClick={() => void act("dismiss")}>
                Dismiss
              </button>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
