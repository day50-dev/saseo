// The timeline: everything that happened on the canvas, oldest at the top, newest at the bottom.
// Pointing at a step lights what it touched on the canvas and fades what came after it. Clicking one
// shows the whole canvas as it was then, removed things and all, and it can be put back that way.
import { useEffect, useRef, useState } from "react";
import type { TimelineStep } from "../shared/canvas.ts";

const VERB: Record<TimelineStep["what"], string> = {
  added: "Added",
  removed: "Removed",
  restored: "Put back",
  moved: "Moved",
  changed: "Changed",
  asked: "Asked",
  goal: "Goal",
};

const clock = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const day = (iso: string) => {
  const d = new Date(iso);
  const today = new Date();
  const yesterday = new Date(today.getTime() - 86_400_000);
  if (d.toDateString() === today.toDateString()) return "Today";
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday";
  return d.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric", year: d.getFullYear() === today.getFullYear() ? undefined : "numeric" });
};

export function TimelinePanel(props: {
  steps: TimelineStep[] | null;
  /** Whether a thing is on the canvas now (not removed since). */
  present: (id: string) => boolean;
  /** Pointing at a step, or at none. */
  onPoint: (step: TimelineStep | null) => void;
  /** Show the canvas as it was at this step. */
  onShow: (step: TimelineStep) => void;
  /** The step whose canvas is being shown. */
  opened?: number;
  /** Shows it as a tree, over the whole window. */
  onTree?: () => void;
  onClose: () => void;
}) {
  const { steps } = props;
  const listRef = useRef<HTMLOListElement>(null);
  const [at, setAt] = useState<number | null>(null);
  // Opens at the newest, at the bottom.
  const opened = useRef(false);
  useEffect(() => {
    if (!steps || opened.current || !listRef.current) return;
    opened.current = true;
    listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [steps]);
  const point = (i: number | null) => {
    setAt(i);
    props.onPoint(i === null || !steps ? null : steps[i]);
  };
  // Up and down step through it.
  const onKey = (e: React.KeyboardEvent) => {
    if (!steps?.length) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const i = Math.max(0, Math.min(steps.length - 1, (at ?? (e.key === "ArrowUp" ? steps.length : -1)) + (e.key === "ArrowDown" ? 1 : -1)));
      point(i);
      listRef.current?.querySelectorAll("li.tl-step")[i]?.scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter" && at !== null) props.onShow(steps[at]);
    else if (e.key === "Escape") props.onClose();
  };
  // Who did it, only once more than one person has.
  const people = new Set((steps ?? []).flatMap((s) => (s.by ? [s.by.id] : []))).size > 1;
  return (
    <aside className="timeline-panel" aria-label="Timeline">
      <header>
        <strong>Timeline</strong>
        <span className="muted small">click a step to see the canvas as it was then</span>
        {props.onTree && (
          <button type="button" className="link tl-tree-btn" onClick={props.onTree} title="The timeline as a tree: one row for each thing made, each under what it came from">
            Tree
          </button>
        )}
        <button type="button" className="link" onClick={props.onClose}>
          Close
        </button>
      </header>
      {!steps ? (
        <p className="muted small tl-empty">Loading…</p>
      ) : steps.length === 0 ? (
        <p className="muted small tl-empty">Nothing has happened here yet.</p>
      ) : (
        <ol className="tl-list" ref={listRef} tabIndex={0} onKeyDown={onKey} onPointerLeave={() => point(null)} onBlur={() => point(null)}>
          {steps.map((s, i) => {
            const newDay = i === 0 || day(steps[i - 1].at) !== day(s.at);
            const gone = s.ids.length > 0 && !s.ids.some(props.present);
            return [
              newDay && (
                <li key={`d${s.seq}`} className="tl-day" aria-hidden>
                  {day(s.at)}
                </li>
              ),
              <li
                key={s.seq}
                className={`tl-step tl-${s.what} ${at === i ? "on" : ""} ${gone ? "gone" : ""} ${props.opened === s.seq ? "opened" : ""}`}
                onPointerEnter={() => point(i)}
                onClick={() => props.onShow(s)}
                title="Click to see the canvas as it was then"
              >
                <span className="tl-time">{clock(s.at)}</span>
                <span className="tl-dot" aria-hidden />
                <span className="tl-text">
                  <span className="tl-verb">{VERB[s.what]}</span> {s.what === "asked" ? `“${s.label}”` : s.label}
                  {people && s.by && <span className="muted small"> · {s.mine ? "you" : s.by.name}</span>}
                  {gone && <span className="muted small"> · removed since</span>}
                </span>
              </li>,
            ];
          })}
        </ol>
      )}
    </aside>
  );
}
