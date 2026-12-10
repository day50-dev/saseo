// arXiv search, through the server. A paper found is put on the canvas by its link, opened in the reader.
import type { Paper } from "../shared/canvas.ts";

/** A paper's link: put on the canvas, it opens in the reader (server/pdf.ts, pdfLink). */
export const paperLink = (paper: Paper) => `https://arxiv.org/abs/${paper.id}`;

export async function searchArxiv(q: string, sort: "relevance" | "date" = "relevance"): Promise<{ total: number; papers: Paper[] }> {
  const res = await fetch(`/api/arxiv/search?${new URLSearchParams({ q, sort })}`);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
  return data;
}
