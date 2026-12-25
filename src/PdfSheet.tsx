// One page of a PDF, drawn by pdf.js's own page view: the same drawing, text and link layers a PDF
// viewer (Firefox's) has, so words line up and can be selected, links out open in a new tab, and links
// inside the paper (a citation, "Section 3") turn to the page they point to.
//
// It's drawn at the size it has on screen and scaled back to its size on the canvas, so it stays sharp
// at any zoom; it redraws a moment after zooming stops.
import "pdfjs-dist/legacy/web/pdf_viewer.css";
import type { PDFDocumentProxy } from "pdfjs-dist/legacy/build/pdf.mjs";
import { AnnotationMode } from "pdfjs-dist/legacy/build/pdf.mjs";
import { EventBus, LinkTarget, PDFLinkService, PDFPageView } from "pdfjs-dist/legacy/web/pdf_viewer.mjs";
import { useEffect, useRef } from "react";

const CSS_UNITS = 96 / 72;

export function PdfSheet({
  doc,
  page,
  width,
  zoom,
  onPage,
  onDrawn,
  onText,
}: {
  doc: PDFDocumentProxy;
  /** 1-based. */
  page: number;
  /** Its width on the canvas; its height follows the page's shape. */
  width: number;
  zoom: number;
  /** Follows a link inside the paper to its page; without it those links do nothing. */
  onPage?: (n: number) => void;
  onDrawn?: (size: { w: number; h: number }) => void;
  /** The page's text layer, each time it's drawn: to make words on it links (PdfReader). */
  onText?: (layer: HTMLElement) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const view = useRef<{ pv: PDFPageView; base: number } | null>(null);
  const turn = useRef(onPage);
  turn.current = onPage;
  const drawn = useRef(onDrawn);
  drawn.current = onDrawn;
  const texted = useRef(onText);
  texted.current = onText;
  /** Hands up the page's text layer once it's drawn (each time: a redraw makes it again). */
  const words = () => {
    const layer = box.current?.querySelector<HTMLElement>(".textLayer");
    if (layer) texted.current?.(layer);
  };
  const shown = useRef(page);
  shown.current = page;

  // The page: made once for each page shown.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let cancelled = false;
    let pv: PDFPageView | null = null;
    void (async () => {
      const pg = await doc.getPage(Math.min(Math.max(1, page), doc.numPages));
      if (cancelled) return;
      const eventBus = new EventBus();
      // The words come after the picture, on their own time: handed up again once they're all there, or a slow
      // page (a slow machine) would never have its pointers made into links.
      eventBus.on("textlayerrendered", () => {
        if (!cancelled) words();
      });
      const linkService = new PDFLinkService({ eventBus, externalLinkTarget: LinkTarget.BLANK });
      linkService.setDocument(doc);
      // Only what the link service asks of a viewer: which page is showing, and turning to another.
      linkService.setViewer({
        get currentPageNumber() {
          return shown.current;
        },
        set currentPageNumber(n: number) {
          turn.current?.(n);
        },
        scrollPageIntoView: ({ pageNumber }: { pageNumber: number }) => turn.current?.(pageNumber),
        pagesRotation: 0,
        isInPresentationMode: false,
        pageLabelToPageNumber: () => null,
      });
      const base = pg.getViewport({ scale: 1 }).width;
      pv = new PDFPageView({
        container: el,
        eventBus,
        id: pg.pageNumber,
        scale: (width * zoom) / base / CSS_UNITS,
        defaultViewport: pg.getViewport({ scale: 1 }),
        annotationMode: AnnotationMode.ENABLE,
        layerProperties: { linkService },
        enableDetailCanvas: false,
      });
      pv.setPdfPage(pg);
      // A link to elsewhere in the PDF ("#subsection.5.1") turns its pages, never the window's address: that address
      // names what's open on the canvas, and Back walks through it.
      el.addEventListener("click", (e) => {
        if ((e.target as Element).closest?.('a[href^="#"]')) e.preventDefault();
      }, true);
      el.style.transform = `scale(${1 / zoom})`;
      view.current = { pv, base };
      await pv.draw();
      if (!cancelled) words();
      if (!cancelled) drawn.current?.({ w: width, h: (pg.getViewport({ scale: 1 }).height * width) / base });
    })().catch((e) => {
      if (!cancelled && (e as Error)?.name !== "RenderingCancelledException") console.warn("pdf page", e);
    });
    return () => {
      cancelled = true;
      pv?.destroy();
      view.current = null;
      el.replaceChildren();
    };
    // Zoom and width are applied below, without making the page again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc, page]);

  // Sharp for the zoom and its size: redrawn a moment after either stops changing.
  useEffect(() => {
    const t = window.setTimeout(async () => {
      const v = view.current;
      const el = box.current;
      if (!v || !el) return;
      v.pv.update({ scale: (width * zoom) / v.base / CSS_UNITS });
      el.style.transform = `scale(${1 / zoom})`;
      try {
        await v.pv.draw();
        words();
      } catch {
        // Already drawing at this size.
      }
    }, 200);
    return () => window.clearTimeout(t);
  }, [width, zoom]);

  return <div ref={box} className="pdfViewer removePageBorders pdf-sheet" />;
}
