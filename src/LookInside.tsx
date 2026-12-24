// Looking inside your canvases for words in no name: slower, so asked for, and shown in batches as they arrive, with
// how far it's got. On the canvas list it looks in all of them; from a canvas's own search, in the others (that canvas's
// own finds come first, above it). A new search puts it away.
import { useEffect, useRef, useState } from "react";
import { canvasesApi, type InsideHit } from "./canvasApi.ts";
import { marked } from "./FindBar.tsx";
import { ago } from "./ago.ts";
import { linkTo } from "./router.ts";

type Look = { q: string; hits: InsideHit[]; done: number; total: number; end: boolean; error?: string };

export function LookInside({ q, total = 0, except }: { q: string; total?: number; except?: string }) {
  const words = q.trim();
  const other = except ? "other " : "";
  const [look, setLook] = useState<Look | null>(null);
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => {
    stop.current?.();
    setLook(null);
  }, [words]);
  useEffect(() => () => stop.current?.(), []);
  const start = () => {
    stop.current?.();
    setLook({ q: words, hits: [], done: 0, total, end: false });
    stop.current = canvasesApi.inside(words, (m) =>
      setLook((s) =>
        s?.q === words
          ? {
              q: words,
              hits: [...s.hits, ...m.hits.filter((h) => h.id !== except)],
              done: m.done || s.done,
              total: m.total || s.total,
              end: Boolean(m.end),
              error: m.error ? (s.done < s.total || !s.total ? m.error : undefined) : undefined,
            }
          : s,
      ),
    );
  };
  if (!words) return null;
  if (!look)
    return (
      <button type="button" className="link canvas-inside-btn" onClick={start}>
        Look inside your {other}canvases for “{words}”
      </button>
    );
  return (
    <div className="canvas-inside">
      {!look.end ? (
        <div className="canvas-inside-progress small muted" role="status">
          <span>
            Looking inside your {other}canvases for “{look.q}”: {look.done}
            {look.total ? ` of ${look.total}` : ""} so far{look.hits.length ? `, on ${look.hits.length}` : ""}…
          </span>
          <progress max={look.total || 1} value={look.done} />
        </div>
      ) : look.error ? (
        <p className="fail small">Couldn't finish looking inside them ({look.error}). What was found is below.</p>
      ) : !look.hits.length ? (
        <p className="muted small">
          “{look.q}” isn't on any of your {other}canvases{except ? "" : " either"}.
        </p>
      ) : (
        <p className="muted small">
          On {look.hits.length >= 40 ? "at least 40" : look.hits.length} of your {other}canvases:
        </p>
      )}
      {look.hits.length > 0 && (
        <ul className="canvas-list">
          {look.hits.map((h) => (
            <li key={h.id} className="canvas-inside-row">
              <a {...linkTo(`/c/${h.id}`)} className="canvas-title">
                {h.name}
              </a>
              <div className="muted small">changed {ago(h.updatedAt)}</div>
              {h.found.map((f) => (
                <a key={f.id} {...linkTo(`/c/${h.id}#${encodeURIComponent(f.id)}`)} className="canvas-inside-hit small">
                  <span className="muted">
                    {f.label}
                    {f.page ? `, page ${f.page}` : ""} ·
                  </span>{" "}
                  {marked(f.title, look.q)}
                  {f.snippet && <span className="muted canvas-inside-snip">{marked(f.snippet, look.q)}</span>}
                </a>
              ))}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
