// A card that follows a Google Doc: who last edited it, what changed and who changed it, and
// writing into it, always shown first and sent only when the reader says so.
import { useEffect, useRef, useState } from "react";
import type { CardItem, GdocChange } from "../shared/canvas.ts";

/** "3 min ago", "yesterday", or a date. */
function ago(iso: string): string {
  const s = (Date.now() - Date.parse(iso)) / 1000;
  if (!Number.isFinite(s)) return "";
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  if (s < 2 * 86400) return "yesterday";
  return new Date(iso).toLocaleDateString([], { month: "short", day: "numeric" });
}

/** How often an open canvas asks whether a followed doc changed. */
const EVERY = 60_000;

export function GdocBar(props: {
  card: CardItem;
  /** Look whether the doc changed (the canvas refreshes if it did). */
  onCheck: () => Promise<void>;
  onDraft: (ask: string) => Promise<{ after: string; text: string; say: string }>;
  onWrite: (after: string, text: string) => Promise<void>;
  /** Read the doc again and redraw its shapes. */
  onRedraw: () => void;
}) {
  const g = props.card.gdoc!;
  const [showChanges, setShowChanges] = useState(false);
  const [writing, setWriting] = useState(false);
  const [ask, setAsk] = useState("");
  const [draft, setDraft] = useState<{ after: string; text: string; say: string } | null>(null);
  const [busy, setBusy] = useState<"" | "drafting" | "writing">("");
  const [error, setError] = useState("");
  const [wrote, setWrote] = useState(false);
  // Follows the doc while the canvas is open and in view. (The canvas redraws often: the timer
  // keeps running through that, calling whatever check is current.)
  const check = useRef(props.onCheck);
  check.current = props.onCheck;
  const ready = props.card.stage === "done";
  useEffect(() => {
    if (!ready) return;
    const tick = () => {
      if (document.visibilityState === "visible") void check.current().catch(() => {});
    };
    const t = setInterval(tick, EVERY);
    return () => clearInterval(t);
  }, [ready]);

  const changes = g.changes ?? [];
  const makeDraft = async () => {
    setBusy("drafting");
    setError("");
    try {
      setDraft(await props.onDraft(ask));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy("");
    }
  };
  const write = async () => {
    if (!draft) return;
    setBusy("writing");
    setError("");
    try {
      await props.onWrite(draft.after, draft.text);
      setDraft(null);
      setAsk("");
      setWriting(false);
      setWrote(true);
      setTimeout(() => setWrote(false), 4000);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy("");
    }
  };

  return (
    <div className="gdoc-bar" onPointerDown={(e) => e.stopPropagation()}>
      <div className="gdoc-line">
        <span className="gdoc-mark" aria-hidden>
          ▤
        </span>
        <span className="small">
          Google Doc
          {g.modified && (
            <>
              {" "}
              · edited {ago(g.modified)}
              {g.by ? ` by ${g.by}` : ""}
            </>
          )}
          {g.canEdit === false && !g.error && <span className="muted"> · Saseo can only read it</span>}
        </span>
        <a className="small" href={g.url} target="_blank" rel="noreferrer">
          Open ↗
        </a>
        {changes.length > 0 && (
          <button type="button" className={showChanges ? "link small on" : "link small"} aria-expanded={showChanges} onClick={() => setShowChanges(!showChanges)}>
            What changed ({changes.length})
          </button>
        )}
        {ready && g.canEdit && !writing && (
          <button type="button" className="link small gdoc-write-btn" onClick={() => setWriting(true)}>
            Write to the doc
          </button>
        )}
        {wrote && <span className="ok small">Added to the doc.</span>}
      </div>
      {g.error && ready && <p className="fail small gdoc-error">{g.error}</p>}
      {g.stale && (
        <p className="small gdoc-stale">
          The doc has changed since these shapes were drawn.{" "}
          <button type="button" className="link small" onClick={props.onRedraw}>
            Redraw them
          </button>
        </p>
      )}
      {showChanges && <Changes changes={changes} />}
      {writing && (
        <div className="gdoc-compose">
          {!draft ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (ask.trim() && !busy) void makeDraft();
              }}
            >
              <input
                type="text"
                value={ask}
                autoFocus
                maxLength={2000}
                placeholder="What should Saseo add? e.g. “the three methods, under Methods”"
                aria-label="What to add to the doc"
                onChange={(e) => setAsk(e.target.value)}
              />
              <button type="submit" disabled={!ask.trim() || !!busy}>
                {busy === "drafting" ? "Writing it…" : "Show me"}
              </button>
              <button type="button" className="link small" onClick={() => (setWriting(false), setError(""))}>
                Cancel
              </button>
            </form>
          ) : (
            <div className="gdoc-draft">
              <p className="small">
                {draft.say && <>{draft.say} </>}
                <span className="muted">{draft.after ? `It goes at the end of “${draft.after}”.` : "It goes at the end of the doc."} Nothing is written until you add it.</span>
              </p>
              <textarea value={draft.text} rows={Math.min(14, draft.text.split("\n").length + 2)} aria-label="What will be added" onChange={(e) => setDraft({ ...draft, text: e.target.value })} />
              <div className="gdoc-draft-actions">
                <button type="button" onClick={write} disabled={!draft.text.trim() || !!busy}>
                  {busy === "writing" ? "Adding…" : "Add to the doc"}
                </button>
                <button type="button" className="secondary" disabled={!!busy} onClick={() => setDraft(null)}>
                  Ask differently
                </button>
                <button type="button" className="link small" disabled={!!busy} onClick={() => (setDraft(null), setWriting(false))}>
                  Cancel
                </button>
              </div>
            </div>
          )}
          {error && <p className="fail small">{error}</p>}
        </div>
      )}
    </div>
  );
}

/** Who changed what, newest first. */
function Changes({ changes }: { changes: GdocChange[] }) {
  return (
    <ol className="gdoc-changes">
      {[...changes].reverse().map((c, i) => (
        <li key={`${c.at}-${i}`}>
          <div className="small">
            <b>{c.saseo ? "Saseo (for you)" : c.by}</b> <span className="muted">· {ago(c.at)}</span>
          </div>
          {c.added.map((a, k) => (
            <p key={`a${k}`} className="gdoc-added small">
              + {a.replace(/^(## |- )/, "")}
            </p>
          ))}
          {c.removed.map((r, k) => (
            <p key={`r${k}`} className="gdoc-removed small">
              − {r.replace(/^(## |- )/, "")}
            </p>
          ))}
          {!c.added.length && !c.removed.length && <p className="muted small">Formatting, or something Saseo can't compare.</p>}
        </li>
      ))}
    </ol>
  );
}
