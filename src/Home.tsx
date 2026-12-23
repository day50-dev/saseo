import { useCallback, useEffect, useRef, useState } from "react";
import { Logo } from "./Logo.tsx";
import type { CanvasSummary, Sem } from "../shared/canvas.ts";
import { Examples, giveTypedStart, StartBox } from "./Canvas.tsx";
import { canvasesApi, type InsideHit } from "./canvasApi.ts";
import { marked } from "./FindBar.tsx";
import type { Example } from "./examples.ts";
import { SemShapes } from "./SemShapes.tsx";
import { linkTo, navigate } from "./router.ts";
import { useIsAdmin, useIsAnonymous, useMe } from "./session.ts";

/** Canvases listed at once on the home page; the rest are a page away. */
const PER_PAGE = 10;

/** "3 minutes ago", "yesterday", or a date. */
export function ago(iso: string): string {
  const s = (Date.now() - Date.parse(iso)) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 172800) return "yesterday";
  return new Date(iso).toLocaleDateString();
}

/**
 * Your canvases: open, rename, duplicate, or move to the trash, which keeps everything. The home page has them under
 * the start box; /canvases (Canvases, in the header) is the list alone.
 */
export function Home({ listOnly = false }: { listOnly?: boolean }) {
  const [list, setList] = useState<CanvasSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    canvasesApi.list().then(setList, (e) => setError(String(e)));
  }, []);

  useEffect(() => {
    document.title = listOnly ? "Your canvases · Saseo" : "Saseo";
    load();
  }, [load, listOnly]);

  // A blank canvas: it asks what you want to start from, and names itself after that.
  const create = async () => {
    try {
      const c = await canvasesApi.create("");
      navigate(`/c/${c.id}`);
    } catch (err) {
      setError(String(err));
    }
  };

  const act = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
      load();
    } catch (err) {
      setError(String(err));
    }
  };

  // Deleting can't be undone, so it always asks first.
  const confirmDelete = (which: CanvasSummary[]) => {
    if (!which.length) return;
    const what = which.length === 1 ? `“${which[0].name}”` : `these ${which.length} canvases`;
    if (!window.confirm(`Delete ${what} for good? Everything on ${which.length === 1 ? "it" : "them"} is erased, and this can't be undone.`)) return;
    void act(async () => {
      for (const c of which) await canvasesApi.remove(c.id);
    });
  };
  const live = list?.filter((c) => !c.trashedAt) ?? [];
  // Finding one among many: every word typed must be in its name, in any order.
  const [find, setFind] = useState("");
  const words = find.toLowerCase().split(/\s+/).filter(Boolean);
  const found = live.filter((c) => words.every((w) => c.name.toLowerCase().includes(w)));
  // Ten at a time, newest first; a new search starts again at the first ten.
  const [page, setPage] = useState(0);
  useEffect(() => setPage(0), [find]);
  // Looking inside them, for words in no name: slower, so asked for; a new search puts it away.
  // It comes in batches, each shown as it arrives, with how far it's got.
  const [inside, setInside] = useState<{ q: string; hits: InsideHit[]; done: number; total: number; end: boolean; error?: string } | null>(null);
  const stopInside = useRef<(() => void) | null>(null);
  useEffect(() => {
    stopInside.current?.();
    setInside(null);
  }, [find]);
  useEffect(() => () => stopInside.current?.(), []);
  const lookInside = () => {
    const q = find.trim();
    stopInside.current?.();
    setInside({ q, hits: [], done: 0, total: live.length, end: false });
    stopInside.current = canvasesApi.inside(q, (m) =>
      setInside((s) =>
        s?.q === q
          ? { q, hits: [...s.hits, ...m.hits], done: m.done || s.done, total: m.total || s.total, end: Boolean(m.end), error: m.error ? (s.done < s.total || !s.total ? m.error : undefined) : undefined }
          : s,
      ),
    );
  };
  const pages = Math.max(1, Math.ceil(found.length / PER_PAGE));
  const at = Math.min(page, pages - 1);
  const shown = found.slice(at * PER_PAGE, (at + 1) * PER_PAGE);
  const trashed = list?.filter((c) => c.trashedAt) ?? [];

  const canvasList = (
    <>
      {list === null ? (
        <p className="muted">Loading…</p>
      ) : (
        (live.length > 0 || listOnly) && (
          <section className="home-canvases">
            <div className="home-canvases-head">
              <h2>Your canvases</h2>
              {live.length > 6 && (
                <input
                  type="search"
                  className="canvas-find"
                  placeholder={`Search your ${live.length} canvases`}
                  aria-label="Search your canvases"
                  value={find}
                  onChange={(e) => setFind(e.target.value)}
                  onKeyDown={(e) => e.key === "Escape" && setFind("")}
                />
              )}
            </div>
            {!found.length && <p className="muted small">No canvas has “{find.trim()}” in its name.</p>}
            <ul className="canvas-list">
              {shown.map((c) => (
                <CanvasRow
                  key={c.id}
                  canvas={c}
                  onRename={(n) => act(() => canvasesApi.rename(c.id, n))}
                  onDuplicate={() => act(() => canvasesApi.duplicate(c.id))}
                  onTrash={() => act(() => canvasesApi.trash(c.id, true))}
                  onDelete={() => confirmDelete([c])}
                />
              ))}
            </ul>
            {pages > 1 && (
              <div className="canvas-pager small">
                <button type="button" className="secondary" disabled={at === 0} onClick={() => setPage(at - 1)}>
                  ‹ Newer
                </button>
                <span className="muted">
                  {at * PER_PAGE + 1}–{Math.min(found.length, (at + 1) * PER_PAGE)} of {found.length}
                </span>
                <button type="button" className="secondary" disabled={at === pages - 1} onClick={() => setPage(at + 1)}>
                  Older ›
                </button>
              </div>
            )}
            {words.length > 0 && !inside && (
              <button type="button" className="link canvas-inside-btn" onClick={lookInside}>
                Look inside your canvases for “{find.trim()}”
              </button>
            )}
            {inside && (
              <div className="canvas-inside">
                {!inside.end ? (
                  <div className="canvas-inside-progress small muted" role="status">
                    <span>
                      Looking inside your canvases for “{inside.q}”: {inside.done} of {inside.total} so far{inside.hits.length ? `, on ${inside.hits.length}` : ""}…
                    </span>
                    <progress max={inside.total || 1} value={inside.done} />
                  </div>
                ) : inside.error ? (
                  <p className="fail small">Couldn't finish looking inside them ({inside.error}). What was found is below.</p>
                ) : !inside.hits.length ? (
                  <p className="muted small">“{inside.q}” isn't on any of your canvases either.</p>
                ) : (
                  <p className="muted small">On {inside.hits.length >= 40 ? "at least 40" : inside.hits.length} of your canvases:</p>
                )}
                {inside.hits.length > 0 && (
                  <>
                    <ul className="canvas-list">
                      {inside.hits.map((h) => (
                        <li key={h.id} className="canvas-inside-row">
                          <a {...linkTo(`/c/${h.id}`)} className="canvas-title">
                            {h.name}
                          </a>
                          <div className="muted small">changed {ago(h.updatedAt)}</div>
                          {h.found.map((f) => (
                            <a key={f.id} {...linkTo(`/c/${h.id}#${encodeURIComponent(f.id)}`)} className="canvas-inside-hit small">
                              <span className="muted">{f.label}{f.page ? `, page ${f.page}` : ""} ·</span> {marked(f.title, inside.q)}
                              {f.snippet && <span className="muted canvas-inside-snip">{marked(f.snippet, inside.q)}</span>}
                            </a>
                          ))}
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
            )}
          </section>
        )
      )}
    </>
  );
  const trash = (
    <>
      {trashed.length > 0 && (
        <details className="trash">
          <summary>
            Trash ({trashed.length}) <span className="muted small">· restore any time, or delete for good</span>
          </summary>
          <button type="button" className="link danger empty-trash" onClick={() => confirmDelete(trashed)}>
            Empty trash
          </button>
          <ul className="canvas-list">
            {trashed.map((c) => (
              <li key={c.id} className="canvas-row">
                <div className="canvas-main">
                  <a {...linkTo(`/c/${c.id}`)} className="canvas-title">
                    {c.name}
                  </a>
                  <div className="muted small">
                    {summary(c)} · trashed {ago(c.trashedAt!)}
                  </div>
                </div>
                <div className="canvas-actions">
                  <button type="button" className="secondary" onClick={() => act(() => canvasesApi.trash(c.id, false))}>
                    Restore
                  </button>
                  <button type="button" className="link danger" onClick={() => confirmDelete([c])}>
                    Delete forever
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );

  if (listOnly)
    return (
      <main className="settings home canvases-page">
        <HomeHeader />
        {error && (
          <p className="error" onClick={() => setError(null)}>
            {error}
          </p>
        )}
        {canvasList}
        {list !== null && !live.length && (
          <p className="muted">
            No canvases yet. <a {...linkTo("/")}>Start one</a> from the home page.
          </p>
        )}
        {trash}
        <HomeFooter />
      </main>
    );

  return (
    <main className="settings home">
      <HomeHeader />
      {/* Two columns: what Saseo is, shown (the video and its own shapes), beside what you do here, the
          question level with the video. On a phone they stack: the video, the question, your canvases and
          the examples, then the shapes. */}
      <div className="home-columns">
      <section className="home-show home-video">
        <Explainer open />
      </section>
      <section className="home-show home-about">
        <Intro open />
      </section>
      <section className="home-start">
        <h2>What's confusing you?</h2>
        <StartBox
          big
          onStart={async (input) => {
            try {
              const c = await canvasesApi.create("");
              giveTypedStart(c.id, input);
              navigate(`/c/${c.id}`);
            } catch (err) {
              setError(String(err));
            }
          }}
        />
        <p className="muted">
          Paste the slide, the paper or the lecture link, or just type the words that lost you. Then drag a box over the part
          that made no sense.{" "}
          <button type="button" className="link new-canvas" onClick={create}>
            Or start with an empty canvas
          </button>
        </p>
      </section>
      <div className="home-rest">
      {error && (
        <p className="error" onClick={() => setError(null)}>
          {error}
        </p>
      )}
      {canvasList}
      <Examples
        label="Try an example"
        onPick={async (ex: Example) => {
          try {
            // A ready-made example opens as a copy, already explored; others start live.
            const ready = await canvasesApi
              .preparedExamples()
              .then((r) => r.prepared.includes(ex.key))
              .catch(() => false);
            if (ready) {
              const c = await canvasesApi.openExample(ex.key, ex.title.slice(0, 60));
              navigate(`/c/${c.id}`);
              return;
            }
            const c = await canvasesApi.create(ex.title.slice(0, 60));
            navigate(`/c/${c.id}?example=${ex.key}`);
          } catch (err) {
            setError(String(err));
          }
        }}
      />
      </div>
      </div>
      {trash}
      <HomeFooter />
    </main>
  );
}

/** The foot of the home page and its other pages: the source, the docs, pricing, privacy and terms. */
export function HomeFooter() {
  return (
    <footer className="home-foot muted small">
      <a href="https://github.com/day50-dev/saseo" target="_blank" rel="noreferrer">
        Open Source
      </a>{" "}
      ·{" "}
      <a {...linkTo("/docs")}>Docs</a> · <a {...linkTo("/pricing")}>Pricing</a> · <a {...linkTo("/privacy")}>Privacy policy</a> · <a {...linkTo("/terms")}>Terms of use</a>
    </footer>
  );
}

/** The home page's header, on its other pages too: the name (back home), then Canvases, Papers, Settings, and your profile (or signing up). */
export function HomeHeader() {
  const me = useMe();
  const admin = useIsAdmin();
  const anonymous = useIsAnonymous();
  return (
    <header className="home-head">
      <h1>
        <a {...linkTo("/")} className="home-logo-link">
          <Logo />
          Saseo
        </a>
      </h1>
      <span className="home-links">
        <a {...linkTo("/canvases")}>Canvases</a>
        <a {...linkTo("/papers")}>Papers</a>
        {(admin || !me.accounts) && <a {...linkTo("/settings")}>Settings</a>}
        {anonymous && (
          <span className="save-link">
            <a {...linkTo("/signup")}>Sign up</a> <span className="muted">|</span> <a {...linkTo("/signin")}>Sign in</a>
          </span>
        )}
        {me.accounts && me.user && !anonymous && (
          <a {...linkTo("/profile")} className="profile-link" title="Your profile: your name, Zotero, signing out, deleting">
            {me.user.email}
          </a>
        )}
      </span>
    </header>
  );
}

/**
 * Docs: how Saseo works and why. The shape language's specification and the axioms, each a page of its own, and the
 * videos made about it: the explainer, and the short tutorials (the same ones a canvas can add).
 */
export function Docs() {
  const [tutorials, setTutorials] = useState<{ videoId: string; title: string; duration: number }[] | null>(null);
  useEffect(() => {
    document.title = "Docs · Saseo";
    fetch("/api/tutorials")
      .then((r) => (r.ok ? r.json() : { tutorials: [] }))
      .then((b: { tutorials?: { videoId: string; title: string; duration: number }[] }) => setTutorials(b.tutorials ?? []))
      .catch(() => setTutorials([]));
  }, []);
  return (
    <main className="settings docs-page">
      <HomeHeader />
      <h2>Docs</h2>
      <ul className="docs-list">
        <li>
          <a href="/docs/guide">The guide</a>: how to do each thing in Saseo, one short section each, with a box to find one.
        </li>
        <li>
          <a href="/docs/spec.html">The shape language</a>: its letters, how they combine, and what's still open.
        </li>
        <li>
          <a href="/docs/axioms">The axioms</a>: the positions Saseo is built on, each settled the hard way.
        </li>
      </ul>
      <h2>Videos</h2>
      <div className="docs-videos">
        <figure>
          <video controls preload="metadata" poster="/explainer.jpg" src="/explainer.mp4" />
          <figcaption>What Saseo is for, and how it works</figcaption>
        </figure>
        {(tutorials ?? []).map((t) => (
          <figure key={t.videoId}>
            <video controls preload="metadata" src={`/api/videos/${t.videoId}.mp4#t=0.001`} />
            <figcaption>
              {t.title} <span className="muted">· {Math.round(t.duration)} s</span>
            </figcaption>
          </figure>
        ))}
      </div>
      {tutorials === null && <p className="muted small">Finding the tutorials…</p>}
      <HomeFooter />
    </main>
  );
}

/** What it costs: nothing. Said plainly, since people expect a catch. */
export function Pricing() {
  useEffect(() => {
    document.title = "Pricing · Saseo";
  }, []);
  return (
    <main className="settings pricing">
      <HomeHeader />
      <p className="pricing-line">Free. Unlimited. No signup needed.</p>
      <div className="pricing-more">
        <p>
          <strong>Saseo</strong> is a free educational service. We use 20–40 billion parameter open weights models. To use Claude or
          OpenAI instead, sign in and add your own API key on your <a {...linkTo("/profile#models")}>account page</a>, or{" "}
          <a href="https://github.com/day50-dev/saseo" target="_blank" rel="noreferrer">
            self-host
          </a>{" "}
          it.
        </p>
        <p>There's no telemetry, and we don't sell your data or train on it.</p>
        <p>
          We currently do not have any paid services and are not accepting money. Use it for free, unlimited, and{" "}
          <a href="https://github.com/day50-dev/saseo/issues" target="_blank" rel="noreferrer">
            tell us what you think
          </a>
          .
        </p>
      </div>
      <HomeFooter />
    </main>
  );
}

const summary = (c: CanvasSummary) =>
  `${c.cards} ${c.cards === 1 ? "card" : "cards"} · ${c.pages} ${c.pages === 1 ? "page" : "pages"} · changed ${ago(c.updatedAt)}`;

function CanvasRow(props: {
  canvas: CanvasSummary;
  onRename: (name: string) => void;
  onDuplicate: () => void;
  onTrash: () => void;
  onDelete: () => void;
}) {
  const { canvas: c } = props;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(c.name);
  const done = () => {
    setEditing(false);
    if (draft.trim() && draft.trim() !== c.name) props.onRename(draft.trim());
  };
  return (
    <li className="canvas-row">
      <div className="canvas-main">
        {editing ? (
          // As wide as the row, and as many lines as the title takes: a long one is read whole while it's changed.
          <textarea
            autoFocus
            rows={1}
            className="canvas-rename"
            value={draft}
            ref={(el) => {
              if (!el) return;
              el.style.height = "auto";
              el.style.height = `${el.scrollHeight + 2}px`;
            }}
            onChange={(e) => setDraft(e.target.value.replace(/\n/g, " "))}
            onBlur={done}
            onKeyDown={(e) => {
              if (e.key === "Enter") (e.preventDefault(), done());
              if (e.key === "Escape") setEditing(false);
            }}
          />
        ) : (
          <a {...linkTo(`/c/${c.id}`)} className="canvas-title">
            {c.name}
          </a>
        )}
        <div className="muted small">{summary(c)}</div>
      </div>
      <div className="canvas-actions">
        <button type="button" className="link" onClick={() => (setDraft(c.name), setEditing(true))}>
          Rename
        </button>
        <button type="button" className="link" onClick={props.onDuplicate}>
          Duplicate
        </button>
        <button type="button" className="link" title="Move to the trash; you can restore it" onClick={props.onTrash}>
          Trash
        </button>
        <button type="button" className="link danger" title="Delete for good; this can't be undone" onClick={props.onDelete}>
          Delete
        </button>
      </div>
    </li>
  );
}

/** Saseo explained the way it explains everything else: as a card, in its own shapes. */
const ABOUT: Sem = {
  why: [
    "The web got very good at getting your attention.",
    "Understanding something hard takes many sources, and you lose track of what you'd worked out.",
    "So: one place to take an idea apart and keep the pieces.",
  ],
  what: {
    gist: "An endless canvas where a librarian explains anything at your level, one piece at a time.",
    details: ["Bring a page, a paper, a lecture, a slide or just a question.", "Every explanation is written from sources it finds, and shows them."],
  },
  parts: [
    { symbol: "Select", meaning: "words you don't follow", note: "and they get a card of their own" },
    { symbol: "Call", meaning: "the librarian", note: "and talk while you point at things" },
    { symbol: "Pause", meaning: "a video", note: "and ask about what's on screen" },
    { symbol: "Share", meaning: "a canvas", note: "and see what a colleague changed" },
  ],
  together: "Every card is made like this one, so any piece of it can be taken apart in turn.",
  here: [
    "Paste a link or ask a question.",
    "Select the words that stop you, and a card explains them.",
    "Select inside that card to go a level deeper, as far as you need.",
    "Come back next week: everything is where you left it.",
  ],
  name: "",
};

/** What Saseo is, as a card in its own shapes: shown on the home page, folded behind "What is Saseo?" elsewhere. */
function Intro({ open = false }: { open?: boolean }) {
  if (open)
    return (
      <div className="intro-card">
        <SemShapes title="Saseo, a place for understanding" sem={ABOUT} render={(t) => t} labels={{ here: "How it unfolds" }} />
      </div>
    );
  return (
    <details className="intro">
      <summary>What is Saseo?</summary>
      <div className="intro-card">
        <SemShapes title="Saseo, a place for understanding" sem={ABOUT} render={(t) => t} labels={{ here: "How it unfolds" }} />
      </div>
    </details>
  );
}

/** The short video explainer of what Saseo is for, when this server has one. */
export function Explainer({ label = "What is this? Watch this short video", open = false }: { label?: string; open?: boolean }) {
  const [has, setHas] = useState(false);
  useEffect(() => {
    fetch("/explainer.mp4", { method: "HEAD" }).then((r) => setHas(r.ok && (r.headers.get("content-type") ?? "").startsWith("video/")), () => {});
  }, []);
  if (!has) return null;
  if (open) return <video className="explainer-video" src="/explainer.mp4" poster="/explainer.jpg" controls preload="none" playsInline />;
  return (
    <details className="explainer">
      <summary>{label}</summary>
      <video src="/explainer.mp4" poster="/explainer.jpg" controls preload="none" playsInline />
    </details>
  );
}
