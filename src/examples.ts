// Ready-made starting points, so a first visit has something to try with one click.
import type { Paper } from "../shared/canvas.ts";
import { searchArxiv } from "./arxiv.ts";

export interface Example {
  key: string;
  /** What kind of starting point it shows off. */
  kind: string;
  title: string;
  /** A link or question to start from, or an arXiv paper and the pages to add. */
  input?: string;
  arxiv?: { id: string; pages: string };
  /** Map the page once it's read: a long page shown as chunks along threads. */
  map?: boolean;
}

// Topics with a very large body of teaching material behind them (textbooks, course notes,
// lectures), so the librarian has plenty to find and descend into.
export const EXAMPLES: Example[] = [
  {
    key: "video",
    kind: "Machine learning · a video lecture",
    title: "How to evaluate a large language model (Stanford CME295, lecture 7)",
    input: "https://www.youtube.com/watch?v=uoSynlTDyMs",
  },
  {
    key: "wiki",
    kind: "A Wikipedia page",
    title: "Eigenvalues and eigenvectors",
    input: "https://en.wikipedia.org/wiki/Eigenvalues_and_eigenvectors",
  },
  {
    key: "paper",
    kind: "A research paper",
    title: "A Tutorial on Spectral Clustering (the graph Laplacian)",
    arxiv: { id: "0711.0189", pages: "1" },
  },
  {
    key: "transformer",
    kind: "Machine learning · a research paper",
    title: "Attention Is All You Need (the Transformer)",
    // A link to the paper opens it in the reader, a page at a time, with Map it.
    input: "https://arxiv.org/abs/1706.03762",
  },
  // Not maths: a long, contested history, and a biological cycle of lipids, proteins and mechanics.
  {
    key: "history",
    kind: "History · a Wikipedia page",
    title: "The breakup of Yugoslavia",
    input: "https://en.wikipedia.org/wiki/Breakup_of_Yugoslavia",
  },
  {
    key: "biology",
    kind: "Biochemistry · a question",
    title: "How does a nerve ending release its signal and recycle the vesicle?",
    input:
      "How does the synaptic vesicle cycle work: how does a vesicle fuse with the membrane to release neurotransmitter, and how is it pulled back and refilled?",
  },
  // A long page with theory, observation, life and politics in it, mapped as chunks along threads.
  {
    key: "chunks",
    kind: "Oceanography · a long page, mapped",
    title: "Ocean gyres: the theory, the life in them, and the plastic",
    input: "https://en.wikipedia.org/wiki/Ocean_gyre",
    map: true,
  },
  // Pictures: a gallery of the paintings, oldest first, beside what changed and how to look.
  {
    key: "art",
    kind: "Art history · a gallery",
    title: "Renaissance paintings: what changed, and how to look at one",
    input: "Art history: Renaissance paintings. What changed in painting during the Renaissance, and how do I look at one of these paintings?",
  },
];

export const exampleByKey = (key: string | null) => EXAMPLES.find((e) => e.key === key);

/** Starts a canvas from an example: reads the link or asks the question, or adds the paper's pages. */
export async function runExample(
  ex: Example,
  start: (input: string) => Promise<unknown>,
  addPaper: (paper: Paper, pages: string) => Promise<void>,
): Promise<void> {
  if (ex.input) return void (await start(ex.input));
  if (!ex.arxiv) return;
  const { papers } = await searchArxiv(ex.arxiv.id);
  if (!papers[0]) throw new Error("arXiv didn't find the example paper");
  await addPaper(papers[0], ex.arxiv.pages);
}
