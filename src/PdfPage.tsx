// A page of a PDF on the canvas, drawn from the page itself (a single-page PDF): crisp at any zoom,
// with its real text over it, so a block of words can be selected and explained like words on a
// card. Dragging anywhere that isn't text (a figure, an equation, a margin) still draws a box,
// on the image underneath.
//
// Zoomed out it's the page's picture alone (the image underneath): no pdf.js, no words, no links. Labels
// hidden at small scales, as on a map, and it's what keeps a canvas of many pages fast.
import { getDocument, GlobalWorkerOptions, type PDFDocumentProxy } from "pdfjs-dist/legacy/build/pdf.mjs";
import workerUrl from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";
import { useEffect, useRef, useState } from "react";
import type { ImageItem } from "../shared/canvas.ts";
import { assetUrl } from "./canvasApi.ts";
import { docOf } from "./PdfReader.tsx";
import { PdfSheet } from "./PdfSheet.tsx";

GlobalWorkerOptions.workerSrc = workerUrl;

const loaded = new Map<string, Promise<PDFDocumentProxy>>();
/** A single-page PDF, loaded once. */
function pageDocOf(asset: string): Promise<PDFDocumentProxy> {
  let p = loaded.get(asset);
  if (!p) {
    p = getDocument({ url: assetUrl(asset) }).promise;
    loaded.set(asset, p);
    p.catch(() => loaded.delete(asset));
  }
  return p;
}

export function PdfPage({
  img,
  zoom,
  z,
  onSelectText,
  docFile,
  onDocPage,
}: {
  img: ImageItem;
  /** The whole PDF it was taken from, when it's still on the canvas: its links inside the paper work too. */
  docFile?: string;
  /** Follows a link inside the paper: turns the PDF it came from to that page. */
  onDocPage?: (n: number) => void;
  /** The canvas's zoom, so the page is redrawn sharp for it. */
  zoom: number;
  z?: number;
  /** Words selected on the page: their exact text, and the box around them on screen. */
  onSelectText: (text: string, screen: DOMRect | null) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [drawn, setDrawn] = useState(false);
  const asset = img.pdf!.asset;
  /** Near enough to read: drawn by pdf.js, its words selectable. */
  const near = zoom >= 1;
  useEffect(() => {
    if (!near) setDrawn(false);
  }, [near]);

  // Only pages on screen are drawn (a PDF can put eighty on the canvas).
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { rootMargin: "400px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Drawn from the whole PDF when it's still here, so its links inside the paper know where they
  // go (a page pulled out on its own loses that); otherwise from the page alone.
  const [src, setSrc] = useState<{ doc: PDFDocumentProxy; page: number } | null>(null);
  useEffect(() => {
    if (!visible || !near) return;
    let cancelled = false;
    const whole = docFile ? docOf(docFile).then((doc) => ({ doc, page: img.pdf!.page })) : Promise.reject(new Error("no PDF"));
    whole
      .catch(() => pageDocOf(asset).then((doc) => ({ doc, page: 1 })))
      .then((s) => !cancelled && setSrc((was) => (was?.doc === s.doc && was.page === s.page ? was : s)))
      .catch((e) => console.warn("pdf page", e));
    return () => {
      cancelled = true;
    };
  }, [visible, near, docFile, asset, img.pdf]);

  // A selection that starts on this page's words, wherever the mouse is let go.
  const select = useRef(onSelectText);
  select.current = onSelectText;
  useEffect(() => {
    const up = () =>
      setTimeout(() => {
        const sel = window.getSelection();
        if (!sel || !box.current?.querySelector(".textLayer")?.contains(sel.anchorNode)) return;
        const words = !sel.isCollapsed ? sel.toString().replace(/\s+/g, " ").trim() : "";
        select.current(words, words ? sel.getRangeAt(0).getBoundingClientRect() : null);
      });
    document.addEventListener("mouseup", up);
    return () => document.removeEventListener("mouseup", up);
  }, []);

  return (
    <div
      ref={box}
      className="pdf-page"
      data-image-id={img.id}
      style={{ left: img.x, top: img.y, width: img.w, height: img.h, zIndex: z, display: img.collapsed ? "none" : undefined, opacity: drawn ? 1 : 0 }}
      // A press on its words or links isn't stopped: pdf.js follows a selection from the document, and the
      // canvas only pans from its empty background (the box-drawing image is underneath, not around it).
    >
      {visible && near && src && <PdfSheet doc={src.doc} page={src.page} width={img.w} zoom={zoom} onPage={onDocPage} onDrawn={() => setDrawn(true)} />}
    </div>
  );
}
