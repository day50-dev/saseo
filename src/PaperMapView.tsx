// A paper's map, drawn in the card's own shapes: no line says what it means, the shape does.
// - Two ways to the main result: a fork from it reaching a column per way, each way named as a branch is.
// - What a result is built from: its parts side by side, a Y joining them into it; one alone, a
//   story arrow into it. Opened a result at a time, so the map starts as the paper's spine.
// - A special case: on an aside bend off its general statement.
// - The prose around it, and what the paper doesn't tie into the map: under a category tag, as facts.
import { useMemo, useState } from "react";
import type { Chunk, ChunkMap } from "../shared/canvas.ts";
import { shapeTree } from "../shared/paperMap.ts";
import { AsideArrow, StoryArrow } from "./Grow.tsx";
import { withMath } from "./MathText.tsx";

/** A Y from each of n columns into the middle: the shape for parts adding up to one thing. */
function Y({ n }: { n: number }) {
  return (
    <svg className="grown-y pm-y" viewBox="0 0 100 20" preserveAspectRatio="none" aria-hidden>
      {Array.from({ length: n }, (_, i) => (
        <line key={i} x1={((i + 0.5) / n) * 100} y1="0" x2="50" y2="14" vectorEffect="non-scaling-stroke" />
      ))}
      <line x1="50" y1="14" x2="50" y2="20" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** The fork, reaching each of n ways: from the main result down, bending into each column (its heads are the columns'). */
function Fork({ n }: { n: number }) {
  return (
    <svg className="grown-fork pm-forkline" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden>
      {Array.from({ length: n }, (_, i) => {
        const x = ((i + 0.5) / n) * 100;
        return <path key={i} d={`M50 0 V8 C50 22, ${x} 12, ${x} 30`} vectorEffect="non-scaling-stroke" />;
      })}
    </svg>
  );
}

export function PaperMapView(props: {
  map: ChunkMap;
  /** The reader's cards from each chunk, by its id. */
  lit: Record<string, string[]>;
  onFocusCard: (id: string) => void;
}) {
  const { map, lit } = props;
  const byId = useMemo(() => new Map(map.chunks.map((c) => [c.id, c])), [map]);
  const [opened, setOpened] = useState<Set<string>>(new Set());
  const [reading, setReading] = useState<Set<string>>(new Set());
  const t = useMemo(() => shapeTree(map, opened), [map, opened]);

  const box = (c: Chunk, plain = false) => {
    const cards = lit[c.id] ?? [];
    const open = reading.has(c.id);
    const folded = plain ? 0 : (t.folded.get(c.id) ?? 0);
    return (
      <div key={c.id} className={`cm-chunk pm-chunk${cards.length ? " lit" : ""}${open ? " reading" : ""}`} data-chunk={c.id}>
        <button
          type="button"
          className="cm-title"
          title={open ? "Close the paper's words" : "Read it: the paper's own words"}
          onClick={() => setReading((r) => (r.has(c.id) ? new Set([...r].filter((x) => x !== c.id)) : new Set([...r, c.id])))}
        >
          {withMath(c.title)}
        </button>
        {!open && c.gist && <div className="cm-gist">{withMath(c.gist)}</div>}
        {open && (
          <div className="cm-words">
            {(c.words ?? []).map((p, i) => (
              <p key={i}>{withMath(p)}</p>
            ))}
          </div>
        )}
        <div className="cm-from">
          {c.page !== undefined && <span>p. {c.page}</span>}
          {(c.proofs?.length ?? 0) > 1 && <span>proved {c.proofs!.length} ways</span>}
          {folded > 0 && (
            <button type="button" className="link pm-open" title="Open what the paper builds this from" onClick={() => setOpened((o) => new Set([...o, c.id]))}>
              Built from {folded} ▴
            </button>
          )}
          {!plain && t.folded.get(c.id) === 0 && (
            <button type="button" className="link pm-open" title="Fold what this is built from" onClick={() => setOpened((o) => new Set([...o].filter((x) => x !== c.id)))}>
              Fold ▾
            </button>
          )}
          {cards.length > 0 && (
            <button type="button" className="link ol-cards" title="Go to the card you have from this part" onClick={() => props.onFocusCard(cards[0])}>
              {cards.length === 1 ? "Your card" : `${cards.length} of your cards`}
            </button>
          )}
        </div>
      </div>
    );
  };

  // A result with what it's built from over it: parts side by side and a Y into it, or one part and a story arrow.
  const node = (id: string): React.ReactNode => {
    const c = byId.get(id);
    if (!c) return null;
    const parts = t.parts.get(id) ?? [];
    const cases = t.cases.get(id) ?? [];
    return (
      <div key={id} className="pm-node" data-node={id}>
        {parts.length > 1 && (
          <>
            <div className="pm-parts">{parts.map(node)}</div>
            <Y n={parts.length} />
          </>
        )}
        {parts.length === 1 && (
          <>
            {node(parts[0])}
            <StoryArrow />
          </>
        )}
        {box(c)}
        {cases.length > 0 && (
          <div className="grown-aside-col pm-cases">
            {cases.map((x) => (
              <div key={x} className="grown-aside-row">
                <AsideArrow />
                {node(x)}
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  const facts = (ids: string[]) => (
    <div className="grown-facts-col pm-facts">
      {ids.map((id) => (
        <div key={id} className="grown-fact">
          <span className="grown-fact-arrow" aria-hidden />
          {byId.get(id) && box(byId.get(id)!, true)}
        </div>
      ))}
    </div>
  );

  return (
    <div className="cm-body pm-body">
      <div className="cm-what facet-what">
        <div className="sem-cat">What it shows</div>
        <div className="ol-label">
          <div className="ol-name">{withMath(map.what.name)}</div>
          {map.what.words && <div className="ol-words">{withMath(map.what.words)}</div>}
        </div>
      </div>
      {t.fork ? (
        <div className="pm-section facet-parts">
          <div className="pm-fork">
            {byId.get(t.fork.main) && box(byId.get(t.fork.main)!, true)}
            <div className="pm-ways-wrap">
              <Fork n={t.fork.ways.length} />
              <div className="pm-ways">
                {t.fork.ways.map((w) => (
                  <div key={w.via} className="grown-branch pm-way">
                    <div className="grown-branch-head">{withMath(w.name)}</div>
                    {node(w.via)}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : t.roots.length > 0 ? (
        <div className="pm-section facet-parts">
          <div className="pm-roots">{t.roots.map(node)}</div>
        </div>
      ) : (
        <p className="muted small pm-none">The paper doesn’t say how its parts are built from each other.</p>
      )}
      {t.around.length > 0 && (
        <div className="pm-section facet-why">
          <div className="sem-cat">Around it</div>
          {facts(t.around)}
        </div>
      )}
      {t.off.length > 0 && (
        <details className="pm-section pm-off facet-here">
          <summary className="sem-cat">Also in the paper: {t.off.length}</summary>
          {facts(t.off)}
        </details>
      )}
    </div>
  );
}
