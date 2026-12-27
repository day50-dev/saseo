import { useEffect, useState } from "react";
import type { CanvasSummary } from "../shared/canvas.ts";
import { canvasesApi } from "./canvasApi.ts";

/** Pick another of your canvases to put on this one: Saseo connects things, and a canvas is one. */
export function CanvasPicker({ here, onPick, onClose }: { here: string; onPick: (c: CanvasSummary) => Promise<void>; onClose: () => void }) {
  const [list, setList] = useState<CanvasSummary[] | null>(null);
  const [q, setQ] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    canvasesApi
      .list()
      .then((all) => setList(all.filter((c) => c.id !== here && !c.trashedAt)))
      .catch((e) => setError(`Couldn't list your canvases: ${e}`));
  }, [here]);

  const shown = (list ?? []).filter((c) => c.name.toLowerCase().includes(q.trim().toLowerCase()));
  const pick = async (c: CanvasSummary) => {
    setBusy(c.id);
    try {
      await onPick(c);
      onClose();
    } catch (e) {
      setError(`Couldn't add it: ${e}`);
      setBusy(null);
    }
  };

  return (
    <div className="panel-backdrop" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="panel canvas-picker" role="dialog" aria-label="Add another canvas">
        <div className="panel-head">
          <h2>Add another canvas</h2>
          <button type="button" className="remove-btn panel-close" title="Close" aria-label="Close" onClick={onClose}>
            <i className="bi bi-x-lg" aria-hidden />
          </button>
        </div>
        <p className="muted small">It goes here as a card that stands for it: what's on it, and a way to open it.</p>
        {list && list.length > 6 && <input autoFocus value={q} placeholder="Find a canvas by name" onChange={(e) => setQ(e.target.value)} />}
        {error && <p className="fail small">{error}</p>}
        {!list && !error && <p className="muted small">Looking…</p>}
        {list && !list.length && <p className="muted small">You have no other canvases yet.</p>}
        <ul className="canvas-pick-list">
          {shown.map((c) => (
            <li key={c.id}>
              <button type="button" disabled={busy !== null} onClick={() => void pick(c)}>
                <span className="canvas-pick-name">{c.name}</span>
                <span className="muted small">
                  {busy === c.id ? "Adding…" : `${c.cards} card${c.cards === 1 ? "" : "s"} · ${new Date(c.updatedAt).toLocaleDateString()}`}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
