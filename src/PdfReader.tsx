// A whole PDF on the canvas, read in one place a page at a time, with a pager, the way a video plays
// in one place with its timeline. Where a page is worth working on, "Take this page out" puts it on
// the canvas as its own page (as stopping a video puts its frame there), to box and select on.
import { getDocument, GlobalWorkerOptions, type PDFDocumentProxy } from "pdfjs-dist/legacy/build/pdf.mjs";
import workerUrl from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";
import { useEffect, useRef, useState } from "react";
import { PdfSheet } from "./PdfSheet.tsx";
import type { ImageItem } from "../shared/canvas.ts";
import { assetUrl } from "./canvasApi.ts";

GlobalWorkerOptions.workerSrc = workerUrl;

export const PAGER_BAR = 40; // world pixels under the page taken by its pager

const docs = new Map<string, Promise<PDFDocumentProxy>>();
/** A kept PDF, loaded once however many times it's drawn. */
export function docOf(file: string): Promise<PDFDocumentProxy> {
  let p = docs.get(file);
  if (!p) {
    p = getDocument({ url: assetUrl(file) }).promise;
    docs.set(file, p);
    p.catch(() => docs.delete(file));
  }
  return p;
}

const texts = new Map<string, Promise<string[]>>();
/** Every page's words, lower-cased and run together, read once per PDF for finding in it. */
function textsOf(file: string): Promise<string[]> {
  let p = texts.get(file);
  if (!p) {
    p = docOf(file).then(async (doc) => {
      const out: string[] = [];
      for (let n = 1; n <= doc.numPages; n++) {
        const tc = await (await doc.getPage(n)).getTextContent();
        out.push(squash(tc.items.map((i) => ("str" in i ? i.str : "")).join(" ")));
      }
      return out;
    });
    texts.set(file, p);
    p.catch(() => texts.delete(file));
  }
  return p;
}
/** Lower case, one space between words: so a phrase split across lines is still found. */
const squash = (s: string) => s.toLowerCase().replace(/\s+/g, " ");

export function PdfReader({
  item,
  page,
  zoom,
  z,
  selected,
  taken,
  onPage,
  onTake,
  onResize,
  onSelectText,
  onMap,
  mapped,
}: {
  item: ImageItem;
  /** The page showing, 1-based. */
  page: number;
  /** The canvas's zoom, so the page is drawn sharp for it. */
  zoom: number;
  z: number | undefined;
  selected: boolean;
  /** Pages already taken out, so the pager can say so. */
  taken: Set<number>;
  onPage: (n: number) => void;
  /** Take this page out onto the canvas. */
  onTake: (n: number) => Promise<void>;
  /** Drag its right edge or corner to make it bigger or smaller. */
  onResize: (e: React.PointerEvent) => void;
  /**
   * Words selected on the page showing (empty when the selection goes): the words, where they are on the
   * screen, and where on the page, as fractions of its width and height, so they can be found again once
   * the page is taken out.
   */
  onSelectText?: (text: string, rect: DOMRect | null, at: { page: number; x0: number; y0: number; x1: number; y1: number } | null) => void;
  /** Map it (or, once it has one, go to its map). */
  onMap?: () => void;
  mapped?: boolean;
}) {
  const d = item.doc!;
  const sheet = useRef<HTMLDivElement>(null);
  // A selection that starts on the page's words, wherever the mouse is let go (as on a page taken out).
  const select = useRef(onSelectText);
  select.current = onSelectText;
  const pageNow = useRef(page);
  pageNow.current = page;
  useEffect(() => {
    const up = () =>
      setTimeout(() => {
        const sel = window.getSelection();
        const el = sheet.current;
        if (!sel || !el?.querySelector(".textLayer")?.contains(sel.anchorNode)) return;
        const words = !sel.isCollapsed ? sel.toString().replace(/\s+/g, " ").trim() : "";
        if (!words) return select.current?.("", null, null);
        const r = sel.getRangeAt(0).getBoundingClientRect();
        const s = el.getBoundingClientRect();
        const f = (v: number, a: number, len: number) => Math.min(1, Math.max(0, (v - a) / len));
        select.current?.(words, r, { page: pageNow.current, x0: f(r.left, s.left, s.width), y0: f(r.top, s.top, s.height), x1: f(r.right, s.left, s.width), y1: f(r.bottom, s.top, s.height) });
      });
    document.addEventListener("mouseup", up);
    return () => document.removeEventListener("mouseup", up);
  }, []);
  const [drawn, setDrawn] = useState(false);
  // The PDF, and the page showing's shape (width over height), to fit it inside the frame.
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [shape, setShape] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [typed, setTyped] = useState(String(page));
  const [failed, setFailed] = useState<string | null>(null);
  const lastTurn = useRef(0);
  useEffect(() => setTyped(String(page)), [page]);
  // Finding: the words looked for, the pages that have them, and which of those is showing.
  const [find, setFind] = useState("");
  const [found, setFound] = useState<{ q: string; pages: number[] } | null>(null);
  const [finding, setFinding] = useState(false);
  const look = async (back: boolean) => {
    const q = squash(find).trim();
    if (!q) return setFound(null);
    let pages = found?.q === q ? found.pages : null;
    if (!pages) {
      setFinding(true);
      try {
        pages = (await textsOf(d.file)).flatMap((t, i) => (t.includes(q) ? [i + 1] : []));
      } finally {
        setFinding(false);
      }
      setFound({ q, pages });
      // A new search starts from the page showing (this one, if it has them).
      const here = pages.find((n) => n >= page) ?? pages[0];
      if (here) go(here);
      return;
    }
    if (!pages.length) return;
    // Again: on to the next page that has them, or back to the one before; round at the ends.
    const next = back ? ([...pages].reverse().find((n) => n < page) ?? pages[pages.length - 1]) : (pages.find((n) => n > page) ?? pages[0]);
    go(next);
  };
  const mark = found?.pages.length ? found.q : "";

  useEffect(() => {
    let cancelled = false;
    docOf(d.file)
      .then((doc) => !cancelled && setPdf(doc))
      .catch((e) => !cancelled && setFailed(String(e)));
    return () => {
      cancelled = true;
    };
  }, [d.file]);
  useEffect(() => {
    if (!pdf) return;
    let cancelled = false;
    pdf
      .getPage(Math.min(Math.max(1, page), pdf.numPages))
      .then((pg) => {
        const v = pg.getViewport({ scale: 1 });
        if (!cancelled) setShape(v.width / v.height);
      })
      .catch((e) => !cancelled && setFailed(String(e)));
    return () => {
      cancelled = true;
    };
  }, [pdf, page]);
  // Fitted inside the frame (pages needn't share a shape).
  const fitW = shape ? Math.min(item.w, item.h * shape) : 0;

  // What's being found, marked on the page's words.
  const markFound = () => {
    for (const el of sheet.current?.querySelectorAll(".textLayer span") ?? []) el.classList.toggle("doc-hit", !!mark && squash(el.textContent ?? "").includes(mark));
  };
  useEffect(markFound);

  const go = (n: number) => onPage(Math.min(Math.max(1, n), d.pages));
  const take = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await onTake(page);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className={`doc-item ${selected ? "selected" : ""}`}
      data-image-id={item.id}
      style={{ left: item.x, top: item.y, width: item.w, zIndex: z, display: item.collapsed ? "none" : undefined }}
      // Kept from the canvas, except on the page's words and links: pdf.js follows a selection from the
      // document, so it has to hear the press (the canvas only pans from its empty background anyway).
      onPointerDown={(e) => {
        // Clicked into: it has the keys and the wheel from now on (the canvas wouldn't move focus here itself).
        if (!(e.target as HTMLElement).closest("input, button, a")) e.currentTarget.focus({ preventScroll: true });
        if (!(e.target as HTMLElement).closest(".textLayer, .annotationLayer")) e.stopPropagation();
      }}
      onKeyDown={(e) => {
        if ((e.target as HTMLElement).tagName === "INPUT") return;
        if (e.key === "ArrowRight" || e.key === "PageDown") (e.preventDefault(), go(page + 1));
        if (e.key === "ArrowLeft" || e.key === "PageUp") (e.preventDefault(), go(page - 1));
      }}
      tabIndex={0}
    >
      <div
        className="doc-frame"
        style={{ height: item.h }}
        // Once it's been clicked into, the wheel turns pages: one notch, one page. Until then the wheel is the
        // canvas's, so scrolling past a PDF doesn't page through it.
        onWheel={(e) => {
          if (!e.currentTarget.closest(".doc-item")?.contains(document.activeElement)) return;
          if (e.ctrlKey || Math.abs(e.deltaY) < 4) return;
          e.stopPropagation();
          // A trackpad sends a stream of small scrolls: one page for each burst, not one per event.
          const now = Date.now();
          if (now - lastTurn.current < 350) return;
          lastTurn.current = now;
          go(page + (e.deltaY > 0 ? 1 : -1));
        }}
      >
        {/* The first page as the server drew it, until pdf.js has drawn the one asked for. */}
        {!drawn && <img className="doc-cover" src={assetUrl(item.asset)} alt="" draggable={false} />}
        {pdf && fitW > 0 && (
          <div ref={sheet} className="doc-sheet" style={{ width: fitW, height: fitW / shape!, opacity: drawn ? 1 : 0, position: drawn ? "relative" : "absolute" }}>
            <PdfSheet
              doc={pdf}
              page={page}
              width={fitW}
              zoom={zoom}
              onPage={go}
              onDrawn={() => {
                setDrawn(true);
                setFailed(null);
                markFound();
              }}
            />
          </div>
        )}
        {failed && <p className="fail small doc-failed">Couldn't draw this page: {failed}</p>}
      </div>
      <div className="doc-bar" style={{ height: PAGER_BAR }}>
        <button type="button" className="secondary doc-turn" disabled={page <= 1} onClick={() => go(page - 1)} title="Previous page (←)">
          ‹
        </button>
        <form
          className="doc-pageno"
          onSubmit={(e) => {
            e.preventDefault();
            const n = Number(typed);
            if (Number.isFinite(n)) go(Math.round(n));
          }}
        >
          <input value={typed} onChange={(e) => setTyped(e.target.value.replace(/\D/g, ""))} inputMode="numeric" aria-label="Page" onBlur={() => setTyped(String(page))} />
          <span className="muted small">of {d.pages}</span>
        </form>
        <button type="button" className="secondary doc-turn" disabled={page >= d.pages} onClick={() => go(page + 1)} title="Next page (→)">
          ›
        </button>
        {/* Two icon buttons, after the page turns (the right end is the resize corner): this page out onto the canvas, and the whole PDF's map. */}
        <button
          type="button"
          className="doc-icon doc-take"
          disabled={busy}
          onClick={take}
          title={taken.has(page) ? "Take this page out again: put it on the canvas, to box anything on it or select its words" : "Take this page out: put it on the canvas, to box anything on it or select its words"}
          aria-label={taken.has(page) ? "Take this page out again" : "Take this page out"}
        >
          {busy ? <span className="spinner" /> : <i className="bi bi-box-arrow-up-right" aria-hidden />}
        </button>
        {onMap && (
          <button
            type="button"
            className={`doc-icon doc-map${mapped ? " on" : ""}`}
            onClick={onMap}
            title={mapped ? "Go to its map" : "Map it: its shape, drawn beside it"}
            aria-label={mapped ? "Its map" : "Map it"}
          >
            <i className="bi bi-diagram-3" aria-hidden />
          </button>
        )}
        <form
          className="doc-find"
          onSubmit={(e) => {
            e.preventDefault();
            void look(false);
          }}
        >
          <input
            value={find}
            onChange={(e) => {
              setFind(e.target.value);
              if (!e.target.value.trim()) setFound(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && e.shiftKey) (e.preventDefault(), void look(true));
              if (e.key === "Escape") (setFind(""), setFound(null));
            }}
            placeholder="Find"
            aria-label="Find in this PDF"
            title="Find in this PDF: Enter for the next page with it, Shift+Enter for the one before"
          />
          {finding ? (
            <span className="spinner" />
          ) : found ? (
            <span className="muted small doc-found">
              {found.pages.length ? `${found.pages.includes(page) ? found.pages.indexOf(page) + 1 : "–"}/${found.pages.length} ${found.pages.length === 1 ? "page" : "pages"}` : "Not found"}
            </span>
          ) : null}
        </form>
      </div>
      <div className="video-resize" title="Drag to make this PDF bigger or smaller" onPointerDown={onResize} />
      <div className="video-resize-grip" title="Drag to make this PDF bigger or smaller" onPointerDown={onResize} />
    </div>
  );
}
