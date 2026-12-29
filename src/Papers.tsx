// Today's papers, as Hugging Face's Daily Papers lists them: a plain page to browse. A click anywhere on a paper opens
// it in Saseo (the paper, its reading, and its map); its page on Hugging Face and its comments are small links of their own.
import { useEffect, useState } from "react";
import { HomeFooter, HomeHeader } from "./Home.tsx";
import { navigate } from "./router.ts";

interface DailyPaper {
  id: string;
  title: string;
  summary: string;
  org?: string;
  authors: number;
  upvotes: number;
  comments: number;
  thumbnail?: string;
}

/** Where a paper's map icon leads: a fresh canvas, named for the paper, that reads and maps it. */
function openLink(p: DailyPaper): string {
  return `/go?${new URLSearchParams({ start: `https://arxiv.org/abs/${p.id}`, map: "1", name: p.title })}`;
}

export function Papers() {
  const [papers, setPapers] = useState<DailyPaper[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    document.title = "Daily papers · Saseo";
    fetch("/api/papers/daily")
      .then(async (r) => {
        const body = (await r.json()) as { papers?: DailyPaper[]; error?: string };
        if (!r.ok) throw new Error(body.error ?? `the server answered ${r.status}`);
        setPapers(body.papers ?? []);
      })
      .catch((e) => setError(String(e instanceof Error ? e.message : e)));
  }, []);

  return (
    <main className="settings papers-page">
      <HomeHeader />
      <h2 className="papers-title">Daily papers</h2>
      <p className="muted small papers-from">
        From{" "}
        <a href="https://huggingface.co/papers" target="_blank" rel="noreferrer">
          Hugging Face's Daily Papers
        </a>
        .
      </p>
      {error && <p className="fail">{error}</p>}
      {!papers && !error && (
        <p className="muted">
          <span className="spinner" /> Getting today's papers…
        </p>
      )}
      {papers && !papers.length && <p className="muted">No papers listed today yet.</p>}
      <ol className="papers-list">
        {papers?.map((p) => (
          <li key={p.id} className="paper-row" data-paper={p.id}>
            {p.thumbnail ? <img className="paper-thumb" src={p.thumbnail} alt="" loading="lazy" /> : <div className="paper-thumb" />}
            <div className="paper-body">
              <span className="paper-name">{p.title}</span>
              <div className="paper-meta muted small">
                <div className="paper-who">
                  {p.org ? `${p.org} · ` : ""}▲ {p.upvotes}
                </div>
                {/* Its own line, always: where it falls doesn't hang on how long the lab's name is. */}
                <div className="paper-links">
                  {p.comments ? (
                    <>
                      <a className="paper-comments" href={`https://huggingface.co/papers/${p.id}#community`} target="_blank" rel="noreferrer">
                        {p.comments} comment{p.comments === 1 ? "" : "s"}
                      </a>
                      {" · "}
                    </>
                  ) : null}
                  <a className="paper-source" href={`https://huggingface.co/papers/${p.id}`} target="_blank" rel="noreferrer">
                    Hugging Face ↗
                  </a>
                </div>
              </div>
              {p.summary && <p className="paper-summary small">{p.summary}</p>}
            </div>
            <a
              className="paper-open doc-icon"
              href={openLink(p)}
              // Stretched over the whole row: a click anywhere on the paper opens it here.
              title="Open in Saseo: the paper, what it says, and its map"
              aria-label={`Open “${p.title}” in Saseo`}
              onClick={(e) => {
                // A plain click stays in the page; a middle or modified click opens a new tab, as any link does.
                if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                e.preventDefault();
                navigate(openLink(p));
              }}
            >
              <i className="bi bi-diagram-3" />
            </a>
          </li>
        ))}
      </ol>
      <HomeFooter />
    </main>
  );
}
