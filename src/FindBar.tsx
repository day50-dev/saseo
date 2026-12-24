// Find on the canvas, opened with /. Below the words, everything on the canvas by its kind (playgrounds, maps, PDFs…),
// narrowed as they're typed to what has them, in titles, cards, or PDFs and videos, as ticked. Every place the
// words appear on the canvas is marked too; Enter (or
// the arrows) goes to the next one, zoomed in to read, and Shift+Enter to the one before. Places in a
// closed section count too: going to one opens it.
import { LookInside } from "./LookInside.tsx";
import { Fragment, useEffect, useRef, useState } from "react";
import type { FindGroup, FindHit, FindScope } from "../shared/canvas.ts";
import { findAll } from "./marks";
import { withMath } from "./MathText.tsx";

/** Where to look, as the reader names it. */
const SCOPES: [FindScope, string][] = [
  ["titles", "Titles"],
  ["cards", "Cards"],
  ["media", "PDFs and videos"],
];
const SCOPES_KEY = "librarian.findIn";
const savedScopes = (): FindScope[] => {
  try {
    const v = JSON.parse(localStorage.getItem(SCOPES_KEY) ?? "") as FindScope[];
    if (Array.isArray(v) && v.every((x) => SCOPES.some(([k]) => k === x))) return v;
  } catch {
    /* all of them */
  }
  return SCOPES.map(([k]) => k);
};
const clockOf = (t: number) => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;

/** The words around a place, the searched-for words marked in them. */
export function marked(text: string, words: string) {
  const q = words.trim().toLowerCase();
  if (!q) return text;
  const out: React.ReactNode[] = [];
  const low = text.toLowerCase();
  let from = 0;
  for (let i = low.indexOf(q); i >= 0; i = low.indexOf(q, i + q.length)) {
    out.push(text.slice(from, i), <mark key={i}>{text.slice(i, i + q.length)}</mark>);
    from = i + q.length;
  }
  out.push(text.slice(from));
  return out;
}

interface View {
  x: number;
  y: number;
  scale: number;
}

/** How close in it goes to show a place: readable, with room around it. */
const READ_AT = 1.25;
const ITEMS = "[data-card-id], [data-note-id], [data-image-id]";

type Reg = Map<string, unknown>;
const highlights = () => (CSS as unknown as { highlights?: Reg }).highlights;
const HighlightCtor = () => (window as unknown as { Highlight?: new (...r: Range[]) => { priority: number } }).Highlight;

function paint(name: string, ranges: Range[], priority = 0) {
  const reg = highlights();
  const H = HighlightCtor();
  if (!reg || !H) return;
  if (!ranges.length) return void reg.delete(name);
  const h = new H(...ranges);
  h.priority = priority;
  reg.set(name, h);
}

/** Shown, or in a section that's closed (and opens when it's gone to). */
const reachable = (r: Range) => r.getClientRects().length > 0 || !!r.startContainer.parentElement?.closest("details:not([open])");

/** In the canvas's reading order: things higher up first, then left to right, and each one's words in order. */
function inOrder(ranges: Range[]): Range[] {
  const where = new Map<Element | null, DOMRect>();
  const keyed = ranges.map((r, i) => {
    const item = r.startContainer.parentElement?.closest(ITEMS) ?? null;
    if (!where.has(item)) where.set(item, item ? item.getBoundingClientRect() : new DOMRect());
    return { r, i, at: where.get(item)! };
  });
  keyed.sort((a, b) => a.at.top - b.at.top || a.at.left - b.at.left || a.i - b.i);
  return keyed.map((k) => k.r);
}

export function FindBar({
  world,
  stage,
  view,
  setView,
  onClose,
  search,
  onGo,
  belowTree,
  version,
  canvasId,
}: {
  world: () => Element | null;
  stage: () => HTMLElement | null;
  view: View;
  setView: (v: View) => void;
  onClose: () => void;
  /** Everything on the canvas by kind, narrowed to what has the words where it's asked to look. */
  search: (words: string, scopes: FindScope[], signal: AbortSignal) => Promise<{ groups: FindGroup[] }>;
  /** Goes to a thing found (at its page or moment, when the words were there). */
  onGo: (hit: FindHit) => void;
  /** Under the timeline's tree, when that's open across the top. */
  belowTree?: boolean;
  /** The canvas's count of changes: what's listed is looked for again, quietly, only when it moves. */
  version: number;
  /** This canvas: below what's on it, the search can be taken on into your other canvases, which leave it out. */
  canvasId?: string;
}) {
  const [words, setWords] = useState("");
  const [scopes, setScopes] = useState<FindScope[]>(savedScopes);
  const [groups, setGroups] = useState<FindGroup[] | null>(null);
  const [failed, setFailed] = useState("");
  // Asked and not yet answered: said at once, so the press is plainly taken.
  const [busy, setBusy] = useState(true);
  const first = useRef(true);
  const lastAsked = useRef<string | null>(null);
  const toggle = (k: FindScope) =>
    setScopes((was) => {
      const next = was.includes(k) ? was.filter((x) => x !== k) : SCOPES.map(([x]) => x).filter((x) => x === k || was.includes(x));
      try {
        localStorage.setItem(SCOPES_KEY, JSON.stringify(next));
      } catch {
        /* for this visit only */
      }
      return next;
    });
  // What's on the canvas by kind, found again as the words, where to look, or the canvas change.
  useEffect(() => {
    const stop = new AbortController();
    // Said only for what the reader asked (the words, where to look); a change to the canvas refreshes quietly.
    const asked = `${words}\n${scopes.join(",")}`;
    if (asked !== lastAsked.current) setBusy(true);
    lastAsked.current = asked;
    // The first look goes at once; later ones wait for typing to pause.
    const t = window.setTimeout(
      () => {
        search(words, scopes, stop.signal)
          .then((r) => {
            setGroups(r.groups);
            setFailed("");
            setBusy(false);
          })
          .catch((err) => {
            if (stop.signal.aborted) return;
            setFailed(`Couldn't search: ${err instanceof Error ? err.message : err}`);
            setBusy(false);
          });
      },
      first.current ? 0 : 200,
    );
    first.current = false;
    return () => {
      window.clearTimeout(t);
      stop.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [words, scopes, version]);
  const [found, setFound] = useState<Range[]>([]);
  const [at, setAt] = useState(-1);
  const input = useRef<HTMLInputElement>(null);
  const viewNow = useRef(view);
  viewNow.current = view;
  const gliding = useRef(0);
  const root = useRef<HTMLDivElement>(null);

  // / again while it's open: back to the words, selected.
  useEffect(() => {
    const again = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.target === input.current) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      e.preventDefault();
      input.current?.focus();
      input.current?.select();
    };
    window.addEventListener("keydown", again);
    return () => window.removeEventListener("keydown", again);
  }, []);

  // The words marked where they're drawn on the canvas: a sweep through every card's text, so only when Cards is
  // ticked (the ticks are what keep a search quick). Found again as the words change (a moment after typing stops)
  // and when the canvas does.
  const sweep = scopes.includes("cards");
  useEffect(() => {
    const t = window.setTimeout(() => {
      const all = words.trim() && sweep ? inOrder(findAll([world()], words).filter(reachable)) : [];
      setFound(all);
      setAt((i) => (i >= all.length ? all.length - 1 : i));
    }, 120);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [words, sweep, version]);
  // A new search starts before its first place.
  useEffect(() => setAt(-1), [words]);

  useEffect(() => {
    paint("find", found);
    paint("find-now", at >= 0 && found[at] ? [found[at]] : [], 1);
  }, [found, at]);
  useEffect(
    () => () => {
      paint("find", []);
      paint("find-now", []);
      cancelAnimationFrame(gliding.current);
    },
    [],
  );

  /** Moves the view so the place is in the middle, at a size to read it. */
  const show = (r: Range) => {
    for (let d = r.startContainer.parentElement?.closest("details:not([open])"); d; d = d.parentElement?.closest("details:not([open])")) (d as HTMLDetailsElement).open = true;
    requestAnimationFrame(() => {
      const el = stage();
      const b = r.getBoundingClientRect();
      if (!el || (!b.width && !b.height)) return;
      const s = el.getBoundingClientRect();
      // In the middle of what this panel leaves showing, not under it.
      const covered = Math.max(0, s.right - (root.current?.getBoundingClientRect().left ?? s.right));
      const midX = (s.width - covered) / 2;
      const from = viewNow.current;
      const wx = (b.left + b.width / 2 - s.left - from.x) / from.scale;
      const wy = (b.top + b.height / 2 - s.top - from.y) / from.scale;
      const to = { scale: READ_AT, x: midX - wx * READ_AT, y: s.height / 2 - wy * READ_AT };
      // A short glide, so it's clear which way it went.
      cancelAnimationFrame(gliding.current);
      const start = performance.now();
      const step = (now: number) => {
        const k = Math.min(1, (now - start) / 260);
        const e = 1 - (1 - k) ** 3;
        // The place stays where it's headed on screen while the zoom changes.
        const scale = from.scale + (to.scale - from.scale) * e;
        const sx = b.left + b.width / 2 - s.left + (midX - (b.left + b.width / 2 - s.left)) * e;
        const sy = b.top + b.height / 2 - s.top + (s.height / 2 - (b.top + b.height / 2 - s.top)) * e;
        setView({ scale, x: sx - wx * scale, y: sy - wy * scale });
        if (k < 1) gliding.current = requestAnimationFrame(step);
      };
      gliding.current = requestAnimationFrame(step);
    });
  };

  // Without the sweep, Enter and the arrows go through what's listed instead, each gone to in turn.
  const hits = (words.trim() && groups?.flatMap((g) => g.hits)) || [];
  const [hitAt, setHitAt] = useState(-1);
  useEffect(() => setHitAt(-1), [words, scopes]);
  useEffect(() => {
    if (hitAt >= 0) root.current?.querySelector(".find-hit.on")?.scrollIntoView({ block: "nearest" });
  }, [hitAt]);
  const steps = sweep ? found.length : hits.length;
  const go = (by: 1 | -1) => {
    if (sweep) {
      if (!found.length) return;
      const i = at < 0 ? (by > 0 ? 0 : found.length - 1) : (at + by + found.length) % found.length;
      setAt(i);
      show(found[i]);
      return;
    }
    if (!hits.length) return;
    const i = hitAt < 0 ? (by > 0 ? 0 : hits.length - 1) : (hitAt + by + hits.length) % hits.length;
    setHitAt(i);
    onGo(hits[i]);
  };
  const now = sweep ? at : hitAt;

  const n = groups?.reduce((k, g) => k + g.hits.length, 0) ?? 0;
  return (
    <div className={`find-panel${belowTree ? " below-tree" : ""}`} ref={root} role="complementary" aria-label="Find" onPointerDown={(e) => e.stopPropagation()} onWheel={(e) => e.stopPropagation()}>
      <div className="find-bar" role="search">
        <i className="bi bi-search muted find-glass" aria-hidden />
        <input
          ref={input}
          autoFocus
          value={words}
          placeholder="Find on this canvas"
          aria-label="Find on this canvas"
          onChange={(e) => setWords(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              go(e.shiftKey ? -1 : 1);
            } else if (e.key === "Escape") onClose();
          }}
        />
        <span className="find-count muted small" aria-live="polite">
          {!words.trim() ? "" : !steps ? (busy ? "" : "None") : now < 0 ? `${steps} found` : `${now + 1} of ${steps}`}
        </span>
        <button type="button" className="icon-btn" title="The one before (Shift+Enter)" aria-label="Previous" disabled={!steps} onClick={() => go(-1)}>
          ↑
        </button>
        <button type="button" className="icon-btn" title="The next one (Enter)" aria-label="Next" disabled={!steps} onClick={() => go(1)}>
          ↓
        </button>
        <button type="button" className="icon-btn" title="Close (Esc)" aria-label="Close" onClick={onClose}>
          ×
        </button>
      </div>
      <div className="find-scopes" role="group" aria-label="Where to look">
        {SCOPES.map(([k, label]) => (
          <label key={k}>
            <input type="checkbox" checked={scopes.includes(k)} onChange={() => toggle(k)} /> {label}
          </label>
        ))}
      </div>
      {busy && (
        <p className="muted small find-none find-busy" role="status">
          <span className="spinner" /> {groups ? "Searching…" : "Looking through the canvas…"}
        </p>
      )}
      {failed && <p className="fail small find-none">{failed}</p>}
      {groups && !failed && (
        <div className={`find-groups${busy ? " stale" : ""}`} aria-label="Found, by kind">
          {!n && !busy && <p className="muted small find-none">{words.trim() ? (scopes.length ? "Nothing here says that." : "Pick where to look.") : "Nothing on this canvas yet."}</p>}
          {groups.map((g) => (
            <section key={g.kind} className="find-group" aria-label={g.label}>
              <h3>
                {g.label} <span className="muted">{g.hits.length}</span>
              </h3>
              <ul>
                {g.hits.map((h) => (
                  <li key={h.id}>
                    <button type="button" className={`find-hit${!sweep && hits[hitAt] === h ? " on" : ""}`} onClick={() => (setHitAt(hits.indexOf(h)), onGo(h))} title={h.page ? `Go to it, at page ${h.page}` : h.t !== undefined ? `Go to it (said at ${clockOf(h.t)})` : "Go to it"}>
                      <span className="find-hit-title">{h.in === "titles" ? marked(h.title, words) : withMath(h.title)}</span>
                      {h.snippet && (
                        <span className="find-hit-snippet muted small">
                          {h.page ? <Fragment>p. {h.page} · </Fragment> : h.t !== undefined ? <Fragment>{clockOf(h.t)} · </Fragment> : null}
                          {marked(h.snippet, words)}
                          {h.count && h.count > 1 ? <span className="find-hit-more"> · {h.count} places</span> : null}
                        </span>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {/* This canvas first; then, if asked, the others (signed in: they're yours to look through). */}
          {canvasId && words.trim() && !busy && <LookInside q={words} except={canvasId} />}
        </div>
      )}
    </div>
  );
}
