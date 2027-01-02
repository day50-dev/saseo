import { ActionButton } from "./ActionButton.tsx";
import { ProblemText } from "./ProblemText.tsx";
import { onTapAway } from "./tapAway.ts";
import { CloseButton } from "./CloseButton.tsx";
import { askedInWords, QualityGlyph, QualityMeters, SoFar, soFar, THINKING_LEVELS, ThinkingMeter, type Asks, type ThinkingLevel } from "./Qualities.tsx";
import { texText } from "./texText.ts";
import { CheckMarks } from "./CheckMarks.tsx";
import { OnTop } from "./OnTop.tsx";
import { ClusterView } from "./ClusterView.tsx";
import { PanelPad } from "./PanelPad.tsx";
import { AddToZotero } from "./Zotero.tsx";
import { GdocBar } from "./Gdoc.tsx";
import { cardMarkdown } from "../shared/cardText.ts";
import { splitTabulars } from "./tabular.ts";
import { distinctLooks } from "./looks.ts";
import { createContext, Fragment, lazy, type ReactNode, Suspense, useEffect, useMemo, useContext, useRef, useState } from "react";
import { EXPLAIN_EVENT, GROW_EVENT, PICK_EVENT, sheetLetGo } from "./Reader.tsx";
import { EntryText, RefWay } from "./RefWay.tsx";
import { citedEntry, figuresOf, pdfAtPage, type Pointer, pointersIn, referenceHref, referencesOf } from "../shared/paperrefs.ts";
import { createPortal } from "react-dom";
import { GraphView, PlotView, TableView } from "./Figures.tsx";
import { PlaygroundView } from "./Playground.tsx";
import { fitSvg } from "./fitSvg.ts";
import { wholeWords } from "./wordMatch.ts";
// OpenLayers is large: loaded only when a map is on the canvas.
const MapView = lazy(() => import("./MapView.tsx"));
import { MARK_PIECE,
  type CardItem,
  type CardStage,
  type Clarify,
  type CourseSighting,
  type CanvasLink,
  type Errand,
  type FoundSource,
  type GalleryImage,
  type ImageItem,
  type Paper,
  type Rect,
  paragraphs,
  REGISTERS,
  RETRY_TRIES,
  type RegisterNote,
  type Sem,
  type Emphasis,
  semPieces,
  turnsOf,
  DIRECTED,
  RELATION_ASK,
  type RelationKind,
  RELATION_MARK,
  TINTS,
  type Tint,
  type PageSection,
  headingOf,
  unescapeHtml,
  type CardHighlight,
} from "../shared/canvas.ts";
import { PaperRow } from "./ArxivPanel.tsx";
import { colored } from "./NotebookPanel.tsx";
import { AddCardIcon, DefineIcon, GoToCardIcon, HighlightIcon, NoteIcon, type GrowRequest, GrowButton, GrowMenu, Grown, ShapeBlock } from "./Grow.tsx";
import { assetUrl } from "./canvasApi.ts";
import { clearMarks, findMarks, linkAt, setMarks, type MarkFor } from "./marks.ts";
import { looksLikeTex, selectedText, Tex, textWithTex, withMath } from "./MathText.tsx";
import { delimitBareTex, unescapeTwice, withoutTexGlue, wordsWithTex } from "../shared/tex.ts";
import { useFinding } from "./finding.ts";
import { outlineOf, type Outline, type OutlineNode, type Statement } from "../shared/outline.ts";
import { SemShapes } from "./SemShapes.tsx";
import { WorkView } from "./WorkView.tsx";

const STAGE_TEXT: Record<CardStage, string> = {
  reading: "Working out what you selected…",
  asking: "Has a question for you",
  searching: "Looking for good material…",
  writing: "Writing an explanation from what was found…",
  checking: "Measuring how it reads…",
  done: "",
  failed: "",
};

/** A card looking at someone's own work says what it's doing in those terms. */
const LOOK_TEXT: Partial<Record<CardStage, string>> = {
  reading: "Reading your work…",
  checking: "Following the algebra…",
  writing: "Looking for what it connects to…",
};
const stageText = (card: CardItem) => (card.look ? (LOOK_TEXT[card.stage] ?? STAGE_TEXT[card.stage]) : STAGE_TEXT[card.stage]);

/** A card explained from outside (AXIOMS 13c): it opens with what kind of thing it is; its parts are what it takes for granted. */
const OUTSIDE_LABELS = { parts: "What it takes for granted" };

const FACETS = [
  ["why", "Why it exists"],
  ["what", "What it is"],
  ["how", "How it's used here"],
  ["name", "The name"],
] as const;

const domain = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};

/** Turns [n] markers into links to the found source. */
function withCitations(text: string, sources: FoundSource[]): ReactNode[] {
  return withMath(text, (plain) => citations(plain, sources));
}

/**
 * Markdown's inline marks, read as what they mean rather than shown as asterisks: **bold**, *italic* or _italic_,
 * `code` and [links](https://…). Only outside math (withMath hands over the words between formulas), and an
 * underscore or asterisk inside a word (d_k, a*b) is left alone.
 */
const INLINE = /(\*\*[^*\n]+\*\*|`[^`\n]+`|(?<![\w*])\*(?![\s*])[^*\n]+?(?<![\s*])\*(?![\w*])|(?<!\w)_(?![\s_])[^_\n]+?(?<![\s_])_(?!\w)|\[[^\]\n]+\]\(https?:\/\/[^)\s]+\))/g;

function citations(text: string, sources: FoundSource[]): ReactNode[] {
  return text.split(INLINE).flatMap((seg, j): ReactNode[] => {
    if (j % 2 === 0) return citeNumbers(seg, sources, j);
    if (seg.startsWith("**")) return [<strong key={`m${j}`}>{seg.slice(2, -2)}</strong>];
    if (seg.startsWith("`")) return [<code key={`m${j}`}>{seg.slice(1, -1)}</code>];
    if (seg.startsWith("[")) {
      const [, label, href] = /^\[([^\]]+)\]\((.+)\)$/.exec(seg)!;
      return [
        <a key={`m${j}`} href={href} target="_blank" rel="noreferrer" onPointerDown={(e) => e.stopPropagation()}>
          {label}
        </a>,
      ];
    }
    return [<em key={`m${j}`}>{seg.slice(1, -1)}</em>];
  });
}

/**
 * A reply in a card's conversation, as Markdown: paragraphs, lists (- or 1.), headings and fenced code, each
 * line's words read by citations() for its inline marks, with its math typeset.
 */
function chatMarkdown(text: string, sources: FoundSource[]): ReactNode[] {
  const out: ReactNode[] = [];
  const parts = text.split(/^```[^\n]*\n([\s\S]*?)^```[ \t]*$/m);
  parts.forEach((part, i) => {
    if (i % 2 === 1) {
      out.push(<pre key={`c${i}`} className="chat-code"><code>{part.replace(/\n$/, "")}</code></pre>);
      return;
    }
    part.split(/\n{2,}/).forEach((block, b) => {
      const lines = block.split("\n").filter((l) => l.trim());
      if (!lines.length) return;
      const key = `${i}-${b}`;
      const bullet = /^\s*[-*•]\s+/;
      const number = /^\s*\d+[.)]\s+/;
      if (lines.every((l) => bullet.test(l)) || lines.every((l) => number.test(l))) {
        const ordered = number.test(lines[0]);
        const items = lines.map((l, k) => <li key={k}>{withCitations(l.replace(ordered ? number : bullet, ""), sources)}</li>);
        out.push(ordered ? <ol key={key}>{items}</ol> : <ul key={key}>{items}</ul>);
        return;
      }
      const heading = /^#{1,6}\s+(.*)$/.exec(lines[0]);
      if (heading && lines.length === 1) {
        out.push(<p key={key} className="chat-heading">{withCitations(heading[1], sources)}</p>);
        return;
      }
      out.push(<p key={key}>{withCitations(lines.join("\n"), sources)}</p>);
    });
  });
  return out;
}

function citeNumbers(text: string, sources: FoundSource[], j: number): ReactNode[] {
  return text.split(/(\[\d+\])/g).map((part, k) => {
    const i = `${j}-${k}`;
    const m = part.match(/^\[(\d+)\]$/);
    const src = m && sources.find((s) => s.n === Number(m[1]));
    if (!src) return part;
    return (
      <a key={i} className="cite" href={src.url} target="_blank" rel="noreferrer" title={src.title}>
        {src.n}
      </a>
    );
  });
}

/**
 * Marks the register of an explanation's own words (principle 9): terms of art read as strict
 * terms, and an everyday stand-in shows the real term in its place, with its plain words on hover. Citations render inside.
 */
function withRegister(text: string, sem: Sem, sources: FoundSource[], emphasis?: Emphasis["marks"], glossary?: Glossary): ReactNode[] {
  // Terms are marked only in the words, never inside a formula; so is emphasis.
  return withMath(text, (plain) => emphasized(plain, emphasis, (part) => registerMarks(part, sem, sources, glossary)));
}

/**
 * What matters most for this reader, highlighted where its words appear, with why when pointed at (spec OPEN-27).
 * The words themselves are drawn as always, inside the highlight.
 */
function emphasized(text: string, marks: Emphasis["marks"] | undefined, inner: (part: string) => ReactNode[]): ReactNode[] {
  const here = (marks ?? []).filter((m) => m.words && text.includes(m.words));
  if (!here.length) return inner(text);
  const why = new Map(here.map((m) => [m.words, m.why]));
  const escape = (w: string) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return text.split(new RegExp(`(${here.map((m) => escape(m.words)).join("|")})`)).map((part, i) =>
    why.has(part) ? (
      <mark key={i} className="emph" title={`Why this is marked for you: ${why.get(part)}`}>
        {inner(part)}
      </mark>
    ) : (
      <span key={i}>{inner(part)}</span>
    ),
  );
}

/** The canvas's glossary: words the reader had defined, by their lower case. */
export type Glossary = Map<string, { text: string; means: string; cardId: string }>;

function registerMarks(text: string, sem: Sem, sources: FoundSource[], glossary?: Glossary): ReactNode[] {
  const marks = new Map<string, { kind: "term" | "standin" | "gloss"; concept?: string }>();
  for (const t of sem.terms ?? []) if (t.length > 1) marks.set(t.toLowerCase(), { kind: "term" });
  // Words they looked up, wherever they come up again: a faint underline, and a tap shows what they mean.
  for (const k of glossary?.keys() ?? []) if (k.length > 1) marks.set(k, { kind: "gloss" });
  // A stand-in shows its term only where these words don't already name it: "the GRH is a conjecture
  // about…" can't read "the GRH is Generalized Riemann Hypothesis about…".
  for (const s of sem.standIns ?? []) if (s.phrase.length > 1 && !wholeWords([s.concept]).test(text)) marks.set(s.phrase.toLowerCase(), { kind: "standin", concept: s.concept });
  if (!marks.size) return citations(text, sources);
  return text.split(wholeWords([...marks.keys()])).map((part, i) => {
    const m = marks.get(part.toLowerCase());
    if (!m) return <span key={i}>{citations(part, sources)}</span>;
    if (m.kind === "gloss")
      return (
        <span key={i} className="glossed" data-gloss={part.toLowerCase()} title={`${part}: ${texText(glossary!.get(part.toLowerCase())!.means)}`}>
          {citations(part, sources)}
        </span>
      );
    return m.kind === "term" ? (
      <span key={i} className="sem-term" title={sem.termMeans?.[part.toLowerCase()] ? `${part}: ${texText(sem.termMeans[part.toLowerCase()])}` : "Click to have it explained."}>
        {part}
      </span>
    ) : (
      <span key={i} className="sem-standin" data-explain={m.concept} data-plain={part} title={`“${part}”. Click to have it explained.`}>
        {/* The term may hold math ("half-plane \(\Re(s)>1\)"): drawn as math, not as its LaTeX. */}
        {withMath(m.concept ?? part)}
      </span>
    );
  });
}

export type Side = "left" | "right" | "top" | "bottom";

export function Card(props: {
  card: CardItem;
  /** A linked page: map it, or go to its map (`mapped`). */
  onMap?: () => void;
  mapped?: boolean;
  lit: boolean;
  onHover: (on: boolean) => void;
  onHeight: (h: number) => void;
  /** Shown in the classic view, as a page of its own filling the window, until put back. */
  maximized?: boolean;
  /** Its height on the canvas, as the canvas knows it: its spot there while it's in the panel, measured or not. */
  spotH?: number;
  onMaximize?: () => void;
  /** Resolves to the new card's id once it's on the canvas. */
  onDescend: (text: string, context: string, clientY: number, piece?: string, clientX?: number) => Promise<string | undefined>;
  /** Sets the words highlighted in the card (the whole list). */
  onHighlights?: (highlights: CardHighlight[]) => void;
  /** Leaves a note about these words, beside the card at their height. */
  onNoteOn?: (words: string, piece: string | undefined, clientY: number) => void;
  /** Says what picked words mean, as they're used here, and keeps it in the canvas's glossary. */
  onDefine?: (text: string, context: string, piece?: string) => Promise<string>;
  /** The canvas's glossary, so words looked up anywhere are underlined here too. */
  /** Opens the glossary at a word. */
  onOpenGlossary?: (word: string) => void;
  glossary?: Glossary;
  /** This card's children still being written, and the stage each is at. */
  childStages: Record<string, CardStage>;
  /** Starts dragging the card's right edge, to make it wider or narrower. */
  onResize: (e: React.PointerEvent) => void;
  /** By touch, its border was tapped: a drag on it now resizes. */
  resizeArmed?: boolean;
  /**
   * Zoomed far out: the words are too small to read, so moving the card is what's likely wanted, and
   * selecting its words is not. A hover box says which a press does: Move above, Select text below.
   */
  farOut?: boolean;
  /** Further out still: only its shell, its title and the far box, this tall; nothing inside it built (Select text builds
   * its words for that moment). */
  bare?: { h: number };
  onRemove: () => void;
  onRetry: () => void;
  /** Makes the card again from scratch (asked for with a confirmation, since what it holds is replaced). */
  /** Rewrite the card, the way the reader says (nothing said: made again from scratch). */
  /** `how` is said to the model; `said` is what the reader did, in their terms, shown on the card. */
  onRedo?: (how: string, said?: string, asks?: string[], thinking?: ThinkingLevel) => void;
  /** Explains the card again as one idea, or as a kind of thing (a category card). */
  onSwitchForm?: (form: "idea" | "kind" | "depth") => void;
  /** A linked page's shapes drawn again, from the text already read. */
  onReshape?: () => void;
  /** Answers the librarian's question; "" means just explain. */
  onAnswer: (answer: string, again?: boolean) => void;
  /** Sends a message in this card's conversation. */
  onAsk: (text: string) => void;
  /** Stops what its conversation is doing: the reply, and the cards it opened still being written. */
  onStop?: () => void;
  /** Cards its conversation opened are still being written. */
  openedWorking?: boolean;
  /** Asks again for the reply to your latest message. */
  onChatRetry?: () => void;
  /** Sends your message at `index`, edited, in its place. */
  onChatEdit?: (index: number, text: string) => void;
  /** Brings an object a conversation made into view. */
  onFocus: (id: string) => void;
  /** Adds the first pages of a paper from a papers card to the canvas. */
  onAddPaper: (paper: Paper) => Promise<void>;
  /** Puts a linked page on the canvas, beside this card, read and drawn as shapes. */
  onAddLink?: (url: string) => Promise<void>;
  /** Plays a video from this card's set on the canvas, where it can be stopped and asked about. */
  onPlayVideo?: (videoId: string, url: string) => void;
  /** Puts a picture from a gallery on the canvas, beside this card, to box and ask about. */
  /** A box on one of the page's figures shown in it (the whole figure, tapped): explained as a box on a picture is. */
  onFigureBox?: (figure: string, rect: Rect, el: HTMLImageElement, how?: FigureAsk) => void;
  onPlaceImage?: (asset: string, name: string) => Promise<void>;
  /** Brings back what an object card held before a message redid it. */
  onObjectBack: () => void;
  /** Brings back one of its earlier versions (its history); what it holds now is kept in its place. */
  onVersionBack?: (n: number) => void;
  /** For a PDF's reading: turn the PDF on the canvas to a page (a figure's, from "Fig. 2" in the text). */
  onDocPage?: (page: number) => void;
  /** For a PDF's reading: its reference list, n to its entry, so "[74]" can say what 74 is. */
  references?: Record<number, string>;
  /** A playground's picture failed in this browser. */
  onRepairPicture?: (view: string, error: string, knobs: Record<string, unknown>) => Promise<boolean>;
  /** Splits a group of a cluster chart into the kinds among its things. */
  onSplitCluster?: (path: string) => Promise<void>;
  /** Opens this card's notebook in the panel beside the canvas. */
  onOpenNotebook: () => void;
  /** Pointer down on the header: start moving this card and the cards below it. */
  onGrab: (e: React.PointerEvent) => void;
  /** Pointer down on its spot on the canvas while it's in the panel: the same. */
  onSpotGrab?: (e: React.PointerEvent) => void;
  moving: boolean;
  /** Stacking position: higher draws on top. */
  z: number;
  selected: boolean;
  /** How many cards are folded away below this one while it's collapsed. */
  foldedCount: number;
  /** While collapsed: what it folds, drawn small, in place of its body. */
  miniature?: ReactNode;
  /** What's pointed at in its miniature, said in place of its title. */
  peek?: string;
  /** The expanded copy a collapsed card's miniature is drawn from: kept out of sight and out of the page's lookups. */
  copy?: boolean;
  onToggleCollapse: () => void;
  /** Bookmark the card, or take its bookmark off. */
  onBookmark?: () => void;
  /** Give the card a color, or take it off (null). */
  onTint?: (tint: Tint | null) => void;
  /** For a card following a Google Doc: look for changes, draft what to add, and write it. */
  onGdocCheck?: () => Promise<void>;
  onGdocDraft?: (ask: string) => Promise<{ after: string; text: string; say: string }>;
  onGdocWrite?: (after: string, text: string) => Promise<void>;
  /** Pointer down on a side port: start dragging a connection to ask how this relates to another card. */
  onPortDown: (side: Side, e: React.PointerEvent) => void;
  /** A connection is being dragged from another card: this one can be dropped on. */
  linking: boolean;
  /** For a relation card: the names of the two things it relates. */
  relatesNames?: string[];
  /** Grow a shape from a piece of the diagram. */
  onGrow: (r: GrowRequest) => void;
  /** Take a grown shape away. */
  onUngrow: (extId: string) => void;
  /** Takes or sets aside a cross-check's fix. */
  onCheck?: (checkId: string, action: "add" | "dismiss") => Promise<unknown>;
  /** Draws again the sections of a read page that were kept as written (the model failed them). */
  onRetrySections?: () => void;
  /** The image this card's explanation points into, for `card.looks`. */
  lookImage?: ImageItem;
  /** Hovering a piece's picture: show where it is on the image itself. */
  onPeek?: (peek: { imageId: string; rect: Rect } | null) => void;
  /** Words in this card that already have a card of their own. */
  explained: MarkFor[];
  /** Words in this card being explained right now. */
  explaining: MarkFor[];
}) {
  const { card, onHeight } = props;
  const ref = useRef<HTMLDivElement>(null);
  // What picked words mean, shown where they were picked: being found, found, or not.
  // Answering the librarian's question again, from "You told the librarian".
  const [reanswer, setReanswer] = useState(false);
  const [gloss, setGloss] = useState<{ text: string; top: number; left: number; means?: string; failed?: boolean; host?: HTMLElement } | null>(null);
  useEffect(() => {
    if (!gloss) return;
    const away = (e: PointerEvent) => !(e.target as HTMLElement).closest?.(".gloss-pop, .glossed") && setGloss(null);
    const key = (e: KeyboardEvent) => e.key === "Escape" && setGloss(null);
    const stopAway = onTapAway(away);
    window.addEventListener("keydown", key);
    return () => {
      stopAway();
      window.removeEventListener("keydown", key);
    };
  }, [gloss]);
  const [picked, setPicked] = useState<{ text: string; whole: string; context: string; top: number; left: number; clientY: number; plain?: string; piece?: string; growAt?: string; host?: HTMLElement } | null>(null);
  // Explanations asked for from this card that haven't landed yet: the button stays where it was,
  // turned into a working chip, so a press shows something at once.
  // Zoomed far out, Select text was chosen: the hover box steps aside until the pointer leaves.
  const [textMode, setTextMode] = useState(false);
  const [confirmRedo, setConfirmRedo] = useState(false);
  const [asks, setAsks] = useState<Asks>({});
  // How hard the rewrite thinks: where the account has it, unless changed in the rewrite box for this one.
  const [thinkingNow, setThinkingNow] = useState<ThinkingLevel>("off");
  const [thinkTo, setThinkTo] = useState<ThinkingLevel | undefined>();
  useEffect(() => {
    if (!confirmRedo) return;
    let live = true;
    fetch("/api/me/thinking")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => live && THINKING_LEVELS.includes(d?.thinking) && setThinkingNow(d.thinking))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [confirmRedo]);
  useEffect(() => {
    if (!props.farOut) setTextMode(false);
  }, [props.farOut]);
  const [sent, setSent] = useState<{ key: number; text: string; top: number; left: number; cardId?: string }[]>([]);
  // A chip goes once its card has its answer (or the request failed).
  const live = sent.filter((x) => !x.cardId || x.cardId in props.childStages);
  useEffect(() => {
    if (live.length !== sent.length) setSent(live);
  });

  // Its height on the canvas, kept while it's in the panel so its spot there stays the same size.
  const lastH = useRef(0);
  // The parent passes a fresh callback each render; observe once and call the latest.
  const bareRef = useRef(false);
  const heightCb = useRef(onHeight);
  heightCb.current = onHeight;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // Maximized, it's a page: its height there isn't its size on the canvas.
    if (props.maximized) return;
    const ro = new ResizeObserver(() => {
      // Bare, its height is the one it was given, not its own.
      if (bareRef.current) return;
      lastH.current = el.offsetHeight;
      heightCb.current(el.offsetHeight);
    });
    ro.observe(el);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.maximized]);

  // Only the explanation and the conversation can be selected to go further down: not the
  // header, badge or buttons.
  const explainRef = useRef<HTMLDivElement>(null);
  // The term-of-art banner: its words can be selected and explained like the card's own.
  const bannerRef = useRef<HTMLDivElement>(null);
  // A linked page shows as shapes or as its text, and each links to the other.
  const pageCard = card.origin?.kind === "page" && card.stage === "done";
  const looksShown = useMemo(() => distinctLooks(card.looks), [card.looks]);
  const [view, setView] = useState<"shapes" | "page">("shapes");
  // The paragraphs a "Read it in the page" asked for: the Page tab opens on them.
  const [pageAt, setPageAt] = useState<number[] | null>(null);
  const openPageAt = (ns: number[]) => (setPageAt(ns), setView("page"));
  // A brief answer and what expands on it: two tabs, Simple first, the reader's to switch (AXIOMS 32).
  const [depth, setDepth] = useState<"simple" | "complete">("simple");
  // A page's sections are shapes too: drawn, they show even if the summary above them couldn't be.
  const hasSections = pageCard && (card.sections?.length ?? 0) > 0;
  const showShapes = (Boolean(card.sem) || hasSections) && (!pageCard || view === "shapes");
  /**
   * A brief answer reads as a chat's does, first: its words and the + to ask more of it. What expands on it is drawn
   * under it in the usual shapes (AXIOMS 32); while that's written, it says so.
   */
  const briefAnswer = (titled: boolean) => (
    <div className="brief-answer">
      {titled && (
        <div className="sem-title" data-a="title" title="Drag to move this card" onPointerDown={props.onGrab}>
          {withMath(card.subject ?? "Explanation")}
        </div>
      )}
      <div className="brief-body">
        {/* Markdown's bold markers, which a model writes, aren't shown as asterisks. */}
        {(card.sem!.brief ?? card.sem!.what.gist).replace(/\*\*([^*\n]+)\*\*/g, "$1").split(/\n+/).filter((l) => l.trim()).map((line, i, all) => {
          // The + ends the last line, as it ends a piece everywhere else: not a line of its own.
          const plus = card.sem!.shape === "brief" && i === all.length - 1 && <GrowButton at="what-0" onGrow={props.onGrow} onNote={noteOnPiece("what-0")} />;
          return /^\s*[-•]\s+/.test(line) ? (
            <p key={i} className="brief-item">{withRegister(line.replace(/^\s*[-•]\s+/, ""), card.sem!, sources, emph, props.glossary)}{plus}</p>
          ) : (
            <p key={i}>{withRegister(line, card.sem!, sources, emph, props.glossary)}{plus}</p>
          );
        })}
        {card.sem!.shape === "brief" && (
          <>
            <Grown ext={card.ext ?? []} at="what-0" render={(t) => withRegister(t, card.sem!, sources, emph, props.glossary)} onGrow={props.onGrow} onRemove={props.onUngrow} onShow={props.onFocus} />
          </>
        )}
      </div>
      {!card.expanding && (
        card.sem!.shape === "brief" &&
        props.onSwitchForm &&
        card.stage === "done" && (
          <button type="button" className="link small brief-more" onClick={() => props.onSwitchForm!("depth")}>
            In depth
          </button>
        )
      )}
    </div>
  );

  const [flash, setFlash] = useState<string | null>(null);
  useEffect(() => {
    if (!flash || !showShapes) return;
    const el = explainRef.current?.querySelector(`[data-a="${flash}"]`);
    el?.classList.add("flash");
    const t = setTimeout(() => (el?.classList.remove("flash"), setFlash(null)), 1800);
    return () => clearTimeout(t);
  }, [flash, showShapes]);
  const chatRef = useRef<HTMLDivElement>(null);
  // The pointer is over marked words, which lead to the card that explains them.
  const [onLink, setOnLink] = useState(false);
  // Mark what has been explained, and what's on its way, right where it was selected.
  const markKey = JSON.stringify([props.explained, props.explaining]);
  useEffect(() => {
    const roots = [bannerRef.current, explainRef.current, chatRef.current];
    setMarks(card.id, {
      explained: findMarks(roots, props.explained),
      explaining: findMarks(roots, props.explaining),
      highlighted: findMarks(roots, (card.highlights ?? []).map((h) => ({ id: "", ...h }))).map((l) => l.range),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [markKey, card, view, showShapes]);
  useEffect(() => () => clearMarks(card.id), [card.id]);
  const inText = (n: Node | null) => Boolean(n && (bannerRef.current?.contains(n) || explainRef.current?.contains(n) || chatRef.current?.contains(n)));

  /** Zoomed far out, Select text selects the card's words at once: they're too small there to drag across. */
  const selectedAll = useRef(false);
  const selectAllWords = () => {
    const from = explainRef.current;
    if (!from) return;
    const range = document.createRange();
    range.setStartBefore(from);
    range.setEndAfter(chatRef.current ?? from);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
    selectedAll.current = true;
  };
  const onMouseUp = (e: React.MouseEvent) => {
    // Pressing the Explain button itself mustn't count as a new (empty) selection.
    if ((e.target as HTMLElement).closest(".descend, .descend-wrap")) return;
    // The press on Select text that selected the whole card: not a selection to explain.
    if (selectedAll.current) {
      selectedAll.current = false;
      return;
    }
    offerSelection();
  };
  // On a touch screen a selection is a long press and its handles, with no mouse-up after: it's offered
  // once the selection stops changing.
  const offerRef = useRef<() => void>(() => {});
  /** When a marked word was last tapped open: its menu isn't a selection's. */
  const tappedAt = useRef(0);
  useEffect(() => {
    if (!window.matchMedia?.("(pointer: coarse)").matches) return;
    let t: ReturnType<typeof setTimeout> | undefined;
    const change = () => {
      clearTimeout(t);
      t = setTimeout(() => offerRef.current(), 350);
    };
    document.addEventListener("selectionchange", change);
    return () => {
      clearTimeout(t);
      document.removeEventListener("selectionchange", change);
    };
  }, []);
  const offerSelection = () => {
    if (selectedAll.current) return;
    // Typing a question in the menu offered on the words: the selection goes, the menu stays.
    if ((document.activeElement as HTMLElement | null)?.closest?.(".descend-wrap")) return;
    const sel = window.getSelection();
    const text = sel ? selectedText(sel).replace(/\s+/g, " ").trim() : "";
    const el = ref.current;
    if (!sel || !text || !el || sel.rangeCount === 0 || !inText(sel.anchorNode) || !inText(sel.focusNode)) {
      // A marked word just tapped opened its menu with no selection; the tap's own selection change, reported a moment
      // later on a phone, isn't a selection gone.
      if (Date.now() - tappedAt.current > 1000) setPicked(null);
      return;
    }
    const node = sel.anchorNode instanceof Element ? sel.anchorNode : sel.anchorNode?.parentElement;
    pick(text, sel.getRangeAt(0).getBoundingClientRect(), node);
  };
  offerRef.current = offerSelection;

  /** Offers to explain some words, with a button just under where they sit. */
  const pick = (text: string, r: DOMRect, node: Element | null | undefined, plain?: string) => {
    const el = ref.current;
    if (!el) return;
    const box = el.getBoundingClientRect();
    const scale = box.height / el.offsetHeight || 1;
    // The line the words sit in tells the librarian what they refer to.
    const line = node?.closest(".sem-step, .sem-desc, .sem-part, .sem-together, .sem-aside, .facet p, .chat-text, .source-para, .register-banner");
    const context = (line ? textWithTex(line) : "").replace(/\s+/g, " ").trim().slice(0, 500);
    // Under the start of the words (kept inside the card by the button itself, once it's drawn).
    // Which piece of the card the words are in, so the mark goes there and nowhere else.
    const key = node?.closest<HTMLElement>("[data-a]")?.dataset.a;
    const piece = key && MARK_PIECE.test(key) ? key : undefined;
    // Words in a piece that can grow: what grows from them is offered there too, a card of their own among it.
    const host = node?.closest<HTMLElement>("[data-x], [data-a]");
    const growAt = host?.querySelector(":scope > .grow, :scope > .from-page > .grow") ? (host.dataset.x ?? host.dataset.a) : undefined;
    setPicked({ text: text.slice(0, 200), whole: text.slice(0, 2000), context, top: (r.bottom - box.top) / scale + 10, left: Math.max(16, (r.left - box.left) / scale - 10), clientY: r.top, plain, piece, growAt });
  };

  // Words picked to explain somewhere else that shows this card (the phone's reader): explained as if
  // selected here, with the line they're in for context, landing on the canvas as usual.
  const descendRef = useRef(props.onDescend);
  descendRef.current = props.onDescend;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const asked = (e: Event) => {
      const text = (e as CustomEvent<{ text: string }>).detail?.text?.trim();
      const node = e.target instanceof Element ? e.target : null;
      if (!text || !node) return;
      e.stopPropagation();
      const line = node.closest(".sem-step, .sem-desc, .sem-part, .sem-together, .sem-aside, .facet p, .chat-text, .source-para, .register-banner");
      const context = (line ? textWithTex(line) : "").replace(/\s+/g, " ").trim().slice(0, 500);
      const key = node.closest<HTMLElement>("[data-a]")?.dataset.a;
      descendRef.current(text.slice(0, 200), context, node.getBoundingClientRect().top, key && MARK_PIECE.test(key) ? key : undefined);
    };
    el.addEventListener(EXPLAIN_EVENT, asked);
    return () => el.removeEventListener(EXPLAIN_EVENT, asked);
  }, []);

  // A marked word tapped in the phone's reader: its menu, as a tap here gives, shown there at the word.
  const pickRef = useRef(pick);
  pickRef.current = pick;
  const glossaryRef = useRef(props.glossary);
  glossaryRef.current = props.glossary;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const asked = (e: Event) => {
      const t = e.target instanceof HTMLElement ? e.target.closest<HTMLElement>(".sem-term, .sem-standin, .glossed") : null;
      const d = (e as CustomEvent<{ host: HTMLElement; top: number; left: number }>).detail;
      e.stopPropagation();
      // Tapped elsewhere in the reader, or it closed: a menu shown there goes.
      if (!t || !d?.host) {
        setGloss((g) => (g?.host ? null : g));
        return setPicked((p) => (p?.host ? null : p));
      }
      // A word in the glossary: what it means, there at the word, as a tap here shows.
      if (t.classList.contains("glossed")) {
        const found = glossaryRef.current?.get(t.dataset.gloss ?? "");
        setPicked((p) => (p?.host ? null : p));
        if (found) setGloss({ text: found.text, means: found.means, top: d.top, left: d.left, host: d.host });
        return;
      }
      const text = (t.dataset.explain ?? t.textContent ?? "").trim();
      if (!text) return;
      pickRef.current(text, t.getBoundingClientRect(), t, t.dataset.plain);
      setPicked((p) => p && { ...p, host: d.host, top: d.top, left: d.left });
    };
    el.addEventListener(PICK_EVENT, asked);
    return () => el.removeEventListener(PICK_EVENT, asked);
  }, []);

  // A line tapped in the phone's reader asks to grow from it, as its + here would.
  const growRef = useRef(props.onGrow);
  growRef.current = props.onGrow;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const asked = (e: Event) => {
      const node = e.target instanceof HTMLElement ? e.target : null;
      const at = node?.dataset.a ?? node?.dataset.x;
      if (!at) return;
      e.stopPropagation();
      growRef.current({ at, ...(e as CustomEvent<Omit<GrowRequest, "at">>).detail });
    };
    el.addEventListener(GROW_EVENT, asked);
    return () => el.removeEventListener(GROW_EVENT, asked);
  }, []);

  /** The card that already explains these words, if there is one. */
  const haveCard = (words: string) => props.explained.find((m) => m.id && same(m.text) === same(words))?.id;
  /** The card that already explains a term's words (or, for a stand-in, the term it stands for). */
  const same = (a: string) => a.replace(/\s+/g, " ").trim().toLowerCase();
  const cardFor = (t: HTMLElement) => {
    const words = [t.dataset.explain, t.dataset.plain, t.textContent].filter((w): w is string => !!w?.trim()).map(same);
    return props.explained.find((m) => m.id && words.includes(same(m.text)))?.id;
  };

  // A click on a marked term (or a stand-in) offers to explain it, without having to select it.
  const onClick = (e: React.MouseEvent) => {
    // Marked words go to the card that explains them.
    const linked = window.getSelection()?.isCollapsed !== false ? linkAt(card.id, e.clientX, e.clientY) : undefined;
    if (linked) {
      e.stopPropagation();
      setPicked(null);
      props.onFocus(linked);
      return;
    }
    const g = (e.target as HTMLElement).closest<HTMLElement>(".glossed");
    const found = g && window.getSelection()?.isCollapsed !== false ? props.glossary?.get(g.dataset.gloss ?? "") : undefined;
    if (g && found && ref.current) {
      e.stopPropagation();
      setPicked(null);
      const box = ref.current.getBoundingClientRect();
      const scale = box.height / ref.current.offsetHeight || 1;
      const r = g.getBoundingClientRect();
      setGloss({ text: found.text, means: found.means, top: (r.bottom - box.top) / scale + 10, left: Math.max(16, (r.left - box.left) / scale - 10) });
      return;
    }
    const t = (e.target as HTMLElement).closest<HTMLElement>(".sem-term, .sem-standin");
    if (!t || !inText(t) || !window.getSelection()?.isCollapsed) return;
    const text = t.dataset.explain ?? t.textContent ?? "";
    // A term that already has a card, wherever else in this card it was selected: go to that card.
    const has = cardFor(t);
    if (has) {
      e.stopPropagation();
      setPicked(null);
      props.onFocus(has);
      return;
    }
    if (text.trim()) (tappedAt.current = Date.now()), pick(text.trim(), t.getBoundingClientRect(), t, t.dataset.plain);
  };

  const sources = card.sources ?? [];
  const emph = card.emphasis?.marks;
  // The + on a piece offers a note of your own about it, as picked words do.
  const noteOnPiece = (key: string) => (props.onNoteOn ? (words: string, y: number) => props.onNoteOn!(words, MARK_PIECE.test(key) ? key : undefined, y) : undefined);
  const busy = card.stage !== "done" && card.stage !== "failed";

  const bare = Boolean(props.bare) && !textMode && !props.maximized;
  bareRef.current = bare;
  const page = (
    <div
      ref={ref}
      data-card-id={props.copy ? undefined : card.id}
      className={`card-item ${props.miniature ? "has-mini" : ""} ${onLink ? "on-link" : ""} ${props.farOut ? "far-out" : ""} ${bare ? "bare" : ""} ${props.lit ? "lit" : ""} ${props.moving ? "moving" : ""} ${props.linking ? "link-target" : ""} ${card.relates ? "relation" : ""} ${props.selected ? "selected" : ""} ${props.resizeArmed ? "resize-armed" : ""}`}
      data-tint={card.tint ?? undefined}
      style={{ left: card.x, top: card.y, width: card.w, zIndex: props.moving ? 100000 : props.z, ...(bare ? { height: props.bare!.h } : {}) }}
      onPointerEnter={() => props.onHover(true)}
      onPointerLeave={(e) => {
        props.onHover(false);
        // Not while a button is held: a selection of words may run past the card's edge.
        if (e.buttons === 0) setTextMode(false);
      }}
      onMouseUp={onMouseUp}
      onClick={onClick}
      // Over marked words, the pointer says they lead somewhere.
      onMouseMove={(e) => {
        const term = (e.target as HTMLElement).closest<HTMLElement>(".sem-term, .sem-standin");
        const on = !!linkAt(card.id, e.clientX, e.clientY) || !!(term && cardFor(term));
        if (on !== onLink) setOnLink(on);
      }}
      title={onLink ? "Explained on its own card: click to go to it" : undefined}
      // The card's padding is a handle too, so there's always somewhere to grab.
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) props.onGrab(e);
      }}
    >
      {!bare && (
      <>
      <div
        className="card-head"
        title="Drag to move this card and the cards below it"
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest("button, a")) return;
          props.onGrab(e);
        }}
      >
        {/* The controls on the top row; the title on its own row under them. */}
        <div className="card-head-main">
        <span className="card-tools">
        <HeadTools
          id={card.id}
          noun="card"
          collapsed={card.collapsed}
          foldTitle={card.collapsed ? "Expand this card and the cards below it" : "Collapse this card and the cards below it"}
          bookmarked={card.bookmarked}
          tint={card.tint ?? undefined}
          // What the card shows: on its Page tab, the page's own words (a video's transcript), not its shapes.
          copy={() =>
            card.origin && card.stage === "done" && !showShapes && card.pageText
              ? `# ${card.subject ?? card.origin.title}\n\n${card.origin.kind === "page" ? `${card.origin.url}\n\n` : ""}${card.pageText.trim()}\n`
              : cardMarkdown(card, card.relates ? RELATION_LABELS[card.relKind ?? "relates"] : undefined)
          }
          onToggleCollapse={props.onToggleCollapse}
          onBookmark={props.onBookmark}
          onTint={props.onTint}
          maximized={props.maximized}
          onMaximize={props.onMaximize}
          extra={
            <>
        {props.onMap && (
          <button
            type="button"
            className={`icon-btn card-map-btn${props.mapped ? " on" : ""}`}
            title={props.mapped ? "Go to its map" : "Map this card"}
            aria-label={props.mapped ? "Its map" : "Map it"}
            onClick={props.onMap}
          >
            <i className="bi bi-diagram-3" aria-hidden />
            <span className="menu-word">{props.mapped ? "Its map" : "Map it"}</span>
          </button>
        )}
        {props.onRedo && (
          <span className="redo-wrap">
            {/* While it's being written (or rewritten, into another form, say), it stays where it is, unavailable, and says why. */}
            <button
              type="button"
              className={`icon-btn card-redo-btn${confirmRedo ? " on" : ""}`}
              title={card.stage === "done" || card.stage === "failed" ? "Rewrite this card" : "Rewriting…"}
              aria-label={card.stage === "done" || card.stage === "failed" ? "Redo" : "Rewriting"}
              aria-expanded={confirmRedo}
              disabled={card.stage !== "done" && card.stage !== "failed"}
              onClick={() => (setAsks({}), setThinkTo(undefined), setConfirmRedo(!confirmRedo))}
            >
              <i className="bi bi-arrow-repeat" aria-hidden />
              <span className="menu-word">Redo</span>
            </button>
            {confirmRedo && (
              <form
                className="redo-confirm"
                role="dialog"
                aria-label="Rewrite this card"
                onPointerDown={(e) => e.stopPropagation()}
                onSubmit={(e) => {
                  e.preventDefault();
                  const how = new FormData(e.currentTarget).get("how");
                  setConfirmRedo(false);
                  const typed = typeof how === "string" ? how.trim() : "";
                  const each = [...(card.levels ? soFar(asks, card.levels).split(", ").filter(Boolean) : []), ...(typed ? [typed] : [])];
                  props.onRedo!([card.levels ? askedInWords(asks, card.levels) : "", typed].filter(Boolean).join("; "), [card.levels ? soFar(asks, card.levels) : "", typed].filter(Boolean).join("; "), each, thinkTo);
                }}
              >
                <label htmlFor={`redo-how-${card.id}`}>How should this be rewritten?</label>
                {card.levels ? (
                  <QualityMeters now={card.levels} was={card.levelsWas} asks={asks} setAsks={setAsks} />
                ) : card.sem ? (
                  // The four meters wait on its reading: say so rather than leave them out.
                  <span className="muted small quality-pending">{card.measuring || card.shaping === "working" ? "Measuring how it reads…" : "Couldn't measure how it reads; it's tried again when this canvas next opens."}</span>
                ) : card.shaping === "working" ? (
                  <span className="muted small quality-pending">Measuring how it reads once its shapes are drawn…</span>
                ) : null}
                <ThinkingMeter at={thinkingNow} to={thinkTo} setTo={setThinkTo} />
                <SoFar asks={asks} now={card.levels} thinking={{ at: thinkingNow, to: thinkTo }} />
                <input id={`redo-how-${card.id}`} name="how" autoFocus placeholder={card.levels ? "Anything else? Without assuming calculus…" : "Less jargon, more succinct, without assuming calculus…"} onKeyDown={(e) => e.key === "Escape" && setConfirmRedo(false)} />
                <span className="redo-confirm-actions">
                  <button type="button" className="secondary" onClick={() => setConfirmRedo(false)}>
                    Cancel
                  </button>
                  <button type="submit" className="danger">
                    Rewrite
                  </button>
                </span>
              </form>
            )}
          </span>
        )}
            {/* Beside redo: how it reads, the rewrite box's meters in miniature; opens it. */}
            {/* While it's rewritten, the readings it had stay, breathing: this is what's being worked on. */}
            {props.onRedo && (
              <QualityGlyph
                l={card.levels ?? card.levelsWas}
                thinking={card.thinking}
                working={card.stage !== "done" && card.stage !== "failed"}
                measuring={!!card.measuring || card.shaping === "working"}
                onOpen={() => (setAsks({}), setThinkTo(undefined), setConfirmRedo(true))}
              />
            )}
            {/* Every change to it, in one place: each earlier version, to bring back (the user, 2027-01-01: "a unified button in the header"). */}
            {(card.stage === "done" || card.stage === "failed") && ((card.sem && card.versions?.some((v) => v.sem)) || card.replaced) && (
              <CardHistory card={card} onBack={props.onVersionBack} onObjectBack={props.onObjectBack} />
            )}
            </>
          }
        />
        </span>
        {/* With a Sem, the subject is drawn as the diagram's document title instead, unless collapsed. */}
        <h3 title={props.miniature ? (card.subject ?? undefined) : undefined} className={props.peek ? "peek" : undefined}>{props.peek ? props.peek : showShapes && card.sem && !card.collapsed ? "" : (card.subject ?? (card.stage === "reading" ? "…" : "Explanation"))}</h3>
        </div>
        {/* In the panel, × closes the panel, as it would a window: the card stays on the canvas. */}
        {props.maximized ? (
          <CloseButton onClick={() => props.onMaximize?.()} label="Close the panel" title="Close the panel (Esc)" />
        ) : (
          <ActionButton kind="remove" title="Remove this card and the cards below it (Ctrl+Z brings it back)" label="Remove this card" onClick={props.onRemove} />
        )}
      </div>
      {card.collapsed && props.miniature ? (
        <div className="mini-frame" title={props.foldedCount ? `${props.foldedCount} ${props.foldedCount === 1 ? "card" : "cards"} folded below; zoom in to read them` : "Zoom in to read it"}>
          {props.miniature}
        </div>
      ) : card.collapsed ? (
        <p className="folded-count">
          {props.foldedCount ? `${props.foldedCount} ${props.foldedCount === 1 ? "card" : "cards"} folded below` : "Collapsed"}
          {busy ? ` · ${stageText(card)}` : ""}
        </p>
      ) : (
      <div className="card-body">
      {/* What this card is about, said plainly and big enough to see at a glance. */}
      {(card.selection || card.transcription) && (
        <div className="asked">
          <span className="asked-label">{card.branch === "method" ? "One way to answer it" : card.branch === "sum" ? "What they add up to" : card.selection ? "You selected" : "Your box reads"}</span>
          <div className="asked-text">{card.selection ? withMath(card.selection) : transcription(card.transcription!)}</div>
        </div>
      )}
      {card.errand && <ErrandView errand={card.errand} />}
      {props.relatesNames && (
        <div className="relation-banner">
          <RelationAsked card={card} names={props.relatesNames} />
        </div>
      )}
      {/* Whether the selected words are a strict term or used loosely: from the outside you can't tell, and it's crucial
          to know (AXIOMS 37). */}
      {card.register && (
        <div ref={bannerRef}>
          <RegisterBanner note={card.register} />
        </div>
      )}

      {card.clarify && card.stage === "asking" && <AskView clarify={card.clarify} onAnswer={props.onAnswer} />}
      {/* Their answer, tapped: the question again, to answer it differently; the card is written again from it. */}
      {card.clarify && reanswer && card.stage !== "asking" && (
        <AskView clarify={card.clarify} initial={card.clarify.answer} onAnswer={(a) => (setReanswer(false), props.onAnswer(a, true))} onCancel={() => setReanswer(false)} />
      )}
      {/* What the reader did, in their terms: after a rewrite, what they asked for it; otherwise what they answered. */}
      {card.rewriteSaid ? (
        <RewriteAsked card={card} />
      ) : (
        card.clarify?.answer &&
        card.stage !== "asking" &&
        !reanswer && (
          <p className="small muted told">
            {/* While it's being written too: the wrong option picked can be changed before it's done. */}
            <button type="button" className="link told-again" title="Answer the question again, and have this card written from your new answer" onClick={() => setReanswer(true)}>
              You told the librarian: {card.clarify.answer}
            </button>
          </p>
        )
      )}
      {/* What the librarian decided to read besides the page before drawing it, and why: never a silent wait. */}
      {card.prepared?.status === "working" && (
        <p className="muted card-stage">
          <span className="spinner" /> Deciding what else to read first…
        </p>
      )}
      {/* What else was read for it, if anything: just the pages. Why it chose them is the model's reasoning, kept, not shown. */}
      {card.prepared?.status === "done" && card.prepared.read?.length ? (
        <p className="small muted prepared">
          Also read:{" "}
          {card.prepared.read.map((r, k) => (
            <Fragment key={r.url}>
              {k > 0 && ", "}
              <a href={r.url} target="_blank" rel="noreferrer" onPointerDown={(e) => e.stopPropagation()}>
                {r.title}
              </a>
            </Fragment>
          ))}
          .
        </p>
      ) : null}
      {card.mathFixing && card.stage === "done" && (
        <p className="muted card-stage">
          <span className="spinner" /> Fixing any math syntax issues…
        </p>
      )}
      {busy && card.stage !== "asking" && (
        <p className="muted card-stage">
          <span className="spinner" /> {card.origin?.kind === "page" ? (card.origin.doc ? "Reading the PDF…" : card.gdoc ? "Reading the Google Doc…" : "Reading the page…") : stageText(card)}
          {card.progress && (
            <span className="card-progress">
              {card.progress.tokens > 0 && `${card.progress.tokens.toLocaleString()} tokens · `}
              <Elapsed ms={card.progress.ms} /> s
            </span>
          )}
        </p>
      )}
      {card.stage === "failed" && (
        <div className="card-error">
          <div className="fail small">
            {card.error ? <ProblemText text={card.error} /> : "Something went wrong."}
            <RetryNote card={card} />
          </div>
          <button type="button" className="secondary" onClick={props.onRetry} title={card.retryAt ? "Try again now, without waiting" : "Try again"}>
            ↻ {card.retryAt ? "Retry now" : "Retry"}
          </button>
        </div>
      )}

      <div ref={explainRef} className="card-explanation">
      {props.onCheck && <CheckMarks checks={card.checks} root={explainRef} render={withMath} onAct={props.onCheck} />}
      {card.gdoc && props.onGdocCheck && props.onGdocDraft && props.onGdocWrite && (
        <GdocBar card={card} onCheck={props.onGdocCheck} onDraft={props.onGdocDraft} onWrite={props.onGdocWrite} onRedraw={props.onRetry} />
      )}
      {pageCard && (
        <div className="view-switch" onPointerDown={(e) => e.stopPropagation()}>
          <button type="button" className={view === "shapes" ? "on" : ""} disabled={!card.sem && !hasSections} onClick={() => setView("shapes")}>
            Shapes
          </button>
          <button type="button" className={view === "page" ? "on" : ""} onClick={() => (setPageAt(null), setView("page"))}>
            Page
          </button>
          {card.shaping === "working" && (
            <span className="muted small">
              <span className="spinner" /> Drawing the page's shapes…
            </span>
          )}
          {card.shaping === "failed" && (
            <>
              <span className="fail small">Couldn't draw its shapes{card.shapingError ? `: ${card.shapingError}` : ""}.</span>
              {props.onReshape && (
                <button type="button" className="secondary small" onClick={props.onReshape}>
                  ↻ Try again
                </button>
              )}
            </>
          )}
        </div>
      )}
      {card.origin && card.stage === "done" && !showShapes && (
        <SourceView card={card} at={pageAt} onReread={props.onRetry} onShowPiece={(key) => (setView("shapes"), setFlash(key))} />
      )}
      {card.objectKind === "notebook" ? (
        <NotebookCard card={card} onOpen={props.onOpenNotebook} />
      ) : (
        card.object && <ObjectView card={card} onSplitCluster={props.onSplitCluster} onRepairPicture={props.onRepairPicture} onAddPaper={props.onAddPaper} onExplain={props.onDescend} onAddLink={props.onAddLink} onPlayVideo={props.onPlayVideo} onPlaceImage={props.onPlaceImage} />
      )}
      {card.work?.lines && <WorkView work={card.work} done={card.stage === "done"} onExplain={(name, context, y) => void props.onDescend(name, context, y)} onAsk={props.onAsk} />}
      {showShapes && card.sem && (card.sem.shape === "brief" ? card.expanding : !!card.sem.brief) && (
        <div className="view-switch depth-switch" role="tablist" onPointerDown={(e) => e.stopPropagation()}>
          <button type="button" role="tab" aria-selected={depth === "simple"} className={depth === "simple" ? "on" : ""} onClick={() => setDepth("simple")}>
            Simple
          </button>
          <button type="button" role="tab" aria-selected={depth === "complete"} className={depth === "complete" ? "on" : ""} disabled={card.sem.shape === "brief"} onClick={() => setDepth("complete")}>
            Complete
          </button>
          {card.expanding && (
            <span className="muted small">
              <span className="spinner" /> Writing it…
            </span>
          )}
        </div>
      )}
      {showShapes && card.sem && (card.sem.shape === "brief" || (card.sem.brief && depth === "simple")) && briefAnswer(true)}
      {showShapes && card.sem && card.sem.shape !== "brief" && !(card.sem.brief && depth === "simple") && (
        <SemShapes
          title={card.subject ?? "Explanation"}
          sem={card.sem}
          render={(t) => withRegister(t, card.sem!, sources, emph, props.glossary)}
          onTitlePointerDown={props.onGrab}
          labels={pageCard ? { here: "Where the page goes" } : card.sem?.from ? fromLabels(card.sem.from) : card.outside?.line ? OUTSIDE_LABELS : card.flow ? { here: "How it unfolds" } : card.relates ? RELATION_LABELS[card.relKind ?? "relates"] : undefined}
          layout={card.relates ? RELATION_LAYOUT[card.relKind ?? "relates"] : undefined}
          sides={props.relatesNames}
          head={(key) => <GrowButton at={key} onGrow={props.onGrow} title="Grow more here" below={false} onNote={noteOnPiece(key)} />}
          belowParts={(key, name) => (
            <Grown ext={card.ext ?? []} at={key} from={name} render={(t) => withRegister(t, card.sem!, sources, emph, props.glossary)} onGrow={props.onGrow} onRemove={props.onUngrow} onShow={props.onFocus} />
          )}
          extra={(key) => (
            <>
              {/* Its own words first, on its line: what grows from it comes after. The + hangs past the ¶ when
                  there is one, rather than over it. */}
              {pageCard && card.anchors?.[key]?.length ? (
                <FromPage card={card} anchorKey={key} onOpenPage={openPageAt} grow={!key.startsWith("cat-") && <GrowButton at={key} onGrow={props.onGrow} onNote={noteOnPiece(key)} />} />
              ) : (
                !key.startsWith("cat-") && <GrowButton at={key} onGrow={props.onGrow} onNote={noteOnPiece(key)} />
              )}
              {/* A part's box is narrow: what grows from it is drawn under the row instead (belowParts). */}
              {!key.startsWith("part-") && (
                <Grown ext={card.ext ?? []} at={key} render={(t) => withRegister(t, card.sem!, sources, emph, props.glossary)} onGrow={props.onGrow} onRemove={props.onUngrow} onShow={props.onFocus} />
              )}
              {pageCard && <PageFigures card={card} anchorKey={key} onFigureBox={props.onFigureBox} />}
              {looksShown.has(key) && card.looks?.[key] && props.lookImage && (
                <Look image={props.lookImage} rect={card.looks[key]} onPeek={(on) => props.onPeek?.(on ? { imageId: props.lookImage!.id, rect: card.looks![key] } : null)} />
              )}
            </>
          )}
        />
      )}
      {showShapes && hasSections && (
        <RetrySections.Provider value={props.onRetrySections ?? null}>
        <PageSections card={card} render={(t) => (card.sem ? withRegister(t, card.sem, sources, emph, props.glossary) : withMath(t))} onGrow={props.onGrow} onRemove={props.onUngrow} onShow={props.onFocus} onOpenPage={openPageAt} onDocPage={props.onDocPage} references={props.references} onAddLink={props.onAddLink} onFigureBox={props.onFigureBox} onTakeOut={(thing, box, x, y) => void props.onDescend(thing, box, y, undefined, x)} />
        </RetrySections.Provider>
      )}

      {/* The other form, said plainly: a category card for a kind of thing, or the idea explained. */}
      {props.onSwitchForm && card.sem && card.stage === "done" && !card.origin && !card.objectKind && !card.relates && !card.outside && (!card.sem.shape || card.sem.shape === "concept" || card.sem.shape === "kind") && (
        <div className="card-form-switch">
          <button type="button" className="link small" onClick={() => props.onSwitchForm!(card.sem!.shape === "kind" ? "idea" : "kind")}>
            {card.sem.shape === "kind" ? "Make it an idea card instead" : "Make it a category card instead"}
          </button>
        </div>
      )}

      {!card.sem &&
        card.facets &&
        FACETS.map(([key, label]) =>
          card.facets![key] ? (
            <section key={key} className="facet">
              <h4>{label}</h4>
              <p>{withCitations(card.facets![key], sources)}</p>
            </section>
          ) : null,
        )}
      </div>

      {/* On Simple, where it's taught and the pages found start folded away; Complete shows them open. */}
      {(() => {
        const more = (
          <>
          {card.taught && card.taught.length > 0 && <Taught sightings={card.taught} />}
    
          {sources.length > 0 && (
            <FoundList sources={sources} onAddLink={props.onAddLink} />
          )}
          </>
        );
        const simple = card.sem && (card.sem.shape === "brief" || (card.sem.brief && depth === "simple"));
        const any = (card.taught?.length ?? 0) > 0 || sources.length > 0;
        return simple && any ? (
          <details className="simple-more">
            <summary className="muted small">Where it's taught, and the pages found</summary>
            {more}
          </details>
        ) : (
          more
        );
      })()}

      <div ref={chatRef}>
        <ChatBox card={card} sources={sources} onAsk={props.onAsk} onFocus={props.onFocus} onStop={props.onStop} openedWorking={props.openedWorking} onRetry={props.onChatRetry} onEdit={props.onChatEdit} />
      </div>
      </div>
      )}
      </>
      )}

      {/* The right edge, and a grip at the bottom-right corner, drag the card wider. */}
      {props.farOut && !textMode && (
        // Above the card's words, under its circles and width grip (those stay usable at any zoom).
        <div className="far-box" aria-hidden>
          <div className="far-move" title="Drag to move this card and the cards below it; click to read it in the panel (Shift-click to pick it)" onPointerDown={props.onGrab}>
            {/* Which card this is, readable at this zoom: the words below it are not. */}
            <div className="far-title">{withMath(card.subject ?? card.origin?.title ?? card.selection ?? "…")}</div>
            <span>Move</span>
          </div>
          {/* Bare (its words aren't built, and couldn't be read at this zoom anyway): no Select text; Move is the whole card. */}
          {!bare && (
          <div
            className="far-text"
            title="Select this card's words (to copy them; drag to change what's selected)"
            onPointerDown={(e) => {
              e.stopPropagation();
              e.preventDefault();
              setTextMode(true);
              selectAllWords();
            }}
          >
            <span>Select text</span>
          </div>
          )}
        </div>
      )}
      <div className="card-resize" title="Drag to make this card wider or narrower" onPointerDown={props.onResize} />
      <div className="card-resize-grip" title="Drag to make this card wider or narrower" onPointerDown={props.onResize} />
      {/* One circle, on the right: drag it to another card to ask how the two relate. */}
      {(["right"] as const).map((side) => (
        <div
          key={side}
          className={`port port-${side}`}
          title="Drag to another card to ask how the two are related"
          onPointerDown={(e) => props.onPortDown(side, e)}
        />
      ))}

      {live.map((x) => {
        const stage = x.cardId ? props.childStages[x.cardId] : undefined;
        return (
          <button
            type="button"
            key={x.key}
            className="descend sent"
            ref={keepInside}
            style={{ top: x.top, left: x.left }}
            role="status"
            title={x.cardId ? "Show the new card" : undefined}
            onClick={() => x.cardId && props.onFocus(x.cardId)}
          >
            <span className="spinner" /> <b>“{x.text.length > 40 && !/\\[(\[]|\$/.test(x.text) ? `${x.text.slice(0, 40)}…` : withMath(x.text)}”</b>
            {stage ? STAGE_TEXT[stage] : "Starting a new card…"}
            {x.cardId && <span className="sent-go">Show ↗</span>}
          </button>
        );
      })}
      {gloss && portalTo(gloss.host, (
        <div className="gloss-pop" role="dialog" aria-label={`What “${gloss.text}” means`} style={{ top: gloss.top, left: gloss.left }} onPointerDown={(e) => e.stopPropagation()} ref={keepOnScreen}>
          <b>{withMath(gloss.text)}</b>
          {gloss.means ? (
            <p>{withMath(gloss.means)}</p>
          ) : gloss.failed ? (
            <p className="fail small">Couldn't define it just now. Try again?</p>
          ) : (
            <p className="muted">
              <span className="spinner" /> Defining it…
            </p>
          )}
          {gloss.means &&
            (props.onOpenGlossary ? (
              <button type="button" className="link small gloss-open" onClick={() => (props.onOpenGlossary!(gloss.text), setGloss(null))}>
                In the glossary
              </button>
            ) : (
              <span className="muted small">In the glossary</span>
            ))}
        </div>
      ))}
      {picked && portalTo(picked.host, (
        // A stand-in shows its plain words above the offer to explain the real term. Tapped in the phone's reader,
        // it's shown there, at the word.
        <div key={`${picked.top}:${picked.left}`} className="descend-wrap" ref={keepInside} style={{ top: picked.top, left: picked.left }}>
          {picked.plain && <div className="descend-plain">“{picked.plain}”</div>}
          {(() => {
            const goTo = () => {
              const id = haveCard(picked.text)!;
              setPicked(null);
              window.getSelection()?.removeAllRanges();
              props.onFocus(id);
            };
            const explain = () => {
              const key = Date.now() + Math.random();
              setSent((all) => [...all, { key, text: picked.text, top: picked.top, left: picked.left }]);
              void props
                .onDescend(picked.text, picked.context, picked.clientY, picked.piece)
                .then((cardId) => setSent((all) => (cardId ? all.map((x) => (x.key === key ? { ...x, cardId } : x)) : all.filter((x) => x.key !== key))));
              setPicked(null);
              window.getSelection()?.removeAllRanges();
            };
            // Highlighting and notes are the reader's own, for themselves: nothing is asked of the model.
            const lit = (card.highlights ?? []).find((h) => same(h.text).includes(same(picked.whole)));
            const highlight = () => {
              const all = card.highlights ?? [];
              props.onHighlights?.(lit ? all.filter((h) => h !== lit) : [...all, { text: picked.whole, ...(picked.piece ? { piece: picked.piece } : {}) }]);
              setPicked(null);
              window.getSelection()?.removeAllRanges();
            };
            const define = () => {
              const at = { text: picked.text, top: picked.top, left: picked.left };
              setGloss(at);
              void props
                .onDefine?.(picked.text, picked.context, picked.piece)
                .then((means) => setGloss((g) => (g?.text === at.text ? { ...at, means } : g)))
                .catch(() => setGloss((g) => (g?.text === at.text ? { ...at, failed: true } : g)));
              setPicked(null);
              window.getSelection()?.removeAllRanges();
            };
            const note = () => {
              props.onNoteOn?.(picked.whole, picked.piece, picked.clientY);
              setPicked(null);
              window.getSelection()?.removeAllRanges();
            };
            const mine = (cls?: string) => (
              <>
                {props.onDefine && (
                  <button type="button" role="menuitem" className={cls} title="What these words mean, as they're used here: kept in the canvas's glossary" onMouseDown={(e) => e.preventDefault()} onClick={define}>
                    <DefineIcon />
                    Define
                  </button>
                )}
                {props.onHighlights && (
                  <button type="button" role="menuitem" className={cls} title={lit ? "Take the highlight off these words" : "Highlight these words, for yourself"} onMouseDown={(e) => e.preventDefault()} onClick={highlight}>
                    <HighlightIcon />
                    {lit ? "Remove highlight" : "Highlight"}
                  </button>
                )}
                {props.onNoteOn && (
                  <button type="button" role="menuitem" className={cls} title="Leave a note about these words" onMouseDown={(e) => e.preventDefault()} onClick={note}>
                    <NoteIcon />
                    Note
                  </button>
                )}
              </>
            );
            if (picked.growAt) {
              const at = picked.growAt;
              // One menu for what to do with the words: grow something from them right here, or give them a card.
              return (
                <GrowMenu
                  focus={picked.text}
                  autoFocus={false}
                  shapes={false}
                  render={(t) => (card.sem ? withRegister(t, card.sem, sources, emph, props.glossary) : withMath(t))}
                  onGrow={(r) => {
                    props.onGrow({ at, focus: picked.text, ...r });
                    setPicked(null);
                    window.getSelection()?.removeAllRanges();
                  }}
                  // A question about the words goes to the card's conversation, at its foot.
                  onAsk={(q) => {
                    props.onAsk(`About “${picked.text}”: ${q}`);
                    setPicked(null);
                    window.getSelection()?.removeAllRanges();
                  }}
                  lead={
                    <>
                      {haveCard(picked.text) ? (
                        <button type="button" role="menuitem" title="These words have a card: go to it" onMouseDown={(e) => e.preventDefault()} onClick={goTo}>
                          <GoToCardIcon />
                          Go to its card
                        </button>
                      ) : (
                        <button type="button" role="menuitem" title="Explain these words on a card of their own" onMouseDown={(e) => e.preventDefault()} onClick={explain}>
                          <AddCardIcon />
                          Explain
                        </button>
                      )}
                      {mine()}
                    </>
                  }
                />
              );
            }
            return (
              <div className="descend-row">
                {/* What it does: makes a card on the words, or goes to the one they have. Drawn like the choices beside it. */}
                {haveCard(picked.text) ? (
                  <button type="button" role="menuitem" className="descend secondary descend-mine" title="These words have a card: go to it" onMouseDown={(e) => e.preventDefault()} onClick={goTo}>
                    <GoToCardIcon />
                    Go to its card
                  </button>
                ) : (
                  <button type="button" role="menuitem" className="descend secondary descend-mine" title="Explain these words on a card of their own" onMouseDown={(e) => e.preventDefault()} onClick={explain}>
                    <AddCardIcon />
                    Explain
                  </button>
                )}
                {mine("descend secondary descend-mine")}
              </div>
            );
          })()}
        </div>
      ))}
    </div>
  );
  return props.maximized ? (
    <>
      <PanelSpot x={card.x} y={card.y} w={card.w} h={props.spotH || lastH.current} z={props.z} title={card.subject ?? card.selection ?? "Card"} onGrab={props.onSpotGrab} />
      <MaxPage title={card.subject ?? "Card"} onRestore={props.onMaximize}>
        {page}
      </MaxPage>
    </>
  ) : (
    page
  );
}

/** Where something open in the panel sits on the canvas: marked, the way a map marks the place you picked. */
export function PanelSpot({ x, y, w, h, z, title, onGrab }: { x: number; y: number; w: number; h: number; z?: number; title: string; onGrab?: (e: React.PointerEvent) => void }) {
  // Dragged, it moves what's in the panel, as dragging that would.
  return (
    <div className={`panel-spot${onGrab ? " movable" : ""}`} style={{ left: x, top: y, width: w, height: Math.max(h, 80), zIndex: z }} aria-hidden onPointerDown={onGrab}>
      <span className="panel-spot-title">{title}</span>
    </div>
  );
}

/**
 * The panel: something on the canvas read as a page, on a layer above the canvas, the way a map app shows a
 * place's details beside the map. The canvas stays live beside it (below it on a phone): move around it, and
 * pick something else to read it here instead. Everything on the page still works.
 */
const PANEL_KEY = "saseo.panelWidth";
const PANEL_MIN = 320;
/** The widest the panel goes: the whole window. */
const panelMax = () => Math.max(PANEL_MIN, innerWidth);
/** The panel's width as dragged, remembered on this browser; none until it's dragged. */
let panelSet: number | null = (() => {
  try {
    return Number(localStorage.getItem(PANEL_KEY)) || null;
  } catch {
    return null;
  }
})();
const applyPanel = () => {
  if (panelSet) document.documentElement.style.setProperty("--panel-w", `${Math.min(panelMax(), Math.max(PANEL_MIN, panelSet))}px`);
};
applyPanel();
/** The panel's width on a desktop: as dragged, or by default a share of the window. */
export const panelWidth = () => (panelSet ? Math.min(panelMax(), Math.max(PANEL_MIN, panelSet)) : Math.min(640, Math.max(380, innerWidth * 0.4)));

/** Full screen: the panel fills the window, the minimap over it; again, back to the width it had. */
let beforeFull: number | null = null;
/** On a phone, whether the panel's sheet is pulled up to full height, and setting it. */
const SheetTall = createContext<[boolean, (t: boolean) => void]>([false, () => {}]);
/** Whether the sheet was last left at full height: the next thing opened in the panel opens the same way. */
let sheetTall = false;
/** Pulled up further still, over the toolbar too: the whole screen. */
let sheetCover = false;

export function FullButton() {
  const [wide, setWide] = useState(() => panelWidth() >= innerWidth);
  // On a phone the panel is already the screen's width: full screen is its full height.
  const [tall, setTall] = useContext(SheetTall);
  const phone = matchMedia("(max-width: 640px)").matches;
  const full = phone ? tall : wide;
  return (
    <button
      type="button"
      className={`icon-btn full-btn${full ? " on" : ""}`}
      aria-label={full ? "Exit full screen" : "Full screen"}
      aria-pressed={full}
      title={full ? "Back to beside the canvas" : "Full screen: fill the window"}
      onClick={() => {
        if (phone) return setTall(!tall);
        if (full) {
          panelSet = beforeFull;
          if (!panelSet) document.documentElement.style.removeProperty("--panel-w");
        } else {
          beforeFull = panelSet;
          panelSet = innerWidth;
        }
        applyPanel();
        setWide(!full);
      }}
    >
      <i className={`bi ${full ? "bi-fullscreen-exit" : "bi-fullscreen"}`} aria-hidden />
    </button>
  );
}

export function MaxPage({ title, onRestore, children }: { title: string; onRestore?: () => void; children: ReactNode }) {
  const [tall, setTallHere] = useState(() => sheetTall);
  const [cover, setCoverHere] = useState(() => sheetCover);
  const setTall = (t: boolean) => {
    sheetTall = t;
    setTallHere(t);
    if (!t) setCover(false);
  };
  const setCover = (c: boolean) => {
    sheetCover = c;
    setCoverHere(c);
  };
  // Its right edge drags it wider or narrower, as a side panel in a map app does.
  const resize = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    document.body.classList.add("panel-resizing");
    const move = (m: PointerEvent) => {
      panelSet = Math.round(m.clientX);
      applyPanel();
    };
    const up = () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      document.body.classList.remove("panel-resizing");
      try {
        if (panelSet) localStorage.setItem(PANEL_KEY, String(panelSet));
      } catch {
        // Kept for this visit only.
      }
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  };
  // On a phone the panel is a sheet over the canvas. Pressing its head takes hold of it (its top edge lights up), then
  // it follows the thumb, and on letting go settles taller (dragged up) or shorter (down); down from its shortest, it closes. Heard before what's inside
  // the head, which would otherwise take the press for itself.
  const sheetDrag = (e: React.PointerEvent) => {
    const t = e.target as HTMLElement;
    if (!matchMedia("(max-width: 640px)").matches || !t.closest(".doc-head, .card-head, .ol-head") || t.closest("button, input, a, textarea, select, [contenteditable]")) return;
    e.stopPropagation();
    const el = e.currentTarget as HTMLElement;
    const y0 = e.clientY;
    const h0 = el.getBoundingClientRect().height;
    el.classList.add("sheet-held");
    const move = (m: PointerEvent) => {
      el.style.height = `${Math.max(120, Math.min(innerHeight, h0 - (m.clientY - y0)))}px`;
    };
    const up = (u: PointerEvent) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      el.classList.remove("sheet-held");
      el.style.removeProperty("height");
      sheetLetGo();
      // Cancelled: the browser took it, sliding a title along.
      if (u.type === "pointercancel") return;
      // Up: full height, or over the toolbar too if already full or let go above it. Down: a step back, or closed.
      const dy = u.clientY - y0;
      if (Math.abs(dy) < 30) return;
      const stageTop = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--stage-top")) || 0;
      if (dy < 0) {
        if (tall || u.clientY < stageTop) setCover(true);
        setTall(true);
      } else if (cover) setCover(false);
      else if (tall) setTall(false);
      else onRestore?.();
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };
  useEffect(() => {
    window.addEventListener("resize", applyPanel);
    return () => window.removeEventListener("resize", applyPanel);
  }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !(e.target as HTMLElement)?.closest?.("input, textarea, [contenteditable]")) onRestore?.();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onRestore]);
  return (
    <OnTop>
    <div className={`max-page${tall ? " tall" : ""}${tall && cover ? " cover" : ""}`} role="complementary" aria-label={title} onPointerDownCapture={sheetDrag} onPointerDown={(e) => e.stopPropagation()} onWheel={(e) => e.stopPropagation()}>
      <div className="max-page-body"><SheetTall.Provider value={[tall, setTall]}>{children}</SheetTall.Provider></div>
      <div
        className="panel-resize"
        role="separator"
        aria-orientation="vertical"
        aria-label="Panel width"
        title="Drag to make the panel wider or narrower (double-click for its usual width)"
        onPointerDown={resize}
        onDoubleClick={() => {
          panelSet = null;
          document.documentElement.style.removeProperty("--panel-w");
          try {
            localStorage.removeItem(PANEL_KEY);
          } catch {
            // Nothing kept.
          }
        }}
      />
    </div>
    </OnTop>
  );
}

/** A button placed under selected words, pulled back left if it would run past the card's edge. */
/** Drawn where it is, or in another place that shows this card (the phone's reader). */
function portalTo(host: HTMLElement | undefined, el: ReactNode) {
  return host ? createPortal(el, host) : el;
}

/** Inside the card, and inside the screen too: a card can be wider than the screen (a phone, the panel). */
function keepOnScreen(el: HTMLElement | null) {
  keepInside(el);
  if (!el) return;
  const r = el.getBoundingClientRect();
  const over = r.right - (window.innerWidth - 8);
  if (over <= 0) return;
  const scale = r.width / (el.offsetWidth || 1) || 1;
  el.style.left = `${Math.max(8, el.offsetLeft - over / scale)}px`;
}

function keepInside(el: HTMLElement | null) {
  const card = el?.offsetParent as HTMLElement | null;
  if (!el || !card) return;
  const over = el.offsetLeft + el.offsetWidth - (card.clientWidth - 16);
  if (over <= 0) return;
  const left = Math.max(16, el.offsetLeft - over);
  // A menu's caret stays on the words when the menu is pulled back.
  el.style.setProperty("--caret", `${14 + el.offsetLeft - left}px`);
  el.style.left = `${left}px`;
}

/** The card's history, from a clock in its header: each earlier version, when it was replaced and by what, to bring back. */
function CardHistory({ card, onBack, onObjectBack }: { card: CardItem; onBack?: (n: number) => void; onObjectBack?: () => void }) {
  const [open, setOpen] = useState(false);
  const kept = card.sem ? (card.versions ?? []).map((v, n) => ({ ...v, n })).filter((v) => v.sem) : [];
  const when = (at: string) => new Date(at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const count = kept.length + (card.replaced ? 1 : 0);
  return (
    <span className="redo-wrap card-history">
      <button type="button" className={`icon-btn card-history-btn${open ? " on" : ""}`} title={`Earlier versions (${count})`} aria-label="Earlier versions" aria-expanded={open} onClick={() => setOpen(!open)}>
        <i className="bi bi-clock-history" aria-hidden />
        <span className="menu-word">Earlier versions</span>
      </button>
      {open && (
        <div className="redo-confirm card-history-pop" role="dialog" aria-label="Earlier versions" onPointerDown={(e) => e.stopPropagation()} onKeyDown={(e) => e.key === "Escape" && setOpen(false)}>
          <strong>Earlier versions</strong>
          <ol className="card-history-list">
            {card.replaced && (
              <li>
                <span className="muted small">The {card.objectKind === "diagram" ? "drawing" : card.objectKind === "links" ? "pages" : card.objectKind} before the last redo</span>
                {onObjectBack && (
                  <button type="button" className="link small" onClick={() => (setOpen(false), onObjectBack())}>
                    Bring it back
                  </button>
                )}
              </li>
            )}
            {[...kept].reverse().map((v) => (
              <li key={`${v.at}-${v.n}`}>
                <span className="muted small">
                  {when(v.at)}, before “{v.asked}”{v.subject && v.subject !== card.subject ? `: ${v.subject}` : ""}
                </span>
                {onBack && (
                  <button type="button" className="link small" onClick={() => (setOpen(false), onBack(v.n))}>
                    Bring it back
                  </button>
                )}
              </li>
            ))}
          </ol>
        </div>
      )}
    </span>
  );
}

/** Says up front whether the selected words were a strict term or casual language (principle 9). */
function RegisterBanner({ note }: { note: RegisterNote }) {
  const r = REGISTERS[note.register];
  const loose = note.register === "casual" || note.register === "notation";
  return (
    <div className={`register-banner reg-${note.register}`}>
      {/* The label, its color and its place say what kind of words these are; no sentence repeating it. */}
      <span className="register-label">{r.label}</span>
      {note.field ? ` borrowed from ${note.field}` : ""}
      {note.means && (
        <div className="register-means">
          {loose ? "What's meant: " : ""}
          {withMath(note.means)}
        </div>
      )}
    </div>
  );
}

/** For a box on a page: which of its words are strict terms and which are informal (principle 9). */
function TermsList({ terms }: { terms: RegisterNote[] }) {
  return (
    <div className="terms-list">
      <span className="terms-title">In your selection</span>
      {terms.map((t, i) => (
        <span
          key={i}
          className={`term-chip reg-${t.register}`}
          title={`${REGISTERS[t.register].label}: ${REGISTERS[t.register].gloss}${t.field ? `, borrowed from ${t.field}` : ""}.${t.means ? ` ${t.means}` : ""}`}
        >
          <span className="term-text">{transcription(t.text)}</span>
          <span className="term-reg">{REGISTERS[t.register].label.toLowerCase()}</span>
          {t.means && (t.register === "casual" || t.register === "notation") && <span className="term-means">= {withMath(t.means)}</span>}
        </span>
      ))}
    </div>
  );
}

/**
 * After a rewrite, what the reader asked of it, in their terms. Each thing asked whose changes are noted is a link:
 * it opens, under the line, what changed to answer it.
 */
function RewriteAsked({ card }: { card: CardItem }) {
  const [open, setOpen] = useState<string | null>(null);
  const said = card.rewriteSaid!.replace(/\bmore long\b/g, "longer").replace(/\bless long\b/g, "shorter");
  const asks = card.rewriteAsks?.length ? card.rewriteAsks : null;
  const noted = (a: string) => card.changes?.find((c) => c.asked === a);
  const shown = open ? noted(open) : undefined;
  return (
    <>
      <p className="small muted told">
        You asked for it:{" "}
        {asks
          ? asks.map((a, i) => (
              <span key={a}>
                {i > 0 && (i === asks.length - 1 && !/^(much )?(more|less|longer|shorter)/.test(a) ? "; " : ", ")}
                {noted(a) ? (
                  <button type="button" className={`link${open === a ? " on" : ""}`} aria-expanded={open === a} onClick={() => setOpen(open === a ? null : a)}>
                    {a}
                  </button>
                ) : (
                  a
                )}
              </span>
            ))
          : said}
      </p>
      {shown && (
        <ul className="rewrite-changes">
          {shown.notes.map((n, i) => (
            <li key={i}>{n}</li>
          ))}
        </ul>
      )}
    </>
  );
}

/** A conversation held at this card: everything said stays here, on the canvas. */
/** A card's conversation; a map has the same one (it reads only these fields). */
export function ChatBox({
  card,
  sources,
  onAsk,
  onFocus,
  onStop,
  openedWorking,
  onRetry,
  onEdit,
}: {
  card: Pick<CardItem, "chat" | "chatPending" | "object" | "progress">;
  sources: FoundSource[];
  onAsk: (text: string) => void;
  onFocus: (id: string) => void;
  onStop?: () => void;
  openedWorking?: boolean;
  onRetry?: () => void;
  onEdit?: (index: number, text: string) => void;
}) {
  const [draft, setDraft] = useState("");
  // Your message being edited: its place in the conversation and the words so far.
  const [editing, setEditing] = useState<{ index: number; text: string } | null>(null);
  const lastUser = (card.chat ?? []).map((m) => m.role).lastIndexOf("user");
  const idle = !card.chatPending;
  const messages = card.chat ?? [];
  const send = () => {
    const text = draft.trim();
    // Sendable while the librarian answers: it's answered next.
    if (!text) return;
    onAsk(text);
    setDraft("");
  };
  return (
    <div className="chat">
      {messages.map((m, i) => (
        <div key={i} className={`chat-msg chat-${m.role}`} data-a={`chat-${i}`}>
          <span className="chat-who">{m.role === "user" ? "You" : "Librarian"}</span>
          {editing?.index === i ? (
            <form
              className="chat-edit"
              onSubmit={(e) => {
                e.preventDefault();
                if (editing.text.trim()) onEdit?.(i, editing.text.trim());
                setEditing(null);
              }}
              onPointerDown={(e) => e.stopPropagation()}
            >
              <textarea autoFocus aria-label="Edit your message" value={editing.text} onChange={(e) => setEditing({ index: i, text: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === "Escape") setEditing(null);
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    e.currentTarget.form?.requestSubmit();
                  }
                }}
              />
              <span className="chat-edit-actions">
                <button type="submit">Send</button>
                <button type="button" className="secondary" onClick={() => setEditing(null)}>
                  Cancel
                </button>
              </span>
            </form>
          ) : m.objectId ? (
            // What the conversation made lives on its own card; this line just points to it.
            <button type="button" className="chat-object" onClick={() => onFocus(m.objectId!)}>
              {m.text} →
            </button>
          ) : (
            m.role === "assistant" ? <div className="chat-text md">{chatMarkdown(m.text, sources)}</div> : <p className="chat-text">{m.text}</p>
          )}
          {/* Edit any of yours; ask again for the reply to your latest. What's replaced is kept in the card's history. */}
          {idle && editing?.index !== i && (
            <span className="chat-actions" onPointerDown={(e) => e.stopPropagation()}>
              {m.role === "user" && onEdit && (
                <ActionButton kind="edit" title="Edit and send again (what came after is replaced)" onClick={() => setEditing({ index: i, text: m.text })} />
              )}
              {m.role === "assistant" && i === messages.length - 1 && lastUser >= 0 && lastUser < i && onRetry && (
                <button type="button" className="link" title="Ask again for an answer to your last message" onClick={onRetry}>
                  ↻ Retry
                </button>
              )}
            </span>
          )}
        </div>
      ))}
      {(card.chatPending || openedWorking) && (
        <p className="muted card-stage chat-busy">
          <span className="spinner" /> {card.chatPending ? "Thinking about it…" : "Writing the cards it opened…"}
          {card.chatPending && card.progress && (
            <span className="card-progress">
              {card.progress.tokens > 0 && `${card.progress.tokens.toLocaleString()} tokens · `}
              <Elapsed ms={card.progress.ms} /> s
            </span>
          )}
          {onStop && (
            <button type="button" className="secondary chat-stop" onClick={onStop} onPointerDown={(e) => e.stopPropagation()} title="Stop: the answer, and the cards it opened that aren't written yet">
              ■ Stop
            </button>
          )}
        </p>
      )}
      <textarea
        className="chat-input"
        rows={1}
        value={draft}
        placeholder={messages.length ? "Ask a follow-up…" : "Ask about this…"}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          // Enter sends; Shift+Enter starts a new line.
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            send();
          }
        }}
        onPointerDown={(e) => e.stopPropagation()}
      />
    </div>
  );
}

/** An object a conversation made: videos to watch, pages to read, or a diagram. */
/** A notebook's card on the canvas: what it is, where it's from, its first cells; it opens beside. */
function NotebookCard({ card, onOpen }: { card: CardItem; onOpen: () => void }) {
  const nb = card.object?.type === "notebook" ? card.object : null;
  const code = nb?.cells.filter((c) => c.kind === "code").slice(0, 2) ?? [];
  return (
    <div className="object-notebook">
      {nb?.why && <p className="small">{withMath(nb.why)}</p>}
      {nb?.source ? (
        <p className="small muted">
          Found online:{" "}
          <a href={nb.source.url} target="_blank" rel="noreferrer">
            {withMath(nb.source.title)}
          </a>
        </p>
      ) : nb ? (
        <p className="small nb-written">Written by the librarian: no example online fit.</p>
      ) : null}
      {code.map((c) => (
        <pre
          key={c.id}
          className="nb-preview nb-code-colors"
          // biome-ignore lint/security/noDangerouslySetInnerHtml: Prism's output, from escaped source
          dangerouslySetInnerHTML={{ __html: colored(c.source.split("\n").slice(0, 8).join("\n"), nb?.language ?? "python", false) }}
        />
      ))}
      <button type="button" onClick={onOpen} onPointerDown={(e) => e.stopPropagation()}>
        {nb ? `Open the notebook (${nb.cells.length} cells)` : "Open the notebook"}
      </button>
    </div>
  );
}

/**
 * Another canvas, on this one: what it's about and a way there. Shown as it is now to whoever can
 * open it; to anyone else, as it was when it was put here.
 */
function CanvasLinkView({ link }: { link: CanvasLink }) {
  const [now, setNow] = useState<CanvasLink | null>(null);
  useEffect(() => {
    let live = true;
    fetch(`/api/canvases/${link.canvasId}/link`)
      .then((r) => (r.ok ? (r.json() as Promise<CanvasLink>) : null))
      .then((l) => live && l && setNow(l))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [link.canvasId]);
  const l = now ?? link;
  return (
    <div className="canvas-link" onPointerDown={(e) => e.stopPropagation()}>
      <p className="muted small">
        Another canvas · {l.cards} card{l.cards === 1 ? "" : "s"}
        {now && now.name !== link.name ? ` · now called “${now.name}”` : ""}
      </p>
      {l.goals.length > 0 && (
        <>
          <h4>Its goals</h4>
          <ul>
            {l.goals.map((g) => (
              <li key={g}>{withMath(g)}</li>
            ))}
          </ul>
        </>
      )}
      {l.subjects.length > 0 && (
        <>
          <h4>On it</h4>
          <ul className="canvas-link-subjects">
            {l.subjects.map((t) => (
              <li key={t}>{withMath(t)}</li>
            ))}
          </ul>
        </>
      )}
      <a className="canvas-link-open" href={`/c/${l.canvasId}`}>
        Open it →
      </a>
    </div>
  );
}

function ObjectView({
  card,
  onRepairPicture,
  onSplitCluster,
  onAddPaper,
  onExplain,
  onAddLink,
  onPlayVideo,
  onPlaceImage,
}: {
  card: CardItem;
  onRepairPicture?: (view: string, error: string, knobs: Record<string, unknown>) => Promise<boolean>;
  /** Splits a group of a cluster chart into the kinds among its things. */
  onSplitCluster?: (path: string) => Promise<void>;
  onPlayVideo?: (videoId: string, url: string) => void;
  onPlaceImage?: (asset: string, name: string) => Promise<void>;
  onAddPaper: (paper: Paper) => Promise<void>;
  onExplain?: (text: string, context: string, clientY: number) => void;
  onAddLink?: (url: string) => Promise<void>;
}) {
  const [playing, setPlaying] = useState<string | null>(null);
  const o = card.object!;
  if (o.type === "notebook") return null;
  if (o.type === "canvas") return <CanvasLinkView link={o} />;
  if (o.type === "table") return <TableView table={o} />;
  if (o.type === "plot") return <PlotView title={o.title} caption={o.caption} plot={o.plot} />;
  if (o.type === "playground") return <PlaygroundView p={o} onRepair={onRepairPicture} />;
  if (o.type === "graph") return <GraphView graph={o} />;
  if (o.type === "cluster") return <ClusterView chart={o} onExplain={onExplain} onSplit={onSplitCluster} />;
  if (o.type === "map")
    return (
      <Suspense fallback={<p className="muted small">Loading the map…</p>}>
        <MapView map={o} />
      </Suspense>
    );
  if (o.type === "diagram")
    return (
      <figure className="object-diagram">
        {/* Shown as an image: the browser runs nothing inside it. */}
        <img src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(fitSvg(o.svg))}`} alt={card.subject ?? "Diagram"} draggable={false} />
        {o.caption && <figcaption className="facet-text">{withMath(o.caption)}</figcaption>}
      </figure>
    );
  if (o.type === "gallery") return <Gallery images={o.images} caption={o.caption} onPlace={onPlaceImage} />;
  if (o.type === "set")
    return (
      <CardSet
        caption={o.caption}
        tiles={o.entries.map((e, i) => ({
          key: `${i}-${e.title}`,
          title: e.title,
          subtitle: e.subtitle,
          note: e.note,
          image: e.image,
          url: e.url,
          more: e.extract,
          unverified: e.unverified,
          openLabel: "Explain",
          onOpen: (ev) => onExplain?.(e.title, [e.title, e.subtitle, e.note].filter(Boolean).join(": "), ev.clientY),
        }))}
      />
    );
  if (o.type === "videos")
    // A set of videos: each tile plays in place.
    return (
      <CardSet
        tiles={o.videos.map((v) => ({
          key: v.videoId,
          title: v.title,
          subtitle: v.channel,
          image: `https://i.ytimg.com/vi/${v.videoId}/mqdefault.jpg`,
          wide: true,
          url: v.url,
          openLabel: onPlayVideo ? "▶ Play on the canvas" : "▶ Play here",
          // On the canvas it's a video like any other: stop it where it loses you, and ask.
          onOpen: () => (onPlayVideo ? onPlayVideo(v.videoId, v.url) : setPlaying(v.videoId)),
          playing:
            playing === v.videoId ? (
              <iframe
                src={`https://www.youtube-nocookie.com/embed/${v.videoId}?autoplay=1`}
                title={v.title}
                allow="autoplay; encrypted-media; picture-in-picture"
                allowFullScreen
              />
            ) : undefined,
        }))}
      />
    );
  if (o.type === "papers")
    return (
      <ol className="paper-list">
        {o.papers.map((p) => (
          <PaperRow key={p.id} paper={p} onAdd={(paper) => onAddPaper(paper)} />
        ))}
      </ol>
    );
  const links = (o as { links: FoundSource[] }).links;
  // Pages as they present themselves (their picture, site and description): a gallery, as the videos are. The picture
  // puts the page on the canvas, as a video's plays it there.
  if (links.some((l) => l.image || l.site))
    return (
      <CardSet
        tiles={links.map((l) => ({
          key: l.url,
          // Undone here too: pages kept before their words were unescaped still read right.
          title: unescapeHtml(l.title) || domain(l.url),
          subtitle: unescapeHtml(l.site ?? domain(l.url)),
          note: unescapeHtml(l.description || l.snippet || "").slice(0, 160),
          image: l.image,
          wide: true,
          url: l.url,
          ...(onAddLink ? { openLabel: "+ Add", onOpen: () => void onAddLink(l.url) } : {}),
        }))}
      />
    );
  return (
    <ol className="object-links">
      {links.map((l) => (
        <li key={l.n}>
          <a href={l.url} target="_blank" rel="noreferrer">
            {l.title || domain(l.url)}
          </a>{" "}
          <span className="muted small">{domain(l.url)}</span> <AddLink url={l.url} onAdd={onAddLink} /> <AddToZotero item={{ url: l.url, title: l.title }} />
          {l.snippet && <p className="small">{l.snippet.slice(0, 180)}…</p>}
        </li>
      ))}
    </ol>
  );
}

/** Under a piece of a page's shapes: the page's own words it came from, opened on demand. */
function FromPage({ card, anchorKey, onOpenPage, grow }: { card: CardItem; anchorKey: string; onOpenPage: (ns: number[]) => void; grow?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const paras = paragraphs(card.pageText ?? "");
  // Figures show by themselves (PageFigures); this quotes the words.
  const ns = card.anchors?.[anchorKey]?.filter((n) => !/^!\[/.test(paras[n] ?? ""));
  if (!ns?.length) return <>{grow}</>;
  return (
    <span className="from-page">
      <button
        type="button"
        className="from-toggle"
        title={open ? "Hide the page's words" : "Show the page's own words for this"}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={() => setOpen(!open)}
      >
        ¶
      </button>
      {grow}
      {open && (
        <span className="from-quote">
          {ns.map((n) => (
            <span key={n} className="source-para from-para">
              {withMath((paras[n] ?? "").replace(/^#{2,4} /, ""))}
            </span>
          ))}
          <button type="button" className="link small" onPointerDown={(e) => e.stopPropagation()} onClick={() => onOpenPage(ns)}>
            Read it in the page
          </button>
        </span>
      )}
    </span>
  );
}

/** Where the subject is taught, and where it's assumed known, from the course map. */
function Taught({ sightings }: { sightings: CourseSighting[] }) {
  // One chip per course: several lectures of the same course are one sighting of where it's taught.
  // The course by its code, else its title; then where, and who, as a catalog would list it.
  const course = (s: CourseSighting) => s.code || s.title;
  const where = (s: CourseSighting) => [s.institution, s.instructor].filter(Boolean).join(", ");
  const key = (s: CourseSighting) => [s.institution, s.code || s.title].join("|").toLowerCase();
  const once = (list: CourseSighting[]) => list.filter((s, i) => list.findIndex((o) => key(o) === key(s)) === i);
  const teach = once(sightings.filter((s) => s.role !== "uses"));
  const assume = once(sightings.filter((s) => s.role === "uses"));
  // The level most of the teaching courses are at.
  const counts = new Map<string, number>();
  for (const s of teach) if (s.level !== "unknown") counts.set(s.level, (counts.get(s.level) ?? 0) + 1);
  const level = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
  const chip = (s: CourseSighting) => (
    <a
      key={s.url}
      className="course-chip"
      href={s.url}
      target="_blank"
      rel="noreferrer"
      title={[s.code && s.title, s.instructor, s.level !== "unknown" ? s.level : "", s.quote ? `“${s.quote}”` : ""].filter(Boolean).join(" · ")}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {course(s) ? (
        <>
          <span className="course-name">{course(s)}</span> {where(s) && <span className="course-where">{where(s)}</span>}
        </>
      ) : (
        where(s)
      )}
    </a>
  );
  return (
    <section className="found taught">
      {teach.length > 0 && (
        <p>
          <span className="taught-label">Taught in</span> {teach.slice(0, 6).map(chip)}
          {level && <span className="muted small"> · usually {level}</span>}
        </p>
      )}
      {assume.length > 0 && (
        <p>
          <span className="taught-label">Assumed known in</span> {assume.slice(0, 6).map(chip)}
        </p>
      )}
    </section>
  );
}

/**
 * The whole linked page, section by section, restructured into shapes without loss: every
 * paragraph is carried by some block, and each block says which paragraphs it carries.
 */
function PageSections({
  card,
  render,
  onGrow,
  onRemove,
  onShow,
  onOpenPage,
  onDocPage,
  references,
  onAddLink,
  onTakeOut,
  onFigureBox,
}: {
  card: CardItem;
  onFigureBox?: (figure: string, rect: Rect, el: HTMLImageElement, how?: FigureAsk) => void;
  onTakeOut?: (thing: string, box: string, clientX: number, clientY: number) => void;
  onDocPage?: (page: number) => void;
  references?: Record<number, string>;
  onAddLink?: (url: string) => Promise<void>;
  render: (t: string) => ReactNode;
  onGrow: (r: GrowRequest) => void;
  onRemove: (id: string) => void;
  onShow?: (cardId: string) => void;
  onOpenPage: (ns: number[]) => void;
}) {
  const sections = card.sections ?? [];
  const paras = paragraphs(card.pageText ?? "");
  // The paper's own pointers, "[74]" and "Fig. 2", made links (shared/paperrefs.ts).
  const refs = useMemo(() => {
    const r = referencesOf(paras);
    for (const [n, e] of Object.entries(references ?? {})) if (!r.has(Number(n))) r.set(Number(n), e);
    return r;
  }, [card.pageText, references]);
  const figures = useMemo(() => figuresOf(paras, card.paraPages), [card.pageText, card.paraPages]);
  const pageUrl = card.origin?.kind === "page" ? card.origin.url : "";
  const pointer = (p: Pointer, text: string, key: string): ReactNode => {
    const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();
    if (p.kind === "ref") {
      const entry = refs.get(p.n);
      if (!entry) return text;
      return <RefLink key={key} text={text} entry={entry} onAddLink={onAddLink} />;
    }
    if (p.kind === "cite") {
      const entry = citedEntry(refs, p.name, p.year);
      if (!entry) return text;
      return <RefLink key={key} text={text} entry={entry} onAddLink={onAddLink} named />;
    }
    const f = figures.get(p.n);
    if (!f) return text;
    if (f.src)
      return (
        <a key={key} className="paper-fig" href={f.src} target="_blank" rel="noreferrer" title={`Figure ${p.n}`} onPointerDown={stop}>
          {text}
        </a>
      );
    return (
      <a
        key={key}
        className="paper-fig"
        href={pageUrl ? pdfAtPage(pageUrl, f.page!) : undefined}
        target="_blank"
        rel="noreferrer"
        title={`Figure ${p.n}, on page ${f.page}`}
        onPointerDown={stop}
        onClick={(e) => {
          if (!onDocPage) return;
          e.preventDefault();
          onDocPage(f.page!);
        }}
      >
        {text}
      </a>
    );
  };
  const linked = (t: string): ReactNode => {
    if (!refs.size && !figures.size) return render(t);
    // Never inside math: "[0, 1]" in a formula is an interval.
    const math = [...t.matchAll(/\\\(([\s\S]+?)\\\)|\\\[([\s\S]+?)\\\]|\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g)].map((m) => [m.index!, m.index! + m[0].length]);
    const spans = pointersIn(t).filter(([a]) => !math.some(([x, y]) => a >= x && a < y));
    if (!spans.length) return render(t);
    const out: ReactNode[] = [];
    let at = 0;
    spans.forEach(([a, b, p], i) => {
      if (a > at) out.push(<Fragment key={`t${i}`}>{render(t.slice(at, a))}</Fragment>);
      out.push(pointer(p, t.slice(a, b), `p${i}`));
      at = b;
    });
    if (at < t.length) out.push(<Fragment key="end">{render(t.slice(at))}</Fragment>);
    return out;
  };
  const all = [...(card.ext ?? []), ...sections.flatMap((s) => s.blocks ?? [])];
  const done = sections.filter((s) => s.status !== "working").length;
  const outline = useMemo(
    () => outlineOf(sections.map((s) => s.title), sections.map((s) => s.level)),
    [sections.map((s) => `${s.level ?? ""}${s.title}`).join("\n")],
  );
  /** A section's blocks, each with the page's figures near it; any figures left over close it. */
  const body = (i: number) => {
    const sec = sections[i];
    if (!sec) return null;
    const figs = new Map<number, RegExpExecArray>();
    for (let n = sec.start; n <= sec.end; n++) {
      const m = /^!\[([^\]]*)\]\(([^)\s]+)\)/.exec(paras[n] ?? "");
      if (m) figs.set(n, m);
    }
    const take = (from: number[] = []) => {
      if (!from.length) return [];
      const lo = Math.min(...from);
      const hi = Math.max(...from) + 1;
      return [...figs.entries()].filter(([n]) => n >= lo && n <= hi).map(([n, m]) => (figs.delete(n), m));
    };
    const figure = (m: RegExpExecArray) => <BoxFigure key={m[2]} className="look-figure page-figure" src={m[2]} caption={m[1]} onBox={onFigureBox} />;
    return (
      <>
        {(sec.blocks ?? []).map((b) => (
          <div key={b.id} className="page-block">
            <ShapeBlock
              block={b}
              ext={all}
              render={linked}
              onGrow={onGrow}
              onRemove={onRemove}
              onShow={onShow}
              extra={b.from?.length ? <BlockSource paras={paras} from={b.from} onOpenPage={onOpenPage} /> : null}
              onTakeOut={onTakeOut}
            />
            {take(b.from).map(figure)}
          </div>
        ))}
        {sec.status !== "working" && [...figs.values()].map(figure)}
      </>
    );
  };
  return (
    <section className="page-sections">
      <h4 className="page-sections-head">
        The whole page, section by section
        {done < sections.length && (
          <span className="muted small">
            {" "}
            <span className="spinner" /> {done} of {sections.length} sections
          </span>
        )}
      </h4>
      {outline ? (
        <OutlineView outline={outline} sections={sections} body={body} />
      ) : (
        sections.map((sec, i) => (
          <Fold
            key={i}
            className="page-section"
            open={i < 3}
            summary={
              <>
                <span className="page-section-title">{withMath(sec.title)}</span>
                <SectionStatus sec={sec} />
              </>
            }
          >
            {body(i)}
          </Fold>
        ))
      )}
    </section>
  );
}

/**
 * A section that opens and closes. What's in it is built only once it's first opened (or while
 * the canvas is being searched): a long paper has hundreds of sections, nearly all closed.
 */
function Fold({ className, open: startOpen = false, summary, children }: { className: string; open?: boolean; summary: ReactNode; children: ReactNode }) {
  const finding = useFinding();
  const [built, setBuilt] = useState(startOpen);
  return (
    <details className={className} open={startOpen} onToggle={(e) => e.currentTarget.open && setBuilt(true)}>
      <summary>{summary}</summary>
      {(built || finding) && children}
    </details>
  );
}

/**
 * "[74]" or "(Kang et al. 2018)" in a paper's reading: a link to the reference (its DOI or arXiv page, else a search for it).
 * Clicked on the canvas, it first says what 74 is, with the way to it and, where it can be read, the
 * way to read it here, beside the card. The link itself works wherever it's copied (the phone's reader).
 */
function RefLink({ text, entry, onAddLink, named }: { text: string; entry: string; onAddLink?: (url: string) => Promise<void>; named?: boolean }) {
  const [open, setOpen] = useState(false);
  const href = referenceHref(entry);
  return (
    <span className="paper-ref-wrap">
      <a
        className="paper-ref"
        href={href}
        target="_blank"
        rel="noreferrer"
        title={entry}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.preventDefault();
          setOpen(!open);
        }}
      >
        {text}
      </a>
      {open && (
        <span className="paper-ref-pop" role="dialog" aria-label={`Reference ${text}`} onPointerDown={(e) => e.stopPropagation()}>
          <span className="paper-ref-entry">
            {!named && <strong>[{text}]</strong>} <EntryText entry={entry} />
          </span>
          <span className="paper-ref-actions">
            <RefWay entry={entry} href={href} onRead={onAddLink ? (to) => onAddLink(to).finally(() => setOpen(false)) : undefined} />
            <CloseButton onClick={() => setOpen(false)} />
          </span>
        </span>
      )}
    </span>
  );
}

/** Drawing a read page's failed sections again, from inside its outline. */
const RetrySections = createContext<(() => void) | null>(null);

function SectionStatus({ sec }: { sec?: PageSection }) {
  const retry = useContext(RetrySections);
  if (sec?.status === "working") return <span className="spinner sec-spin" />;
  if (sec?.status === "failed")
    return (
      <span className="muted small">
        {" "}
        (kept as written
        {retry && (
          <>
            {" · "}
            <button
              type="button"
              className="link small"
              title="The model didn't finish this section; draw it again"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                retry();
              }}
            >
              Try again
            </button>
          </>
        )}
        )
      </span>
    );
  return null;
}

/** A statement's few words, until it has a name: its first block's label, unless that only repeats "Theorem 1.2". */
function gistOf(sec: PageSection | undefined, st: Statement): string {
  const plain = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const own = plain(`${st.word} ${st.num}`);
  // Not one that only repeats "Lemma 2.15", nor the placeholder of a section kept as written.
  const says = (t: string) => Boolean(t) && !plain(t).startsWith(own) && plain(t) !== plain(st.word) && plain(t) !== "as written";
  if (sec?.name && says(sec.name)) return sec.name;
  for (const b of sec?.blocks ?? []) {
    const l = (b.label ?? "").trim();
    if (says(l)) return l;
  }
  return "";
}

/** What a closed section holds, in a line: its subsections, else its statements, else its blocks. */
function hintOf(node: Extract<OutlineNode, { kind: "section" }>, sections: PageSection[]): { hint: string; count: string } {
  const subs = node.children.filter((c): c is Extract<OutlineNode, { kind: "section" }> => c.kind === "section");
  const sts = node.children.filter((c): c is Extract<OutlineNode, { kind: "statement" }> => c.kind === "statement");
  if (subs.length) return { hint: subs.slice(0, 3).map((c) => c.name).join(" · "), count: `${subs.length} parts` };
  if (sts.length) return { hint: sts.slice(0, 3).map((c) => `${c.statement.word} ${c.statement.num}`).join(" · "), count: `${sts.length} ${sts.length === 1 ? "statement" : "statements"}` };
  return { hint: (sections[node.index]?.blocks ?? []).map((b) => b.label ?? "").filter(Boolean).slice(0, 3).join(" · "), count: "" };
}

/** A numbered paper's sections as an outline: sections, subsections, and the statements in them, each proof with what it proves. */
function OutlineView({ outline, sections, body }: { outline: Outline; sections: PageSection[]; body: (i: number) => ReactNode }) {
  const tidy = (t: string) => t.trim().replace(/[.:]+$/, "");
  const front = outline.front.length > 1 ? outline.front.slice(1) : outline.front;
  const frontLabel = front.map((i, k) => (k ? tidy(sections[i]?.title ?? "").toLowerCase() : tidy(sections[i]?.title ?? ""))).join(", ");
  let firstTop = true;
  const node = (n: OutlineNode): ReactNode => {
    const sec = sections[n.index];
    if (n.kind === "section") {
      const { hint, count } = hintOf(n, sections);
      const open = n.depth === 1 && firstTop;
      if (n.depth === 1) firstTop = false;
      return (
        <Fold
          key={n.index}
          className={`ol-sec ol-depth-${Math.min(n.depth, 3)}`}
          open={open}
          summary={
            <>
              <span className="ol-title">
                {n.num && <span className="ol-num">{n.num}</span>}
                {withMath(n.name)}
                {count && <span className="ol-count">{count}</span>}
                <SectionStatus sec={sec} />
              </span>
              {hint && <span className="ol-hint">{withMath(hint)}</span>}
            </>
          }
        >
          <div className="ol-body">
            {body(n.index)}
            {n.more.map((m) => (
              <Fragment key={m}>{body(m)}</Fragment>
            ))}
            {n.children.map(node)}
          </div>
        </Fold>
      );
    }
    if (n.kind === "statement") {
      const st = n.statement;
      const gist = gistOf(sec, st);
      return (
        <Fold
          key={n.index}
          className="ol-stmt"
          summary={
            <>
              <span className={`ol-tag ol-${st.kind}`}>
                {st.tag} {st.num}
              </span>
              <span className="ol-gist">
                {gist ? withMath(gist) : <span className="muted">{st.word}</span>}
                {st.aside && <span className="ol-aside"> {withMath(st.aside)}</span>}
                {n.proofs.length > 0 ? <span className="ol-aside"> · with proof</span> : n.provedIn ? <span className="ol-aside"> · proof in {n.provedIn}</span> : null}
                <SectionStatus sec={sec} />
              </span>
            </>
          }
        >
          <div className="ol-stmt-body">
            {body(n.index)}
            {n.more.map((m) => (
              <Fragment key={m}>{body(m)}</Fragment>
            ))}
            {n.proofs.map((p) => (
              <div key={p} className="ol-proof">
                <div className="ol-proof-head">Proof</div>
                {body(p)}
              </div>
            ))}
          </div>
        </Fold>
      );
    }
    return (
      <Fold
        key={n.index}
        className="ol-stmt"
        summary={
          <>
            {n.kind === "proof" ? (
              <>
                <span className="ol-tag ol-other">Proof</span>
                <span className="ol-gist">of {withMath(n.of)}</span>
              </>
            ) : (
              <span className="ol-gist ol-plain">{withMath(n.name)}</span>
            )}
            <SectionStatus sec={sec} />
          </>
        }
      >
        <div className="ol-stmt-body">
          {body(n.index)}
          {n.more.map((m) => (
            <Fragment key={m}>{body(m)}</Fragment>
          ))}
        </div>
      </Fold>
    );
  };
  return (
    <div className="ol">
      {outline.front.length > 0 && (
        <Fold className="ol-front" summary={withMath(frontLabel)}>
          <div className="ol-body">
            {outline.front.map((i) => (
              <div key={i} className="ol-front-part">
                {outline.front.length > 1 && i !== outline.front[0] && <div className="ol-front-head">{withMath(tidy(sections[i]?.title ?? ""))}</div>}
                {body(i)}
              </div>
            ))}
          </div>
        </Fold>
      )}
      {outline.body.map(node)}
    </div>
  );
}

/** A ¶ that shows the page's own paragraphs a block carries. */
function BlockSource({ paras, from, onOpenPage }: { paras: string[]; from: number[]; onOpenPage: (ns: number[]) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <span className="from-page block-source">
      <button type="button" className="from-toggle" title={open ? "Hide the page's words" : "Show the page's own words for this"} onPointerDown={(e) => e.stopPropagation()} onClick={() => setOpen(!open)}>
        ¶
      </button>
      {open && (
        <span className="from-quote">
          {from.map((n) => (
            <span key={n} className="source-para from-para">
              {withMath((paras[n] ?? "").replace(/^#{2,4} /, ""))}
            </span>
          ))}
          <button type="button" className="link small" onPointerDown={(e) => e.stopPropagation()} onClick={() => onOpenPage(from)}>
            Read it in the page
          </button>
        </span>
      )}
    </span>
  );
}

/** The part of the page a piece refers to ("the diagram", "the second equation"), cut from the image itself. */
function Look({ image, rect, onPeek }: { image: ImageItem; rect: Rect; onPeek: (on: boolean) => void }) {
  // Natural size where it fits; smaller when the thing is tall. Sized in proportions, so when the
  // column is narrower than that the whole picture shrinks with it instead of being cut off.
  // Sized from how big the image is on the canvas, not its full resolution: a 1920-pixel video
  // frame shown 640 wide would otherwise blow a slide's title up into a banner. A little larger
  // than on the canvas, to be readable; never taller than 220 or wider than half a card, so a
  // picture never outweighs the words it illustrates. A picture shown turned shows this turned too.
  const t = turnsOf(image);
  const odd = t % 2 === 1;
  const [sw, sh] = odd ? [rect.h, rect.w] : [rect.w, rect.h];
  const onCanvas = image.naturalW ? (odd ? image.h : image.w) / image.naturalW : 1;
  const k = Math.min(1.5 * onCanvas, 1.25, 220 / sh, 360 / sw);
  const pct = (at: number, size: number, whole: number) => (whole > size ? (at / (whole - size)) * 100 : 0);
  const crop: React.CSSProperties = {
    backgroundImage: `url(${assetUrl(image.asset)})`,
    backgroundSize: `${(image.naturalW / rect.w) * 100}% ${(image.naturalH / rect.h) * 100}%`,
    backgroundPosition: `${pct(rect.x, rect.w, image.naturalW)}% ${pct(rect.y, rect.h, image.naturalH)}%`,
  };
  return (
    <span
      className="look"
      title="Where this is on the page (hover to see it there)"
      role="img"
      aria-label="The part of the page this refers to"
      onPointerEnter={() => onPeek(true)}
      onPointerLeave={() => onPeek(false)}
      style={{ width: Math.round(sw * k), aspectRatio: `${sw} / ${sh}`, ...(t ? { position: "relative", overflow: "hidden" } : crop) }}
    >
      {t > 0 && (
        // The crop at its own proportions, turned about its middle to fill the shown box.
        <span
          style={{
            ...crop,
            position: "absolute",
            left: "50%",
            top: "50%",
            width: odd ? `${(sh / sw) * 100}%` : "100%",
            height: odd ? `${(sw / sh) * 100}%` : "100%",
            backgroundRepeat: "no-repeat",
            transform: `translate(-50%, -50%) rotate(${t * 90}deg)`,
          }}
        />
      )}
    </span>
  );
}

/** Figures on a linked page that a piece cites, shown with it. */
function PageFigures({ card, anchorKey, onFigureBox }: { card: CardItem; anchorKey: string; onFigureBox?: (figure: string, rect: Rect, el: HTMLImageElement, how?: FigureAsk) => void }) {
  const ns = card.anchors?.[anchorKey];
  if (!ns?.length) return null;
  const paras = paragraphs(card.pageText ?? "");
  const figs = ns.map((n) => /^!\[([^\]]*)\]\(([^)\s]+)\)/.exec(paras[n] ?? "")).filter((m): m is RegExpExecArray => Boolean(m));
  if (!figs.length) return null;
  return (
    <>
      {figs.map((m) => (
        <BoxFigure key={m[2]} className="look-figure" src={m[2]} caption={m[1]} onBox={onFigureBox} />
      ))}
    </>
  );
}

/** The text of one piece of a Sem, by its key. */
function pieceText(sem: Sem, key: string): string {
  if (key.startsWith("part-")) {
    const p = sem.parts[Number(key.slice(5))];
    return p ? `${p.symbol}: ${p.meaning}` : "";
  }
  return semPieces(sem).find(([k]) => k === key)?.[1] ?? "";
}

/** An errand's plan, as it runs: each step ticked off with what it found, then what it came to. */
function ErrandView({ errand }: { errand: Errand }) {
  const mark = (state: Errand["steps"][number]["state"]) =>
    state === "doing" ? <span className="spinner" /> : <i className={`bi ${state === "done" ? "bi-check-circle-fill" : state === "failed" ? "bi-exclamation-triangle-fill" : state === "skipped" ? "bi-dash-circle" : "bi-circle"}`} aria-hidden />;
  return (
    <div className="errand">
      <span className="asked-label">Errand</span>
      <p className="errand-ask">{errand.ask}</p>
      {errand.state === "planning" && (
        <p className="muted small">
          <span className="spinner" /> Planning it out…
        </p>
      )}
      {errand.steps.length > 0 && (
        <ol className="errand-steps">
          {errand.steps.map((s, i) => (
            <li key={i} className={`errand-step ${s.state}`}>
              {mark(s.state)}
              <span>
                <span className="errand-why">{s.why}</span>
                {s.found && <span className="errand-found">{s.found}</span>}
              </span>
            </li>
          ))}
        </ol>
      )}
      {errand.result && <div className="errand-result md">{chatMarkdown(errand.result, [])}</div>}
      {errand.state === "done" && <p className="muted small">{errand.emailed ? "Done, and emailed to you." : (errand.noEmail ?? "Done.")}</p>}
      {errand.state === "failed" && <p className="fail small">It couldn't finish: {errand.error}</p>}
    </div>
  );
}

/** The librarian's question before explaining: likely answers to click, your own words, or skip. */
function AskView({ clarify, onAnswer, initial = "", onCancel }: { clarify: Clarify; onAnswer: (answer: string) => void; initial?: string; onCancel?: () => void }) {
  // Answering again: what they said before, to change.
  const [text, setText] = useState(clarify.options.includes(initial) ? "" : initial);
  const [sent, setSent] = useState(false);
  const send = (a: string) => {
    if (sent) return;
    setSent(true);
    onAnswer(a);
  };
  return (
    <div className={`ask${onCancel ? " ask-again" : ""}`} onPointerDown={(e) => e.stopPropagation()}>
      {/* Answering again: × goes away too, keeping the answer, as Keep my answer does. */}
      {onCancel && <CloseButton onClick={onCancel} title="Keep my answer" />}
      <p className="ask-question">{withMath(clarify.question)}</p>
      <div className="ask-options">
        {clarify.options.map((o) => (
          <button key={o} type="button" className="secondary" disabled={sent} onClick={() => send(o)}>
            {o}
          </button>
        ))}
      </div>
      <form
        className="row ask-own"
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) send(text.trim());
        }}
      >
        <input value={text} disabled={sent} placeholder="Or say it in your own words…" onChange={(e) => setText(e.target.value)} />
        <button type="submit" disabled={sent || !text.trim()}>
          Answer
        </button>
      </form>
      <button type="button" className="link small" disabled={sent} onClick={() => send("")}>
        Skip, just explain
      </button>
      {onCancel && (
        <button type="button" className="link small ask-keep" disabled={sent} onClick={onCancel}>
          Keep my answer
        </button>
      )}
    </div>
  );
}

/** A transcription is LaTeX when it's math; otherwise words that may hold some. */
function transcription(t: string): ReactNode {
  t = unescapeTwice(t);
  // A table among the words is drawn as a table (KaTeX can't draw tabular); the words around it as usual.
  const parts = splitTabulars(t);
  if (parts.some((p) => p.kind === "table"))
    return parts.map((p, i) =>
      p.kind === "table" ? (
        <table key={i} className="tex-table">
          <tbody>
            {p.table.rows.map((r, j) => (
              <tr key={j} className={r.ruleBelow ? "rule" : undefined}>
                {r.cells.map((c, k) => {
                  const C = j === 0 && p.table.rows[0].ruleBelow ? "th" : "td";
                  return <C key={k} className={c.bold ? "bold" : undefined}>{withMath(c.text)}</C>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <span key={i} className="tex-table-words">{transcription(p.text.trim())}</span>
      ),
    );
  // Delimited formulas render in place among the words; bare LaTeX among words (a slide read whole)
  // is delimited where it stands; bare LaTeX alone is one formula.
  if (/\\[(\[]|\$/.test(t) || !looksLikeTex(t)) return withMath(t);
  if (wordsWithTex(t)) return withMath(delimitBareTex(t));
  return <Tex tex={t} display />;
}

/** A starting point that isn't an image: a page someone linked to, or a statement they typed. */
function SourceView({ card, at, onReread, onShowPiece }: { card: CardItem; at?: number[] | null; onReread: () => void; onShowPiece: (key: string) => void }) {
  const [all, setAll] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  // Opened on a passage: scroll it into view in whatever scrolls the card, and light it up.
  useEffect(() => {
    if (!at?.length) return;
    const els = at.map((n) => ref.current?.querySelector<HTMLElement>(`[data-para="${n}"]`)).filter((e): e is HTMLElement => !!e);
    if (!els.length) return;
    let box = els[0].parentElement;
    while (box && !(box.scrollHeight > box.clientHeight && /auto|scroll/.test(getComputedStyle(box).overflowY))) box = box.parentElement;
    if (box) box.scrollTop += els[0].getBoundingClientRect().top - box.getBoundingClientRect().top - 24;
    for (const e of els) e.classList.add("flash");
    const t = setTimeout(() => els.forEach((e) => e.classList.remove("flash")), 1800);
    return () => clearTimeout(t);
  }, [at]);
  const o = card.origin!;
  if (o.kind === "note") return <p className="source-para source-note">{withMath(o.title)}</p>;
  // Paragraphs, "## " headings, images as ![alt](url), and formulas between \( \) or \[ \].
  const paras = paragraphs(card.pageText ?? "");
  // Each paragraph a piece of the shapes came from links back to that piece.
  const pieceOf = new Map<number, string>();
  for (const [key, ns] of Object.entries(card.anchors ?? {})) for (const n of ns) if (!pieceOf.has(n)) pieceOf.set(n, key);
  const LIMIT = 6000;
  let used = 0;
  let shown = all ? paras : paras.filter((p) => (used += p.length) <= LIMIT || used === p.length);
  if (at?.some((n) => n >= shown.length)) shown = paras;
  return (
    <div className="source-page" ref={ref}>
      <a href={o.url} target="_blank" rel="noreferrer" className="small source-link">
        {o.site ?? domain(o.url)} ↗
      </a>{" "}
      <button type="button" className="link small" title="Fetch the page again" onClick={onReread}>
        Read again
      </button>
      {shown.map((para, i) => {
        const img = para.match(/^!\[([^\]]*)\]\((https:\/\/[^\s)]+)\)$/);
        if (img) {
          return (
            <figure key={i} className="source-figure">
              <img src={img[2]} alt={img[1]} loading="lazy" referrerPolicy="no-referrer" draggable={false} />
            </figure>
          );
        }
        const head = headingOf(para);
        if (head) return <p key={i} data-para={i} className={`source-para source-heading source-h${head.level}`}>{withMath(head.text)}</p>;
        const key = pieceOf.get(i);
        return (
          <p key={i} data-para={i} className={`source-para ${key ? "anchored" : ""}`}>
            {key && card.sem && (
              <button
                type="button"
                className="to-shape"
                title={`In the shapes: ${pieceText(card.sem, key)}`}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => onShowPiece(key)}
              >
                ◆
              </button>
            )}
            {withMath(para)}
          </p>
        );
      })}
      {shown.length < paras.length && (
        <button type="button" className="link small" onClick={() => setAll(true)}>
          Show the whole page
        </button>
      )}
    </div>
  );
}

/** Seconds a job has been going: as last heard from the server, counted on here between updates. */
function Elapsed({ ms }: { ms: number }) {
  const [from] = useState(() => ({ ms, at: Date.now() }));
  const base = useRef(from);
  if (base.current.ms !== ms) base.current = { ms, at: Date.now() };
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, []);
  return <>{Math.round((base.current.ms + Date.now() - base.current.at) / 1000)}</>;
}

/** When a failed card will try again by itself, counting down; or that it has stopped trying. */
function RetryNote({ card }: { card: CardItem }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!card.retryAt) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [card.retryAt]);
  if (card.retryAt) {
    const s = Math.max(0, Math.ceil((Date.parse(card.retryAt) - now) / 1000));
    return (
      <span className="retry-note muted">
        {" "}
        {s > 0 ? `Trying again in ${s} s` : "Trying again…"} (try {card.retries ?? 1} of {RETRY_TRIES}).
      </span>
    );
  }
  return (card.retries ?? 0) >= RETRY_TRIES ? <span className="retry-note muted"> Tried {RETRY_TRIES} times; Retry to try again.</span> : null;
}

interface Tile {
  key: string;
  title: string;
  subtitle?: string;
  note?: string;
  image?: string;
  /** A 16:9 picture (a video's) rather than a portrait or a photo. */
  wide?: boolean;
  url?: string;
  /** More about it, shown on hover. */
  more?: string;
  unverified?: boolean;
  openLabel?: string;
  onOpen?: (e: React.MouseEvent) => void;
  /** Shown in place of the tile, across the whole row (a video playing). */
  playing?: ReactNode;
}

/**
 * A card set: things to look through, as a grid of tiles, three across (2×3, 3×3). Videos are one
 * kind of set (each plays in place); a collection of people, groups or works is another (each
 * checked against its Wikipedia article, and opened as an explanation of its own).
 */
function CardSet({ tiles, caption }: { tiles: Tile[]; caption?: string }) {
  return (
    <>
      {caption && <p className="set-caption muted small">{caption}</p>}
      <div className={`card-set ${tiles.length <= 4 ? "two" : ""}`} onPointerDown={(e) => e.stopPropagation()}>
        {tiles.map((t) =>
          t.playing ? (
            <div key={t.key} className="set-tile playing">
              {t.playing}
              <a href={t.url} target="_blank" rel="noreferrer" className="small">
                {withMath(t.title)}
              </a>
            </div>
          ) : (
            <div key={t.key} className={`set-tile ${t.unverified ? "unverified" : ""}`} title={t.more}>
              <button type="button" className={`set-pic ${t.wide ? "wide" : ""}`} onClick={t.onOpen} title={t.openLabel} disabled={!t.onOpen}>
                {t.image ? <img src={t.image} alt="" loading="lazy" draggable={false} /> : <span className="set-initial">{t.title.slice(0, 1)}</span>}
              </button>
              <span className="set-title">{withMath(t.title)}</span>
              {t.subtitle && <span className="set-subtitle">{t.subtitle}</span>}
              {t.note && <span className="set-note">{withMath(t.note)}</span>}
              <span className="set-actions">
                {t.onOpen && (
                  <button type="button" className="link small" onClick={t.onOpen}>
                    {t.openLabel ?? "Open"}
                  </button>
                )}
                {t.url && (
                  <a href={t.url} target="_blank" rel="noreferrer" className="small">
                    {/wikipedia\.org/.test(t.url) ? "Wikipedia ↗" : "Open ↗"}
                  </a>
                )}
                {t.unverified && <span className="small fail" title="No article could be found for it: the model's say-so, to be checked">Not checked</span>}
              </span>
            </div>
          ),
        )}
      </div>
    </>
  );
}

/**
 * Pictures to look through: each whole (not cropped), with what it shows, when, and where it's from.
 * A tap opens it large; "Put on the canvas" makes it an image there, to box parts of and ask about.
 */
function Gallery({ images, caption, onPlace }: { images: GalleryImage[]; caption?: string; onPlace?: (asset: string, name: string) => Promise<void> }) {
  const [open, setOpen] = useState<number | null>(null);
  const [placed, setPlaced] = useState<Record<string, "adding" | "added">>({});
  const shown = open === null ? null : images[open];
  const place = async (im: GalleryImage) => {
    if (!onPlace || placed[im.asset]) return;
    setPlaced((p) => ({ ...p, [im.asset]: "adding" }));
    try {
      await onPlace(im.asset, im.caption);
      setPlaced((p) => ({ ...p, [im.asset]: "added" }));
    } catch {
      setPlaced(({ [im.asset]: _, ...rest }) => rest);
    }
  };
  const placeLabel = (im: GalleryImage) => (placed[im.asset] === "added" ? "On the canvas" : placed[im.asset] === "adding" ? "Adding…" : "Put on the canvas");
  return (
    <>
      {caption && <p className="set-caption muted small">{caption}</p>}
      <div className="card-set gallery" onPointerDown={(e) => e.stopPropagation()}>
        {images.map((im, i) => (
          <figure key={im.asset} className="gallery-tile">
            <button type="button" className="gallery-pic" onClick={() => setOpen(i)} title="See it large">
              <img src={assetUrl(im.asset)} alt={im.caption} loading="lazy" draggable={false} />
            </button>
            <figcaption>
              <span className="gallery-caption">{withMath(im.caption)}</span>
              <span className="set-subtitle">{[im.when, im.site].filter(Boolean).join(" · ")}</span>
              <span className="set-actions">
                {onPlace && (
                  <button type="button" className="link small" disabled={Boolean(placed[im.asset])} onClick={() => void place(im)}>
                    {placeLabel(im)}
                  </button>
                )}
                <a href={im.page} target="_blank" rel="noreferrer" className="small">
                  Source ↗
                </a>
              </span>
            </figcaption>
          </figure>
        ))}
      </div>
      {shown &&
        open !== null &&
        // Outside the canvas, which is scaled and moved: the picture fills the screen as it is.
        createPortal(
          <div className="gallery-view" role="dialog" aria-label={shown.caption} onClick={() => setOpen(null)}>
            <img src={assetUrl(shown.asset)} alt={shown.caption} onClick={(e) => e.stopPropagation()} />
            <div className="gallery-view-text" onClick={(e) => e.stopPropagation()}>
              <p>{withMath(shown.caption)}</p>
              <p className="small">
                {[shown.when, shown.credit].filter(Boolean).join(" · ")}
                {(shown.when || shown.credit) && " · "}
                <a href={shown.page} target="_blank" rel="noreferrer">
                  {shown.site} ↗
                </a>
              </p>
              <div className="gallery-view-actions">
                <button type="button" className="secondary" disabled={open === 0} onClick={() => setOpen(open - 1)}>
                  ‹ Previous
                </button>
                {onPlace && (
                  <button type="button" disabled={Boolean(placed[shown.asset])} onClick={() => void place(shown)}>
                    {placeLabel(shown)}
                  </button>
                )}
                <button type="button" className="secondary" disabled={open === images.length - 1} onClick={() => setOpen(open + 1)}>
                  Next ›
                </button>
                <button type="button" className="link" onClick={() => setOpen(null)}>
                  Close
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}

/** "Add": puts a found page on the canvas, beside its card, read and drawn as shapes. */
function AddLink({ url, onAdd }: { url: string; onAdd?: (url: string) => Promise<void> }) {
  const [state, setState] = useState<"idle" | "adding" | "added">("idle");
  if (!onAdd) return null;
  return (
    <button
      type="button"
      className="link small add-link"
      disabled={state !== "idle"}
      title="Put this page on the canvas, beside this card"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={async () => {
        setState("adding");
        try {
          await onAdd(url);
          setState("added");
        } catch {
          setState("idle");
        }
      }}
    >
      {state === "added" ? "Added ✓" : state === "adding" ? "Adding…" : "+ Add"}
    </button>
  );
}

/** A relation card's headings say what each section holds for the question asked. */
const RELATION_LABELS: Record<RelationKind, Partial<Record<"why" | "what" | "parts" | "here", string>>> = {
  relates: { why: "How they connect", what: "The relationship", parts: "Each one's role", here: "Where it matters" },
  differs: { why: "Why they differ", what: "The difference", parts: "Point by point", here: "When it matters" },
  disputes: { why: "How it arose", what: "The question", parts: "Each side", here: "Where it matters" },
  leads: { why: "Step by step", what: "How one leads to the other", parts: "In order", here: "Where it matters" },
  within: { why: "Why it belongs", what: "How it fits", parts: "Whole and part", here: "Where it matters" },
};

/** The shape a relation card's parts take, from the semshapes vocabulary (SemShapes `layout`). */
const RELATION_LAYOUT: Record<RelationKind, "compare" | "sequence" | "within" | undefined> = {
  relates: undefined,
  differs: "compare",
  disputes: undefined,
  leads: "sequence",
  within: "within",
};

/** On a relation card: what was asked about which two, and (once found) which way it goes. */
function RelationAsked({ card, names }: { card: CardItem; names: string[] }) {
  const kind = card.relKind ?? "relates";
  // A directed kind, once found, reads in the order it goes: the one that leads first, or the part first.
  const [a, b] = card.relFrom === 1 && DIRECTED.includes(kind) ? [names[1], names[0]] : names;
  const found = DIRECTED.includes(kind) && card.relFrom !== undefined;
  return (
    <>
      You asked: {RELATION_ASK[kind]} <strong>{a}</strong>{" "}
      <span className={`relation-mark rel-${kind}`}>{found && kind === "within" ? "is part of" : RELATION_MARK[kind]}</span> <strong>{b}</strong>
    </>
  );
}

/** Copies the whole card as text (Markdown): what was asked, the explanation, what was made, the sources. */
/** The card's color, for the reader's own sorting: a dot that opens the eight to pick from. */
function Swatch({ tint, onTint, noun = "card" }: { tint?: Tint; onTint: (tint: Tint | null) => void; noun?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const stopAway = onTapAway(away);
    return stopAway;
  }, [open]);
  const pick = (t: Tint | null) => {
    setOpen(false);
    onTint(t);
  };
  return (
    <span className="swatch" ref={ref}>
      <button type="button" className={`icon-btn swatch-btn ${tint ? "on" : ""}`} aria-expanded={open} title={tint ? `Change this ${noun}'s color` : `Color this ${noun}`} onClick={() => setOpen(!open)}>
        <span className="swatch-dot" data-tint={tint} aria-hidden />
        <span className="menu-word">Color</span>
      </button>
      {open && (
        <span className="swatch-menu" role="menu" onPointerDown={(e) => e.stopPropagation()}>
          {TINTS.map((t) => (
            <button key={t} type="button" role="menuitemradio" aria-checked={tint === t} className={`swatch-pick ${tint === t ? "on" : ""}`} data-tint={t} title={t} onClick={() => pick(t)} />
          ))}
          <button type="button" role="menuitemradio" aria-checked={!tint} className="swatch-pick swatch-none" title="No color" onClick={() => pick(null)}>
            ×
          </button>
        </span>
      )}
    </span>
  );
}

/**
 * The controls on top of anything on the canvas that has a head (a card, a map): fold, bookmark, link, copy and color.
 * The same row everywhere, so a thing's controls never have to be looked for.
 */
export function HeadTools(props: {
  id: string;
  /** What it is, in the controls' tooltips: "card", "map". */
  noun: string;
  collapsed?: boolean;
  foldTitle?: string;
  bookmarked?: boolean;
  tint?: Tint;
  copy: () => string;
  onToggleCollapse: () => void;
  onBookmark?: () => void;
  onTint?: (tint: Tint | null) => void;
  maximized?: boolean;
  onMaximize?: () => void;
  /** Its own tools, after the shared ones (a card's Map it and Redo, a map's Revise). */
  extra?: ReactNode;
}) {
  const { id, noun } = props;
  // In the panel on a phone, and on a collapsed card, there's no room for them in a row: they drop down from one button instead.
  const [menu, setMenu] = useState(false);
  const menuRef = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!menu) return;
    const away = (e: PointerEvent) => {
      const t = e.target as HTMLElement;
      if (!menuRef.current?.contains(t) && !t.closest(".head-menu-btn")) setMenu(false);
    };
    const stopAway = onTapAway(away);
    return stopAway;
  }, [menu]);
  return (
    <>
      {(props.maximized || props.collapsed) && (
        <button type="button" className={`icon-btn head-menu-btn${menu ? " on" : ""}`} aria-label={`This ${noun}'s tools`} aria-expanded={menu} title={`This ${noun}'s tools`} onClick={() => setMenu(!menu)}>
          <i className={`bi ${menu ? "bi-chevron-up" : "bi-chevron-down"}`} aria-hidden />
        </button>
      )}
      <span ref={menuRef} className={`head-menu${menu ? " open" : ""}`}>
      {/* Collapsing folds a card into a picture of itself on the canvas: nothing to do while it's read in the panel. */}
      {!props.maximized && (
      <button
          type="button"
          className="fold-btn"
          aria-expanded={!props.collapsed}
          title={props.foldTitle ?? (props.collapsed ? `Expand this ${noun}` : `Collapse this ${noun}`)}
          onClick={props.onToggleCollapse}
        >
          <span aria-hidden>{props.collapsed ? "▸" : "▾"}</span>
          <span className="menu-word">{props.collapsed ? "Expand" : "Collapse"}</span>
        </button>
      )}
      {props.onBookmark && (
        <button
          type="button"
          className={`icon-btn bookmark-btn ${props.bookmarked ? "on" : ""}`}
          aria-pressed={Boolean(props.bookmarked)}
          title={props.bookmarked ? "Remove the bookmark" : `Bookmark this ${noun}`}
          onClick={props.onBookmark}
        >
          <svg viewBox="0 0 16 16" aria-hidden>
            <path d="M4 2.5h8v11l-4-3-4 3z" />
          </svg>
          <span className="menu-word">{props.bookmarked ? "Bookmarked" : "Bookmark"}</span>
        </button>
      )}
      <a
        className="icon-btn link-btn"
        href={`#${id}`}
        title={`Link to this ${noun}`}
        // The address changes, and the view stays where it is: you're already looking at it.
        onClick={(e) => {
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
          e.preventDefault();
          if (location.hash !== `#${id}`) history.pushState({ saseo: { to: id } }, "", `${location.pathname}${location.search}#${id}`);
        }}
      >
        <svg viewBox="0 0 16 16" aria-hidden>
          <path d="M6.6 9.4l2.8-2.8M7.2 4.6l1.2-1.2a2.4 2.4 0 0 1 3.4 3.4l-1.2 1.2M8.8 11.4l-1.2 1.2a2.4 2.4 0 0 1-3.4-3.4l1.2-1.2" />
        </svg>
        <span className="menu-word">Link to it</span>
      </a>
      <CopyText text={props.copy} noun={noun} />
      {props.onTint && <Swatch tint={props.tint} onTint={props.onTint} noun={noun} />}
      {props.onMaximize && (
        <button
          type="button"
          className={`icon-btn max-btn${props.maximized ? " on" : ""}`}
          aria-label={props.maximized ? "Close the panel" : "Read in the panel"}
          aria-pressed={Boolean(props.maximized)}
          title={props.maximized ? "Close the panel (Esc)" : `Read this ${noun} in the panel`}
          onClick={props.onMaximize}
        >
          <i className={`bi ${props.maximized ? "bi-layout-sidebar-inset" : "bi-layout-sidebar"}`} aria-hidden />
          <span className="menu-word">Close the panel</span>
        </button>
      )}
      {props.extra}
      </span>
      {props.maximized && <PanelPad />}
      {props.maximized && <FullButton />}
    </>
  );
}

function CopyText({ text, noun }: { text: () => string; noun: string }) {
  const [done, setDone] = useState<"" | "ok" | "fail">("");
  return (
    <button
      type="button"
      className={`icon-btn copy-btn ${done}`}
      title={done === "ok" ? "Copied" : done === "fail" ? "Couldn't copy" : `Copy this ${noun} as text`}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text());
          setDone("ok");
        } catch {
          setDone("fail");
        }
        setTimeout(() => setDone(""), 1500);
      }}
    >
      <svg viewBox="0 0 16 16" aria-hidden>
        {done === "ok" ? (
          <path d="M3 8.5l3 3 7-7" className="tick" />
        ) : (
          <>
            <rect x="5.5" y="5.5" width="8" height="8.5" rx="1.2" />
            <path d="M10.5 3.5V3a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v7a1 1 0 0 0 1 1h.5" />
          </>
        )}
      </svg>
      <span className="menu-word">{done === "ok" ? "Copied" : "Copy text"}</span>
    </button>
  );
}


/** A card taken from a lecture, a PDF or a page: its why and its use are that source's. */
export const fromLabels = (from: string) => ({ why: `Why ${from} needs it`, here: `How ${from} uses it` });

/** What's wanted of a box on a figure, beyond its explanation: a question of the reader's, or a shape grown from it. */
export type FigureAsk = { ask?: string; shape?: string; said?: string };

/**
 * A figure from the page, shown in a card, that can be asked about: a tap offers it explained whole, or a box drawn
 * on part of it (a drag after "Box part of it", or shift-drag) is explained as a box on any picture is.
 */
function BoxFigure({ src, caption, className, onBox }: { src: string; caption: string; className: string; onBox?: (figure: string, rect: Rect, el: HTMLImageElement, how?: FigureAsk) => void }) {
  const img = useRef<HTMLImageElement>(null);
  // What's offered for the whole figure (a tap) or the part boxed: explain it, a shape, or a question of their own.
  const [menu, setMenu] = useState<Rect | null>(null);
  const [boxing, setBoxing] = useState(false);
  const [draft, setDraft] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const start = useRef<{ x: number; y: number; id: number } | null>(null);
  // Closed by a press anywhere else.
  useEffect(() => {
    if (!menu && !boxing) return;
    const away = (e: PointerEvent) => {
      if ((e.target as HTMLElement | null)?.closest?.(".box-figure") === img.current?.closest(".box-figure")) return;
      setMenu(null);
      setBoxing(false);
    };
    const stopAway = onTapAway(away);
    return stopAway;
  }, [menu, boxing]);
  if (!onBox) {
    return (
      <figure className={className}>
        <img src={src} alt={caption} loading="lazy" />
        {caption && <figcaption>{caption}</figcaption>}
      </figure>
    );
  }
  const at = (e: React.PointerEvent) => {
    const r = img.current!.getBoundingClientRect();
    return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) };
  };
  const send = (rect: Rect, how?: FigureAsk) => {
    setMenu(null);
    setBoxing(false);
    if (img.current) onBox(src, rect, img.current, how);
  };
  const whole = { x: 0, y: 0, w: 1, h: 1 };
  return (
    <figure className={`${className} box-figure${boxing ? " boxing" : ""}${menu && menu.w >= 1 ? " picked" : ""}`}>
      <span className="box-figure-pic">
        <img
          ref={img}
          src={src}
          alt={caption}
          loading="lazy"
          crossOrigin="anonymous"
          draggable={false}
          title={boxing ? "Drag a box around the part to explain" : "Explain this figure, or a part of it"}
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            if (!boxing && !e.shiftKey) {
              start.current = { x: e.clientX, y: e.clientY, id: -1 };
              return;
            }
            e.preventDefault();
            e.stopPropagation();
            e.currentTarget.setPointerCapture(e.pointerId);
            const p = at(e);
            start.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
            setDraft({ x0: p.x, y0: p.y, x1: p.x, y1: p.y });
          }}
          onPointerMove={(e) => {
            if (!draft || start.current?.id !== e.pointerId) return;
            e.stopPropagation();
            const p = at(e);
            setDraft({ ...draft, x1: p.x, y1: p.y });
          }}
          onPointerUp={(e) => {
            const s0 = start.current;
            start.current = null;
            if (draft && s0?.id === e.pointerId) {
              e.stopPropagation();
              const end = at(e);
              const d = { ...draft, x1: end.x, y1: end.y };
              setDraft(null);
              const r = { x: Math.min(d.x0, d.x1), y: Math.min(d.y0, d.y1), w: Math.abs(d.x1 - d.x0), h: Math.abs(d.y1 - d.y0) };
              const box = img.current!.getBoundingClientRect();
              setBoxing(false);
              if (r.w * box.width >= 8 && r.h * box.height >= 8) setMenu(r);
              return;
            }
            // A tap, not a drag (which pans or scrolls): what can be done with it.
            if (s0 && Math.hypot(e.clientX - s0.x, e.clientY - s0.y) < 6) setMenu((m) => (m ? null : whole));
          }}
        />
        {draft && <span className="box-figure-draft" style={{ left: `${Math.min(draft.x0, draft.x1) * 100}%`, top: `${Math.min(draft.y0, draft.y1) * 100}%`, width: `${Math.abs(draft.x1 - draft.x0) * 100}%`, height: `${Math.abs(draft.y1 - draft.y0) * 100}%` }} />}
        {menu && menu.w < 1 && <span className="box-figure-draft" style={{ left: `${menu.x * 100}%`, top: `${menu.y * 100}%`, width: `${menu.w * 100}%`, height: `${menu.h * 100}%` }} />}
      </span>
      {menu && (
        <span className="box-figure-menu">
          <GrowMenu
            // Not focused at once: the browser would scroll the canvas itself to show the box, and the canvas would
            // no longer be where it thinks it is.
            autoFocus={false}
            onGrow={(r) => r.shape && send(menu, { shape: r.shape, said: r.said ?? r.shape })}
            onAsk={(q) => send(menu, { ask: q })}
            lead={
              <>
                <button type="button" role="menuitem" onClick={() => send(menu)}>
                  {menu.w < 1 ? "Explain this part" : "Explain this figure"}
                </button>
                {menu.w === 1 && (
                  <button type="button" role="menuitem" onClick={() => (setMenu(null), setBoxing(true))}>
                    <i className="bi bi-bounding-box" aria-hidden /> Box part of it
                  </button>
                )}
              </>
            }
          />
        </span>
      )}
      {boxing && <span className="muted small box-figure-hint">Drag a box around the part to explain.</span>}
      {caption && <figcaption>{caption}</figcaption>}
    </figure>
  );
}

/**
 * The pages the librarian found, numbered as the card cites them. By site (the user, 2026-12-29): grouped under each
 * site, most pages first, each open (folds to its name and count); the sites with one page last, together.
 */
function FoundList({ sources, onAddLink }: { sources: NonNullable<CardItem["sources"]>; onAddLink?: (url: string) => Promise<void> }) {
  const [bySite, setBySite] = useState(false);
  const item = (s: (typeof sources)[number]) => (
    <li key={s.n} value={s.n} className={s.broken ? "found-broken" : undefined}>
      <a href={s.url} target="_blank" rel="noreferrer">
        {withoutTexGlue(s.title ?? "") || domain(s.url)}
      </a>{" "}
      <span className="muted small">{domain(s.url)}</span>{" "}
      {s.broken ? (
        <span className="muted small">· doesn't work: {s.broken}</span>
      ) : (
        <>
          <AddLink url={s.url} onAdd={onAddLink} /> <AddToZotero item={{ url: s.url, title: s.title }} />
        </>
      )}
    </li>
  );
  const groups = () => {
    const by = new Map<string, typeof sources>();
    for (const s of sources) by.set(domain(s.url), [...(by.get(domain(s.url)) ?? []), s]);
    const many = [...by.entries()].filter(([, ss]) => ss.length > 1).sort((a, b) => b[1].length - a[1].length);
    const ones = [...by.values()].filter((ss) => ss.length === 1).flat();
    return [...many.map(([site, ss]) => ({ site, ss })), ...(ones.length ? [{ site: many.length ? "Other sites" : "One page each", ss: ones }] : [])];
  };
  return (
    <section className="found">
      <div className="found-head">
        <h4>Found by the librarian</h4>
        {sources.length > 1 && (
          <button type="button" className={`link small found-by-site${bySite ? " on" : ""}`} aria-pressed={bySite} onClick={() => setBySite(!bySite)}>
            By site
          </button>
        )}
      </div>
      {bySite ? (
        groups().map((g) => (
          <details key={g.site} className="found-site" open>
            <summary>
              {g.site} <span className="muted small">({g.ss.length})</span>
            </summary>
            <ol>{g.ss.map(item)}</ol>
          </details>
        ))
      ) : (
        <ol>{sources.map(item)}</ol>
      )}
    </section>
  );
}
