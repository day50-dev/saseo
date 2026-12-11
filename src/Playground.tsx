// A playground on a card (docs/PLAYGROUND.md): the formula and what each symbol does, the knobs,
// the pictures (each drawn by the model's script in a locked box), and numbers that follow the
// knobs. Turning a knob is yours alone: nothing is saved to the canvas, and Reset puts it back.
import { isDark } from "./theme.ts";
import { useEffect, useMemo, useRef, useState } from "react";
import { PLAY_REPAIRS, type PlayKnob, type PlayView, type PlayWhen, type Playground, repairsOf } from "../shared/canvas.ts";
import { compile } from "../shared/expr.ts";
import { boxPage } from "../shared/playbox.ts";
import { withMath } from "./MathText.tsx";

type Value = number | string | boolean;
type Values = Record<string, Value>;
type Said = { label: string; value: string; unit?: string };

/** A formula written inline (single dollars) as display math, so it's set large. */
const display = (f: string) => {
  const t = f.trim();
  const inline = t.startsWith("$") && !t.startsWith("$$") && t.endsWith("$") && t.indexOf("$", 1) === t.length - 1;
  return inline ? `$${t}$` : t;
};

const initial = (knobs: PlayKnob[]): Values => Object.fromEntries(knobs.map((k) => [k.id, k.value]));

/** Whether a knob, view or readout applies at these values. */
export function holds(w: PlayWhen | undefined, v: Values): boolean {
  if (!w) return true;
  const x = v[w.knob];
  if (w.is) return w.is.includes(x as string | boolean);
  if (typeof x !== "number") return true;
  return (w.min === undefined || x >= w.min) && (w.max === undefined || x <= w.max);
}

/** The knobs as numbers, for the math reader: a switch is 1 or 0, a choice its position. */
const asNumbers = (knobs: PlayKnob[], v: Values) =>
  knobs.map((k) => {
    const x = v[k.id];
    if (k.type === "switch") return x ? 1 : 0;
    if (k.type === "choice") return Math.max(0, k.options?.indexOf(String(x)) ?? 0);
    return Number(x);
  });

function fmt(n: number, digits = 3): string {
  if (!Number.isFinite(n)) return Number.isNaN(n) ? "undefined" : n > 0 ? "∞" : "−∞";
  if (n !== 0 && (Math.abs(n) >= 1e6 || Math.abs(n) < 10 ** -digits)) return n.toExponential(Math.max(0, digits - 1)).replace("-", "−");
  return String(Number(n.toFixed(digits))).replace("-", "−");
}

/** The page's colors, handed to the box (it can't read the page's styles itself). */
function colors() {
  const css = getComputedStyle(document.documentElement);
  const v = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  const dark = isDark();
  return {
    text: v("--text", "#1d1d1b"),
    muted: v("--muted", "#6b6a64"),
    grid: v("--line", "#dddbd3"),
    bg: v("--card", "#ffffff"),
    accent: v("--accent", "#2f5fb3"),
    good: dark ? "#69db7c" : "#2b8a3e",
    bad: dark ? "#ff8787" : "#c92a2a",
    series: dark ? ["#7aa2e8", "#ffa94d", "#69db7c", "#b197fc", "#f783ac", "#66d9e8"] : ["#2f5fb3", "#d9480f", "#2b8a3e", "#7048e8", "#c2255c", "#0b7285"],
  };
}

function Knob({ k, value, onChange }: { k: PlayKnob; value: Value; onChange: (v: Value) => void }) {
  const unit = k.unit ? ` ${k.unit}` : "";
  return (
    <div className="play-knob">
      <div className="play-knob-head">
        <span className="play-knob-label">{withMath(k.label)}</span>
        {k.type === "range" || k.type === "whole" ? (
          <span className="play-knob-value">
            <input
              type="number"
              aria-label={`${k.label} value`}
              value={Number(value)}
              min={k.min}
              max={k.max}
              step={k.step}
              onChange={(e) => e.target.value !== "" && Number.isFinite(Number(e.target.value)) && onChange(Math.min(k.max!, Math.max(k.min!, Number(e.target.value))))}
            />
            {unit}
          </span>
        ) : null}
      </div>
      {k.meaning && <div className="muted small play-knob-meaning">{withMath(k.meaning)}</div>}
      {(k.type === "range" || k.type === "whole") && (
        <input type="range" aria-label={k.label} min={k.min} max={k.max} step={k.step} value={Number(value)} onChange={(e) => onChange(Number(e.target.value))} />
      )}
      {k.type === "choice" && (
        <div className="play-choice" role="radiogroup" aria-label={k.label}>
          {k.options!.map((o) => (
            <button key={o} type="button" role="radio" aria-checked={value === o} className={value === o ? "on" : "secondary"} onClick={() => onChange(o)}>
              {o}
            </button>
          ))}
        </div>
      )}
      {k.type === "switch" && (
        <label className="play-switch">
          <input type="checkbox" checked={Boolean(value)} onChange={(e) => onChange(e.target.checked)} /> {value ? "On" : "Off"}
        </label>
      )}
    </div>
  );
}

/** One picture: a locked box running the view's script with the knobs' values. */
/** Asks for a picture's script to be rewritten from its error; resolves to whether a rewrite is coming. */
type Repair = (error: string) => Promise<boolean>;

function Picture({ view, values, onSaid, onSet, onBroken }: { view: PlayView; values: Values; onSaid: (s: Said[]) => void; onSet: (id: string, v: Value) => void; onBroken?: Repair }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const ready = useRef(false);
  const heard = useRef(0);
  const [error, setError] = useState<string | null>(null);
  // A frame that stops reporting in is stuck: it's removed, which ends its script.
  const [stopped, setStopped] = useState(false);
  const [tries, setTries] = useState(0);
  // A failure is reported once, for the script to be rewritten from it (a fixed one replaces this picture).
  const [asked, setAsked] = useState(false);
  const askedOnce = useRef(false);
  const brokenRef = useRef(onBroken);
  brokenRef.current = onBroken;
  const broke = (message: string) => {
    setError(message);
    if (brokenRef.current && repairsOf(view) < PLAY_REPAIRS && !askedOnce.current) {
      askedOnce.current = true;
      setAsked(true);
      // Declined (no tries left, say) or failed: say so rather than wait. A fixed script replaces
      // this picture altogether, so a long silence means none is coming either.
      const giveUp = setTimeout(() => setAsked(false), 90_000);
      brokenRef.current(message).then(
        (coming) => {
          if (!coming) {
            clearTimeout(giveUp);
            setAsked(false);
          }
        },
        () => {
          clearTimeout(giveUp);
          setAsked(false);
        },
      );
    }
  };
  // A fixed script starts a fresh picture; a try counted here with the script unchanged means the
  // model had no usable fix, so there's nothing more to wait for.
  const triesSeen = useRef(repairsOf(view));
  useEffect(() => {
    if (repairsOf(view) > triesSeen.current) setAsked(false);
    triesSeen.current = repairsOf(view);
  }, [view]);
  const latest = useRef({ values, onSaid, onSet });
  latest.current = { values, onSaid, onSet };
  const height = view.height ?? 320;
  const page = useMemo(() => boxPage(location.origin), []);
  const post = (m: unknown) => frame.current?.contentWindow?.postMessage(m, "*");
  useEffect(() => {
    const born = Date.now();
    const t = setInterval(() => {
      if (ready.current ? Date.now() - heard.current > 2500 : Date.now() - born > 20000) {
        clearInterval(t);
        setStopped(true);
        if (ready.current) broke("it took too long to draw, so it was stopped.");
        else setError("the drawing box didn't load.");
      }
    }, 500);
    return () => clearInterval(t);
  }, [view.script, tries]);
  useEffect(() => {
    const on = (e: MessageEvent) => {
      if (!frame.current || e.source !== frame.current.contentWindow) return;
      const m = e.data as { type: string; said?: Said[]; message?: string; id?: string; value?: Value };
      heard.current = Date.now();
      if (m.type === "alive") return;
      if (m.type === "ready") {
        ready.current = true;
        const w = wrap.current?.clientWidth || 520;
        post({ type: "start", script: view.script, knobs: latest.current.values, w, h: height, color: colors() });
      } else if (m.type === "done") {
        setError(null);
        latest.current.onSaid(Array.isArray(m.said) ? m.said.slice(0, 12) : []);
      } else if (m.type === "error") broke(String(m.message ?? "The picture's script failed.").slice(0, 300));
      else if (m.type === "set" && typeof m.id === "string") latest.current.onSet(m.id, m.value as Value);
      else if (m.type === "wheel" && frame.current) {
        // A scroll over the picture, passed up: given to the canvas as if it happened over this card, at the same
        // point on the screen (the frame may be drawn scaled with the canvas).
        const w = m as unknown as { deltaX: number; deltaY: number; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; x: number; y: number };
        const r = frame.current.getBoundingClientRect();
        const k = r.width / (frame.current.clientWidth || r.width);
        frame.current.dispatchEvent(
          new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaX: w.deltaX, deltaY: w.deltaY, ctrlKey: w.ctrlKey, metaKey: w.metaKey, shiftKey: w.shiftKey, clientX: r.left + w.x * k, clientY: r.top + w.y * k }),
        );
      }
    };
    addEventListener("message", on);
    return () => removeEventListener("message", on);
  }, [view.script, height]);
  useEffect(() => {
    if (ready.current) post({ type: "knobs", knobs: values });
  }, [values]);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    let last = el.clientWidth;
    const ro = new ResizeObserver(() => {
      const w = el.clientWidth;
      if (!ready.current || !w || Math.abs(w - last) < 2) return;
      last = w;
      post({ type: "size", w, h: height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [height]);
  return (
    <figure className="play-view" ref={wrap}>
      {/* Scripts only: no same-origin, so it can't reach the page, your account or the network. */}
      {stopped ? (
        <div className="play-stopped" style={{ height }} />
      ) : (
        <iframe key={tries} ref={frame} sandbox="allow-scripts" srcDoc={page} title={view.caption ?? "Playground picture"} style={{ height }} />
      )}
      {error && asked && (
        <p className="small play-fixing">
          <span className="spinner" /> Fixing this picture… <span className="muted">{stopped ? `It ${error}` : `Part of it went wrong: ${error}`}</span>
        </p>
      )}
      {error && !asked && (
        <p className="fail small">
          {/* What was drawn before the error stays on screen: only a stopped picture is gone. */}
          {stopped ? `This picture couldn't be drawn: ${error}` : `Part of this picture went wrong: ${error}`}
          {stopped && (
            <>
              {" "}
              <button
                type="button"
                className="link"
                onClick={() => {
                  // Pictures on a page share one process, so one stuck picture stops the others too.
                  ready.current = false;
                  setError(null);
                  setStopped(false);
                  setTries((n) => n + 1);
                }}
              >
                Try again
              </button>
            </>
          )}
        </p>
      )}
      {view.caption && <figcaption className="muted small">{withMath(view.caption)}</figcaption>}
    </figure>
  );
}

/** A short fingerprint of a script, so a rewritten one starts a fresh picture. */
const fingerprint = (s: string) => {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
};

export function PlaygroundView({ p, onRepair }: { p: Playground; onRepair?: (view: string, error: string, knobs: Record<string, unknown>) => Promise<boolean> }) {
  const [values, setValues] = useState<Values>(() => initial(p.knobs));
  const [said, setSaid] = useState<Record<string, Said[]>>({});
  const ids = useMemo(() => p.knobs.map((k) => k.id), [p.knobs]);
  const fns = useMemo(
    () =>
      (p.readouts ?? []).map((r) => {
        try {
          return compile(r.expr, ids);
        } catch {
          return null;
        }
      }),
    [p.readouts, ids],
  );
  const set = (id: string, v: Value) => {
    const k = p.knobs.find((x) => x.id === id);
    if (!k) return;
    let next: Value = v;
    if (k.type === "switch") next = Boolean(v);
    else if (k.type === "choice") next = k.options!.includes(String(v)) ? String(v) : (values[id] as string);
    else if (typeof v === "number" && Number.isFinite(v)) next = Math.min(k.max!, Math.max(k.min!, k.type === "whole" ? Math.round(v) : v));
    else return;
    setValues((old) => ({ ...old, [id]: next }));
  };
  const nums = asNumbers(p.knobs, values);
  const views = p.views.filter((v) => holds(v.when, values));
  const changed = p.knobs.some((k) => values[k.id] !== k.value);
  const shown = p.knobs.filter((k) => holds(k.shownWhen, values));
  return (
    <div className="playground" onPointerDown={(e) => e.stopPropagation()}>
      {p.caption && <p className="play-caption">{withMath(p.caption)}</p>}
      {/* The formula on its own line, set large, however it was delimited. */}
      {p.formula && <div className="play-formula">{withMath(display(p.formula))}</div>}
      {p.symbols && p.symbols.length > 0 && (
        <ul className="play-symbols">
          {p.symbols.map((s, i) => (
            <li key={i}>
              <span className="play-symbol">{withMath(s.symbol)}</span> {withMath(s.meaning)}
            </li>
          ))}
        </ul>
      )}
      {views.length ? (
        views.map((v) => (
          <Picture
            key={`${v.id}:${fingerprint(v.script)}`}
            view={v}
            values={values}
            onSaid={(s) => setSaid((all) => ({ ...all, [v.id]: s }))}
            onSet={set}
            onBroken={onRepair && ((error) => onRepair(v.id, error, values))}
          />
        ))
      ) : (
        <p className="muted small play-gap">There's nothing to draw for these settings.</p>
      )}
      {(() => {
        const lines = [
          ...(p.readouts ?? []).flatMap((r, i) => {
            const f = fns[i];
            if (!f || !holds(r.when, values)) return [];
            let n: number;
            try {
              n = f(...nums);
            } catch {
              n = NaN;
            }
            return [{ label: r.label, value: fmt(n, r.digits ?? 3), unit: r.unit }];
          }),
          ...views.flatMap((v) => said[v.id] ?? []),
          // A number given twice (a readout and the picture both saying it) shows once.
        ].filter((l, i, all) => all.findIndex((m) => m.label.trim().toLowerCase() === l.label.trim().toLowerCase()) === i);
        return lines.length ? (
          <dl className="play-readouts">
            {lines.map((l, i) => (
              <div key={i}>
                <dt>{withMath(l.label)}</dt>
                <dd>
                  {l.value}
                  {l.unit ? ` ${l.unit}` : ""}
                </dd>
              </div>
            ))}
          </dl>
        ) : null;
      })()}
      <div className="play-knobs">
        {shown
          .filter((k) => k.type !== "switch")
          .map((k) => (
            <Knob key={k.id} k={k} value={values[k.id]} onChange={(v) => set(k.id, v)} />
          ))}
        {/* Switches are small: they share a row. */}
        {shown.some((k) => k.type === "switch") && (
          <div className="play-switches">
            {shown
              .filter((k) => k.type === "switch")
              .map((k) => (
                <Knob key={k.id} k={k} value={values[k.id]} onChange={(v) => set(k.id, v)} />
              ))}
          </div>
        )}
        {changed && (
          <button type="button" className="secondary play-reset" onClick={() => setValues(initial(p.knobs))}>
            Reset
          </button>
        )}
      </div>
      {p.tryThis && p.tryThis.length > 0 && (
        <div className="play-try">
          <h4>Try this</h4>
          <ul>
            {p.tryThis.map((t, i) => (
              <li key={i}>{withMath(t)}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
