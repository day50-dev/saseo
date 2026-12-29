// The way to the work a reference points to: its own link, or, when the entry has none, the paper found
// for it (server/findref.ts): read here, opened, or, if it can't be found, looked up.
import { createContext, type ReactNode, useContext, useEffect, useState } from "react";
import { entryParts, mendUrls, shortAuthors } from "../shared/paperrefs.ts";

interface Found {
  href?: string;
  title?: string;
  via?: "arxiv" | "doi" | "web";
  /** The paper is already on the canvas: this item. */
  onCanvas?: string;
  /** The site of the entry's own link, which refused to be read here. */
  refused?: string;
}

/** The canvas a reference is followed on: its papers are looked at first, and one already there is gone to. */
export const RefCanvas = createContext<{ id: string; go: (itemId: string) => void } | null>(null);

const asked = new Map<string, Promise<Found>>();
function find(entry: string, canvas: string | undefined, from?: string): Promise<Found> {
  const k = `${canvas ?? ""}\n${from ?? ""}\n${entry}`;
  let p = asked.get(k);
  if (!p) {
    const url = canvas ? `/api/canvases/${canvas}/references/find` : "/api/references/find";
    p = fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ entry, from }) }).then((r) =>
      r.ok ? (r.json() as Promise<Found>) : {},
    );
    // Not kept: the canvas changes, and a failure may pass.
    void p.finally(() => setTimeout(() => asked.delete(k), 30_000));
    asked.set(k, p);
  }
  return p;
}

/** `from`: the card or PDF the reference is in (never the paper it cites). */
export function RefWay({ entry, href, onRead, from }: { entry: string; href: string; onRead?: (href: string) => Promise<void> | void; from?: string }) {
  const linked = !/scholar\.google\./.test(href);
  const canvas = useContext(RefCanvas);
  const [found, setFound] = useState<Found | null>(null);
  const [reading, setReading] = useState(false);
  // Always asked, even with a link of its own: the paper may be on the canvas already, and its own link may
  // refuse to be read here (then it's looked for elsewhere).
  useEffect(() => {
    let live = true;
    setFound(null);
    find(entry, canvas?.id, from).then(
      (f) => live && setFound(f),
      () => live && setFound({}),
    );
    return () => {
      live = false;
    };
  }, [entry, href, canvas?.id, from]);

  if (!found) return <span className="ref-way muted small"><span className="spinner" /> Finding it…</span>;
  if (found.onCanvas && canvas)
    return (
      <span className="ref-way small">
        <button type="button" className="small" onClick={() => canvas.go(found.onCanvas!)}>
          Go to it
        </button>
        <span className="muted ref-found" title={found.title}>Already on this canvas{found.title ? `: ${found.title}` : ""}</span>
      </span>
    );
  if (!found.href)
    return (
      <span className="ref-way small">
        <span className="muted">{found.refused ? `${found.refused} won't let Saseo read it, and no other copy was found on arXiv, Crossref or the web.` : "Not found on arXiv, Crossref or the web."}</span>
        <a href={href} target="_blank" rel="noreferrer">
          Look it up <i className="bi bi-box-arrow-up-right" aria-hidden />
        </a>
      </span>
    );
  const to = found.href;
  return (
    <span className="ref-way small">
      {onRead && (
        <button
          type="button"
          className="small"
          disabled={reading}
          onClick={() => {
            setReading(true);
            void Promise.resolve(onRead(to)).finally(() => setReading(false));
          }}
        >
          {reading ? "Adding…" : "+ Add"}
        </button>
      )}
      <a href={to} target="_blank" rel="noreferrer">
        <i className="bi bi-box-arrow-up-right" aria-hidden /> Open it
      </a>
      {found.title && (!linked || found.refused) && (
        <span className="muted ref-found" title={found.title}>
          {found.refused ? `${found.refused} refused; found another copy: ` : "Found: "}
          {found.title}
        </span>
      )}
    </span>
  );
}

type Parts = { title: string; authors: string; rest: string };
const partsAsked = new Map<string, Promise<Parts | null>>();
/** The model's reading of an entry's parts; asked once per entry while the page is open. */
function readParts(entry: string): Promise<Parts | null> {
  let p = partsAsked.get(entry);
  if (!p) {
    p = fetch("/api/references/parts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ entry }) })
      .then((r): Promise<{ parts?: Parts | null }> | { parts?: Parts | null } => (r.ok ? r.json() : {}))
      .then((j) => {
        const x = j.parts;
        if (!x) return null;
        // Past eight authors, the first three and et al., as for the ones the patterns read.
        const names = x.authors.split(/,\s*(?:and\s+)?|\s+and\s+/).filter((n: string) => n.trim());
        return { ...x, authors: names.length > 8 ? `${names.slice(0, 3).join(", ")}, et al` : x.authors };
      })
      .catch(() => null);
    partsAsked.set(entry, p);
  }
  return p;
}

/**
 * A reference, shown alike whatever its style: its title first, in bold (what's looked for), and under it, quieter, its
 * authors (past eight, the first three and et al.) and where and when. One it can't tell apart is shown as written.
 * Web addresses (joined up where the PDF broke them) are links.
 */
export function EntryText({ entry }: { entry: string }) {
  const text = mendUrls(entry);
  const quick = entryParts(text);
  // Where the patterns can't tell its parts apart, the model reads them (server/refparts.ts); shown as written meanwhile.
  const [read, setRead] = useState<Parts | null>(null);
  useEffect(() => {
    if (quick) return;
    let live = true;
    void readParts(text).then((p) => live && setRead(p));
    return () => {
      live = false;
    };
  }, [text, !quick]);
  const parts = quick ?? read;
  if (!parts) return <>{withLinks(shortAuthors(text))}</>;
  const by = /et al$/.test(parts.authors) ? `${parts.authors}.` : parts.authors;
  return (
    <>
      <span className="ref-title">{parts.title}</span>
      <span className="ref-meta">
        {by}
        {parts.rest && <> · {withLinks(parts.rest)}</>}
      </span>
    </>
  );
}

function withLinks(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  let at = 0;
  for (const m of text.matchAll(/https?:\/\/[^\s<>"]+[^\s<>".,;)\]]/g)) {
    if (m.index! > at) out.push(text.slice(at, m.index));
    out.push(
      <a key={m.index} href={m[0]} target="_blank" rel="noreferrer" className="ref-url" onPointerDown={(e) => e.stopPropagation()}>
        {m[0]}
      </a>,
    );
    at = m.index! + m[0].length;
  }
  out.push(text.slice(at));
  return out;
}

