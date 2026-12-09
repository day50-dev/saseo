// The way to the work a reference points to: its own link, or, when the entry has none, the paper found
// for it (server/findref.ts): read here, opened, or, if it can't be found, looked up.
import { useEffect, useState } from "react";

interface Found {
  href?: string;
  title?: string;
  via?: "arxiv" | "doi";
}

const asked = new Map<string, Promise<Found>>();
function find(entry: string): Promise<Found> {
  let p = asked.get(entry);
  if (!p) {
    p = fetch("/api/references/find", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ entry }) }).then((r) =>
      r.ok ? (r.json() as Promise<Found>) : {},
    );
    p.catch(() => asked.delete(entry));
    asked.set(entry, p);
  }
  return p;
}

export function RefWay({ entry, href, onRead }: { entry: string; href: string; onRead?: (href: string) => Promise<void> | void }) {
  const linked = !/scholar\.google\./.test(href);
  const [found, setFound] = useState<Found | null>(linked ? { href } : null);
  const [reading, setReading] = useState(false);
  useEffect(() => {
    if (linked) return setFound({ href });
    let live = true;
    setFound(null);
    find(entry).then(
      (f) => live && setFound(f),
      () => live && setFound({}),
    );
    return () => {
      live = false;
    };
  }, [entry, href, linked]);

  if (!found) return <span className="ref-way muted small"><span className="spinner" /> Finding it…</span>;
  if (!found.href)
    return (
      <span className="ref-way small">
        <span className="muted">Not found on arXiv, Crossref or the web.</span>
        <a href={href} target="_blank" rel="noreferrer">
          Look it up <i className="bi bi-box-arrow-up-right" aria-hidden />
        </a>
      </span>
    );
  const to = found.href;
  return (
    <span className="ref-way small">
      {onRead && (
        <button
          type="button"
          className="small"
          disabled={reading}
          onClick={() => {
            setReading(true);
            void Promise.resolve(onRead(to)).finally(() => setReading(false));
          }}
        >
          {reading ? "Adding…" : "Read it here"}
        </button>
      )}
      <a href={to} target="_blank" rel="noreferrer">
        Open it <i className="bi bi-box-arrow-up-right" aria-hidden />
      </a>
      {found.title && !linked && <span className="muted ref-found" title={found.title}>Found: {found.title}</span>}
    </span>
  );
}
