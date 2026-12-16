// Borders: the canvas zoomed out, its cards as countries of the basic kinds of thing they are (docs/BRAINSTORM.md,
// "Borders"). The model sorts them once, coarsely; the reader splits a kind by what's useful to them ("how they're
// stored"), or into the kinds among its things, and goes to any card from it.
import { useEffect, useRef, useState } from "react";
import { type ClusterChart, clusterGroupAt } from "../shared/canvas.ts";
import { ClusterView } from "./ClusterView.tsx";

export function Borders({
  load,
  split,
  onGo,
  onClose,
  belowTree,
}: {
  load: () => Promise<{ chart: ClusterChart }>;
  split: (path: string, by: string) => Promise<{ chart: ClusterChart }>;
  onGo: (ref: string) => void;
  onClose: () => void;
  belowTree?: boolean;
}) {
  const [chart, setChart] = useState<ClusterChart | null>(null);
  const [failed, setFailed] = useState("");
  // A kind being split: what it's split by is asked first; Split waits until it's given (or left blank).
  const [asking, setAsking] = useState<{ path: string; name: string; done: () => void } | null>(null);
  const [by, setBy] = useState("");
  const [splitting, setSplitting] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let live = true;
    load()
      .then((r) => live && setChart(r.chart))
      .catch((e: Error) => live && setFailed(e.message));
    return () => {
      live = false;
    };
    // Sorted once, when it opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && !asking && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [asking, onClose]);
  useEffect(() => {
    if (asking) input.current?.focus();
  }, [asking]);

  const ask = (path: string) =>
    new Promise<void>((done) => {
      setBy("");
      setAsking({ path, name: (chart && clusterGroupAt(chart, path)?.name) || "this kind", done });
    });
  const go = async () => {
    if (!asking) return;
    setSplitting(true);
    setFailed("");
    try {
      setChart((await split(asking.path, by)).chart);
    } catch (e) {
      setFailed((e as Error).message);
    } finally {
      setSplitting(false);
      asking.done();
      setAsking(null);
    }
  };
  const cancel = () => {
    asking?.done();
    setAsking(null);
  };

  return (
    <div className={`borders-panel${belowTree ? " below-tree" : ""}`} role="region" aria-label="By kind">
      <div className="borders-head">
        <strong>By kind</strong>
        <button type="button" className="panel-close" aria-label="Close" title="Close (Esc)" onClick={onClose}>
          <i className="bi bi-x-lg" aria-hidden />
        </button>
      </div>
      {asking && (
        <form
          className="borders-split"
          onSubmit={(e) => {
            e.preventDefault();
            void go();
          }}
        >
          <label>
            Split {asking.name} by{" "}
            <input ref={input} value={by} onChange={(e) => setBy(e.target.value)} placeholder="anything useful to you, or leave blank" disabled={splitting} />
          </label>
          <button type="submit" disabled={splitting}>
            {splitting ? "Splitting…" : "Split"}
          </button>
          <button type="button" className="link" onClick={cancel} disabled={splitting}>
            Cancel
          </button>
        </form>
      )}
      {failed && <p className="error small">{failed}</p>}
      {chart ? (
        <div className="borders-chart">
          <ClusterView chart={chart} land splitFrom={2} onSplit={ask} onGo={onGo} />
        </div>
      ) : (
        !failed && (
          <p className="muted borders-busy" role="status">
            Sorting this canvas's cards by what they are…
          </p>
        )
      )}
    </div>
  );
}
