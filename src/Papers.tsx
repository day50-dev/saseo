// Today's papers, as Hugging Face's Daily Papers lists them: a plain page to browse, and on each paper
// the map icon, which opens it in Saseo (the paper, its reading, and its map).
import { useEffect, useState } from "react";
import { giveTypedStart } from "./Canvas.tsx";
import { canvasesApi } from "./canvasApi.ts";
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

export function Papers() {
  const [papers, setPapers] = useState<DailyPaper[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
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

  const open = async (p: DailyPaper) => {
    setOpening(p.id);
    try {
      const c = await canvasesApi.create(p.title.slice(0, 60));
      giveTypedStart(c.id, `https://arxiv.org/abs/${p.id}`, true);
      navigate(`/c/${c.id}`);
    } catch (e) {
      setOpening(null);
      setError(`Couldn't open it: ${e}`);
    }
  };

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
              <a className="paper-name" href={`https://huggingface.co/papers/${p.id}`} target="_blank" rel="noreferrer">
                {p.title}
              </a>
              <div className="paper-meta muted small">
                {p.org ? `${p.org} · ` : ""}
                {p.authors ? `${p.authors} author${p.authors === 1 ? "" : "s"} · ` : ""}▲ {p.upvotes}
                {p.comments ? ` · ${p.comments} comment${p.comments === 1 ? "" : "s"}` : ""}
              </div>
              {p.summary && <p className="paper-summary small">{p.summary}</p>}
            </div>
            <button
              type="button"
              className="paper-open doc-icon"
              title="Open in Saseo: the paper, what it says, and its map"
              aria-label={`Open “${p.title}” in Saseo`}
              disabled={opening !== null}
              onClick={() => void open(p)}
            >
              {opening === p.id ? <span className="spinner" /> : <i className="bi bi-diagram-3" />}
            </button>
          </li>
        ))}
      </ol>
      <HomeFooter />
    </main>
  );
}
