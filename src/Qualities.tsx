// How a card reads (AXIOMS 34): measured once it's written, shown only when the reader would rewrite it. Each quality is
// at one of a few named levels. In the rewrite box, a meter for each, with − and + to ask for a level lower or higher,
// stacked before one rewrite. Beside redo, the same meters in miniature, in the same order, so after a few rewrites the
// small bars are read without labels.
import { LEVEL_COUNT, QUALITIES, type Levels } from "../shared/canvas.ts";

/** The level the reader asks each quality to be at, where it differs from what was measured. */
export type Asks = Partial<Record<keyof Levels, number>>;

const name = (k: keyof Levels, n: number) => QUALITIES.find((q) => q.key === k)!.levels[n - 1];

/** The reader's asks, in words for the model: "Formal: worked examples (it's step-by-step argument now)". */
export function askedInWords(asks: Asks, now: Levels): string {
  return QUALITIES.filter((q) => asks[q.key])
    .map((q) => `${q.label}: ${name(q.key, asks[q.key]!)} (it's ${name(q.key, now[q.key])} now)`)
    .join("; ");
}

/** Short, for the box: "formal → worked examples, specific → the big idea". */
function soFar(asks: Asks): string {
  return QUALITIES.filter((q) => asks[q.key])
    .map((q) => `${q.label.toLowerCase()} → ${name(q.key, asks[q.key]!)}`)
    .join(", ");
}

const said = (l: Levels) => QUALITIES.map((x) => `${x.label}: ${name(x.key, l[x.key])}`).join(" · ");

/** The meters in miniature: four bars, 60 by 18, dim, each filled to its level. Opens the rewrite box. */
export function QualityGlyph({ l, onOpen, disabled }: { l: Levels; onOpen: () => void; disabled?: boolean }) {
  return (
    <button type="button" className="quality-glyph" title={`How it reads: ${said(l)}. Rewrite it`} aria-label={`How it reads: ${said(l)}. Rewrite it`} disabled={disabled} onClick={onOpen}>
      {QUALITIES.map((x) => (
        <span key={x.key} className="quality-glyph-track">
          <i style={{ width: `${(l[x.key] / LEVEL_COUNT) * 100}%` }} />
        </span>
      ))}
    </button>
  );
}

/** In the rewrite box: each quality's level (and before the last rewrite, if there was one), − and + to ask another. */
export function QualityMeters({ now, was, asks, setAsks }: { now: Levels; was?: Levels; asks: Asks; setAsks: (a: Asks) => void }) {
  const step = (k: keyof Levels, d: number) => {
    const to = Math.max(1, Math.min(LEVEL_COUNT, (asks[k] ?? now[k]) + d));
    setAsks({ ...asks, [k]: to === now[k] ? undefined : to });
  };
  return (
    <div className="quality-meters" role="group" aria-label="How it reads">
      {QUALITIES.map((x) => {
        const at = now[x.key];
        const to = asks[x.key];
        return (
          <div key={x.key} className="quality-meter">
            <div className="quality-name">{x.label}</div>
            <div className="quality-steps" role="meter" aria-label={x.label} aria-valuemin={1} aria-valuemax={LEVEL_COUNT} aria-valuenow={at} aria-valuetext={name(x.key, at)}>
              {x.levels.map((_, i) => (
                <i key={i} className={`${i < at ? "on" : ""}${to === i + 1 ? " to" : ""}`} />
              ))}
            </div>
            <div className="quality-ctl">
              <button type="button" className="secondary" disabled={(to ?? at) <= 1} aria-label={`Ask for less: ${x.label}`} title={(to ?? at) > 1 ? name(x.key, (to ?? at) - 1) : undefined} onClick={() => step(x.key, -1)}>
                −
              </button>
              <span className="quality-read">
                {name(x.key, at)}
                {was && was[x.key] !== at && <span className="muted">was {name(x.key, was[x.key])}</span>}
              </span>
              <button type="button" className="secondary" disabled={(to ?? at) >= LEVEL_COUNT} aria-label={`Ask for more: ${x.label}`} title={(to ?? at) < LEVEL_COUNT ? name(x.key, (to ?? at) + 1) : undefined} onClick={() => step(x.key, 1)}>
                +
              </button>
            </div>
          </div>
        );
      })}
      {soFar(asks) && (
        <span className="small quality-so-far">
          <span className="muted">So far:</span> {soFar(asks)}
        </span>
      )}
    </div>
  );
}
