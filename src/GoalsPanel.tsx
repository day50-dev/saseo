// Goals are the lens: pick one and everything written next (explanations, the +, definitions,
// the call) is written for it. A goal you write is picked as you write it; click another to look
// through it instead, or the picked one again to look through none. You can reword one (what it was
// is kept), add what it needs, clear it, or move it. Hovering one lights up its cards.
import { ActionButton } from "./ActionButton.tsx";
import { CloseButton } from "./CloseButton.tsx";
import { useState } from "react";
import type { CardItem, Goal } from "../shared/canvas.ts";

const MARK: Record<Goal["kind"], string> = { goal: "◎", subgoal: "↳", detour: "⤳" };
const KIND: Record<Goal["kind"], string> = { goal: "Goal", subgoal: "Needed for the goal above", detour: "A side trip" };

export function GoalsPanel({
  goals,
  cards,
  lens,
  onPick,
  onAdd,
  onChange,
  onLight,
  onClose,
}: {
  goals: Goal[];
  cards: Map<string, CardItem>;
  /** The goal picked as the lens. */
  lens?: string;
  onPick: (id: string | null) => void;
  onAdd: (text: string, parentId?: string) => void;
  onChange: (goal: Goal, change: Partial<Goal>) => void;
  /** Light these cards up on the canvas (none: stop). */
  onLight: (ids: string[]) => void;
  onClose: () => void;
}) {
  const [adding, setAdding] = useState<string | null>(null); // "" for a goal of its own, or a parent id
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [showCleared, setShowCleared] = useState(false);

  const live = (g: Goal) => g.cards.filter((id) => cards.has(id));
  const kids = (id?: string) =>
    goals.filter((g) => (id ? g.parentId === id : !g.parentId || !goals.some((p) => p.id === g.parentId))).filter((g) => showCleared || g.status !== "dropped");
  const cleared = goals.filter((g) => g.status === "dropped").length;
  // The picked goal and the goals it serves, which frame it too.
  const path = new Set<string>();
  for (let g = goals.find((x) => x.id === lens); g; g = goals.find((x) => x.id === g!.parentId)) path.add(g.id);

  const addBox = (parentId: string) => (
    <form
      className="goal-add"
      onSubmit={(e) => {
        e.preventDefault();
        if (draft.trim()) onAdd(draft.trim(), parentId || undefined);
        setDraft("");
        setAdding(null);
      }}
    >
      <input autoFocus value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={parentId ? "What does it need?" : "What are you after?"} onKeyDown={(e) => e.key === "Escape" && setAdding(null)} />
    </form>
  );

  const row = (g: Goal, depth: number): React.ReactNode => {
    const ids = live(g);
    const here = g.id === lens;
    return (
      <li key={g.id}>
        <div
          className={`goal-row ${g.kind} ${g.status} ${here ? "here" : path.has(g.id) ? "on-path" : ""}`}
          style={{ paddingLeft: 8 + depth * 16 }}
          onMouseEnter={() => onLight(ids)}
          onMouseLeave={() => onLight([])}
        >
          <span className="goal-mark" title={KIND[g.kind]}>
            {MARK[g.kind]}
          </span>
          {editing === g.id ? (
            <form
              className="goal-edit"
              onSubmit={(e) => {
                e.preventDefault();
                const t = new FormData(e.currentTarget).get("t");
                if (typeof t === "string" && t.trim() && t.trim() !== g.text) onChange(g, { text: t.trim() });
                setEditing(null);
              }}
            >
              <input name="t" autoFocus defaultValue={g.text} onBlur={(e) => e.currentTarget.form?.requestSubmit()} onKeyDown={(e) => e.key === "Escape" && setEditing(null)} />
            </form>
          ) : (
            <button
              type="button"
              className="goal-text"
              aria-pressed={here}
              title={here ? "Looking through this one. Click to look through none" : "Look through this one: what's written next is written for it"}
              onClick={() => g.status !== "dropped" && onPick(here ? null : g.id)}
              onDoubleClick={() => setEditing(g.id)}
            >
              <span className="goal-words">{g.text}</span>
              <span className="goal-meta">
                {here && <span className="goal-here">looking through this</span>}
                {g.by === "librarian" && g.status !== "dropped" && (
                  <span className="goal-guess" title="The librarian's guess: reword it if it's wrong">
                    guess
                  </span>
                )}
              </span>
            </button>
          )}
          <span className="goal-tools">
            <ActionButton kind="edit" title="Reword it (what it was is kept)" onClick={() => setEditing(g.id)} />
            <button type="button" title="Add something it needs" onClick={() => (setAdding(g.id), setDraft(""))}>
              +
            </button>
            {g.status !== "dropped" ? (
              <ActionButton kind="remove" title="Clear it: not after this any more (Open it again brings it back)" label="Clear it" onClick={() => (here && onPick(null), onChange(g, { status: "dropped" }))} />
            ) : (
              <button type="button" title="Open it again" onClick={() => onChange(g, { status: "open" })}>
                ↺
              </button>
            )}
            {g.parentId && (
              <button type="button" title="Make it a goal of its own" onClick={() => onChange(g, { parentId: undefined })}>
                ⇱
              </button>
            )}
          </span>
        </div>
        {g.was?.length ? (
          <div className="goal-was" style={{ paddingLeft: 30 + depth * 16 }}>
            was: {g.was.map((w, i) => (
              <s key={i}>{w}</s>
            ))}
          </div>
        ) : null}
        {adding === g.id && <div style={{ paddingLeft: 24 + depth * 16 }}>{addBox(g.id)}</div>}
        <ul>{kids(g.id).map((k) => row(k, depth + 1))}</ul>
      </li>
    );
  };

  const roots = kids();
  return (
    <aside className="goals-panel" onPointerDown={(e) => e.stopPropagation()}>
      <header>
        <strong>Goals</strong>
        <span className="muted small">the lens for what's written next</span>
        <CloseButton onClick={onClose} />
      </header>
      <ul className="goal-tree">{roots.map((g) => row(g, 0))}</ul>
      {!goals.length && <p className="muted small goal-empty">None yet. The first thing you look into starts one, or say what you're after:</p>}
      {adding === "" ? (
        addBox("")
      ) : (
        <button type="button" className="secondary goal-new" onClick={() => (setAdding(""), setDraft(""))}>
          + A goal of your own
        </button>
      )}
      {cleared > 0 && (
        <button type="button" className="link small goal-cleared" onClick={() => setShowCleared(!showCleared)}>
          {showCleared ? "Hide" : "Show"} cleared ({cleared})
        </button>
      )}
      <p className="muted small goal-legend">Click a goal to look through it: what's written next is written for it. Double-click to reword. ◎ a goal · ↳ needed for the one above · ⤳ a side trip.</p>
    </aside>
  );
}
