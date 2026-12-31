// A whole PDF on the canvas, read in one place a page at a time, with a pager, the way a video plays
// in one place with its timeline. Its words are selected where they are; shift-drag boxes part of a page, and
// that page goes on the canvas as its own (as stopping a video puts its frame there) to work on the part boxed.
import { wasTap } from "./tapAway.ts";
import { CloseButton } from "./CloseButton.tsx";
import { getDocument, GlobalWorkerOptions, type PDFDocumentProxy } from "pdfjs-dist/legacy/build/pdf.mjs";
import workerUrl from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { PdfSheet } from "./PdfSheet.tsx";
import { EntryText, RefWay } from "./RefWay.tsx";
import { PanelPad } from "./PanelPad.tsx";
import { ZoomDrop } from "./ZoomDrop.tsx";
import { FullButton } from "./Card.tsx";
import { withMath } from "./MathText.tsx";
import type { ImageItem, PdfHighlight } from "../shared/canvas.ts";
import { citedEntry, pointersIn, referenceHref } from "../shared/paperrefs.ts";
import { assetUrl } from "./canvasApi.ts";

GlobalWorkerOptions.workerSrc = workerUrl;

export const PAGER_BAR = 40; // world pixels under the page taken by its pager

const docs = new Map<string, Promise<PDFDocumentProxy>>();
/** A kept PDF, loaded once however many times it's drawn. */

/** Below this zoom a PDF on the canvas has no page arrows: its page is too small to read. */
const FAR_OUT = 0.25;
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
const captions = new Map<string, Promise<Map<string, number>>>();
/**
 * The page each table and figure is on, by its caption: a run of text that starts "Table 1:" or "Figure 2."
 * ("table 1" → 7). A caption with a colon wins over one with a dot, which may be a sentence ("Table 1. shows").
 */
function captionsOf(file: string): Promise<Map<string, number>> {
  let p = captions.get(file);
  if (!p) {
    p = docOf(file).then(async (doc) => {
      const strong = new Map<string, number>();
      const weak = new Map<string, number>();
      for (let n = 1; n <= doc.numPages; n++) {
        const tc = await (await doc.getPage(n)).getTextContent();
        for (const i of tc.items) {
          const m = "str" in i ? /^\s*(Table|Figure|Fig\.)\s*(\d{1,3})\s*([:.|])/i.exec(i.str) : null;
          if (!m) continue;
          const key = `${/^t/i.test(m[1]) ? "table" : "figure"} ${m[2]}`;
          const into = m[3] === "." ? weak : strong;
          if (!into.has(key)) into.set(key, n);
        }
      }
      for (const [k, n] of weak) if (!strong.has(k)) strong.set(k, n);
      return strong;
    });
    captions.set(file, p);
    p.catch(() => captions.delete(file));
  }
  return p;
}

/** "Table 1", "Fig. 2", "Figure 3" in a page's words. */
const SEEN_IN = /\b(Table|Figure|Figs?\.)\s*(\d{1,3})\b/g;

/**
 * Makes the paper's own pointers on a drawn page links, in its text layer: "[14]" and "(Kang et al. 2018)" to
 * their entry in its reference list, "Table 1" to the page its caption is on. Each word run (a span) is
 * split around what it points at; a pointer split across two runs stays words.
 */
function linkPointers(layer: HTMLElement, refs: Map<number, string>, caps: Map<string, number>) {
  for (const span of layer.querySelectorAll<HTMLElement>("span")) {
    // A run's own words, kept so it can be linked again once the reference list has come.
    if (span.dataset.words === undefined) {
      if (span.children.length) continue;
      span.dataset.words = span.textContent ?? "";
    }
    const t = span.dataset.words;
    const spans: [number, number, string, string][] = [];
    for (const [a, b, p] of pointersIn(t)) {
      if (p.kind === "fig") continue;
      const entry = p.kind === "ref" ? refs.get(p.n) : citedEntry(refs, p.name, p.year);
      if (entry) spans.push([a, b, "entry", entry]);
    }
    for (const m of t.matchAll(SEEN_IN)) {
      const page = caps.get(`${/^t/i.test(m[1]) ? "table" : "figure"} ${m[2]}`);
      if (page && !spans.some(([a, b]) => m.index! < b && a < m.index! + m[0].length)) spans.push([m.index!, m.index! + m[0].length, "page", String(page)]);
    }
    if (!spans.length) {
      if (span.children.length) span.replaceChildren(document.createTextNode(t));
      continue;
    }
    spans.sort((x, y) => x[0] - y[0]);
    const parts: Node[] = [];
    let at = 0;
    for (const [a, b, kind, to] of spans) {
      if (a < at) continue;
      if (a > at) parts.push(document.createTextNode(t.slice(at, a)));
      const link = document.createElement("a");
      link.className = "pdf-pointer";
      link.textContent = t.slice(a, b);
      link.dataset[kind === "entry" ? "entry" : "page"] = to;
      if (kind === "entry") link.title = to;
      parts.push(link);
      at = b;
    }
    if (at < t.length) parts.push(document.createTextNode(t.slice(at)));
    span.replaceChildren(...parts);
  }
}

/** Lower case, one space between words: so a phrase split across lines is still found. */
const squash = (s: string) => s.toLowerCase().replace(/\s+/g, " ");

/**
 * The reference-list entry a line of the page is part of: the one entry holding the line's words. A line too short
 * to tell entries apart ("2025."), or found in more than one, is none.
 */
function entryOf(line: string, refs: Map<number, string>): string | null {
  // Without its number ("[12]", "12."), which the list's entries are kept without.
  const words = squash(line).trim().replace(/^(\[\d{1,3}\]|\d{1,3}\.)\s*/, "").replace(/-$/, "");
  if (words.replace(/[^\p{L}\p{N}]/gu, "").length < 12) return null;
  const hits = [...refs.values()].filter((e) => squash(e).includes(words));
  return hits.length === 1 ? hits[0] : null;
}

export function PdfReader({
  item,
  page,
  zoom,
  z,
  selected,
  onPage,
  onResize,
  onSelectText,
  onMap,
  mapped,
  references,
  onAddLink,
  loadAlso,
  inPanel,
  onBox,
  boxHeld,
  boxes,
  onPanel,
}: {
  item: ImageItem;
  /** The page showing, 1-based. */
  page: number;
  /** The canvas's zoom, so the page is drawn sharp for it. */
  zoom: number;
  z: number | undefined;
  selected: boolean;
  onPage: (n: number) => void;
  /** Drag its right edge or corner to make it bigger or smaller. */
  onResize: (e: React.PointerEvent) => void;
  /**
   * Words selected on the page showing (empty when the selection goes): the words, where they are on the
   * screen, and where on the page, as fractions of its width and height, so they can be found again once
   * the page is taken out.
   */
  onSelectText?: (text: string, rect: DOMRect | null, at: { page: number; x0: number; y0: number; x1: number; y1: number; boxes: PdfHighlight["boxes"] } | null) => void;
  /** Map it (or, once it has one, go to its map). */
  onMap?: () => void;
  mapped?: boolean;
  /** Its reference list by number (server/pdftext.ts), so "[14]" on a page says what 14 is. */
  references?: Record<number, string>;
  /** Reads a cited paper here, beside the PDF. */
  onAddLink?: (url: string) => Promise<void>;
  /** For each reference, the reader's other papers (on any of their canvases) that cite it too. */
  loadAlso?: () => Promise<Record<number, { title: string; canvas: string; item: string }[]>>;
  /** Read in the panel: as wide as the panel, its pages at their own height, its title above. */
  inPanel?: boolean;
  /** Opens it in the panel, or (in the panel) closes the panel. */
  onPanel?: () => void;
  /** A box shift-dragged on a page (in the panel): that part of the page, as fractions of it, to explain. */
  onBox?: (at: { page: number; x0: number; y0: number; x1: number; y1: number }, screen: { left: number; top: number }) => void;
  /** The box last drawn is still being decided on (what to do with it is being asked): it stays drawn till then. */
  boxHeld?: boolean;
  /** The boxes drawn on its pages (on the pages taken out), as fractions of the page, shown on them here too. */
  boxes?: { id: string; page: number; x: number; y: number; w: number; h: number }[];
}) {
  const d = item.doc!;
  const sheet = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  // A selection that starts on the page's words, wherever the mouse is let go (as on a page taken out).
  const select = useRef(onSelectText);
  select.current = onSelectText;
  const pageNow = useRef(page);
  pageNow.current = page;
  useEffect(() => {
    const up = () =>
      setTimeout(() => {
        const sel = window.getSelection();
        const node = sel?.anchorNode;
        const at = node instanceof Element ? node : node?.parentElement;
        const el = at?.closest<HTMLElement>(".doc-sheet");
        if (!sel || !el || !root.current?.contains(el) || !at?.closest(".textLayer")) return;
        const words = !sel.isCollapsed ? sel.toString().replace(/\s+/g, " ").trim() : "";
        if (!words) return select.current?.("", null, null);
        const range = sel.getRangeAt(0);
        const r = range.getBoundingClientRect();
        const s = el.getBoundingClientRect();
        const f = (v: number, a: number, len: number) => Math.min(1, Math.max(0, (v - a) / len));
        // The words line by line, as boxes on the page, to highlight them there.
        const lines: { l: number; t: number; r: number; b: number }[] = [];
        for (const b of Array.from(range.getClientRects())) {
          if (b.width < 1 || b.height < 1 || b.bottom < s.top || b.top > s.bottom) continue;
          const same = lines.find((x) => Math.abs((x.t + x.b) / 2 - (b.top + b.bottom) / 2) < Math.min(x.b - x.t, b.height) / 2);
          if (same) Object.assign(same, { l: Math.min(same.l, b.left), t: Math.min(same.t, b.top), r: Math.max(same.r, b.right), b: Math.max(same.b, b.bottom) });
          else lines.push({ l: b.left, t: b.top, r: b.right, b: b.bottom });
        }
        const boxes = lines.map((x) => ({ x: f(x.l, s.left, s.width), y: f(x.t, s.top, s.height), w: (x.r - x.l) / s.width, h: (x.b - x.t) / s.height }));
        select.current?.(words, r, { page: Number(el.dataset.page) || pageNow.current, x0: f(r.left, s.left, s.width), y0: f(r.top, s.top, s.height), x1: f(r.right, s.left, s.width), y1: f(r.bottom, s.top, s.height), boxes });
      });
    document.addEventListener("mouseup", up);
    // On a touch screen a selection is a long press and its handles, with no mouse-up after (as on a card):
    // it's offered once the selection stops changing.
    let t: ReturnType<typeof setTimeout> | undefined;
    const change = () => {
      clearTimeout(t);
      t = setTimeout(up, 350);
    };
    const touch = window.matchMedia?.("(pointer: coarse)").matches;
    if (touch) document.addEventListener("selectionchange", change);
    return () => {
      clearTimeout(t);
      document.removeEventListener("mouseup", up);
      document.removeEventListener("selectionchange", change);
    };
  }, []);
  // The paper's pointers on the page showing: a reference opens what it cites, "Table 1" turns to its page.
  const refsNow = useRef(new Map<number, string>());
  refsNow.current = new Map(Object.entries(references ?? {}).map(([k, v]) => [Number(k), v]));
  const [cited, setCited] = useState<{ entry: string; text: string; x: number; y: number; page: number } | null>(null);
  // The paper's whole reference list, opened from the bar under the page; the entry tapped there shows its ways.
  const [listing, setListing] = useState(false);
  const [also, setAlso] = useState<Record<number, { title: string; canvas: string; item: string }[]> | null>(null);
  useEffect(() => {
    if (!listing || also || !loadAlso) return;
    void loadAlso().then(setAlso, () => setAlso({}));
  }, [listing]);
  // In the panel: its zoom (the pages', shown in the header as the canvas's zoom is in its toolbar), and the box
  // button, which makes the next drag on a page draw a box (a phone has no shift to hold).
  const [docZoom, setDocZoom] = useState<{ scale: number; zoomTo: (s: number) => void } | null>(null);
  const [boxArmed, setBoxArmed] = useState(false);
  // Any number open at once: several can be found and added together (the user, 2026-12-29).
  const [listed, setListed] = useState<Set<number>>(() => new Set());
  // Words to find in the references list: each must be in an entry, in any order, any case.
  const [refFind, setRefFind] = useState("");
  // Turning the page closes it; scrolling past it in the panel doesn't.
  useEffect(() => {
    if (!inPanel) setCited(null);
  }, [page, inPanel]);
  const layerNow = useRef<HTMLElement | null>(null);
  const pointed = (layer: HTMLElement) => {
    layerNow.current = layer;
    void captionsOf(d.file).then(
      (caps) => linkPointers(layer, refsNow.current, caps),
      () => linkPointers(layer, refsNow.current, new Map()),
    );
  };
  // The reference list comes after the page is drawn: its pointers are made links again then.
  useEffect(() => {
    if (layerNow.current?.isConnected) pointed(layerNow.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [references]);
  const follow = (e: React.MouseEvent) => {
    // The PDF's own link (a paper's citations often jump to its bibliography) lies over the words: a pointer
    // under the press is what the reader meant, so it wins over the jump.
    const a =
      (e.target as HTMLElement).closest<HTMLElement>("a.pdf-pointer") ??
      document.elementsFromPoint(e.clientX, e.clientY).find((el): el is HTMLElement => el instanceof HTMLElement && el.matches("a.pdf-pointer")) ??
      null;
    // A link to a web page (a reference's arXiv page, a dataset): offered as a citation is, to add beside this or open,
    // never added at once (a tap or two more would add it again). A press and hold still offers the browser's own ways.
    const web = a ? null : (e.target as HTMLElement).closest<HTMLAnchorElement>('.annotationLayer a[href^="http"]');
    // An entry in the paper's reference list, tapped anywhere: offered as its citations are, with no selecting.
    const run = a || web || !(window.getSelection()?.isCollapsed ?? true) ? null : document.elementsFromPoint(e.clientX, e.clientY).find((el): el is HTMLElement => el instanceof HTMLElement && el.matches(".textLayer span"));
    const listed = run ? entryOf(run.dataset.words ?? run.textContent ?? "", refsNow.current) : null;
    const link = a ?? web ?? (listed ? run : null);
    if (!link) {
      // On a touch screen, a tap on the page (not a link, not a pan or a selection) reads it in the panel: what
      // someone tapping a PDF wants (the user, 2026-12-30: "that is probably the default of what somebody's going to try").
      if (!inPanel && onPanel && wasTap() && (window.getSelection()?.isCollapsed ?? true) && matchMedia("(pointer: coarse)").matches) onPanel();
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    if (a?.dataset.page) return jumpTo(Number(a.dataset.page));
    if (listed && run) {
      const r = run.getBoundingClientRect();
      const on = run.closest<HTMLElement>(".doc-sheet") ?? sheet.current!;
      const s = on.getBoundingClientRect();
      return setCited({ entry: listed, text: listed, x: (r.left - s.left) / (s.width || 1), y: (r.bottom - s.top) / (s.height || 1), page: Number(on.dataset.page) || page });
    }
    const r = link.getBoundingClientRect();
    const on = link.closest<HTMLElement>(".doc-sheet") ?? sheet.current!;
    const s = on.getBoundingClientRect();
    setCited({ entry: a ? a.dataset.entry! : web!.href, text: a?.textContent ?? web!.href, x: (r.left - s.left) / (s.width || 1), y: (r.bottom - s.top) / (s.height || 1), page: Number(on.dataset.page) || page });
  };
  const [drawn, setDrawn] = useState(false);
  // The PDF, and the page showing's shape (width over height), to fit it inside the frame.
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [shape, setShape] = useState<number | null>(null);
  const [typed, setTyped] = useState(String(page));
  const [failed, setFailed] = useState<string | null>(null);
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
      if (here) {
        if (inPanel) seek.current = here;
        go(here);
      }
      return;
    }
    if (!pages.length) return;
    // Again: on to the next page that has them, or back to the one before; round at the ends.
    const next = back ? ([...pages].reverse().find((n) => n < page) ?? pages[pages.length - 1]) : (pages.find((n) => n > page) ?? pages[0]);
    if (inPanel) seek.current = next;
    go(next);
  };
  const mark = found?.pages.length ? found.q : "";
  const findBox = useRef<HTMLFormElement>(null);
  // In the panel, Ctrl+F (⌘F) is this PDF's Find: the browser's own can't see pages not drawn yet.
  useEffect(() => {
    if (!inPanel) return;
    const key = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== "f") return;
      e.preventDefault();
      const input = findBox.current?.querySelector("input");
      input?.focus();
      input?.select();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [inPanel]);
  // In the panel, a page found is scrolled to the words on it, once that page's words are drawn.
  const seek = useRef<number | null>(null);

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
    for (const el of root.current?.querySelectorAll(".textLayer span") ?? []) el.classList.toggle("doc-hit", !!mark && squash(el.textContent ?? "").includes(mark));
    const hit = seek.current && root.current?.querySelector(`.doc-scroll-page[data-page="${seek.current}"] .doc-hit`);
    if (hit) {
      seek.current = null;
      hit.scrollIntoView({ block: "center", inline: "nearest" });
    }
  };
  useEffect(markFound);

  const go = (n: number) => onPage(Math.min(Math.max(1, n), d.pages));
  // A link in the PDF jumped from one page to another: back to where it was, then forward again, shown only on the
  // page it leads from, so it's never there doing nothing (the user, 2026-12-30: "if I click on a link I have no way
  // of going back"; "making it not always present").
  const [jump, setJump] = useState<{ from: number; to: number; back: boolean } | null>(null);
  const jumpTo = (n: number) => {
    const to = Math.min(Math.max(1, n), d.pages);
    if (to !== page) setJump({ from: page, to, back: false });
    go(to);
  };
  const retrace = jump && page === (jump.back ? jump.from : jump.to) ? () => {
    setJump({ ...jump, back: !jump.back });
    go(jump.back ? jump.to : jump.from);
  } : null;


  // Find: in the bar under the page, on the canvas and in the panel alike.
  const findForm = (
      <form
        ref={findBox}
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
              // Esc clears it and leaves the box: Esc again closes the panel.
              if (e.key === "Escape") (setFind(""), setFound(null), e.currentTarget.blur());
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
  );
  /** The reader's highlights on page n, painted over it (never in the way of selecting). */
  const marksOn = (n: number) => [
    ...(item.highlights ?? [])
      .filter((h) => h.page === n)
      .flatMap((h, i) => h.boxes.map((b, j) => <span key={`${i}:${j}`} className="pdf-hl" style={{ left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%` }} aria-hidden />)),
    ...(boxes ?? [])
      .filter((b) => b.page === n)
      .map((b) => <span key={`box:${b.id}`} className="region doc-region" data-region-id={b.id} style={{ left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%` }} aria-hidden />),
  ];
  /** In the panel, the reference's popup is moved to where all of it shows: in from the sides, above its line if below would run off. */
  const fitPop = (el: HTMLElement | null) => {
    const view = el?.closest(".doc-scroll");
    if (!el || !view) return;
    el.style.translate = "";
    const v = view.getBoundingClientRect();
    const left = Math.max(v.left, 0) + 8, right = Math.min(v.right, innerWidth) - 8, top = Math.max(v.top, 0) + 8, bottom = Math.min(v.bottom, innerHeight) - 8;
    const r = el.getBoundingClientRect();
    let dx = 0, dy = 0;
    if (r.right > right) dx = right - r.right;
    if (r.left + dx < left) dx = left - r.left;
    if (r.bottom > bottom) dy = -(r.height + 28);
    if (r.top + dy < top) dy = top - r.top;
    el.style.translate = `${dx}px ${dy}px`;
  };
  const citedPop = (n: number) =>
    cited?.page === n && (
              <span ref={fitPop} className="paper-ref-pop pdf-ref-pop" role="dialog" aria-label={`Reference ${cited.text}`} style={{ left: `${Math.min(cited.x, 0.55) * 100}%`, top: `${cited.y * 100}%` }} onPointerDown={(e) => e.stopPropagation()}>
                <span className="paper-ref-entry"><EntryText entry={cited.entry} /></span>
                <span className="paper-ref-actions">
                  <RefWay entry={cited.entry} href={referenceHref(cited.entry)} onRead={onAddLink ? (to) => onAddLink(to).finally(() => setCited(null)) : undefined} />
                  <CloseButton onClick={() => setCited(null)} />
                </span>
              </span>
    );

  return (
    <div
      ref={root}
      className={`doc-item ${selected ? "selected" : ""}`}
      // Its cover, for a collapsed icon to show (a page drawn by pdf.js doesn't copy well out of sight).
      data-cover={item.asset ? assetUrl(item.asset) : undefined}
      data-image-id={item.id}
      style={inPanel ? undefined : { left: item.x, top: item.y, width: item.w, zIndex: z, display: item.collapsed ? "none" : undefined }}
      // Kept from the canvas, except on the page's words and links: pdf.js follows a selection from the
      // document, so it has to hear the press (the canvas only pans from its empty background anyway).
      onPointerDown={(e) => {
        // Clicked into: it has the arrow keys from now on (the canvas wouldn't move focus here itself).
        if (!(e.target as HTMLElement).closest("input, button, a")) e.currentTarget.focus({ preventScroll: true });
        if (!(e.target as HTMLElement).closest(".textLayer, .annotationLayer")) e.stopPropagation();
      }}
      onKeyDown={(e) => {
        if ((e.target as HTMLElement).tagName === "INPUT") return;
        // Alt with an arrow goes back from a link, or forward to it again, as in most PDF readers.
        if (e.altKey && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
          e.preventDefault();
          if (retrace && (e.key === "ArrowLeft") !== jump!.back) retrace();
          return;
        }
        if (e.key === "ArrowRight" || e.key === "PageDown") (e.preventDefault(), go(page + 1));
        if (e.key === "ArrowLeft" || e.key === "PageUp") (e.preventDefault(), go(page - 1));
      }}
      tabIndex={0}
    >
      {inPanel && (
        // As a card's or a map's in the panel: the buttons in a row on top, × at its end, the title under them.
        <div className="doc-head">
          <span className="doc-head-tools">
            {onPanel && (
              <button type="button" className="icon-btn max-btn on" onClick={onPanel} title="Close the panel (Esc)" aria-label="Close the panel">
                <i className="bi bi-layout-sidebar-inset" aria-hidden />
              </button>
            )}
            {/* Beside the panel's button, off the pages: the zoom, and the box that goes with looking closely. */}
            {pdf && docZoom && (
              <ZoomDrop scale={docZoom.scale} min={ZOOM_MIN} max={ZOOM_MAX} onZoom={docZoom.zoomTo} onReset={() => docZoom.zoomTo(1)} resetTitle="Fit the page to the panel's width" />
            )}
            {pdf && onBox && (
              <button
                type="button"
                className={`icon-btn doc-box-btn${boxArmed ? " on" : ""}`}
                onClick={() => setBoxArmed(!boxArmed)}
                title={boxArmed ? "Drag on a page to box part of it (press again to stop)" : "Box part of a page: a diagram, an equation (or shift-drag)"}
                aria-label="Box part of a page"
                aria-pressed={boxArmed}
              >
                <i className="bi bi-bounding-box" aria-hidden />
              </button>
            )}
            <PanelPad />
            <FullButton />
          </span>
          {onPanel && (
            <CloseButton onClick={onPanel} label="Close the panel" title="Close the panel (Esc)" />
          )}
          <span className="doc-head-title" title={d.title}>
            {withMath(d.title)}
          </span>
        </div>
      )}
      {inPanel ? (
        pdf ? (
          <PdfScroll keep={`librarian.docspot.${item.id}`} pdf={pdf} page={page} onPage={go} onJump={jumpTo} onText={pointed} onDrawn={markFound} overlay={(n) => (
              <>
                {citedPop(n)}
                {marksOn(n)}
              </>
            )} onClickCapture={follow} onBox={onBox} boxHeld={boxHeld} armed={boxArmed} onArmedDone={() => setBoxArmed(false)} onZoom={setDocZoom} />
        ) : (
          <div className="doc-scroll-wrap">{failed ? <p className="fail small doc-failed">Couldn't open this PDF: {failed}</p> : <span className="spinner" />}</div>
        )
      ) : (
      <div
        className="doc-frame"
        style={{ height: item.h }}
        // The wheel is always the canvas's: pages turn with the arrows under it, or the arrow keys once clicked into.
      >
        {/* The first page as the server drew it, until pdf.js has drawn the one asked for. */}
        {!drawn && <img className="doc-cover" src={assetUrl(item.asset)} alt="" draggable={false} />}
        {pdf && fitW > 0 && (
          <div ref={sheet} className="doc-sheet" style={{ width: fitW, height: fitW / shape!, opacity: drawn ? 1 : 0, position: drawn ? "relative" : "absolute" }} onClickCapture={follow}>
            {citedPop(page)}
            {marksOn(page)}
            <PdfSheet
              onText={pointed}
              doc={pdf}
              page={page}
              width={fitW}
              zoom={zoom}
              onPage={jumpTo}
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
      )}
      {listing && references && (
        <div className="doc-refs" role="dialog" aria-label="References" style={{ bottom: PAGER_BAR }} onPointerDown={(e) => e.stopPropagation()} onWheel={(e) => e.stopPropagation()}>
          <div className="doc-refs-head">
            <span>References</span>
            <input
              type="search"
              className="doc-refs-find"
              placeholder="Search"
              aria-label="Search the references"
              value={refFind}
              onChange={(e) => setRefFind(e.target.value)}
              onKeyDown={(e) => e.key === "Escape" && (e.stopPropagation(), setRefFind(""))}
            />
            <CloseButton onClick={() => setListing(false)} />
          </div>
          <ol className="doc-refs-list">
            {Object.entries(references)
              .map(([k, v]) => [Number(k), v] as const)
              .filter(([, v]) => {
                const words = refFind.toLowerCase().split(/\s+/).filter(Boolean);
                const text = v.toLowerCase();
                return words.every((w) => text.includes(w));
              })
              .sort((a, b) => a[0] - b[0])
              .map(([n, entry]) => (
                <li key={n} className={listed.has(n) ? "open" : ""}>
                  <button
                    type="button"
                    className="doc-refs-entry"
                    onClick={() =>
                      setListed((was) => {
                        const next = new Set(was);
                        if (!next.delete(n)) next.add(n);
                        return next;
                      })
                    }
                    aria-expanded={listed.has(n)}
                  >
                    <EntryText entry={entry} />
                  </button>
                  {also?.[n]?.length ? (
                    // Starts closed, a tap opens it (the user, 2026-12-29).
                    <details className="doc-refs-also">
                      <summary className="doc-refs-also-head">Also cited by</summary>
                      {/* Each its own boxed row, its whole title: how many there are reads at a glance (the user, 2026-12-29). */}
                      {also[n].map((x) => (
                        <a key={`${x.canvas}/${x.item}`} className="doc-refs-also-one" href={`/c/${x.canvas}#${x.item}`}>
                          <span>{x.title}</span>
                        </a>
                      ))}
                    </details>
                  ) : null}
                  {listed.has(n) && (
                    <span className="paper-ref-actions">
                      <RefWay entry={entry} href={referenceHref(entry)} onRead={onAddLink ? (to) => onAddLink(to) : undefined} />
                    </span>
                  )}
                </li>
              ))}
          </ol>
        </div>
      )}
      <div className="doc-bar" style={{ height: PAGER_BAR }}>
        {/* Zoomed far out (under 25%), turning pages makes no sense: the page can't be read. The arrows go. */}
        {zoom >= FAR_OUT && (
          <button type="button" className="secondary doc-turn" disabled={page <= 1} onClick={() => go(page - 1)} title="Previous page (←)">
            ‹
          </button>
        )}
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
        {zoom >= FAR_OUT && (
          <button type="button" className="secondary doc-turn" disabled={page >= d.pages} onClick={() => go(page + 1)} title="Next page (→)">
            ›
          </button>
        )}
        {retrace && (
          <button type="button" className="secondary doc-retrace" onClick={retrace} title={jump!.back ? `Forward to where the link went (Alt+→)` : `Back to where you were (Alt+←)`}>
            {jump!.back ? `↪ p. ${jump!.to}` : `↩ p. ${jump!.from}`}
          </button>
        )}
        {findForm}
        {/* At the right end, away from the page turns (a slip there went off to the map): the whole PDF's map, and
            its references. */}
        {onMap && (
          <button
            type="button"
            className={`doc-icon doc-map${mapped ? " on" : ""}`}
            onClick={onMap}
            title={mapped ? "Go to its map" : "Map this PDF"}
            aria-label={mapped ? "Its map" : "Map it"}
          >
            <i className="bi bi-diagram-3" aria-hidden />
          </button>
        )}
        {/* Always there, greyed out when no reference list was found (or while it's being read): missing looked broken. */}
        {(() => {
          const none = !references || !Object.keys(references).length;
          return (
          <button
            type="button"
            className={`doc-icon doc-refs-btn${listing ? " on" : ""}`}
            onClick={() => setListing(!listing)}
            disabled={none}
            title={!references ? "Reading this PDF's references…" : none ? "No reference list found in this PDF" : "List this PDF's references"}
            aria-label="References"
            aria-expanded={listing}
          >
            <i className="bi bi-list-ol" aria-hidden />
          </button>
          );
        })()}
      </div>
      {!inPanel && <div className="video-resize" title="Drag to make this PDF bigger or smaller" onPointerDown={onResize} />}
      {!inPanel && <div className="video-resize-grip" title="Drag to make this PDF bigger or smaller" onPointerDown={onResize} />}
    </div>
  );
}

const ZOOM_MIN = 0.5;
const ZOOM_MAX = 4;

type BoxAt = { page: number; x0: number; y0: number; x1: number; y1: number };
/**
 * Shift-drag on a page boxes part of it, on the canvas and in the panel alike: where, as fractions of the page. The box
 * stays drawn while what to do with it is chosen, and goes once that's done. `pageSel` finds the page under the press.
 */
function useBoxing(onBox: ((at: BoxAt, screen: { left: number; top: number }) => void) | undefined, boxHeld: boolean | undefined, pageSel: string, pageOf: (el: HTMLElement) => number = (el) => Number(el.dataset.page), armed = false, onArmedDone?: () => void) {
  const [boxing, setBoxing] = useState<BoxAt | null>(null);
  useEffect(() => {
    if (!boxHeld) setBoxing(null);
  }, [boxHeld]);
  const boxPointerDown = (e: React.PointerEvent) => {
    // Shift held, or the box button pressed: a drag on a page draws a box.
    if (!onBox || !(e.shiftKey || armed) || e.button !== 0) return;
    const el = (e.target as HTMLElement).closest<HTMLElement>(pageSel);
    if (!el) return;
    e.preventDefault();
    e.stopPropagation();
    window.getSelection()?.removeAllRanges();
    const page = pageOf(el);
    const at = (ev: { clientX: number; clientY: number }) => {
      const r = el.getBoundingClientRect();
      return { x: Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height)) };
    };
    const a = at(e);
    let b = a;
    setBoxing({ page, x0: a.x, y0: a.y, x1: a.x, y1: a.y });
    const move = (m: PointerEvent) => {
      b = at(m);
      setBoxing({ page, x0: Math.min(a.x, b.x), y0: Math.min(a.y, b.y), x1: Math.max(a.x, b.x), y1: Math.max(a.y, b.y) });
    };
    const up = (u: PointerEvent) => {
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", up);
      // The box button is for one box: drawn (or let go of), the pages scroll again.
      onArmedDone?.();
      const r = el.getBoundingClientRect();
      // Too small to mean anything: a click, not a box.
      if (Math.abs(b.x - a.x) * r.width < 8 || Math.abs(b.y - a.y) * r.height < 8) return setBoxing(null);
      // Where it ends on the screen: what to do with it is asked there.
      onBox({ page, x0: Math.min(a.x, b.x), y0: Math.min(a.y, b.y), x1: Math.max(a.x, b.x), y1: Math.max(a.y, b.y) }, { left: Math.min(u.clientX, innerWidth - 340), top: u.clientY + 8 });
    };
    addEventListener("pointermove", move);
    addEventListener("pointerup", up);
  };
  return { boxing, boxPointerDown };
}

/**
 * A PDF in the panel, the way a PDF viewer shows one: every page, one under the next, scrolled through; each
 * drawn as it comes near. Zoomed by the zoom in the panel's header, or a pinch (two fingers, or Ctrl and the wheel); 100% is the panel's width.
 * The page across the top third of the view is the page read, so the pager, Find and the canvas follow it.
 */
function PdfScroll({
  pdf,
  page,
  onPage,
  onJump,
  onText,
  onDrawn,
  overlay,
  onClickCapture,
  onBox,
  boxHeld,
  armed,
  onArmedDone,
  onZoom,
  keep,
}: {
  /** Where its zoom and spot are kept, so a reload opens it as it was left. */
  keep: string;
  pdf: PDFDocumentProxy;
  page: number;
  onPage: (n: number) => void;
  /** A link in the PDF followed to page n. */
  onJump: (n: number) => void;
  onText: (layer: HTMLElement) => void;
  onDrawn: () => void;
  /** Anything shown over page n (a reference's pop-up). */
  overlay: (n: number) => ReactNode;
  onClickCapture: (e: React.MouseEvent) => void;
  /** A box shift-dragged on a page: that part of it, as fractions of the page. */
  onBox?: (at: { page: number; x0: number; y0: number; x1: number; y1: number }, screen: { left: number; top: number }) => void;
  /** The box last drawn is still being decided on (what to do with it is being asked): it stays drawn till then. */
  boxHeld?: boolean;
  /** The box button is pressed: the next drag on a page draws a box, not a scroll. */
  armed?: boolean;
  onArmedDone?: () => void;
  /** Its zoom, for the panel's header to show and set. */
  onZoom?: (z: { scale: number; zoomTo: (s: number) => void }) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const { boxing, boxPointerDown } = useBoxing(onBox, boxHeld, ".doc-scroll-page", undefined, armed, onArmedDone);

  // As it was left (a reload): its zoom, and the spot on the page at the top of the view, if that page is still the one turned to.
  const left = useRef<{ s: number; k: number; f: number; x: number } | null>(null);
  if (left.current === null) {
    try {
      left.current = JSON.parse(localStorage.getItem(keep) ?? "null") ?? { s: 1, k: 0, f: 0, x: 0.5 };
    } catch {
      left.current = { s: 1, k: 0, f: 0, x: 0.5 };
    }
  }
  const restore = useRef(left.current!.k === page ? left.current : null);
  const [fit, setFit] = useState(0);
  const [scale, setScale] = useState(() => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, left.current!.s || 1)));
  const [shapes, setShapes] = useState<Record<number, number>>({});
  const [near, setNear] = useState<Set<number>>(() => new Set([page]));
  const reported = useRef(restore.current ? page : 0);
  const n = pdf.numPages;

  useEffect(() => {
    const el = box.current!;
    const ro = new ResizeObserver(() => {
      const to = Math.max(160, el.clientWidth - 24);
      // Made wider or narrower (the panel dragged): the top of the view stays on the same line of the page.
      setFit((was) => {
        if (was && to !== was) hold();
        return to;
      });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Pages are drawn at the first page's shape until their own is known.
  const shapeOf = (k: number) => shapes[k] ?? shapes[1] ?? 8.5 / 11;
  const learn = (k: number) =>
    void pdf.getPage(k).then((pg) => {
      const v = pg.getViewport({ scale: 1 });
      setShapes((s) => (s[k] ? s : { ...s, [k]: v.width / v.height }));
    });
  useEffect(() => learn(1), [pdf]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    for (const k of near) if (shapes[k] === undefined) learn(k);
  }, [near]); // eslint-disable-line react-hooks/exhaustive-deps

  // Which pages are near enough the view to draw.
  useEffect(() => {
    const el = box.current!;
    const io = new IntersectionObserver(
      (es) =>
        setNear((was) => {
          const next = new Set(was);
          for (const e of es) {
            const k = Number((e.target as HTMLElement).dataset.page);
            if (e.isIntersecting) next.add(k);
            else next.delete(k);
          }
          return next;
        }),
      { root: el, rootMargin: "1200px 0px" },
    );
    for (const p of el.querySelectorAll(".doc-scroll-page")) io.observe(p);
    return () => io.disconnect();
  }, [n]);

  const pageEl = (k: number) => box.current?.querySelector<HTMLElement>(`.doc-scroll-page[data-page="${k}"]`) ?? null;
  const onScroll = () => {
    const el = box.current!;
    const line = el.getBoundingClientRect().top + el.clientHeight / 3;
    let at = 1;
    for (const p of el.querySelectorAll<HTMLElement>(".doc-scroll-page")) {
      if (p.getBoundingClientRect().top > line) break;
      at = Number(p.dataset.page);
    }
    if (at !== reported.current) {
      reported.current = at;
      onPage(at);
    }
    spot();
  };
  // Kept as it's read, a moment after it settles.
  const saving = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const spot = () => {
    clearTimeout(saving.current);
    saving.current = setTimeout(() => {
      const el = box.current;
      const k = reported.current || page;
      const p = pageEl(k);
      if (!el || !p || restore.current) return;
      localStorage.setItem(keep, JSON.stringify({ s: zoomNow.current.scale, k, f: (el.scrollTop - p.offsetTop) / (p.offsetHeight || 1), x: (el.scrollLeft + el.clientWidth / 2) / (el.scrollWidth || 1) }));
    }, 300);
  };
  // Turned to from elsewhere (the pager, Find, a link in the paper): scrolled to.
  useEffect(() => {
    if (!fit || page === reported.current) return;
    reported.current = page;
    const p = pageEl(page);
    if (p) box.current!.scrollTop = p.offsetTop - 12;
  }, [page, fit]);

  // Zooming, or the panel's width changing, keeps the same part of the same page at the top of the view.
  // A pinch keeps the spot between the fingers under them instead.
  const anchor = useRef<{ k: number; f: number; x: number; at?: { fx: number; vx: number; vy: number } } | null>(null);
  const hold = (point?: { x: number; y: number }) => {
    const el = box.current!;
    if (anchor.current) return;
    if (point) {
      const v = el.getBoundingClientRect();
      const under = document.elementsFromPoint(point.x, point.y).find((e) => e.matches(".doc-scroll-page")) as HTMLElement | undefined;
      if (under && el.contains(under)) {
        const r = under.getBoundingClientRect();
        anchor.current = { k: Number(under.dataset.page), f: (point.y - r.top) / (r.height || 1), x: 0, at: { fx: (point.x - r.left) / (r.width || 1), vx: point.x - v.left, vy: point.y - v.top } };
        return;
      }
    }
    const k = reported.current || page;
    const p = pageEl(k);
    if (p) anchor.current = { k, f: (el.scrollTop - p.offsetTop) / (p.offsetHeight || 1), x: (el.scrollLeft + el.clientWidth / 2) / (el.scrollWidth || 1) };
  };
  const zoomTo = (to: number, point?: { x: number; y: number }) => {
    hold(point);
    setScale(Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, to)));
  };
  // Back where it was left, once the pages have their width and the first its shape.
  useLayoutEffect(() => {
    const r = restore.current;
    const el = box.current;
    const p = r && pageEl(r.k);
    if (!r || !el || !p || !fit || shapes[1] === undefined) return;
    restore.current = null;
    el.scrollTop = p.offsetTop + r.f * p.offsetHeight;
    el.scrollLeft = r.x * el.scrollWidth - el.clientWidth / 2;
  }, [fit, shapes[1]]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => spot(), [scale]); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    const a = anchor.current;
    anchor.current = null;
    const el = box.current;
    const p = a && pageEl(a.k);
    if (!a || !el || !p) return;
    if (a.at) {
      el.scrollTop = p.offsetTop + a.f * p.offsetHeight - a.at.vy;
      el.scrollLeft = p.offsetLeft + a.at.fx * p.offsetWidth - a.at.vx;
      return;
    }
    el.scrollTop = p.offsetTop + a.f * p.offsetHeight;
    el.scrollLeft = a.x * el.scrollWidth - el.clientWidth / 2;
  }, [scale, fit]);
  const zoomNow = useRef({ scale, zoomTo });
  zoomNow.current = { scale, zoomTo };
  useEffect(() => onZoom?.({ scale, zoomTo: (to) => zoomNow.current.zoomTo(to) }), [scale]); // eslint-disable-line react-hooks/exhaustive-deps
  // A pinch on a trackpad (or Ctrl and the wheel) zooms the pages, not the whole window.
  useEffect(() => {
    const el = box.current!;
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      zoomNow.current.zoomTo(zoomNow.current.scale * Math.exp(-e.deltaY / 300), { x: e.clientX, y: e.clientY });
    };
    // Two fingers on a touch screen do the same: the pages zoom about the point between them, the page around them stays put.
    let pinch: { d: number; s: number } | null = null;
    const apart = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    const start = (e: TouchEvent) => {
      pinch = e.touches.length === 2 ? { d: apart(e.touches), s: zoomNow.current.scale } : null;
    };
    const move = (e: TouchEvent) => {
      if (!pinch || e.touches.length !== 2) return;
      e.preventDefault();
      const t = e.touches;
      zoomNow.current.zoomTo(pinch.s * (apart(t) / (pinch.d || 1)), { x: (t[0].clientX + t[1].clientX) / 2, y: (t[0].clientY + t[1].clientY) / 2 });
    };
    const end = (e: TouchEvent) => {
      if (e.touches.length < 2) pinch = null;
    };
    el.addEventListener("wheel", wheel, { passive: false });
    el.addEventListener("touchstart", start, { passive: true });
    el.addEventListener("touchmove", move, { passive: false });
    el.addEventListener("touchend", end);
    el.addEventListener("touchcancel", end);
    return () => {
      el.removeEventListener("wheel", wheel);
      el.removeEventListener("touchstart", start);
      el.removeEventListener("touchmove", move);
      el.removeEventListener("touchend", end);
      el.removeEventListener("touchcancel", end);
    };
  }, []);

  const w = Math.round(fit * scale);
  return (
    <div className="doc-scroll-wrap">
      <div ref={box} className="doc-scroll" onScroll={onScroll} onClickCapture={onClickCapture}>
        <div className={`doc-scroll-pages${armed ? " boxing-armed" : ""}`} onPointerDown={boxPointerDown}>
          {Array.from({ length: n }, (_, i) => i + 1).map((k) => (
            <div key={k} className="doc-scroll-page doc-sheet" data-page={k} style={{ width: w, height: w ? w / shapeOf(k) : 0 }}>
              {overlay(k)}
              {boxing?.page === k && (
                <div className="region drafting doc-boxing" style={{ left: `${boxing.x0 * 100}%`, top: `${boxing.y0 * 100}%`, width: `${(boxing.x1 - boxing.x0) * 100}%`, height: `${(boxing.y1 - boxing.y0) * 100}%` }} />
              )}
              {near.has(k) && w > 0 && <PdfSheet doc={pdf} page={k} width={w} zoom={1} onPage={onJump} onText={onText} onDrawn={onDrawn} />}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
