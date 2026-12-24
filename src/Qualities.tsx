// How a card reads (AXIOMS 34): measured once it's written, shown only when the reader would rewrite it. In the rewrite
// box, a meter for each, with − and + to ask for less or more, stacked before one rewrite. Beside redo, the same meters
// in miniature, in the same order, so after a few rewrites the small bars are read without labels.
import { QUALITIES, type Qualities } from "../shared/canvas.ts";

export type Asks = Partial<Record<keyof Qualities, number>>;

const pct = (v: number) => Math.round(v * 100);

/** The reader's stacked taps, in words for the model: "more formal, much less specific". */
export function askedInWords(asks: Asks): string {
  return QUALITIES.filter((q) => asks[q.key])
    .map((q) => {
      const n = asks[q.key]!;
      const how = Math.abs(n) >= 3 ? "far " : Math.abs(n) === 2 ? "much " : "";
      return how + (n > 0 ? q.more : q.less);
    })
    .join(", ");
}

/** The meters in miniature: four bars, 60 by 18, dim. Opens the rewrite box. */
export function QualityGlyph({ q, onOpen, disabled }: { q: Qualities; onOpen: () => void; disabled?: boolean }) {
  const said = QUALITIES.map((x) => `${x.label} ${pct(q[x.key])}%`).join(" · ");
  return (
    <button type="button" className="quality-glyph" title={`How it reads: ${said}. Rewrite it`} aria-label={`How it reads: ${said}. Rewrite it`} disabled={disabled} onClick={onOpen}>
      {QUALITIES.map((x) => (
        <span key={x.key} className="quality-glyph-track">
          <i style={{ width: `${pct(q[x.key])}%` }} />
        </span>
      ))}
    </button>
  );
}

/** In the rewrite box: what was measured (and before the last rewrite, if there was one), with − and + to stack asks. */
export function QualityMeters({ now, was, asks, setAsks }: { now: Qualities; was?: Qualities; asks: Asks; setAsks: (a: Asks) => void }) {
  const step = (k: keyof Qualities, d: number) => {
    const n = (asks[k] ?? 0) + d;
    setAsks({ ...asks, [k]: Math.max(-3, Math.min(3, n)) || undefined });
  };
  return (
    <div className="quality-meters" role="group" aria-label="How it reads">
      {QUALITIES.map((x) => {
        const n = asks[x.key] ?? 0;
        return (
          <div key={x.key} className="quality-meter">
            <div className="quality-name">{x.label}</div>
            <div className="quality-bar" role="meter" aria-label={x.label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct(now[x.key])}>
              <i style={{ width: `${pct(now[x.key])}%` }} />
            </div>
            <div className="quality-ctl">
              <button type="button" className={`secondary${n < 0 ? " on" : ""}`} aria-label={`Ask for it ${x.less}`} title={`Ask for it ${x.less}`} onClick={() => step(x.key, -1)}>
                −
              </button>
              <span className="quality-read">
                {pct(now[x.key])}%{was && <span className="muted"> was {pct(was[x.key])}%</span>}
                {n !== 0 && <b>{` ${n > 0 ? "+" : "−"}${Math.abs(n) > 1 ? Math.abs(n) : ""}`}</b>}
              </span>
              <button type="button" className={`secondary${n > 0 ? " on" : ""}`} aria-label={`Ask for it ${x.more}`} title={`Ask for it ${x.more}`} onClick={() => step(x.key, 1)}>
                +
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
