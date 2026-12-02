// A PDF page's links, kept: the paper's own links laid over its drawing, the way a PDF viewer has them.
// A link out (a URL, a DOI) opens in a new tab; a link inside the paper (a citation, "Section 3",
// an equation number) turns to the page it points to.
import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist/legacy/build/pdf.mjs";
import { useEffect, useState } from "react";

export interface PdfLink {
  /** Where it sits, as a share of the page's width and height (0 to 1), from the top left. */
  left: number;
  top: number;
  width: number;
  height: number;
  url?: string;
  /** For a link inside the paper: the page it points to, 1-based. */
  page?: number;
}

const kept = new Map<PDFPageProxy, Promise<PdfLink[]>>();

/** The links on a page. `doc` resolves links inside the paper; without it only links out are kept. */
export function linksOf(page: PDFPageProxy, doc?: PDFDocumentProxy): Promise<PdfLink[]> {
  let p = kept.get(page);
  if (!p) {
    p = read(page, doc);
    kept.set(page, p);
    p.catch(() => kept.delete(page));
  }
  return p;
}

async function read(page: PDFPageProxy, doc?: PDFDocumentProxy): Promise<PdfLink[]> {
  const vp = page.getViewport({ scale: 1 });
  const out: PdfLink[] = [];
  for (const a of await page.getAnnotations({ intent: "display" })) {
    if (a.subtype !== "Link" || !Array.isArray(a.rect)) continue;
    const [x1, y1] = vp.convertToViewportPoint(a.rect[0], a.rect[1]);
    const [x2, y2] = vp.convertToViewportPoint(a.rect[2], a.rect[3]);
    const box = {
      left: Math.min(x1, x2) / vp.width,
      top: Math.min(y1, y2) / vp.height,
      width: Math.abs(x2 - x1) / vp.width,
      height: Math.abs(y2 - y1) / vp.height,
    };
    if (box.width <= 0 || box.height <= 0) continue;
    const url = typeof a.url === "string" ? a.url : typeof a.unsafeUrl === "string" && /^(https?|mailto):/i.test(a.unsafeUrl) ? a.unsafeUrl : undefined;
    if (url) {
      out.push({ ...box, url });
      continue;
    }
    if (!doc || !a.dest) continue;
    try {
      const dest = typeof a.dest === "string" ? await doc.getDestination(a.dest) : a.dest;
      const ref = dest?.[0];
      const index = typeof ref === "number" ? ref : ref ? await doc.getPageIndex(ref) : -1;
      if (index >= 0) out.push({ ...box, page: index + 1 });
    } catch {
      // A broken destination: no link, as a PDF viewer would do.
    }
  }
  return out;
}

/** The links of one page, laid over its drawing (which fills the parent). */
export function PdfLinks({ load, onPage }: { load: (() => Promise<PdfLink[]>) | null; onPage?: (n: number) => void }) {
  const [links, setLinks] = useState<PdfLink[]>([]);
  useEffect(() => {
    let cancelled = false;
    setLinks([]);
    load?.()
      .then((l) => !cancelled && setLinks(l))
      .catch((e) => console.warn("pdf links", e));
    return () => {
      cancelled = true;
    };
  }, [load]);
  if (!links.length) return null;
  return (
    <div className="pdf-links">
      {links.map((l, i) => {
        const style = { left: `${l.left * 100}%`, top: `${l.top * 100}%`, width: `${l.width * 100}%`, height: `${l.height * 100}%` };
        return l.url ? (
          <a key={i} href={l.url} target="_blank" rel="noopener noreferrer" style={style} title={l.url} onPointerDown={(e) => e.stopPropagation()} />
        ) : onPage && l.page ? (
          <a
            key={i}
            href={`#page-${l.page}`}
            style={style}
            title={`Page ${l.page}`}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.preventDefault();
              onPage(l.page!);
            }}
          />
        ) : null;
      })}
    </div>
  );
}
