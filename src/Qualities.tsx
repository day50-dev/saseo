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

/** Short, for the box: "less formal, much less specific". The levels' names are only said to the model. */
export function soFar(asks: Asks, now: Levels): string {
  return QUALITIES.filter((q) => asks[q.key])
    .map((q) => {
      const d = asks[q.key]! - now[q.key];
      const word = q.key === "long" ? (d > 0 ? "longer" : "shorter") : `${d > 0 ? "more" : "less"} ${q.label.toLowerCase()}`;
      return `${Math.abs(d) >= 2 ? "much " : ""}${word}`;
    })
    .join(", ");
}

const said = (l: Levels) => QUALITIES.map((x) => `${x.label} ${l[x.key]} of ${LEVEL_COUNT}`).join(" · ");

/** The meters in miniature: four bars, 60 by 18, dim, each filled to its level. Opens the rewrite box. */
export function QualityGlyph({ l, onOpen, working }: { l: Levels; onOpen: () => void; working?: boolean }) {
  const label = working ? "Rewriting…" : `How it reads: ${said(l)}. Rewrite it`;
  return (
    <button type="button" className={`quality-glyph${working ? " working" : ""}`} title={label} aria-label={label} disabled={working} onClick={onOpen}>
      {QUALITIES.map((x) => (
        <span key={x.key} className="quality-glyph-track">
          <i style={{ width: `${(l[x.key] / LEVEL_COUNT) * 100}%` }} />
        </span>
      ))}
    </button>
  );
}

/** In the rewrite box: four steps for each, filled to its level, − and + either side to ask one lower or higher. */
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
        const before = was && was[x.key] !== at ? was[x.key] : undefined;
        return (
          <div key={x.key} className="quality-meter">
            <div className="quality-name">{x.label}</div>
            <div className="quality-ctl">
              <button type="button" className="secondary" disabled={(to ?? at) <= 1} aria-label={`Ask for less: ${x.label}`} onClick={() => step(x.key, -1)}>
                −
              </button>
              <div className="quality-steps" role="meter" aria-label={x.label} aria-valuemin={1} aria-valuemax={LEVEL_COUNT} aria-valuenow={at} title={before ? `Before the last rewrite: ${before} of ${LEVEL_COUNT}` : undefined}>
                {x.levels.map((_, i) => (
                  <i key={i} className={`${i < at ? "on" : ""}${to === i + 1 ? " to" : ""}${before === i + 1 ? " was" : ""}`} />
                ))}
              </div>
              <button type="button" className="secondary" disabled={(to ?? at) >= LEVEL_COUNT} aria-label={`Ask for more: ${x.label}`} onClick={() => step(x.key, 1)}>
                +
              </button>
            </div>
          </div>
        );
      })}
      {soFar(asks, now) && (
        <span className="small quality-so-far">
          <span className="muted">So far:</span> {soFar(asks, now)}
        </span>
      )}
    </div>
  );
}

export const THINKING_LEVELS = ["off", "low", "medium", "high"] as const;
export type ThinkingLevel = (typeof THINKING_LEVELS)[number];

/** Beside Redo: how hard it thought for what it holds now, in the Thinking row's four steps. */
export function ThinkingMark({ at }: { at?: ThinkingLevel }) {
  // Always there; made before levels were recorded, its steps stay unlit and it says so.
  const n = at ? THINKING_LEVELS.indexOf(at) : -1;
  const word = at ? at[0].toUpperCase() + at.slice(1) : "not recorded (made before it was)";
  return (
    // The quality glyph's own track, filled as far as it thought: one look for "how much".
    <span className="quality-glyph thinking-mark" role="img" aria-label={`Thinking: ${word}`} title={`Thinking: ${word}`}>
      <span className="quality-glyph-track">
        <i style={{ width: `${((n + 1) / THINKING_LEVELS.length) * 100}%` }} />
      </span>
    </span>
  );
}

/**
 * In the rewrite box: how hard it thinks for this rewrite, from Off to High, starting where the account has it.
 * Four steps, Off the first, like the meters beside it.
 */
export function ThinkingMeter({ at, to, setTo }: { at: ThinkingLevel; to?: ThinkingLevel; setTo: (t: ThinkingLevel | undefined) => void }) {
  const now = THINKING_LEVELS.indexOf(to ?? at);
  const step = (d: number) => {
    const next = THINKING_LEVELS[Math.max(0, Math.min(THINKING_LEVELS.length - 1, now + d))];
    setTo(next === at ? undefined : next);
  };
  const word = (t: ThinkingLevel) => t[0].toUpperCase() + t.slice(1);
  return (
    <div className="quality-meters thinking-meter" role="group" aria-label="How hard it thinks">
      <div className="quality-meter">
        <div className="quality-name">
          Thinking <span className="thinking-word">{word(to ?? at)}</span>
        </div>
        <div className="quality-ctl">
          <button type="button" className="secondary" disabled={now <= 0} aria-label="Think less" onClick={() => step(-1)}>
            −
          </button>
          <div className="quality-steps thinking-steps" role="meter" aria-label="Thinking" aria-valuemin={0} aria-valuemax={3} aria-valuenow={now}>
            {THINKING_LEVELS.map((t, i) => (
              <i key={t} className={`${i <= THINKING_LEVELS.indexOf(at) ? "on" : ""}${to && i === now ? " to" : ""}`} />
            ))}
          </div>
          <button type="button" className="secondary" disabled={now >= THINKING_LEVELS.length - 1} aria-label="Think more" onClick={() => step(1)}>
            +
          </button>
        </div>
      </div>
    </div>
  );
}
