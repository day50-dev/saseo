import { ActionButton } from "./ActionButton.tsx";
import { onTapAway } from "./tapAway.ts";
import { CloseButton } from "./CloseButton.tsx";
import { createPortal } from "react-dom";
import { ZoomDrop } from "./ZoomDrop.tsx";
import { tidyLayout } from "./tidyLayout.ts";
import { AddCardIcon, DefineIcon, GrowMenu, HighlightIcon, NoteIcon } from "./Grow.tsx";
import type { FigureAsk } from "./Card.tsx";
import { FindBar } from "./FindBar.tsx";
import { type Box as ThingBox, categorizeLayout, countriesOf, LINK_H, LINK_W, separate, SUB_PAD } from "./categorize.ts";
import type { Categorized } from "./canvasApi.ts";
import { OnTop } from "./OnTop.tsx";
import { TimelineTree } from "./TimelineTree.tsx";
import { nextWay, PanelNav, type Way } from "./PanelPad.tsx";
import { GoalsPanel } from "./GoalsPanel.tsx";
import type { MarkFor } from "./marks.ts";
import { Logo } from "./Logo.tsx";
import { TimelinePanel } from "./Timeline.tsx";
import { Minimap } from "./Minimap.tsx";
import { ChangesPanel, colourFor, names, ShareDialog } from "./Sharing.tsx";
import { useLongWorkNotices } from "./notify.ts";
import { cloneElement, Fragment, type ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { clock, CARD_MAX_WIDTH, CARD_MIN_WIDTH, CARD_WIDTH, DOC_WIDTH, SOURCE_WIDTH, type AccessRequest, type CanvasInfo, type CanvasSummary, type Change, type Member, type Role, type ShareLink, type CardItem, type CardStage, type Extension, type Goal, type ImageItem, type Item, MIN_CHILD_GAP, NOTE_WIDTH, type NoteItem, type InkItem, INK_WIDTH, freeSpot, OUTLINE_WIDTH, CHUNK_MAP_WIDTH, PAGE_WIDTH, chunkAt, inkPlace, type OutlineItem, labelAt, paragraphs, type Paper, RELATION_ASK, RELATION_KINDS, type RelationKind, DIRECTED, relEnd, mapBox, type Rect, type RegionItem, resizeBounds, ownRect, shownRect, turnsOf, VIDEO_WIDTH, type Tint, type TimelineStep, type CardHighlight, type PdfHighlight } from "../shared/canvas.ts";
import { outlineOf, statementOf } from "../shared/outline.ts";
import { setFinding as setFindingOpen } from "./finding.ts";
import { markSpot } from "./marks.ts";
import { OutlineView } from "./OutlineView.tsx";
import { Note } from "./Note.tsx";
import { Card, type Glossary, MaxPage, PanelSpot, panelWidth, type Side } from "./Card.tsx";
import { SAID_H, STOP_BAR, VideoPlayer } from "./VideoPlayer.tsx";
import { CameraView } from "./CameraView.tsx";
import { PAGER_BAR, PdfReader } from "./PdfReader.tsx";
import { players } from "./youtube.ts";
import { assetUrl, CanvasNotFound, canvasApi, canvasesApi } from "./canvasApi.ts";
import { paperLink } from "./arxiv.ts";
import { ArxivPanel } from "./ArxivPanel.tsx";
import { CanvasPicker } from "./CanvasPicker.tsx";
import { addPaperMacros, withMath } from "./MathText.tsx";
import { EXAMPLES, type Example, exampleByKey } from "./examples.ts";
import { ago } from "./Home.tsx";
import { lostConnection } from "./api.ts";
import { justRead, useTapToRead } from "./Reader.tsx";
import { hashOf, MINI_OF, Miniature, type MiniShot } from "./Miniature.tsx";
import { EntryText, RefCanvas, RefWay } from "./RefWay.tsx";
import { NoAccess } from "./NoAccess.tsx";
import { linkTo, navigate, signLink } from "./router.ts";
import { useIsAdmin, useIsAnonymous, useMe } from "./session.ts";
import { CallBar, canCallWith } from "./Call.tsx";
import { NotebookPanel } from "./NotebookPanel.tsx";
import { PdfPage } from "./PdfPage.tsx";

interface View {
  x: number;
  y: number;
  scale: number;
}

/** How far the canvas zooms: in to 1000%, far enough to read a collapsed card's miniature (an eighth); out to 10%. */
const MAX_ZOOM = 10;
/** How far out the canvas zooms: further on a phone, whose narrow screen shows so little of it at a time. */
const minZoom = () => (window.innerWidth < 768 ? 0.05 : 0.1);
/** How much room a picture or PDF needs above its box, for the bar drawn there. */
const ABOVE_IMAGE = 64;
/** A collapsed image's rectangle: its sides' padding, and where its miniature starts under its bar. */
const FOLD_PAD = 14;
const FOLD_HEAD = 44;
/** A collapsed card is never narrower than its controls and title need. */
const MINI_MIN_W = 220;
const GAP = 64; // horizontal gap between a source and its explanations
const STACK_GAP = 24; // vertical gap between cards in one column
const GRIP = 30; // screen pixels above an image taken by its grip
const PENDING_HEIGHT = 900; // space reserved for a card that hasn't been written yet; diagram cards run 700-1100px
/** Drawing goes back to panning this long after the last stroke. */
const INK_IDLE = 5000;
/** Ink's strokes as one SVG path, in its own coordinates. */
const inkPath = (strokes: number[][]) => strokes.map((s) => `M${s[0]} ${s[1]}${s.slice(2).map((n, i) => (i % 2 ? `,${n}` : ` L${n}`)).join("")}`).join(" ");
const FAR_OUT = 0.6;
/** Further out still (under 35%, where its words are about 4px on screen), a card, map or PDF is only its footprint and its name: nothing inside it is built at all, so the
 * canvas pans and zooms quickly however much is on it (AXIOMS 14: at continent scale, no street-level detail). */
/** How long a finger holds still on something before a drag moves it (the user, 2026-12-28: "maybe a second or so"; 2026-12-29: "cut that down by 50%"). */
const HOLD_MS = 500;
/** The room a map keeps below its top while it's still being drawn: about as tall as a finished one gets. */
const MAPPING_ROOM = 2000;
const ICONIC = 0.35; // was 0.33; the user, 2026-12-28: "push that to 35"
/** Under 15%, a PDF's, picture's or video's bar (kept the same size on screen at any zoom) would dwarf it: it isn't drawn. */
const GRIPLESS = 0.15;
/** How wide a categorized country's name may be on screen before it wraps: less on a narrow screen. */
const NAME_MAX = () => Math.min(280, Math.round(window.innerWidth * 0.42));
/** A key pressed in the panel (something there has the focus). */
const inPanelBox = (e: KeyboardEvent) => Boolean((e.target as HTMLElement | null)?.closest?.(".max-page"));
/** A key meant for the panel: pressed in it, or with the pointer over it (reading, nothing focused). */
const inPanel = (e: KeyboardEvent) => inPanelBox(e) || Boolean(document.querySelector(".max-page:hover"));
/** The panel's width on a desktop, as styles.css gives it (.max-page): what it covers of the canvas. */
const NO_LIT: Record<string, string[]> = {}; // below this zoom a card's words are too small to read: a hover box offers Move or Select text
const MAX_IMAGE_WIDTH = 900;
/** The snapping grid, in canvas units: the dots' spacing at 100%. */
const GRID = 24;

/** Where a canvas opens: full size on a desk, zoomed so a card fits across on a phone. */
function defaultView(): View {
  const w = window.innerWidth;
  if (w >= 700) return { x: 40, y: 80, scale: 1 };
  return { x: 10, y: 16, scale: Math.max(0.4, Math.min(1, (w - 20) / CARD_WIDTH)) };
}

// Where you were looking is remembered per canvas, in this browser only.
function loadView(canvasId: string): View {
  try {
    const v = JSON.parse(localStorage.getItem(`librarian.view.${canvasId}`) ?? "");
    if (typeof v?.x === "number" && typeof v?.scale === "number") return v;
  } catch {}
  return defaultView();
}

function saveView(canvasId: string, v: View) {
  try {
    localStorage.setItem(`librarian.view.${canvasId}`, JSON.stringify(v));
  } catch {}
}

const isPending = (c: CardItem) => c.stage !== "done" && c.stage !== "failed";

interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** Which side of its source a card sits on. Its branch keeps growing that way. */
type Dir = "left" | "right" | "above" | "below";


interface Pending {
  key: string;
  x: number;
  y: number;
  /** The words being explained; empty for a box drawn on an image. */
  label: string;
  /** What the placeholder says, when it isn't explaining words. */
  text?: string;
  parentId?: string;
  /** The piece of the parent the words were picked in. */
  piece?: string;
  box?: { x: number; y: number; w: number; h: number };
}

const NONE: MarkFor[] = [];
const NO_STAGES: Record<string, CardStage> = {};


type Restack = "front" | "back" | "forward" | "backward";


const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName));

/** The words around the selection on its PDF page (the page's text layer), up to 400 letters either side. */
function wordsAround(text: string): string {
  const sel = window.getSelection();
  if (!sel?.rangeCount) return "";
  const range = sel.getRangeAt(0);
  const node = range.startContainer;
  const layer = (node instanceof Element ? node : node.parentElement)?.closest(".textLayer");
  if (!layer) return "";
  const side = (from: boolean) => {
    const r = document.createRange();
    r.selectNodeContents(layer);
    if (from) r.setEnd(range.startContainer, range.startOffset);
    else r.setStart(range.endContainer, range.endOffset);
    return r.toString().replace(/\s+/g, " ");
  };
  return `${side(true).slice(-400)}${text}${side(false).slice(0, 400)}`.trim();
}

/** A question of your own about words picked in a PDF, answered on a card beside them. */
function PdfAsk({ onAsk }: { onAsk: (q: string) => void }) {
  const [ask, setAsk] = useState("");
  return (
    // Its own press: the menu around it keeps the words selected by never taking the focus, but this takes it.
    <form
      className="grow-ask pdf-ask"
      onMouseDown={(e) => e.stopPropagation()}
      onSubmit={(e) => {
        e.preventDefault();
        if (ask.trim()) onAsk(ask.trim());
      }}
    >
      <input value={ask} onChange={(e) => setAsk(e.target.value)} placeholder="Or ask about it…" />
    </form>
  );
}

export function Canvas({ canvasId }: { canvasId: string }) {
  // The ? menu's tutorials, fetched with the page rather than when the menu opens.
  useEffect(() => void loadTutorials(), []);
  const admin = useIsAdmin();
  const anonymous = useIsAnonymous();
  const me = useMe();
  const canCall = canCallWith(me.speech);
  // A call carried over from the canvas they started this one from goes on here.
  const [calling, setCalling] = useState(() => {
    try {
      if (sessionStorage.getItem(CALL_CARRY) !== canvasId) return false;
      sessionStorage.removeItem(CALL_CARRY);
      return true;
    } catch {
      return false;
    }
  });
  const [carried] = useState(calling);
  // Opened from saseo.app/go on a phone: three big ways in, until one is picked.
  const [phoneStart, setPhoneStart] = useState(() => new URLSearchParams(location.search).has("phone"));
  const leavePhoneStart = () => {
    setPhoneStart(false);
    if (location.search) history.replaceState(null, "", location.pathname);
  };
  // The notebook open beside the canvas, and whether to run it (one just asked for).
  const [notebook, setNotebook] = useState<{ id: string; autoRun: boolean } | null>(null);
  const seenNotebooks = useRef<Set<string> | null>(null);
  // Words selected on a PDF page, waiting for "Explain".
  // From the PDF reader, also where on which page (fractions of it), to find them again on the page taken out.
  // Words selected in a PDF that are a reference: the works they point to, once the decision model says so.
  const [pdfRef, setPdfRef] = useState<{ text: string; entries: { n?: number; entry: string; href: string }[] } | null>(null);
  // What words picked in a PDF mean, shown under them: being found, found, or not.
  const [docGloss, setDocGloss] = useState<{ text: string; left: number; top: number; means?: string; failed?: boolean } | null>(null);
  useEffect(() => {
    if (!docGloss) return;
    const away = (e: PointerEvent) => !(e.target as HTMLElement).closest?.(".gloss-pop") && setDocGloss(null);
    const key = (e: KeyboardEvent) => e.key === "Escape" && setDocGloss(null);
    const stopAway = onTapAway(away);
    window.addEventListener("keydown", key);
    return () => {
      stopAway();
      window.removeEventListener("keydown", key);
    };
  }, [docGloss]);
  // A box shift-dragged on a PDF page, waiting for what to do with it: explained, or a question asked about it.
  const [pdfBox, setPdfBox] = useState<{ img: ImageItem; at: { page: number; x0: number; y0: number; x1: number; y1: number }; left: number; top: number; area?: { x0: number; y0: number; x1: number; y1: number } } | null>(null);
  useEffect(() => {
    if (!pdfBox) return;
    const away = (e: PointerEvent) => !(e.target as HTMLElement).closest?.(".pdf-box-menu") && setPdfBox(null);
    const key = (e: KeyboardEvent) => e.key === "Escape" && setPdfBox(null);
    const stopAway = onTapAway(away);
    window.addEventListener("keydown", key);
    return () => {
      stopAway();
      window.removeEventListener("keydown", key);
    };
  }, [pdfBox]);
  const [pdfSel, setPdfSel] = useState<{ imageId: string; text: string; rect: DOMRect; at?: { page: number; x0: number; y0: number; x1: number; y1: number; boxes: PdfHighlight["boxes"] } } | null>(null);
  // On a touch screen, the selection's handles being dragged (the page sees no touch, only the selection changing):
  // the menu steps out of the way till it settles, then comes back where the words now are.
  const [pdfSelMoving, setPdfSelMoving] = useState(false);
  const pdfSelOpen = !!pdfSel;
  // Under the words, kept inside the window: zoomed in, the words can start off its edge; near the bottom, it goes
  // above them instead (its height measured once drawn).
  const pdfSelBox = useRef<HTMLDivElement>(null);
  const [pdfSelH, setPdfSelH] = useState(0);
  useLayoutEffect(() => {
    keepOnScreen(pdfSelBox.current);
    setPdfSelH(pdfSelBox.current?.offsetHeight ?? 0);
  }, [pdfSel]);
  const pdfSelTop = (r: DOMRect) => {
    const vh = window.innerHeight;
    const below = r.bottom + 8;
    if (below + pdfSelH <= vh - 8) return below;
    return r.top - 8 - pdfSelH >= 8 ? r.top - 8 - pdfSelH : Math.max(8, vh - 8 - pdfSelH);
  };
  useEffect(() => {
    if (!pdfSelOpen || !window.matchMedia?.("(pointer: coarse)").matches) return;
    let t: ReturnType<typeof setTimeout> | undefined;
    const change = () => {
      // Typing a question in the menu moves the caret; that isn't the selection changing.
      if ((document.activeElement as HTMLElement | null)?.closest?.(".pdf-sel")) return;
      setPdfSelMoving(true);
      clearTimeout(t);
      t = setTimeout(() => setPdfSelMoving(false), 450);
    };
    document.addEventListener("selectionchange", change);
    return () => {
      clearTimeout(t);
      setPdfSelMoving(false);
      document.removeEventListener("selectionchange", change);
    };
  }, [pdfSelOpen]);
  useEffect(() => {
    // Gone when the selection is.
    const change = () => {
      // Typing a question about the words moves the selection into the box: they're still what it's about.
      if ((document.activeElement as HTMLElement | null)?.closest?.(".pdf-sel")) return;
      if (window.getSelection()?.isCollapsed ?? true) setPdfSel(null);
    };
    document.addEventListener("selectionchange", change);
    // A press anywhere outside it closes it too: a press on the canvas pans without clearing the selection.
    const away = (e: PointerEvent) => {
      if ((e.target as HTMLElement | null)?.closest?.(".pdf-sel")) return;
      setPdfSel((s) => {
        if (s) window.getSelection()?.removeAllRanges();
        return null;
      });
    };
    const stopAway = onTapAway(away);
    return () => {
      document.removeEventListener("selectionchange", change);
      stopAway();
    };
  }, []);
  useEffect(() => {
    if (!pdfSel) return setPdfRef(null);
    const { imageId, text, at } = pdfSel;
    // A reference is never short: a few words are only explained.
    if (text.trim().split(/\s+/).length <= 8) return setPdfRef(null);
    let live = true;
    const t = setTimeout(() => {
      // With the words around them on the page: alone, a sentence of the paper's own can pass for a citation.
      api.selectedInDoc(imageId, text, at?.page, wordsAround(text.replace(/\s+/g, " ").trim())).then(
        (r) => live && setPdfRef(r.reference && r.entries.length ? { text, entries: r.entries } : null),
        () => {}, // not known: the words are explained, as ever
      );
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [pdfSel?.imageId, pdfSel?.text]); // eslint-disable-line react-hooks/exhaustive-deps
  const api = useMemo(() => canvasApi(canvasId), [canvasId]);
  const keepCardHeight = (c: CardItem, h: number) => {
    if (Math.abs((c.drawnH ?? 0) - h) <= 8) return;
    clearTimeout(sizeTimers.current[c.id]);
    sizeTimers.current[c.id] = setTimeout(() => void api.cardHeight(c.id, h).catch(() => {}), 1500);
  };
  const keepMapSize = (id: string, w: number, h: number) => {
    clearTimeout(sizeTimers.current[id]);
    sizeTimers.current[id] = setTimeout(() => void api.mapSize(id, w, h).catch(() => {}), 1500);
  };
  const [name, setName] = useState("");
  const [trashedAt, setTrashedAt] = useState<string | undefined>();
  // Sharing: what you can do here, who else is on it, and (for its owner) the links to it.
  const [role, setRole] = useState<Role>("owner");
  const [ownerName, setOwnerName] = useState<string | undefined>();
  const [members, setMembers] = useState<Member[]>([]);
  const [aiReaders, setAiReaders] = useState<NonNullable<CanvasInfo["aiReaders"]>>([]);
  const [links, setLinks] = useState<ShareLink[]>([]);
  const [requests, setRequests] = useState<AccessRequest[]>([]);
  const [shareOpen, setShareOpen] = useState(false);
  const [seq, setSeq] = useState(0);
  // What others did since you last looked: still to go through, and whether the list is open.
  const [changes, setChanges] = useState<Change[] | null>(null);
  const [latestSeen, setLatestSeen] = useState(0);
  const [reviewing, setReviewing] = useState(false);
  // The timeline: what happened here in order, and the step being pointed at.
  const [timelineOpen, setTimelineOpen] = useState(false);
  const [steps, setSteps] = useState<TimelineStep[] | null>(null);
  // The tokens the model has written for this canvas, shown at the head of the timeline.
  const [spentTokens, setSpentTokens] = useState<number | null>(null);
  const [pointed, setPointed] = useState<TimelineStep | null>(null);
  const [treeOpen, setTreeOpen] = useState(false);
  // The tree's height, as dragged (0: a third of the window).
  const [treeDragged, setTreeDragged] = useState(() => {
    try {
      return Number(localStorage.getItem("librarian.treeHeight")) || 0;
    } catch {
      return 0;
    }
  });
  const treeHeight = () => (treeDragged ? Math.min(treeDragged, innerHeight * 0.85) : innerHeight / 3);
  // What the pointer is over in the timeline's tree, lit where it is on the canvas. Marked by an attribute React
  // doesn't manage, so it's the same for every kind of thing and nothing re-rendered drops it.
  const treeHover = (id: string | null) => {
    for (const el of document.querySelectorAll("[data-tl-hover]")) el.removeAttribute("data-tl-hover");
    if (!id) return;
    const sel = ["data-card-id", "data-note-id", "data-image-id", "data-outline-id"].map((a) => `[${a}="${CSS.escape(id)}"]`).join(", ");
    stageRef.current?.querySelector(sel)?.setAttribute("data-tl-hover", "");
  };
  // The canvas as it was at a step of the timeline, shown in place of now until you come back.
  const [past, setPast] = useState<{ step: TimelineStep; seq: number; at?: string; items: Item[] } | null>(null);
  const viewOnly = role === "viewer" || past !== null;
  const [notFound, setNotFound] = useState(false);
  const [items, setItems] = useState<Item[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setErrorRaw] = useState<string | null>(null);
  // A dropped connection reads as that, not as the browser's "TypeError: Failed to fetch".
  const setError = useCallback((m: string | null) => setErrorRaw(m && m.replace(/TypeError: (Failed to fetch|NetworkError[^.]*\.?|Load failed)/, "the connection to Saseo dropped. Try again in a moment.")), []);
  // The canvas couldn't be reached on its last look: said, and looked at again until it answers.
  const [offline, setOffline] = useState(false);
  const [view, setView] = useState<View>(() => loadView(canvasId));
  const [draft, setDraft] = useState<{ imageId: string; start: { x: number; y: number }; end: { x: number; y: number } } | null>(null);
  /** The picture whose box button is on: by a finger, its next drag draws a box instead of moving the canvas. */
  const [boxArmed, setBoxArmed] = useState<string | null>(null);
  // A container being dragged, with everything that hangs off it.
  // A connection being dragged from one card's port, to ask how it relates to another card.
  const [link, setLink] = useState<{ from: string; side: Side; start: { x: number; y: number }; end: { x: number; y: number } } | null>(null);
  // A connection just dropped on another card: what to ask about the two, chosen from a menu there.
  const [relAsk, setRelAsk] = useState<{ a: string; b: string; x: number; y: number; left: number; top: number; line: { start: { x: number; y: number }; end: { x: number; y: number } } } | null>(null);
  // Snap to grid: things dragged land on the canvas's dots, which then follow the canvas (per browser).
  // One card or map shown as a page of its own, filling the window, until it's restored.
  // What's open in the panel. Reloaded, the tab's history step says what was open, so it opens again.
  const [maxed, setMaxed] = useState<string | null>(() => (typeof history !== "undefined" && (history.state as { saseo?: { panel?: string | null } } | null)?.saseo?.panel) || null);
  const [snap, setSnap] = useState(() => {
    try {
      return localStorage.getItem("librarian.snap") === "1";
    } catch {
      return false;
    }
  });
  const [drag, setDrag] = useState<{
    /** A categorized country dragged by its name: saved where it's dropped, unchecked. */
    free?: boolean;
    ids: string[];
    start: { x: number; y: number };
    orig: Record<string, { x: number; y: number }>;
    /** The source the dragged card must stay off, grown by the gap, and the card's own size. */
    avoid: { box: Box; w: number; h: number; x0: number; y0: number } | null;
    dx: number;
    dy: number;
    /** Zoomed far out: a Shift-click without a drag picks the card (to delete, or move with others). */
    pickOnClick?: string;
    /** A card or map: a click without a drag opens it in the panel, the way a map app opens a place. */
    open?: string;
    shift?: boolean;
    /** A row dragged by its bus: up and down only, and no higher than the bus can come down to. */
    upDown?: { minDy: number };
  } | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  // A line pointed at: the card it leads to. It's lit, with both the cards it joins.
  const [lineHover, setLineHover] = useState<string | null>(null);
  /** Each line that can be pointed at, by its key: what's at its ends, to light with it. */
  const lineEnds = useRef(new Map<string, string[]>());
  /** A wide band along a line, unseen, to point at from far out (to about 70%): the line lights, and what it joins. */
  const hitBand = (key: string, d: string, ends: string[]) => {
    lineEnds.current.set(key, ends);
    if (view.scale > 0.7) return [];
    return [<path key={`${key}-hit`} d={d} className="connector-hit" data-pan="1" onPointerEnter={() => setLineHover(key)} onPointerLeave={() => setLineHover((h) => (h === key ? null : h))} />];
  };
  /** Whether a thing is at an end of the line pointed at. */
  const atLineEnd = (id: string) => lineHover !== null && (lineEnds.current.get(lineHover)?.includes(id) ?? false);
  if (lineHover && view.scale > 0.7) setLineHover(null);
  // The image or card the stacking buttons act on.
  const [selected, setSelected] = useState<string | null>(null);
  const selectedRef = useRef<string | null>(null);
  selectedRef.current = selected;
  /** Whether the finger panning now has moved: a pan begun on a card's head isn't then a tap on it. */
  const panMoved = useRef(false);
  // Several things chosen at once by Shift-dragging a box round them, to delete together.
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [marquee, setMarquee] = useState<{ start: { x: number; y: number }; end: { x: number; y: number } } | null>(null);
  // The card whose border a tap has readied for resizing by touch; picking anything else unreadies it.
  const [resizeArmed, setResizeArmed] = useState<string | null>(null);
  // Drawing by hand: a tap on empty canvas offers Draw or Pan. Drawing goes back to panning on its
  // own once you've stopped for INK_IDLE, so it never leaves you stuck not knowing what a drag does.
  const [tapAsk, setTapAsk] = useState<{ x: number; y: number } | null>(null);
  const tapStart = useRef<{ id: number; x: number; y: number; t: number } | null>(null);
  const [inkOn, setInkOn] = useState(false);
  const inkOnRef = useRef(false);
  inkOnRef.current = inkOn;
  // This drawing's strokes so far (canvas coordinates), the one being drawn, and time left before panning.
  const [inkDone, setInkDone] = useState<number[][]>([]);
  const inkDoneRef = useRef(inkDone);
  inkDoneRef.current = inkDone;
  const [inkLive, setInkLive] = useState<number[] | null>(null);
  const [inkLeft, setInkLeft] = useState<number | null>(null);
  // What the first stroke started on: the drawing goes where it goes.
  const inkAnchor = useRef<string | undefined>(undefined);
  /** A box just drawn on a photo, waiting to be told: explain it, or look at the work in it. */
  const [boxAsk, setBoxAsk] = useState<{ imageId: string; area: { x0: number; y0: number; x1: number; y1: number }; asking?: string } | null>(null);
  useEffect(() => {
    if (resizeArmed && selected !== resizeArmed) setResizeArmed(null);
  }, [selected, resizeArmed]);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [lens, setLens] = useState<string | undefined>();
  const [goalsOpen, setGoalsOpen] = useState(() => {
    try {
      return localStorage.getItem("librarian.goalsOpen") === "1";
    } catch {
      return false;
    }
  });
  const [goalLit, setGoalLit] = useState<Set<string>>(new Set());
  // What the librarian was asked to find on a call, blinking where it is.
  const [blinking, setBlinking] = useState<string | null>(null);
  const [dockOpen, setDockOpen] = useState(false);
  // A piece's picture is hovered: outline where it is on its image.
  const [peek, setPeek] = useState<{ imageId: string; rect: Rect } | null>(null);
  // Explanations asked for but not on the canvas yet: a placeholder shows where each will land,
  // so a selection is answered at once rather than after the server replies.
  const [expected, setExpected] = useState<Pending[]>([]);
  // How tall each card is drawn here, as measured; one not measured (zoomed out, nothing is) is drawn at the height
  // it was last drawn at, on any device (its drawnH).
  const [heights, setHeights] = useState<Record<string, number>>({});
  // A map's drawn size, sent once it has settled (a map drawn grows for a moment as its boxes are placed).
  const sizeTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  /** Maps' widths as drawn: a paper's map grows wider as it's opened. */
  const [widths, setWidths] = useState<Record<string, number>>({});
  /** While drawing a collapsed card's lines for its miniature: it's drawn there expanded, as tall as its copy. */
  const miniLines = useRef(false);
  const copyHeights = useRef<Record<string, number>>({});
  /** Each collapsed card's miniature's width, for the card to fit around it. */
  const [miniSize, setMiniSize] = useState<Record<string, { w: number; h: number }>>({});
  // A box pointed at in a miniature: what it is, said where that miniature's owner has its title.
  const [miniPeek, setMiniPeek] = useState<{ of: string; label: string } | null>(null);
  const peekAt = (of: string) => (label: string | null) => setMiniPeek((p) => (label ? (p?.of === of && p.label === label ? p : { of, label }) : p?.of === of ? null : p));
  // A note being written, not yet saved: where it goes and what it's about.
  const [noteDraft, setNoteDraft] = useState<{ x: number; y: number; on?: { id: string; key?: string; quote?: string } } | null>(null);
  const startNoteRef = useRef<() => void>(() => {});
  // Something to bring into view once it has loaded (opened on a call).
  const [focusNext, setFocusNext] = useState<string | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  // On a phone, a tap on text opens it to read at a comfortable size (Reader.tsx).
  // Zoomed out, a tap on a title opens it in the panel, not to read; a tap on its words opens them to read, not the panel.
  const farOutRef = useRef(false);
  const iconicRef = useRef(false);
  // Far out (iconic), the words aren't drawn and can't be read: a tap there is someone finding their way (a pan begun, a missed
  // tap), never asking to read, so nothing opens.
  const reader = useTapToRead(stageRef, () => !inkOnRef.current && !iconicRef.current, () => !farOutRef.current, (id) => openPanel(id));
  const imgRefs = useRef<Record<string, HTMLImageElement | null>>({});
  const pan = useRef<{ x: number; y: number; vx: number; vy: number } | null>(null);
  const [spaceHeld, setSpaceHeld] = useState(false);
  // Find on the canvas, opened with /.
  const [finding, setFinding] = useState(false);
  // The glossary takes the same place down the right as find: one or the other is open, never both.
  const [glossaryOpen, setGlossaryOpen] = useState(false);
  // The word it's opened at, from a word's "In the glossary": its list shows that word.
  const [glossaryAt, setGlossaryAt] = useState<{ word: string } | null>(null);
  const openGlossary = (word: string) => (setGlossaryAt({ word }), setGlossaryOpen(true));
  useEffect(() => void (finding && setGlossaryOpen(false)), [finding]);
  useEffect(() => void (glossaryOpen && setFinding(false)), [glossaryOpen]);
  // Categorize: the cards moved into countries of their kinds, and back again (src/categorize.ts). What's said while
  // it sorts or moves them; and a kind being split by what the reader says.
  const [cat, setCat] = useState<Categorized | null>(null);
  const [catSay, setCatSay] = useState("");
  const [splitAsk, setSplitAsk] = useState<{ path: string; name: string } | null>(null);
  const [splitBy, setSplitBy] = useState("");
  const catBusy = useRef(false);
  // Bumped when Categorize is turned off: a sort still under way for new cards is then dropped, not finished.
  const catGen = useRef(0);
  // What the reader asked for while categorizing was busy (sorting new cards in, say): said, and done right after.
  const catQueued = useRef<(() => void) | null>(null);
  const catFree = () => {
    catBusy.current = false;
    const next = catQueued.current;
    catQueued.current = null;
    if (next) setTimeout(next, 0);
  };
  // Find and the timeline's list both sit down the right: one at a time.
  useEffect(() => {
    if (!finding) return;
    setTimelineOpen(false);
    setPointed(null);
    setPast(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finding]);
  // While it's open, closed sections are built so their words can be found.
  useEffect(() => setFindingOpen(finding), [finding]);
  // Holding Space pans from anywhere, even over a slide (where a drag draws a box).
  const panning = spaceHeld;
  // Below this zoom the words are too small to read: cards offer Move or Select text on hover.
  const farOut = view.scale < FAR_OUT;
  farOutRef.current = farOut;
  const iconic = view.scale < ICONIC;
  iconicRef.current = iconic;

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      // Keys pressed in the panel are the panel's; the canvas beside it keeps its own. Over the panel, space
      // scrolls what's being read.
      if (e.key === " " ? inPanel(e) : inPanelBox(e)) return;
      if (isTyping(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === " ") {
        e.preventDefault();
        setSpaceHeld(true);
      } else if (e.key === "+" || e.key === "=") {
        // + adds, like the button says (= is the same key without Shift). / is kept for search.
        e.preventDefault();
        setDockOpen(true);
      } else if (e.key === "n" || e.key === "N") {
        e.preventDefault();
        startNoteRef.current();
      } else if (e.key === "/") {
        e.preventDefault();
        setFinding(true);
      }
    };
    const up = (e: KeyboardEvent) => e.key === " " && setSpaceHeld(false);
    const blur = () => setSpaceHeld(false);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, []);

  const refresh = useCallback(async () => {
    try {
      const s = await api.state();
      setName(s.name);
      setTrashedAt(s.trashedAt);
      setRole(s.role ?? "owner");
      setOwnerName(s.ownerName);
      setMembers(s.members ?? []);
      setAiReaders(s.aiReaders ?? []);
      setLinks(s.links ?? []);
      setRequests(s.requests ?? []);
      setSeq(s.seq);
      // Hidden items stay in the log (undo can bring them back) but aren't drawn or laid out around.
      setItems(s.items.filter((i) => !i.hidden));
      setGoals(s.goals ?? []);
      setLens(s.lens);
      setLoaded(true);
      setOffline(false);
    } catch (e) {
      if (e instanceof CanvasNotFound) setNotFound(true);
      else if (lostConnection(e)) setOffline(true);
      else setError(String(e));
    }
  }, [api]);
  useEffect(() => {
    if (!offline) return;
    const t = setInterval(refresh, 3000);
    return () => clearInterval(t);
  }, [offline, refresh]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // Live: every open copy of this canvas (your phone and your desktop, say) hears what changes as it
  // happens, and sees the camera's stills from the other.
  const [clientId] = useState(() => Math.random().toString(36).slice(2, 12));
  const [viewers, setViewers] = useState(1);
  const [frames, setFrames] = useState<Record<string, number>>({});
  const [pointers, setPointers] = useState<Record<string, { user: string; name: string; x: number; y: number; at: number }>>({});
  const meRef = useRef<string | undefined>(undefined);
  meRef.current = me.user?.id;
  // What happens on the canvas, as it happens: one socket both ways (where a network won't allow one, the event stream,
  // with the pointer sent by POST). While neither is up, the canvas looks for changes on a timer instead.
  const socketRef = useRef<WebSocket | null>(null);
  const [streamUp, setStreamUp] = useState(false);
  useEffect(() => {
    let closed = false;
    let t: ReturnType<typeof setTimeout> | undefined;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let es: EventSource | null = null;
    let tries = 0;
    // A change (or work in progress) arrived: fetch the canvas soon, at most a few times a second while they stream.
    const soon = () => {
      if (t) return;
      t = setTimeout(() => {
        t = undefined;
        refresh();
      }, 150);
    };
    const on = (event: string, data: unknown) => {
      if (event === "changed") soon();
      else if (event === "viewers") setViewers((data as { n: number }).n);
      else if (event === "pointer") {
        // The others' pointers, as they move (your own, from your other devices, aren't shown).
        const d = data as { client: string; user: string; name?: string; x?: number; y?: number; gone?: boolean };
        if (d.user && d.user === meRef.current) return;
        setPointers((all) => {
          const next = { ...all };
          if (d.gone || d.x === undefined || d.y === undefined) delete next[d.client];
          else next[d.client] = { user: d.user, name: d.name ?? "Someone", x: d.x, y: d.y, at: Date.now() };
          return next;
        });
      } else if (event === "frame") {
        const f = data as { id: string; at: number };
        setFrames((all) => ({ ...all, [f.id]: f.at }));
      }
    };
    const stream = () => {
      if (typeof EventSource === "undefined" || closed) return;
      es = new EventSource(`/api/canvases/${encodeURIComponent(canvasId)}/live?client=${clientId}`);
      // Back after a dropped connection: catch up on what was missed.
      es.addEventListener("open", () => (setStreamUp(true), soon()));
      es.addEventListener("error", () => setStreamUp(false));
      for (const ev of ["changed", "viewers", "pointer", "frame"]) es.addEventListener(ev, (e) => on(ev, JSON.parse((e as MessageEvent).data || "null")));
    };
    const connect = () => {
      if (closed) return;
      if (typeof WebSocket === "undefined") return stream();
      const ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/api/canvases/${encodeURIComponent(canvasId)}/socket?client=${clientId}`);
      let opened = false;
      ws.onopen = () => {
        opened = true;
        tries = 0;
        socketRef.current = ws;
        setStreamUp(true);
        soon();
      };
      ws.onmessage = (e) => {
        try {
          const m = JSON.parse(String(e.data)) as { event: string; data?: unknown };
          on(m.event, m.data);
        } catch {}
      };
      ws.onclose = () => {
        if (socketRef.current === ws) socketRef.current = null;
        setStreamUp(false);
        if (closed) return;
        // Never got through: this network doesn't pass sockets, so the event stream instead. Dropped (a restart, a
        // flaky network): again, soon, then less often.
        if (!opened && tries++ >= 1) return stream();
        retry = setTimeout(connect, Math.min(10_000, 1000 * 2 ** Math.min(tries, 4)));
      };
    };
    connect();
    return () => {
      closed = true;
      clearTimeout(t);
      clearTimeout(retry);
      es?.close();
      socketRef.current?.close();
      socketRef.current = null;
    };
  }, [canvasId, clientId, refresh]);

  // My pointer, shared while someone else has the canvas open: a few times a second, in the canvas's own units.
  const toWorldRef = useRef<((x: number, y: number) => { x: number; y: number }) | null>(null);
  useEffect(() => {
    const el = stageRef.current;
    if (!el || viewers < 2) return;
    let last = 0;
    let sent: { x: number; y: number } | null = null;
    let t: ReturnType<typeof setTimeout> | undefined;
    // Up the socket when it's open; else by POST.
    const sendPointer = (at: { x: number; y: number } | { gone: true }) => {
      const ws = socketRef.current;
      if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: "pointer", ...at }));
      else void api.pointer(clientId, at);
    };
    const send = (e: PointerEvent) => {
      const at = toWorldRef.current?.(e.clientX, e.clientY);
      if (!at) return;
      const go = () => {
        last = Date.now();
        sent = { x: Math.round(at.x), y: Math.round(at.y) };
        sendPointer(sent);
      };
      clearTimeout(t);
      if (Date.now() - last >= 80) go();
      else t = setTimeout(go, 80);
    };
    const gone = () => {
      clearTimeout(t);
      if (sent) sendPointer({ gone: true });
      sent = null;
    };
    // A finger has no pointer between touches: where it last touched shows, until it goes quiet.
    const left = (e: PointerEvent) => e.pointerType !== "touch" && gone();
    el.addEventListener("pointermove", send);
    el.addEventListener("pointerdown", send);
    el.addEventListener("pointerleave", left);
    return () => {
      el.removeEventListener("pointermove", send);
      el.removeEventListener("pointerdown", send);
      el.removeEventListener("pointerleave", left);
      gone();
    };
  }, [viewers, api, clientId]);
  // A pointer that's gone quiet goes (its tab closed, its phone put down).
  const anyPointer = Object.keys(pointers).length > 0;
  useEffect(() => {
    if (!anyPointer) return;
    const t = setInterval(() => setPointers((all) => {
      const live = Object.entries(all).filter(([, p]) => Date.now() - p.at < 10_000);
      return live.length === Object.keys(all).length ? all : Object.fromEntries(live);
    }), 2000);
    return () => clearInterval(t);
  }, [anyPointer]);

  // Poll only while some card is still being written.
  const pending = items.some(
    (i) =>
      (i.kind === "image" && i.video?.hosted === "downloading") ||
      (i.kind === "card" &&
      (isPending(i) ||
        i.chatPending ||
        i.shaping === "working" ||
        i.looking === "working" ||
        Boolean(i.ext?.some((e) => e.status === "working")) ||
        Boolean(i.sections?.some((sec) => sec.status === "working")) ||
        // Still waiting to hear where its subject is taught.
        (i.stage === "done" && Boolean(i.sem) && !i.taught && !i.relates && !i.objectKind))),
  );
  // While a diagram is being drawn, poll fast enough to watch it appear.
  const drawing = items.some((i) => i.kind === "card" && i.objectKind === "diagram" && isPending(i));
  // Only while nothing tells it of changes (the socket or the stream down): otherwise they arrive as they happen.
  useEffect(() => {
    if (!pending || streamUp) return;
    const t = setInterval(refresh, drawing ? 350 : 1000);
    return () => clearInterval(t);
  }, [pending, drawing, refresh, streamUp]);
  // A read PDF's reference list, fetched once per PDF on the canvas (or whose reading is), so "[74]" says what 74 is.
  const [docRefs, setDocRefs] = useState<Record<string, Record<number, string>>>({});
  const askedRefs = useRef(new Set<string>());
  useEffect(() => {
    for (const i of items) {
      const doc = i.kind === "image" && i.doc && !i.hidden ? i.id : i.kind === "card" && i.origin?.kind === "page" && i.sections?.length ? i.origin.doc : undefined;
      if (!doc || askedRefs.current.has(doc)) continue;
      askedRefs.current.add(doc);
      api.docReferences(doc).then(
        (r) => setDocRefs((all) => ({ ...all, [doc]: r.references })),
        () => askedRefs.current.delete(doc),
      );
    }
  }, [items, api]);
  // A shared canvas can change under you: look for others' changes every few seconds.
  const shared = role !== "owner" || members.length > 0;
  useEffect(() => {
    if (!shared || pending || streamUp) return;
    const t = setInterval(refresh, 3000);
    return () => clearInterval(t);
  }, [shared, pending, refresh, streamUp]);

  // Coming back: what others did since you last looked.
  useEffect(() => {
    api.since().then((r) => {
      setChanges(r.changes);
      setLatestSeen(r.latest);
    }, () => setChanges([]));
  }, [api]);
  // With nothing left to go through, what's here now counts as seen (a few seconds at a time).
  const seenSent = useRef(0);
  useEffect(() => {
    if (changes === null || changes.length > 0 || seq <= seenSent.current) return;
    const t = setTimeout(() => {
      seenSent.current = seq;
      void api.seen(seq).catch(() => {});
    }, 3000);
    return () => clearTimeout(t);
  }, [changes, seq, api]);
  const keepChange = (c: Change) => setChanges((all) => (all ?? []).filter((x) => x !== c));
  const undoChange = async (c: Change) => {
    try {
      if (c.what === "added") await api.hide([c.id]);
      else if (c.what === "removed") await api.show([c.id]);
      else if (c.what === "moved" && c.before) await api.move([{ id: c.id, x: c.before.x, y: c.before.y }]);
      keepChange(c);
      await refresh();
    } catch (e) {
      setError(`Couldn't undo that: ${e}`);
    }
  };
  const doneReviewing = () => {
    setReviewing(false);
    setChanges([]);
    void api.seen(Math.max(latestSeen, seq)).catch(() => {});
  };

  useEffect(() => saveView(canvasId, view), [canvasId, view]);


  const rename = async (next: string) => {
    const clean = next.trim();
    if (!clean || clean === name) return;
    setName(clean);
    try {
      setName((await canvasesApi.rename(canvasId, clean)).name);
    } catch (e) {
      setError(`Couldn't rename: ${e}`);
    }
  };

  // ---- Undo and redo ----
  // Every step is reversible because removal only hides. A new step after an undo starts a new
  // branch; the steps it replaced are still in the log.

  interface Step {
    label: string;
    undo: () => Promise<unknown>;
    redo: () => Promise<unknown>;
  }
  const undoStack = useRef<Step[]>([]);
  const redoStack = useRef<Step[]>([]);
  const [, setStackVersion] = useState(0);
  const bump = () => setStackVersion((n) => n + 1);

  const pushStep = (step: Step) => {
    undoStack.current.push(step);
    redoStack.current = [];
    bump();
  };

  /** Records that `ids` were just added; undo hides them and whatever hangs off them. */
  const added = (label: string, ids: string[]) => {
    let hiddenIds: string[] = ids;
    pushStep({
      label,
      undo: async () => {
        hiddenIds = (await api.hide(ids)).ids;
      },
      redo: () => api.show(hiddenIds),
    });
  };

  /** Saying more on a card: undo takes it away (with what grew from it), redo puts back what was taken. */
  const grewStep = (cardId: string, extId: string) => {
    let taken: Extension[] = [];
    pushStep({
      label: "say more",
      undo: async () => {
        taken = (await api.unextend(cardId, extId)).taken;
      },
      redo: () => api.restoreExt(cardId, taken),
    });
  };
  /** Taking a grown shape away: undo puts it back. */
  const ungrewStep = (cardId: string, extId: string, taken: Extension[]) => {
    if (!taken.length) return;
    pushStep({ label: "take away", undo: () => api.restoreExt(cardId, taken), redo: () => api.unextend(cardId, extId) });
  };

  /** Words in a PDF taken as a reference: the paper they cite, found and added beside the PDF. */
  const findAndAdd = async (img: ImageItem, text: string) => {
    const at = besideAsked(img, img.h);
    const { x, y } = freeSpot([...taken, ...promised.current], { ...at, w: DOC_WIDTH + 64 + SOURCE_WIDTH, h: 900 }, 60, 1400, "any");
    const done = expect({ x, y, label: "", text: "Finding the paper it cites…" });
    try {
      const r = await fetch("/api/references/find", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ entry: text }) });
      const found = (r.ok ? await r.json() : {}) as { href?: string; title?: string };
      done();
      if (!found.href) return setError("Couldn't find that paper on arXiv or Crossref.");
      await startFrom(found.href, { x, y, rightward: true }).catch(() => {});
    } catch (e) {
      done();
      setError(`Couldn't look for that paper: ${e}`);
    }
  };

  /** What's selected (and what hangs off it) to a canvas of its own: a link left here, and one back there. */
  const moveOut = async () => {
    const ids = picked.size > 0 ? [...picked] : selected ? [selected] : [];
    if (!ids.length) return;
    try {
      const r = await api.moveOut(ids);
      pushStep({
        label: `move to “${r.canvas.name}”`,
        undo: async () => {
          await api.show(r.ids);
          await api.hide([r.link.id]);
        },
        redo: async () => {
          await api.hide(r.ids);
          await api.show([r.link.id]);
        },
      });
      setSelected(r.link.id);
      await refresh();
    } catch (e) {
      setError(`Couldn't move that to a new canvas: ${e}`);
    }
  };

  /** What's selected (and what hangs off it) copied to a canvas of its own, which opens; it stays here too. */
  const copyOut = async () => {
    const ids = picked.size > 0 ? [...picked] : selected ? [selected] : [];
    if (!ids.length) return;
    try {
      const r = await api.copyOut(ids);
      navigate(`/c/${r.canvas.id}`);
    } catch (e) {
      setError(`Couldn't copy that to a new canvas: ${e}`);
    }
  };

  const remove = async (id: string, label: string) => {
    try {
      const { ids } = await api.hide([id]);
      pushStep({ label, undo: () => api.show(ids), redo: () => api.hide(ids) });
      await refresh();
    } catch (e) {
      setError(`Couldn't remove: ${e}`);
    }
  };

  const undo = async () => {
    const step = undoStack.current.pop();
    if (!step) return;
    await step.undo();
    redoStack.current.push(step);
    bump();
    await refresh();
  };

  /** Sets the words highlighted in a card: shown at once, saved, and undoable. For the reader alone; the model never sees them. */
  const setHighlights = async (c: CardItem, next: CardHighlight[]) => {
    const was = c.highlights ?? [];
    setItems((all) => all.map((i) => (i.id === c.id && i.kind === "card" ? { ...i, highlights: next } : i)));
    // Undoable at once, as it shows at once; a save that fails takes the step back off.
    const step = { label: next.length > was.length ? "highlight" : "remove highlight", undo: () => api.highlights(c.id, was), redo: () => api.highlights(c.id, next) };
    pushStep(step);
    try {
      await api.highlights(c.id, next);
    } catch (e) {
      undoStack.current = undoStack.current.filter((s) => s !== step);
      bump();
      setError(`Couldn't save the highlight: ${e}`);
    }
    await refresh();
  };

  /** Sets the words highlighted in a whole PDF, as for a card. */
  const setDocHighlights = async (img: ImageItem, next: PdfHighlight[]) => {
    const was = img.highlights ?? [];
    setItems((all) => all.map((i) => (i.id === img.id && i.kind === "image" ? { ...i, highlights: next } : i)));
    // Undoable at once, as it shows at once; a save that fails takes the step back off.
    const step = { label: next.length > was.length ? "highlight" : "remove highlight", undo: () => api.docHighlights(img.id, was), redo: () => api.docHighlights(img.id, next) };
    pushStep(step);
    try {
      await api.docHighlights(img.id, next);
    } catch (e) {
      undoStack.current = undoStack.current.filter((s) => s !== step);
      bump();
      setError(`Couldn't save the highlight: ${e}`);
    }
    await refresh();
  };

  /** Opens a note about words in a PDF: beside it at their height, below any note already there. */
  const noteOnDoc = (img: ImageItem, quote: string, clientY: number) => {
    let y = Math.round(toWorld(0, clientY).y) - 12;
    for (const n of notes.filter((n) => n.on?.id === img.id).sort((a, b) => a.y - b.y)) if (y < n.y + (heights[n.id] ?? 120) + 16 && y + 80 > n.y) y = n.y + (heights[n.id] ?? 120) + 16;
    setNoteDraft({ x: img.x + img.w + 32, y, on: { id: img.id, quote } });
  };

  /** Opens a note about some words in a card: beside the card at their height, below any note already there. */
  const noteOnWords = (c: CardItem, quote: string, key: string | undefined, clientY: number) => {
    let y = Math.round(cardWorldY(c.id, clientY)) - 12;
    const there = notes.filter((n) => n.on?.id === c.id).sort((a, b) => a.y - b.y);
    for (const n of there) if (y < n.y + (heights[n.id] ?? 120) + 16 && y + 80 > n.y) y = n.y + (heights[n.id] ?? 120) + 16;
    setNoteDraft({ x: c.x + c.w + 32, y, on: { id: c.id, ...(key ? { key } : {}), quote } });
  };

  /** Tints a card, or takes its tint off: shown at once, saved, and undoable. */
  const tint = async (c: CardItem | OutlineItem, next: Tint | null) => {
    const was = c.tint ?? null;
    if (was === next) return;
    setItems((all) => all.map((i) => (i.id === c.id ? { ...i, tint: next } : i)));
    try {
      await api.tint(c.id, next);
      pushStep({ label: next ? "tint" : "remove tint", undo: () => api.tint(c.id, was), redo: () => api.tint(c.id, next) });
    } catch (e) {
      setError(`Couldn't tint it: ${e}`);
    }
    await refresh();
  };

  const redo = async () => {
    const step = redoStack.current.pop();
    if (!step) return;
    await step.redo();
    undoStack.current.push(step);
    bump();
    await refresh();
  };

  const undoRef = useRef(undo);
  const redoRef = useRef(redo);
  const restackRef = useRef<(op: Restack) => void>(() => {});
  undoRef.current = undo;
  redoRef.current = redo;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Keys pressed in the panel are the panel's; the canvas beside it keeps its own.
      if (inPanelBox(e)) return;
      if (!(e.ctrlKey || e.metaKey)) return;
      // Typing has its own undo, except in an empty box (an emptied canvas puts you in its start box):
      // there it's the canvas's, so taking everything off can always be undone.
      const field = e.target as HTMLInputElement | HTMLTextAreaElement | null;
      const empty = field && (field.tagName === "INPUT" || field.tagName === "TEXTAREA") && !field.value;
      if (isTyping(e.target) && !empty) return;
      const k = e.key.toLowerCase();
      if (k === "z" && !e.shiftKey) {
        e.preventDefault();
        undoRef.current();
      } else if ((k === "z" && e.shiftKey) || k === "y") {
        e.preventDefault();
        redoRef.current();
      } else if (e.code === "BracketRight" || e.code === "BracketLeft") {
        // The usual stacking shortcuts: Ctrl+] forward, Ctrl+[ backward, with Shift to the very front or back.
        e.preventDefault();
        const up = e.code === "BracketRight";
        restackRef.current(e.shiftKey ? (up ? "front" : "back") : up ? "forward" : "backward");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const nextUndo = undoStack.current.at(-1);
  const nextRedo = redoStack.current.at(-1);

  // While dragging, draw the dragged items at their new place; the log changes only on release.
  // Categorized and zoomed far out: countries in a row drawn apart sideways, only as far as their names (the same size
  // at any zoom) need to sit side by side. Only where they're drawn; where they're kept is as is.
  const spreadShift = useRef<Map<string, { dx: number; dy: number }> | null>(null);
  // Countries moved by hand (by their name): kept where they were put, left out of the spreading from then on, so
  // neither they nor the others jump about once one is dropped. Forgotten when categorize is turned off.
  const handPlaced = useRef(new Set<string>());
  /** The zoom the countries were last spread apart for. */
  const spreadScale = useRef(0);
  const spreadAt = cat?.on && view.scale < 0.4 ? Math.round(view.scale * 100) / 100 : 0;
  const shown = useMemo(() => {
    const moving = new Set(drag?.ids ?? []);
    let moved = past ? past.items : !drag ? items : items.map((i) => (moving.has(i.id) && i.kind !== "region" ? { ...i, x: drag.orig[i.id].x + drag.dx, y: drag.orig[i.id].y + drag.dy } : i));
    // While something's being dragged, the countries stay drawn apart as they were when it was picked up: worked out
    // again only once it's dropped.
    // Once a country has been moved by hand, the rest stay as they're drawn too: worked out again only at another zoom.
    if (spreadAt && cat && spreadShift.current && (drag || (handPlaced.current.size > 0 && spreadScale.current === spreadAt))) {
      const by = spreadShift.current;
      moved = moved.map((i) => {
        const d = handPlaced.current.has(i.id) ? undefined : by.get(i.id);
        return d && (d.dx || d.dy) && i.kind !== "region" && i.kind !== "ink" ? { ...i, x: i.x + d.dx, y: i.y + d.dy } : i;
      });
    } else if (spreadAt && cat) {
      const boxes = new Map<string, ThingBox>();
      for (const i of moved) if ((i.kind === "card" || i.kind === "image" || i.kind === "outline" || i.kind === "note") && !i.hidden) boxes.set(i.id, { x: i.x, y: i.y, w: i.w, h: i.kind === "image" ? i.h : (heights[i.id] ?? (i.kind === "card" ? i.drawnH : i.h) ?? 400) });
      const cs = countriesOf(cat.chart, boxes)
        .filter((c) => !c.ids.some((id) => handPlaced.current.has(id)))
        .sort((p, q) => p.y - q.y || p.x - q.x);
      // Rows: countries whose tops are close. In each, left to right, each pushed right of the one before until the
      // one before's name (about 12px a letter, with its count and Split) has room.
      const by = new Map<string, { dx: number; dy: number }>();
      const rows: (typeof cs)[] = [];
      for (const c of cs) {
        const row = rows.find((r) => Math.abs(r[0].y - c.y) < 400);
        if (row) row.push(c);
        else rows.push([c]);
      }
      // A name's lines once it wraps at its share of the screen, and how tall it stands above its country: on a
      // phone, names that wrap need room from the row above, as well as from their neighbors.
      const cap = NAME_MAX();
      const tall = (c: (typeof cs)[number]) => {
        const lines = Math.max(1, Math.ceil((c.name.length * 12.5) / (cap - 20)));
        // Split, its kinds' names stand in a band of their own above what's in them, the same size on screen too.
        return lines * 26 + 14 + (c.subs.length ? 34 + 8 + 24 + Math.max(0, GRIP - ABOVE_IMAGE * spreadAt) : 0);
      };
      let dy = 0;
      let lastBottom = -Infinity;
      for (const row of rows) {
        row.sort((p, q) => p.x - q.x);
        // Down only as far as this row's tallest name needs below the row above.
        const top = Math.min(...row.map((c) => c.y)) + dy;
        const need = Math.max(...row.map(tall)) / spreadAt;
        if (top - need < lastBottom) dy += lastBottom - (top - need);
        let shift = 0;
        let end = -Infinity;
        for (const c of row) {
          const x = Math.max(c.x + shift, end);
          shift = x - c.x;
          for (const id of c.ids) by.set(id, { dx: shift, dy });
          // A name wraps at a share of the screen (a phone's is narrow), so only that much room is needed.
          // A split's kinds' names run past their borders as far as they're long: room for them too.
          const subsEnd = Math.max(0, ...c.subs.map((z) => z.x - c.x + (z.name.length * 9.5 + 40) / spreadAt));
          end = x + Math.max(c.w, (Math.min(c.name.length * 12.5, cap) + 30) / spreadAt, subsEnd) + 30 / spreadAt;
        }
        lastBottom = Math.max(...row.map((c) => c.y + c.h)) + dy + 20 / spreadAt;
      }
      // A note on a card goes where its card goes.
      for (const i of moved) if (i.kind === "note" && i.on && by.has(i.on.id) && !by.has(i.id)) by.set(i.id, by.get(i.on.id)!);
      spreadShift.current = by;
      spreadScale.current = spreadAt;
      moved = moved.map((i) => {
        const d = by.get(i.id);
        return d && (d.dx || d.dy) && i.kind !== "region" && i.kind !== "ink" ? { ...i, x: i.x + d.dx, y: i.y + d.dy } : i;
      });
    } else spreadShift.current = null;
    // Ink drawn on something is shown where that thing is now (being dragged, even).
    if (!moved.some((i) => i.kind === "ink" && i.on)) return moved;
    const at = new Map(moved.map((i) => [i.id, i]));
    return moved.map((i) => (i.kind === "ink" && i.on ? { ...i, ...inkPlace(i, at) } : i));
    // `heights` only sizes the countries for spreading them.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, drag, past, spreadAt, cat]);
  const byId = useMemo(() => new Map(shown.map((i) => [i.id, i])), [shown]);
  const images = shown.filter((i): i is ImageItem => i.kind === "image");
  const regions = shown.filter((i): i is RegionItem => i.kind === "region");
  const cards = shown.filter((i): i is CardItem => i.kind === "card");
  const notes = shown.filter((i): i is NoteItem => i.kind === "note");
  const inks = shown.filter((i): i is InkItem => i.kind === "ink");
  const outlines = shown.filter((i): i is OutlineItem => i.kind === "outline");
  // A map's boxes your cards were explained from: by map, then box, the cards.
  const mapLit = useMemo(() => {
    const m = new Map<string, Record<string, string[]>>();
    for (const i of shown) if (i.kind === "card" && i.mapAt) (m.get(i.mapAt.id) ?? m.set(i.mapAt.id, {}).get(i.mapAt.id)!)[i.mapAt.node] = [...(m.get(i.mapAt.id)?.[i.mapAt.node] ?? []), i.id];
    return m;
  }, [shown]);
  // Steps of each map opened onto their own maps: the step's key, and the map it opened.
  const openedSteps = useMemo(() => {
    const out = new Map<string, Map<string, string>>();
    for (const m of outlines) if (m.under) (out.get(m.under.outlineId) ?? out.set(m.under.outlineId, new Map()).get(m.under.outlineId)!).set(m.under.key, m.id);
    return out;
  }, [outlines]);
  // Each card from a mapped source lights the label of the deepest map its part falls under. Where
  // it came from: the words it was asked about, found in a PDF's reading, or the page or moment it
  // was boxed on; a card asked from another card came from wherever that one did.
  const outlineLit = useMemo(() => {
    const out = new Map<string, Record<string, string[]>>();
    if (!outlines.some((m) => m.outline || m.chunked)) return out;
    const mapped = new Set(outlines.map((m) => m.sourceId));
    const norm = (t: string) => t.replace(/\s+/g, " ").trim().toLowerCase();
    const paras = new Map<string, string[]>();
    const fromImage = (img: Item | undefined) =>
      img?.kind !== "image" ? null : img.pdf?.doc && mapped.has(img.pdf.doc) ? { sourceId: img.pdf.doc, at: img.pdf.page } : img.moment && mapped.has(img.moment.videoImageId) ? { sourceId: img.moment.videoImageId, at: img.moment.t } : null;
    const place = (card: CardItem): { sourceId: string; from?: number; at?: number } | null => {
      let c: CardItem = card;
      for (let hop = 0; hop < 60; hop++) {
        const p = byId.get(c.parentId);
        if (!p) return null;
        // A PDF's reading stands for the PDF; a linked page's reading is mapped itself.
        const sourceOf = p.kind === "card" && p.origin?.kind === "page" && p.pageText ? (p.origin.doc ?? p.id) : null;
        if (p.kind === "card" && sourceOf && mapped.has(sourceOf) && p.pageText) {
          const words = norm(c.mark?.text ?? c.selection ?? "");
          if (!words) return null;
          let ps = paras.get(p.id);
          if (!ps) paras.set(p.id, (ps = paragraphs(p.pageText).map(norm)));
          const i = ps.findIndex((x) => x.includes(words));
          return i >= 0 ? { sourceId: sourceOf, from: i } : null;
        }
        if (p.kind === "region") return fromImage(byId.get(p.imageId));
        if (p.kind === "image") return fromImage(p);
        if (p.kind !== "card") return null;
        c = p;
      }
      return null;
    };
    const depth = (m: OutlineItem | undefined): number => (m?.under ? 1 + depth(byId.get(m.under.outlineId) as OutlineItem | undefined) : 0);
    for (const c of cards) {
      if (c.hidden) continue;
      const where = place(c);
      if (!where) continue;
      let best: { m: OutlineItem; key: string; d: number } | null = null;
      for (const m of outlines) {
        if (m.sourceId !== where.sourceId) continue;
        // A paper's chunks know their pages too: a card from a page of the PDF lights the chunk that page is in.
        const onPage = (map: NonNullable<OutlineItem["chunked"]>, page: number) =>
          map.chunks.filter((x) => x.page !== undefined && x.page <= page).at(-1)?.id ?? null;
        const key = m.chunked
          ? where.from !== undefined
            ? chunkAt(m.chunked, where.from)
            : m.chunked.paper && where.at !== undefined
              ? onPage(m.chunked, where.at)
              : null
          : labelAt(m, where);
        const d = depth(m);
        if (key && (!best || d > best.d)) best = { m, key, d };
      }
      if (!best) continue;
      const lit = out.get(best.m.id) ?? out.set(best.m.id, {}).get(best.m.id)!;
      (lit[best.key] ??= []).push(c.id);
    }
    return out;
  }, [outlines, cards, byId]);
  const [wantFocus, setWantFocus] = useState<string | null>(null);
  /** Cards asked for here, until it's known whether each is new or one already on the canvas. */
  const askedHere = useRef(new Set<string>());

  const toWorld = useCallback(
    (clientX: number, clientY: number) => {
      const r = stageRef.current!.getBoundingClientRect();
      return { x: (clientX - r.left - view.x) / view.scale, y: (clientY - r.top - view.y) / view.scale };
    },
    [view],
  );
  toWorldRef.current = toWorld;

  /** Where on the canvas a point on a card is: inside a collapsed card's miniature, where it is in the card itself. */
  const cardWorldY = (id: string, clientY: number) => {
    const el = miniOf.has(id) ? stageRef.current?.querySelector<HTMLElement>(`[data-card-id="${CSS.escape(id)}"]`) : null;
    const r = el?.getBoundingClientRect();
    return el && r?.height ? el.offsetTop + ((clientY - r.top) * el.offsetHeight) / r.height : toWorld(0, clientY).y;
  };

  /** A drawn diagram's picture on the canvas, in canvas coordinates, measured where it's laid out in its card. */
  const diagramWorld = (cardId: string, figure?: string): (Rect & { el: HTMLImageElement }) | null => {
    const el = figure ? figureEl(cardId, figure) : diagramEl(cardId);
    const stage = stageRef.current;
    // Read in the panel, it isn't anywhere on the canvas.
    if (!el || !stage || !el.clientWidth || el.closest(".max-page")) return null;
    const b = el.getBoundingClientRect();
    const s = stage.getBoundingClientRect();
    return { el, x: (b.left - s.left - view.x) / view.scale, y: (b.top - s.top - view.y) / view.scale, w: b.width / view.scale, h: b.height / view.scale };
  };
  /** Where a region's rectangle sits on the canvas. */
  const regionWorld = (region: RegionItem): Rect | null => {
    const img = byId.get(region.imageId);
    // A box on a drawn diagram keeps its place as fractions of the picture.
    if (img?.kind === "card") {
      const d = diagramWorld(img.id, region.figure);
      return d ? { x: d.x + region.rect.x * d.w, y: d.y + region.rect.y * d.h, w: region.rect.w * d.w, h: region.rect.h * d.h } : null;
    }
    if (img?.kind !== "image") return null;
    const r = shownRect(region.rect, img);
    return { x: img.x + r.x, y: img.y + r.y, w: r.w, h: r.h };
  };

  /** How tall a card is, or will be: an unfinished card still grows, so it gets the full reserve. */
  const cardHeight = (c: CardItem) => {
    const measured = heights[c.id] ?? c.drawnH ?? 0;
    return isPending(c) ? Math.max(measured, PENDING_HEIGHT) : measured || PENDING_HEIGHT;
  };

  /** How wide a card is drawn: a collapsed one is as wide as its miniature (and its controls), not as it was. */
  const roomW = (c: CardItem) => (c.collapsed && !folded.has(c.id) ? Math.max(MINI_MIN_W, (miniSize[c.id]?.w ?? 0) + 34) : c.w);

  /** A collapsed image is drawn as a collapsed card is: a rectangle at the canvas's scale, its bar on top, its miniature under it. */
  const folding = (i: ImageItem) => !!i.collapsed && !folded.has(i.id);
  const foldedW = (i: ImageItem) => Math.max(MINI_MIN_W, (miniSize[i.id]?.w ?? 0) + 2 * FOLD_PAD + 2);
  const foldedH = (i: ImageItem) => FOLD_HEAD + (miniSize[i.id]?.h ?? 0) + FOLD_PAD;
  /** The room an image takes: collapsed, its rectangle; else itself. */
  const imageRoom = (i: ImageItem) => (folding(i) ? { x: i.x, y: i.y, w: foldedW(i), h: foldedH(i) } : { x: i.x, y: i.y, w: i.w, h: i.h });

  /** How tall a card is drawn right now: for lines that meet it, not the room kept for it to grow. */
  const drawnHeight = (c: CardItem) => (miniLines.current && c.collapsed && copyHeights.current[c.id]) || heights[c.id] || cardHeight(c);

  /**
   * First free y at or below `wanted` for a new card at x. The new card is assumed to be as tall
   * as the reserve, since it hasn't been written yet. Placement is decided once and never revisited.
   */
  // Spots promised to things still on their way (a video asked for while another loads), so the
  // next one placed doesn't land on top of them.
  const promised = useRef<{ key: string; id?: string; x: number; y: number; w: number; h: number }[]>([]);
  // Once the item itself is drawn, it holds its own space.
  useEffect(() => {
    promised.current = promised.current.filter((p) => !p.id || !shown.some((i) => i.id === p.id));
  });
  const slotY = (x: number, wanted: number, tall = PENDING_HEIGHT) => {
    let y = wanted;
    const column = [
      // What a collapsed card encloses takes no room: only its miniature does.
      ...cards.filter((c) => !folded.has(c.id)).map((c) => ({ x: c.x, w: roomW(c), y: c.y, h: cardHeight(c) })),
      ...images.filter((i) => !folded.has(i.id)).map((i) => imageRoom(i)),
      ...notes.filter((n) => !folded.has(n.id)).map((n) => ({ x: n.x, w: n.w, y: n.y, h: n.h ?? 200 })),
      ...promised.current,
    ]
      .filter((c) => c.x < x + CARD_WIDTH && x < c.x + c.w)
      .sort((a, b) => a.y - b.y);
    let moved = true;
    while (moved) {
      moved = false;
      for (const c of column) {
        const bottom = c.y + c.h;
        if (y < bottom + STACK_GAP && y + tall > c.y - STACK_GAP) {
          y = bottom + STACK_GAP;
          moved = true;
        }
      }
    }
    return y;
  };

  // ---- Dropping and pasting images ----

  const placeImage = async (file: File, at: { x: number; y: number }): Promise<string | undefined> => {
    if (!file.type.startsWith("image/")) return;
    const url = URL.createObjectURL(file);
    try {
      const el = new Image();
      el.src = url;
      await el.decode();
      const w = Math.min(el.naturalWidth, MAX_IMAGE_WIDTH);
      const h = Math.round((el.naturalHeight * w) / el.naturalWidth);
      const img = await api.addImage(file, { x: Math.round(at.x), y: Math.round(at.y), w, h, naturalW: el.naturalWidth, naturalH: el.naturalHeight });
      added("add image", [img.id]);
      await refresh();
      return img.id;
    } catch (e) {
      setError(`Couldn't add image: ${e}`);
    } finally {
      URL.revokeObjectURL(url);
    }
  };

  /**
   * A photo taken with the camera (or picked from the phone's pictures): made a sensible size, put in
   * clear space to the right of everything, and fitted to the screen to box things on.
   */
  const addPhoto = async (picked: File) => {
    const r = stageRef.current!.getBoundingClientRect();
    try {
      const file = await shrinkPhoto(picked);
      const url = URL.createObjectURL(file);
      const el = new Image();
      el.src = url;
      await el.decode();
      URL.revokeObjectURL(url);
      const w = Math.min(el.naturalWidth, MAX_IMAGE_WIDTH);
      const h = Math.round((el.naturalHeight * w) / el.naturalWidth);
      const right = Math.max(0, ...shown.filter((i) => i.kind !== "region").map((i) => i.x + i.w));
      const x = shown.length ? right + 120 : 40;
      const y = Math.round(toWorld(r.left, r.top + 60).y);
      const img = await api.addImage(file, { x, y, w, h, naturalW: el.naturalWidth, naturalH: el.naturalHeight });
      added("add a photo", [img.id]);
      await refresh();
      const scale = Math.min(1, (r.width * 0.92) / w, (r.height - 90) / h);
      setView({ scale, x: (r.width - w * scale) / 2 - x * scale, y: 70 - y * scale });
      setSelected(img.id);
    } catch (e) {
      setError(`Couldn't add the photo: ${e}`);
    }
  };

  /**
   * A live camera on the canvas (or the one already there, brought into view): to the right of
   * everything, level with the top of the screen, started at once.
   */
  const addCamera = async () => {
    const there = images.find((i) => i.camera);
    if (there) {
      setCameraStart(there.id);
      focusOn(there.id);
      return;
    }
    const r = stageRef.current!.getBoundingClientRect();
    const right = Math.max(0, ...shown.filter((i) => i.kind !== "region").map((i) => i.x + i.w));
    const x = shown.length ? right + 120 : 40;
    const y = Math.round(toWorld(r.left, r.top + 60).y);
    try {
      const { image } = await api.addCamera(x, y);
      added("add the camera", [image.id]);
      setCameraStart(image.id);
      await refresh();
      setFocusNext(image.id);
    } catch (e) {
      setError(`Couldn't add the camera: ${e}`);
    }
  };

  /** Another of the reader's canvases, as a card to the right of everything, brought into view. */
  const addCanvasCard = async (other: { id: string }) => {
    const r = stageRef.current!.getBoundingClientRect();
    const right = Math.max(0, ...shown.filter((i) => i.kind !== "region").map((i) => i.x + i.w));
    const x = shown.length ? right + 120 : 40;
    const y = Math.round(toWorld(r.left, r.top + 60).y);
    const { card } = await api.addCanvas(other.id, x, y);
    added("add a canvas", [card.id]);
    await refresh();
    setFocusNext(card.id);
  };

  /** A frame snapped from a camera: a photo beside it, below earlier ones, selected to box things on. */
  const snapFrom = async (cam: ImageItem, file: File) => {
    const x = cam.x + cam.w + GAP;
    const id = await placeImage(file, { x, y: slotY(x, cam.y) });
    if (id) setSelected(id);
  };

  /** One of Saseo's tutorials, to the right of everything, brought into view like a video just added. */
  const addTutorial = async (videoId: string) => {
    const r = stageRef.current!.getBoundingClientRect();
    const right = Math.max(0, ...shown.filter((i) => i.kind !== "region").map((i) => i.x + i.w));
    const x = shown.length ? right + 120 : 40;
    const y = Math.round(toWorld(r.left, r.top + 60).y);
    try {
      const res = await api.addTutorial(videoId, x, y);
      added("add a tutorial", [res.image.id]);
      await refresh();
      setView((v) => ({ ...v, x: r.width * 0.06 - x * v.scale, y: 60 - y * v.scale }));
      setSelected(res.image.id);
    } catch (e) {
      setError(`Couldn't add the tutorial: ${e}`);
    }
  };

  // ---- Starting from a link or a statement ----

  /** Puts a source card in clear space to the right of everything and brings it into view. */
  /** Starts from a link or words: to the right of everything, or at `at` (beside the card it came from). */
  // Where the last press on the canvas was (on the screen): a reference read here goes level with the link pressed.
  const lastPress = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => {
    const press = (e: PointerEvent) => (lastPress.current = { x: e.clientX, y: e.clientY });
    document.addEventListener("pointerdown", press, true);
    return () => document.removeEventListener("pointerdown", press, true);
  }, []);
  /** Something asked for from within `of` (a reference in its reading): to its right, level with where it was asked. */
  const besideAsked = (of: { x: number; y: number; w: number }, tall: number) => {
    const p = lastPress.current;
    const y = p ? Math.round(toWorld(p.x, p.y).y) - 40 : of.y;
    return { x: of.x + of.w + GAP, y: Math.max(of.y, Math.min(y, of.y + tall - 200)), rightward: true };
  };
  const startFrom = async (input: string, at?: { x: number; y: number; rightward?: boolean }, from?: string): Promise<string | undefined> => {
    const r = stageRef.current!.getBoundingClientRect();
    const right = Math.max(0, ...shown.filter((i) => i.kind !== "region").map((i) => i.x + i.w));
    // A PDF takes a while: it's fetched and sliced into its pages.
    const pdf = /\.pdf($|[?#])|arxiv\.org\/(abs|pdf)\//i.test(input);
    const link = /^\s*https?:\/\//i.test(input);
    // Never on top of what's there: where it was asked for if that's clear, else the nearest clear room
    // (down that column, then to the right), for all it brings (a PDF comes with its reading beside it).
    const wanted = { x: at?.x ?? (shown.length ? right + 120 : 40), y: at?.y ?? Math.round(toWorld(r.left, r.top + 60).y) };
    // Any link may turn out to be a PDF (a DOI's free copy, a page that serves one), so it's given that room.
    const room = pdf || link ? { w: DOC_WIDTH + 64 + SOURCE_WIDTH, h: 900 } : { w: CARD_WIDTH * 2 + 64, h: 400 };
    const { x, y } = freeSpot([...taken, ...promised.current], { ...wanted, ...room }, 60, 1400, "any");
    const done = pdf ? expect({ x, y, label: "", text: "Fetching the PDF…" }) : link ? expect({ x, y, label: "", text: "Fetching it…" }) : () => {};
    try {
      const res = await api.addSource(input, x, y, from);
      // A PDF comes with its reading beside it: one step adds (and undoes) both.
      const id = (res.image?.doc ? res.image : (res.card ?? res.image))!.id;
      added(res.image?.doc ? "add a PDF" : "start from", [res.image?.id, res.card?.id].filter((x): x is string => Boolean(x)));
      await refresh();
      setView((v) => ({ ...v, x: r.width * 0.06 - x * v.scale, y: 60 - y * v.scale }));
      setSelected(id);
      return id;
    } catch (e) {
      setError(`Couldn't start from that: ${e}`);
      // Asked for from a card ("+ Add" on a found page): its button goes back to Add.
      if (at) throw e;
    } finally {
      done();
    }
  };

  /**
   * A video chosen from a set of videos plays on the canvas, beside the set, as a video of its own:
   * so it can be stopped where it loses you, like any other. One already there is gone to instead.
   */
  const [autoPlayId, setAutoPlayId] = useState<string | null>(null);
  // A camera just put on the canvas starts at once; one already there waits to be turned on.
  const [cameraStart, setCameraStart] = useState<string | null>(null);
  const playOnCanvas = async (from: CardItem, videoId: string, url: string) => {
    const there = images.find((i) => i.video?.videoId === videoId);
    if (there) {
      focusOn(there.id);
      setAutoPlayId(there.id);
      players.get(there.id)?.playVideo();
      return;
    }
    // Asked for again while it's still loading: once is enough.
    if (promised.current.some((p) => p.key === videoId)) return;
    const x = from.x + from.w + GAP;
    const h = Math.round((VIDEO_WIDTH * 9) / 16) + 120;
    const spot: (typeof promised.current)[number] = { key: videoId, x, y: slotY(x, from.y, h), w: VIDEO_WIDTH, h };
    promised.current.push(spot);
    const id = await startFrom(url, { x, y: spot.y }, from.id).catch(() => undefined);
    if (id) {
      spot.id = id;
      setAutoPlayId(id);
    } else promised.current = promised.current.filter((p) => p !== spot);
  };

  // ---- Papers from arXiv ----

  // The arXiv search, opened from Add (with what was typed there), or closed.
  const [arxivOpen, setArxivOpen] = useState<string | false>(false);
  const [pickingCanvas, setPickingCanvas] = useState(false);
  const [mailingIn, setMailingIn] = useState(false);

  // An example that maps its page does so once the page has been read.
  const [mapWhenRead, setMapWhenRead] = useState<string | null>(null);
  const tryExample = async (ex: Example) => {
    try {
      const id = await startFrom(ex.input);
      if (ex.map && id) setMapWhenRead(id);
    } catch (e) {
      setError(`Couldn't start the example: ${e}`);
    }
  };

  // A canvas made from an example on the home page (/c/<id>?example=<key>) starts it once, when empty.
  const exampleStarted = useRef(false);
  // Until what was handed over has started arriving, the canvas isn't empty: it's about to have that.
  const [handedOver, setHandedOver] = useState(() => hasTypedStart(canvasId) || Boolean(new URLSearchParams(location.search).get("example")));
  useEffect(() => {
    if (!loaded || exampleStarted.current) return;
    exampleStarted.current = true;
    // Or what was typed on the home page, handed over in this tab's storage (not the address).
    const typed = takeTypedStart(canvasId);
    if (typed) {
      // From the Papers page: the paper, then its map once it's read.
      if (shown.length === 0) void startFrom(typed.input).then((id) => typed.map && id && setMapWhenRead(id)).finally(() => setHandedOver(false));
      else setHandedOver(false);
      return;
    }
    const ex = exampleByKey(new URLSearchParams(location.search).get("example"));
    if (!ex) return setHandedOver(false);
    history.replaceState(null, "", location.pathname);
    if (shown.length === 0) void tryExample(ex).finally(() => setHandedOver(false));
    else setHandedOver(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded]);

  /** A PDF dropped on the canvas: its pages where it was dropped (or the nearest clear room), its reading beside it. */
  const dropPdf = async (file: File, at: { x: number; y: number }) => {
    const { x, y } = freeSpot([...taken, ...promised.current], { x: Math.round(at.x), y: Math.round(at.y), w: DOC_WIDTH + 64 + SOURCE_WIDTH, h: 900 }, 60, 1400, "any");
    const done = expect({ x, y, label: "", text: `Opening ${file.name}…` });
    try {
      const res = await api.addPdf(file, x, y);
      added("add a PDF", [res.image.id, res.card.id]);
      await refresh();
      setSelected(res.image.id);
    } catch (e) {
      setError(`Couldn't open ${file.name}: ${e}`);
    } finally {
      done();
    }
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const at = toWorld(e.clientX, e.clientY);
    const files = Array.from(e.dataTransfer.files);
    const isPdf = (f: File) => f.type === "application/pdf" || /\.pdf$/i.test(f.name);
    const other = files.filter((f) => !isPdf(f) && !f.type.startsWith("image/"));
    if (other.length) setError(`Only pictures and PDFs go on the canvas: ${other.map((f) => f.name).join(", ")} ${other.length > 1 ? "aren't" : "isn't"} one.`);
    files.forEach((f, i) => {
      const p = { x: at.x + i * 40, y: at.y + i * 40 };
      if (isPdf(f)) void dropPdf(f, p);
      else if (f.type.startsWith("image/")) void placeImage(f, p);
    });
  };

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const file = Array.from(e.clipboardData?.files ?? []).find((f) => f.type.startsWith("image/"));
      if (!file || !stageRef.current) return;
      const r = stageRef.current.getBoundingClientRect();
      placeImage(file, toWorld(r.left + r.width / 3, r.top + r.height / 4));
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  });

  // ---- Pan and zoom ----

  const onWheel = (e: React.WheelEvent) => {
    if (e.ctrlKey || e.metaKey) {
      const r = stageRef.current!.getBoundingClientRect();
      const px = e.clientX - r.left;
      const py = e.clientY - r.top;
      setView((v) => {
        const scale = Math.min(MAX_ZOOM, Math.max(minZoom(), v.scale * Math.exp(-e.deltaY * 0.0025)));
        return { scale, x: px - ((px - v.x) * scale) / v.scale, y: py - ((py - v.y) * scale) / v.scale };
      });
    } else if (e.shiftKey && !e.deltaX) {
      // Shift+scroll goes sideways (some browsers already turn it into deltaX; the rest send it as deltaY).
      setView((v) => ({ ...v, x: v.x - e.deltaY }));
    } else {
      setView((v) => ({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }));
    }
  };

  // Touch: two fingers pinch to zoom and pan; one finger on a card's text, a map, or a PDF's page pans, since on a phone
  // they cover most of the screen and empty canvas is hard to find. A long press still selects text.
  const viewRef = useRef(view);
  viewRef.current = view;
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const pts = new Map<number, { x: number; y: number }>();
    let pinch: { d: number; cx: number; cy: number; v: View } | null = null;
    const two = () => {
      const [a, b] = [...pts.values()];
      return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
    };
    const down = (e: PointerEvent) => {
      if (e.pointerType !== "touch") return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 2) {
        // A second finger turns whatever the first one started into a pinch.
        pan.current = null;
        tapStart.current = null;
        setDrag(null);
        setDraft(null);
        setLink(null);
        pinch = { ...two(), v: viewRef.current };
        e.stopPropagation();
        return;
      }
      const t = e.target as HTMLElement;
      // A link or a button in its words too: a tap follows or presses it, a drag from it pans (not captured, below).
      const onCardText = t.closest(".card-item, .outline-item, .doc-item .doc-frame") && !t.closest("input, textarea, select, label, .card-head, .ol-head, .sem-title, .port, .sp-port, .sp-chat, .ask, .pdf-ref-pop");
      // Its head, title or edge pans too, unless it was tapped first (picked): then a drag there moves it, as its border
      // resizes once tapped. A tap there still opens it.
      // Its buttons there too: a tap presses one, a drag from one pans (not captured, so the tap still reaches it).
      const handle = t.closest<HTMLElement>(".card-item, .outline-item");
      const onButton = Boolean(t.closest("button, a"));
      const onHandle =
        handle &&
        !t.closest("input, textarea, select, label, .port, .sp-port") &&
        (t.closest(".card-head, .ol-head, .sem-title") || t === handle) &&
        (onButton || (handle.dataset.cardId ?? handle.dataset.outlineId) !== selectedRef.current);
      panMoved.current = false;
      if ((onCardText || onHandle) && !inkOnRef.current) {
        pan.current = { x: e.clientX, y: e.clientY, vx: viewRef.current.x, vy: viewRef.current.y };
        if (!onButton) el.setPointerCapture(e.pointerId);
      }
    };
    const move = (e: PointerEvent) => {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (!pinch || pts.size < 2) return;
      e.stopPropagation();
      const r = el.getBoundingClientRect();
      const now = two();
      const p = pinch;
      const scale = Math.min(MAX_ZOOM, Math.max(minZoom(), (p.v.scale * now.d) / p.d));
      // The point under the fingers' midpoint stays under it, and moving both fingers pans.
      const wx = (p.cx - r.left - p.v.x) / p.v.scale;
      const wy = (p.cy - r.top - p.v.y) / p.v.scale;
      setView({ scale, x: now.cx - r.left - wx * scale, y: now.cy - r.top - wy * scale });
    };
    const up = (e: PointerEvent) => {
      pts.delete(e.pointerId);
      if (pts.size < 2) pinch = null;
      if (pts.size === 0) pan.current = null;
    };
    el.addEventListener("pointerdown", down, true);
    el.addEventListener("pointermove", move, true);
    el.addEventListener("pointerup", up, true);
    el.addEventListener("pointercancel", up, true);
    return () => {
      el.removeEventListener("pointerdown", down, true);
      el.removeEventListener("pointermove", move, true);
      el.removeEventListener("pointerup", up, true);
      el.removeEventListener("pointercancel", up, true);
    };
  }, []);

  // ---- Drawing by hand ----

  /** Ends drawing: back to panning, and what was drawn is kept as one drawing. */
  const finishInk = async () => {
    const strokes = inkDoneRef.current;
    const on = inkAnchor.current;
    setInkOn(false);
    setInkLeft(null);
    setInkLive(null);
    inkAnchor.current = undefined;
    if (!strokes.length) return;
    try {
      const { ink } = await api.addInk(strokes, on);
      added("draw", [ink.id]);
      await refresh();
    } catch (e) {
      setError(`Couldn't keep the drawing: ${e}`);
    }
    setInkDone([]);
  };
  const finishInkRef = useRef(finishInk);
  finishInkRef.current = finishInk;

  const startInk = () => {
    setTapAsk(null);
    setInkDone([]);
    inkAnchor.current = undefined;
    setInkOn(true);
    setInkLeft(INK_IDLE);
  };

  // Counting down while the pen is up; at nothing, back to panning.
  useEffect(() => {
    if (!inkOn || inkLeft === null) return;
    if (inkLeft <= 0) {
      void finishInkRef.current();
      return;
    }
    const t = setTimeout(() => setInkLeft((l) => (l === null ? null : l - 100)), 100);
    return () => clearTimeout(t);
  }, [inkOn, inkLeft]);

  // Leaving the canvas mid-drawing keeps what was drawn.
  useEffect(() => {
    const keep = () => {
      if (!inkOnRef.current || !inkDoneRef.current.length) return;
      void fetch(`/api/canvases/${encodeURIComponent(canvasId)}/ink`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ strokes: inkDoneRef.current, on: inkAnchor.current }),
        keepalive: true,
      });
      inkDoneRef.current = [];
    };
    window.addEventListener("pagehide", keep);
    return () => {
      window.removeEventListener("pagehide", keep);
      keep();
    };
  }, [canvasId]);

  // While drawing, one finger (or a pen, or the mouse) draws, anywhere but on a control; two pinch.
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const fingers = new Set<number>();
    let live: number[] | null = null;
    let id: number | null = null;
    const at = (e: { clientX: number; clientY: number }) => {
      const r = el.getBoundingClientRect();
      const v = viewRef.current;
      return [Math.round(((e.clientX - r.left - v.x) / v.scale) * 10) / 10, Math.round(((e.clientY - r.top - v.y) / v.scale) * 10) / 10];
    };
    const drop = () => {
      live = null;
      id = null;
      setInkLive(null);
    };
    const down = (e: PointerEvent) => {
      if (e.pointerType === "touch") fingers.add(e.pointerId);
      if (!inkOnRef.current) return;
      if (fingers.size > 1) {
        // A second finger: a pinch, not a stroke.
        if (live) drop();
        setInkLeft(INK_IDLE);
        return;
      }
      const t = e.target as HTMLElement;
      if (t.closest("button, a, input, textarea, select, .ink-hud, .minimap") || e.button !== 0) return;
      e.stopPropagation();
      e.preventDefault();
      if (!inkDoneRef.current.length) {
        const a = t.closest<HTMLElement>("[data-card-id], [data-image-id], [data-note-id]");
        inkAnchor.current = a?.dataset.cardId ?? a?.dataset.imageId ?? a?.dataset.noteId;
      }
      id = e.pointerId;
      live = at(e);
      setInkLive([...live]);
      setInkLeft(null);
      el.setPointerCapture(e.pointerId);
    };
    const move = (e: PointerEvent) => {
      if (e.pointerId !== id || !live) return;
      e.stopPropagation();
      const k = 0.75 / viewRef.current.scale;
      for (const p of e.getCoalescedEvents?.() ?? [e]) {
        const [x, y] = at(p);
        if (Math.hypot(x - live[live.length - 2], y - live[live.length - 1]) >= k) live.push(x, y);
      }
      setInkLive([...live]);
    };
    const up = (e: PointerEvent) => {
      fingers.delete(e.pointerId);
      if (e.pointerId !== id) return;
      e.stopPropagation();
      const s = live!;
      drop();
      // A tap is a dot.
      setInkDone((d) => [...d, s.length === 2 ? [...s, s[0] + 0.1, s[1]] : s]);
      setInkLeft(INK_IDLE);
    };
    const cancel = (e: PointerEvent) => {
      fingers.delete(e.pointerId);
      if (e.pointerId === id) {
        drop();
        setInkLeft(INK_IDLE);
      }
    };
    el.addEventListener("pointerdown", down, true);
    el.addEventListener("pointermove", move, true);
    el.addEventListener("pointerup", up, true);
    el.addEventListener("pointercancel", cancel, true);
    return () => {
      el.removeEventListener("pointerdown", down, true);
      el.removeEventListener("pointermove", move, true);
      el.removeEventListener("pointerup", up, true);
      el.removeEventListener("pointercancel", cancel, true);
    };
  }, []);

  // Ctrl+wheel must not zoom the whole browser page.
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const stop = (e: WheelEvent) => (e.ctrlKey || e.metaKey) && e.preventDefault();
    el.addEventListener("wheel", stop, { passive: false });
    return () => el.removeEventListener("wheel", stop);
  }, []);

  // Shift-drag draws a box: whatever it touches is picked, to move or delete together. It starts
  // anywhere but on a control, or inside a card while its words are readable (there Shift extends a
  // selection of words); zoomed far out, cards are most of what's on screen, so it starts on them too.
  const onStagePointerDownCapture = (e: React.PointerEvent) => {
    if (inkOn) return;
    // A drag on a drawn diagram draws a box on it, as on any picture.
    const fig = (e.target as HTMLElement).closest?.(".object-diagram img");
    const figCard = fig?.closest<HTMLElement>("[data-card-id]")?.dataset.cardId;
    if (fig && figCard && e.button === 0 && !panning && !e.shiftKey && !farOut) {
      e.preventDefault();
      e.stopPropagation();
      const p = toWorld(e.clientX, e.clientY);
      setDraft({ imageId: figCard, start: p, end: p });
      stageRef.current?.setPointerCapture(e.pointerId);
      return;
    }
    if (!e.shiftKey || e.button !== 0 || panning) return;
    const t = e.target as HTMLElement;
    // In the panel a PDF boxes its own pages (PdfReader's onBox); nothing there is the canvas's.
    if (t.closest?.(".max-page")) return;
    // Shift-drag on a PDF's page boxes part of it, to be explained, as on a picture.
    const sheetDoc = t.closest?.(".doc-sheet")?.closest<HTMLElement>(".doc-item")?.dataset.imageId;
    if (sheetDoc) {
      e.preventDefault();
      e.stopPropagation();
      window.getSelection()?.removeAllRanges();
      const p = toWorld(e.clientX, e.clientY);
      setDraft({ imageId: sheetDoc, start: p, end: p });
      stageRef.current?.setPointerCapture(e.pointerId);
      return;
    }
    if (t.closest("button, a, input, textarea, select, .relation-menu, .picked-bar")) return;
    if (!farOut && t.closest("[data-card-id]")) return;
    e.preventDefault();
    e.stopPropagation();
    const p = toWorld(e.clientX, e.clientY);
    setMarquee({ start: p, end: p });
    stageRef.current?.setPointerCapture(e.pointerId);
  };

  /** What a box drawn on the canvas touches: whole things (cards, images, PDFs, videos, notes). */
  const touchedBy = (m: NonNullable<typeof marquee>): string[] => {
    const x0 = Math.min(m.start.x, m.end.x);
    const x1 = Math.max(m.start.x, m.end.x);
    const y0 = Math.min(m.start.y, m.end.y);
    const y1 = Math.max(m.start.y, m.end.y);
    const hit = (b: { x: number; y: number; w: number; h: number }) => b.x < x1 && b.x + b.w > x0 && b.y < y1 && b.y + b.h > y0;
    const out: string[] = [];
    for (const i of shown) {
      if (folded.has(i.id)) continue;
      const b = i.kind === "card" || i.kind === "image" ? relBox(i.id) : i.kind === "note" ? { x: i.x, y: i.y, w: i.w, h: heights[i.id] ?? 120 } : i.kind === "ink" ? i : i.kind === "outline" ? { x: i.x, y: i.y, w: i.w, h: heights[i.id] ?? 300 } : null;
      if (b && hit(b)) out.push(i.id);
    }
    return out;
  };

  /** Deletes everything picked (and what hangs off it), as one step to undo. */
  const deletePicked = async () => {
    const ids = [...picked];
    if (!ids.length) return;
    setPicked(new Set());
    try {
      const hidden = (await api.hide(ids)).ids;
      pushStep({ label: `delete ${ids.length} thing${ids.length > 1 ? "s" : ""}`, undo: () => api.show(hidden), redo: () => api.hide(hidden) });
      await refresh();
    } catch (e) {
      setError(`Couldn't delete them: ${e}`);
    }
  };
  const deletePickedRef = useRef(deletePicked);
  deletePickedRef.current = deletePicked;
  const pickedCount = useRef(0);
  pickedCount.current = picked.size;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Keys pressed in the panel are the panel's; the canvas beside it keeps its own.
      if (inPanel(e)) return;
      if (!pickedCount.current || isTyping(e.target)) return;
      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        void deletePickedRef.current();
      } else if (e.key === "Escape") setPicked(new Set());
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Space or the middle button drags from anywhere; otherwise only from empty canvas.
  const onStagePointerDown = (e: React.PointerEvent) => {
    setBoxAsk(null);
    const onBackground = e.target === e.currentTarget || Boolean((e.target as HTMLElement).dataset.pan);
    const isButton = (e.target as HTMLElement).closest("button, a");
    if (!(panning || e.button === 1 || (onBackground && e.button === 0)) || (isButton && !panning)) return;
    e.preventDefault();
    setTapAsk(null);
    tapStart.current = onBackground && e.button === 0 && e.pointerType !== "mouse" ? { id: e.pointerId, x: e.clientX, y: e.clientY, t: Date.now() } : null;
    if (onBackground) {
      setSelected(null);
      setPicked(new Set());
    }
    pan.current = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  /** A finger on a picture moves the canvas, as on empty canvas. */
  const fingerPan = (e: React.PointerEvent) => {
    pan.current = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y };
    stageRef.current?.setPointerCapture(e.pointerId);
  };

  // ---- Moving containers ----

  /** The item and everything hanging off it: an image's boxes and cards, a card's cards. */
  const subtree = (rootId: string): string[] => {
    const out = new Set([rootId]);
    let grew = true;
    while (grew) {
      grew = false;
      for (const i of items) {
        if (out.has(i.id)) continue;
        // A note moves with what it's about; a PDF's reading is its child.
        const parent = i.kind === "region" ? i.imageId : i.kind === "card" ? i.parentId || (i.origin?.kind === "page" ? i.origin.doc : undefined) : i.kind === "note" ? i.on?.id : i.kind === "outline" ? (i.under?.outlineId ?? i.sourceId) : undefined;
        if (parent && out.has(parent)) {
          out.add(i.id);
          grew = true;
        }
      }
    }
    return [...out];
  };

  /** The rectangle of what a card explains: the box on the image, or the card it came from. */
  const sourceBox = (card: CardItem): Box | null => {
    const parent = byId.get(card.parentId);
    if (parent?.kind === "card") return { left: parent.x, right: parent.x + parent.w, top: parent.y, bottom: parent.y + drawnHeight(parent) };
    if (parent?.kind === "region") {
      const r = regionWorld(parent);
      return r ? { left: r.x, right: r.x + r.w, top: r.y, bottom: r.y + r.h } : null;
    }
    return null;
  };

  /** Which side of its source a card sits on; new descents from it go the same way. */
  const dirOf = (card: CardItem): Dir => {
    const s = sourceBox(card);
    if (!s || card.x >= s.right) return "right";
    if (card.x + card.w <= s.left) return "left";
    return card.y >= s.bottom ? "below" : "above";
  };

  // By touch, a thing moves only once a finger has held still on it a moment: a thumb dragged across a busy canvas pans,
  // it doesn't pick things up (the user, 2026-12-28). While held, its outline grows; full, it lifts and follows the finger.
  const hold = useRef<{ el: HTMLElement | null; timer: ReturnType<typeof setTimeout> } | null>(null);
  const letGo = () => {
    const h = hold.current;
    if (!h) return;
    clearTimeout(h.timer);
    if (h.el) delete h.el.dataset.hold;
    hold.current = null;
  };
  const holdToMove = (rootId: string, e: React.PointerEvent) => {
    letGo();
    // Until it's held, the finger pans, as anywhere else.
    pan.current = { x: e.clientX, y: e.clientY, vx: viewRef.current.x, vy: viewRef.current.y };
    panMoved.current = false;
    const q = CSS.escape(rootId);
    // The thing itself, not another element named for it (its port, a mark).
    const st = stageRef.current;
    const el = st?.querySelector<HTMLElement>(`.card-item[data-card-id="${q}"], .outline-item[data-outline-id="${q}"]`) ?? st?.querySelector<HTMLElement>(`[data-card-id="${q}"], [data-image-id="${q}"], [data-outline-id="${q}"], [data-note-id="${q}"]`) ?? null;
    // The outline in the screen's pixels, whatever the zoom.
    el?.style.setProperty("--hold-w", `${1 / viewRef.current.scale}px`);
    // A data attribute, not a class: React redraws its classes and would take one away.
    if (el) el.dataset.hold = "pending";
    const timer = setTimeout(() => {
      if (panMoved.current) return letGo();
      pan.current = null;
      if (el) el.dataset.hold = "ready";
      navigator.vibrate?.(15);
    }, HOLD_MS);
    hold.current = { el, timer };
  };

  const startMove = (rootId: string, e: React.PointerEvent, only?: string[]) => {
    if (panning || e.button !== 0) return;
    e.stopPropagation();
    // Inside a collapsed card's miniature things are read and worked in, not moved: that's the collapsed card.
    if (miniOf.has(rootId)) return;
    e.preventDefault();
    // One of several picked (a shift-drag box): they all move together, each with what hangs off it. Given `only`
    // (a categorized country's cards, by its name), just those, without what hangs off them (that's in its own kind).
    const group = Boolean(only) || (picked.has(rootId) && picked.size > 1);
    if (!group) setSelected(rootId);
    const all = only ? [...new Set([...only, ...shown.filter((i) => i.kind === "ink" && i.on && only.includes(i.on.id)).map((i) => i.id)])] : group ? [...new Set([...picked].flatMap((id) => subtree(id)))] : subtree(rootId);
    // A country moved by hand: from where it's drawn (spread apart, maybe), and kept where it's put from now on.
    if (only) for (const id of only) handPlaced.current.add(id);
    // Ink on something that's moving follows it by itself.
    const ids = all.filter((id) => {
      const i = byId.get(id);
      return !(i?.kind === "ink" && i.on && all.includes(i.on.id));
    });
    const orig: Record<string, { x: number; y: number }> = {};
    for (const id of ids) {
      // Where it's kept, not where it's shown: ink on something is kept where it was drawn.
      const i = only ? (byId.get(id) ?? items.find((it) => it.id === id)) : (items.find((it) => it.id === id) ?? byId.get(id));
      if (i && i.kind !== "region") orig[id] = { x: i.x, y: i.y };
    }
    // A card can sit on any side of what it explains, but not on it: a drag that lands on the
    // source slides out to the nearest free edge.
    const root = byId.get(rootId);
    let avoid: NonNullable<typeof drag>["avoid"] = null;
    if (!group && root?.kind === "card" && !root.relates) {
      const s = sourceBox(root);
      const g = MIN_CHILD_GAP;
      if (s) avoid = { box: { left: s.left - g, right: s.right + g, top: s.top - g, bottom: s.bottom + g }, w: root.w, h: cardHeight(root), x0: root.x, y0: root.y };
    }
    const kind = byId.get(rootId)?.kind;
    // A PDF or a video: its title bar opens it in the panel.
    const doc = root?.kind === "image" && Boolean(root.doc || (root.video && !root.camera));
    setDrag({
      ids, start: toWorld(e.clientX, e.clientY), orig, avoid, dx: 0, dy: 0, shift: e.shiftKey,
      ...(!only && ((farOut && kind === "card") || kind === "ink") ? { pickOnClick: rootId } : {}),
      // A click opens it in the panel only where the whole of it is what's clicked: far out, where a card is a tile, or a
      // PDF's title bar. Close in, a card's border and title are for moving it; a click there that misses a ▸ opened the
      // panel by accident (the user, 2026-12-16). Its panel button opens it.
      // On a phone, a tap on its head (not a button) opens it too: there's no hover to find the panel button by.
      ...(!only && (((kind === "card" || kind === "outline") && (farOut || (e.pointerType === "touch" && (e.target as HTMLElement).closest?.(".card-head, .ol-head")))) || doc) ? { open: rootId } : {}),
      ...(only ? { free: true } : {}),
    });
    stageRef.current?.setPointerCapture(e.pointerId);
    if (e.pointerType === "touch") holdToMove(rootId, e);
  };

  /**
   * Drags a survey row by its bus: grabbing the line and pulling it up shortens it. The row moves up
   * or down with what hangs off it, and what it adds up to comes along.
   */
  const startBusMove = (frameId: string, e: React.PointerEvent) => {
    if (panning || e.button !== 0) return;
    const frame = byId.get(frameId);
    if (frame?.kind !== "card") return;
    e.stopPropagation();
    e.preventDefault();
    const row = visibleCards.filter((m) => m.parentId === frameId && m.branch);
    const ids = [...new Set(row.flatMap((m) => subtree(m.id)))];
    const orig: Record<string, { x: number; y: number }> = {};
    for (const id of ids) {
      const i = byId.get(id);
      if (i && i.kind !== "region") orig[id] = { x: i.x, y: i.y };
    }
    // The bus leaves the card 28 below its top and runs 40 above the row, so that's as short as it gets.
    const top = Math.min(...row.filter((m) => m.branch !== "sum").map((m) => m.y));
    setDrag({ ids, start: toWorld(e.clientX, e.clientY), orig, avoid: null, dx: 0, dy: 0, upDown: { minDy: frame.y + 28 + 40 - top } });
    stageRef.current?.setPointerCapture(e.pointerId);
  };

  /**
   * Drags a card's right edge: wider (or narrower). The cards it explains that sit to its right
   * keep their distance from its edge, moving with it.
   */
  const startResize = (id: string, e: React.PointerEvent) => {
    if (e.button !== 0) return;
    // By touch, a bare drag on the border pans like anywhere else: a tap arms it first, then a drag resizes.
    if (e.pointerType === "touch" && resizeArmed !== id) {
      const x0 = e.clientX;
      const y0 = e.clientY;
      const up = (ev: PointerEvent) => {
        window.removeEventListener("pointerup", up);
        if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 10) {
          setSelected(id);
          setResizeArmed(id);
        }
      };
      window.addEventListener("pointerup", up);
      return;
    }
    // Armed (or a mouse): resize, and the pan a touch on a card starts doesn't.
    pan.current = null;
    const card = byId.get(id);
    if (card?.kind !== "card") return;
    e.stopPropagation();
    e.preventDefault();
    setSelected(id);
    const x0 = e.clientX;
    const w0 = card.w;
    const edge = card.x + w0;
    const along: Record<string, number> = {};
    for (const sid of subtree(id)) {
      const i = byId.get(sid);
      if (sid !== id && i?.kind === "card" && i.x >= edge - 1) along[sid] = i.x;
    }
    let w = w0;
    const move = (ev: PointerEvent) => {
      w = Math.round(Math.min(CARD_MAX_WIDTH, Math.max(CARD_MIN_WIDTH, w0 + (ev.clientX - x0) / view.scale)));
      setItems((all) => all.map((i) => (i.id === id && i.kind === "card" ? { ...i, w } : i.id in along && i.kind === "card" ? { ...i, x: along[i.id] + w - w0 } : i)));
    };
    const up = async () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      document.body.classList.remove("resizing");
      if (Math.abs(w - w0) < 2) return;
      const to = [{ id, x: card.x, y: card.y, w }, ...Object.entries(along).map(([sid, x]) => ({ id: sid, x: x + w - w0, y: (byId.get(sid) as CardItem).y }))];
      const from = [{ id, x: card.x, y: card.y, w: w0 }, ...Object.entries(along).map(([sid, x]) => ({ id: sid, x, y: (byId.get(sid) as CardItem).y }))];
      try {
        await api.move(to);
        pushStep({ label: "resize", undo: () => api.move(from), redo: () => api.move(to) });
      } catch (err) {
        setError(`Couldn't resize: ${err}`);
      }
      await refresh();
    };
    document.body.classList.add("resizing");
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  /** Drags a video's or a PDF's corner or right edge: bigger or smaller, keeping its shape. One undoable step. */
  const startVideoResize = (id: string, e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const img = byId.get(id);
    const b = img && resizeBounds(img);
    if (img?.kind !== "image" || !b) return;
    e.stopPropagation();
    e.preventDefault();
    pan.current = null;
    setSelected(id);
    const x0 = e.clientX;
    const w0 = img.w;
    const h0 = img.h;
    let w = w0;
    const move = (ev: PointerEvent) => {
      w = Math.round(Math.min(b.max, Math.max(b.min, w0 + (ev.clientX - x0) / view.scale)));
      setItems((all) => all.map((i) => (i.id === id && i.kind === "image" ? { ...i, w, h: Math.round((w * h0) / w0) } : i)));
    };
    const up = async () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      document.body.classList.remove("resizing");
      if (Math.abs(w - w0) < 2) return;
      const to = [{ id, x: img.x, y: img.y, w }];
      const from = [{ id, x: img.x, y: img.y, w: w0 }];
      try {
        await api.move(to);
        pushStep({ label: "resize", undo: () => api.move(from), redo: () => api.move(to) });
      } catch (err) {
        setError(`Couldn't resize: ${err}`);
      }
      await refresh();
    };
    document.body.classList.add("resizing");
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  /**
   * Pushes overlapping cards straight down, each bringing the cards below it in the descent, until
   * nothing overlaps (or nothing that may move does). Only y changes, so every card stays right of
   * what it explains. `movable` says which cards it may move.
   */
  const settle = (movable: (c: CardItem) => boolean) => {
    const pos = new Map(cards.map((c) => [c.id, { x: c.x, y: c.y }]));
    const free = new Set(cards.filter(movable).map((c) => c.id));
    const kids = new Map<string, string[]>();
    for (const c of cards) kids.set(c.parentId, [...(kids.get(c.parentId) ?? []), c.id]);
    const below = (id: string): string[] => (kids.get(id) ?? []).flatMap((k) => [k, ...below(k)]);
    const h = new Map(cards.map((c) => [c.id, cardHeight(c)]));
    const w = new Map(cards.map((c) => [c.id, roomW(c)]));
    // Maps don't move, but they take room as drawn: a card under one moves down past it, as under a card.
    for (const m of outlines) {
      pos.set(m.id, { x: m.x, y: m.y });
      h.set(m.id, heights[m.id] ?? m.h ?? 400);
      w.set(m.id, widths[m.id] ?? m.w);
    }
    const stuck = new Set<string>();
    for (let pass = 0; pass < 500; pass++) {
      let fix: { id: string; dy: number } | null = null;
      // What a collapsed card encloses neither pushes nor is pushed; it moves with the card.
      const order = [...pos.entries()].filter(([id]) => !folded.has(id)).sort((a, b) => a[1].y - b[1].y || a[1].x - b[1].x);
      outer: for (let i = 0; i < order.length; i++) {
        for (let j = i + 1; j < order.length; j++) {
          const [aId, a] = order[i];
          const [bId, b] = order[j];
          if (!free.has(bId) || stuck.has(`${aId}>${bId}`)) continue;
          const xOverlap = a.x < b.x + w.get(bId)! && b.x < a.x + w.get(aId)!;
          const yOverlap = b.y < a.y + h.get(aId)! + STACK_GAP;
          if (xOverlap && yOverlap) {
            fix = { id: bId, dy: a.y + h.get(aId)! + STACK_GAP - b.y };
            stuck.add(`${aId}>${bId}`);
            break outer;
          }
        }
      }
      if (!fix) break;
      for (const id of [fix.id, ...below(fix.id)]) if (free.has(id)) pos.get(id)!.y += fix.dy;
    }
    return pos;
  };

  /**
   * The learner's "make room": everything overlapping is pushed down. The machine is placing them,
   * so cards it placed stay free to be placed again; what the learner had placed stays theirs.
   */
  const untangle = async () => {
    // Everything on the canvas takes room and is moved: cards, maps, PDFs and pictures, notes (a note left on
    // a card goes with its card). Top to bottom, whatever overlaps something above it goes down past it.
    const boxes = laidBoxes();
    for (const id of [...boxes.keys()]) {
      const i = byId.get(id);
      if (!i || (i.kind === "note" && i.on)) boxes.delete(id);
    }
    // By the links: what was opened from a card to its right, how two relate under the two, then no overlaps (tidyLayout).
    // A survey's approaches keep their row; everything else is placed, cards the learner dragged too (tidying is asked for).
    const pos = tidyLayout(
      boxes,
      [...boxes.keys()].map((id) => {
        const i = byId.get(id);
        if (i?.kind !== "card") return { id };
        return { id, parent: i.branch ? undefined : i.parentId || undefined, relates: i.relates };
      }),
    );
    const changed = [...pos].filter(([id, b]) => Math.round(b.y) !== Math.round(boxes.get(id)!.y) || Math.round(b.x) !== Math.round(boxes.get(id)!.x)).map(([id]) => id);
    // Never silent: nothing to move is said.
    if (!changed.length) {
      const said = "Everything is already in its place, so nothing moved.";
      setCatSay(said);
      setTimeout(() => setCatSay((s) => (s === said ? "" : s)), 3000);
      return;
    }
    const to = itemMoves(changed.map((id) => ({ id, x: Math.round(pos.get(id)!.x), y: Math.round(pos.get(id)!.y) })));
    const from = to.map((m) => ({ id: m.id, x: (byId.get(m.id) as { x: number }).x, y: (byId.get(m.id) as { y: number }).y }));
    const held = new Set(to.filter((m) => (byId.get(m.id) as { held?: boolean } | undefined)?.held).map((m) => m.id));
    // The machine's placing for its own cards; the learner's own are moved as theirs.
    const send = async (m: typeof to) => {
      const mine = m.filter((x) => held.has(x.id));
      const machine = m.filter((x) => !held.has(x.id));
      if (machine.length) await api.move(machine, true, true);
      if (mine.length) await api.move(mine, false, true);
    };
    try {
      await send(to);
      pushStep({ label: "untangle", undo: () => send(from), redo: () => send(to) });
    } catch (e) {
      setError(`Couldn't tidy up: ${e}`);
    }
    await refresh();
  };

  // As cards grow, the machine makes room again among the cards it placed: a card pushed into the
  // next is moved down, with the cards below it. Never what the learner moved themselves, never
  // while something is being dragged, and only from a page that may change the canvas.
  const settleKey = [
    ...cards.map((c) => `${c.id}:${c.x}:${c.y}:${Math.round(cardHeight(c))}`),
    ...outlines.map((m) => `${m.id}:${m.x}:${m.y}:${Math.round(heights[m.id] ?? 0)}:${Math.round(widths[m.id] ?? m.w)}`),
  ].join("|");
  useEffect(() => {
    if (viewOnly || drag || !loaded) return;
    const t = setTimeout(() => {
      const pos = settle((c) => !c.held);
      const to = cards.filter((c) => pos.get(c.id)!.y !== c.y).map((c) => ({ id: c.id, x: c.x, y: Math.round(pos.get(c.id)!.y), h: heights[c.id] }));
      if (to.length) void api.move(to, true).then(refresh, () => {});
    }, 700);
    return () => clearTimeout(t);
    // settleKey stands for the cards' places and heights.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settleKey, viewOnly, drag, loaded]);

  const finishMove = async (d: NonNullable<typeof drag>) => {
    setDrag(null);
    // The finger panned instead (a drag on a card's head by touch): not a tap on it.
    if (panMoved.current) return;
    if (Math.abs(d.dx) + Math.abs(d.dy) < 3) {
      // A click on a card or map far out (or a PDF's title bar) opens it in the panel; Shift-click (or a click on ink) picks it, or
      // unpicks it, like a Shift-drag box round it.
      if (d.open && !d.shift && !justRead()) return openPanel(d.open);
      const id = d.pickOnClick;
      if (id) setPicked((was) => (was.has(id) ? new Set([...was].filter((x) => x !== id)) : new Set([...was, id])));
      return;
    }
    // Cards report their drawn height, so the server can check above and below as well as beside.
    const h = (id: string) => (byId.get(id)?.kind === "card" ? heights[id] : undefined);
    const to = Object.entries(d.orig).map(([id, p]) => ({ id, x: Math.round(p.x + d.dx), y: Math.round(p.y + d.dy), h: h(id) }));
    const from = Object.entries(d.orig).map(([id, p]) => ({ id, x: p.x, y: p.y, h: h(id) }));
    // Show the new place at once; the refresh confirms it.
    // From where it was picked up (for a country spread apart far out, where it was drawn, not where it's kept).
    setItems((all) => all.map((i) => (d.orig[i.id] && i.kind !== "region" ? { ...i, x: d.orig[i.id].x + d.dx, y: d.orig[i.id].y + d.dy } : i)));
    try {
      await api.move(to, false, d.free);
      pushStep({ label: "move", undo: () => api.move(from), redo: () => api.move(to) });
    } catch (e) {
      setError(`Couldn't move: ${e}`);
    }
    await refresh();
  };

  // ---- Asking how two things relate ----

  /** The drawn box of something a relation can join: a card, or a whole image (a collapsed one is its grip). */
  const relBox = (id: string): { x: number; y: number; w: number; h: number } | null => {
    // A box inside a map: where it's drawn.
    const end = relEnd(id);
    if (end.node) {
      if (!mapBox(byId.get(end.id), end.node)) return null;
      const el = document.querySelector(`[data-outline-id="${end.id}"] [data-node="${end.node}"]`);
      if (!el || !stageRef.current) return null;
      const r = el.getBoundingClientRect();
      const a = toWorld(r.left, r.top);
      const b = toWorld(r.right, r.bottom);
      return { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y };
    }
    const i = byId.get(id);
    if (i?.kind === "card") return { x: i.x, y: i.y, w: i.w, h: drawnHeight(i) };
    if (i?.kind === "image") return i.collapsed ? imageRoom(i) : { x: i.x, y: i.y, w: i.w, h: i.h + (i.video ? STOP_BAR + SAID_H : i.camera ? STOP_BAR : i.doc ? PAGER_BAR : 0) / view.scale };
    // A map is as big as it's drawn.
    if (i?.kind === "outline" && i.spelled) {
      const el = document.querySelector<HTMLElement>(`[data-outline-id="${i.id}"]`);
      return { x: i.x, y: i.y, w: el?.offsetWidth ?? i.w, h: el?.offsetHeight ?? 600 };
    }
    return null;
  };

  const startLink = (fromId: string, side: Side, e: React.PointerEvent) => {
    if (panning || e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    const c = relBox(fromId);
    if (!c) return;
    const start =
      side === "left" ? { x: c.x, y: c.y + 28 }
      : side === "right" ? { x: c.x + c.w, y: c.y + 28 }
      : side === "top" ? { x: c.x + c.w / 2, y: c.y }
      : { x: c.x + c.w / 2, y: c.y + c.h };
    setLink({ from: fromId, side, start, end: start });
    stageRef.current?.setPointerCapture(e.pointerId);
  };

  const finishLink = async (l: NonNullable<typeof link>, clientX: number, clientY: number) => {
    setLink(null);
    // Drop on a card, or on a slide (the image itself or its grip).
    const under = document.elementFromPoint(clientX, clientY);
    // A box inside a map first, then a card, a picture or a map.
    const box = under?.closest<HTMLElement>("[data-outline-id] [data-node]");
    const boxMap = box?.closest<HTMLElement>("[data-outline-id]")?.dataset.outlineId;
    const target = under?.closest<HTMLElement>("[data-card-id], [data-image-id], [data-outline-id]");
    const toId = box && boxMap ? `${boxMap}~${box.dataset.node}` : (target?.dataset.cardId ?? target?.dataset.imageId ?? target?.dataset.outlineId);
    const a = relBox(l.from);
    const b = toId ? relBox(toId) : null;
    if (!a || !b || !toId || toId === l.from) return;
    const aId = l.from;
    const bId = toId;
    // The answer goes toward the side the connection was dragged from: under both from a bottom
    // port, over both from a top port, beside both from a side port. A box inside a map is placed
    // around as its whole map: beside the box is still on the map, under the card answering.
    const whole = (id: string, r: { x: number; y: number; w: number; h: number }) => (relEnd(id).node ? (relBox(relEnd(id).id) ?? r) : r);
    {
      const [wa, wb] = [whole(l.from, a), whole(toId, b)];
      Object.assign(a, wa);
      Object.assign(b, wb);
    }
    const top = Math.min(a.y, b.y);
    const bottom = Math.max(a.y + a.h, b.y + b.h);
    const midX = Math.round((a.x + a.w / 2 + b.x + b.w / 2) / 2 - CARD_WIDTH / 2);
    let x = midX;
    let y: number;
    if (l.side === "top") {
      y = Math.round(top - 64 - PENDING_HEIGHT);
    } else if (l.side === "left") {
      x = Math.round(Math.min(a.x, b.x) - GAP - CARD_WIDTH);
      y = slotY(x, Math.round(top));
    } else if (l.side === "right") {
      x = Math.round(Math.max(a.x + a.w, b.x + b.w) + GAP);
      y = slotY(x, Math.round(top));
    } else {
      y = slotY(x, Math.round(bottom + 64));
    }
    // Never on anything: the first clear room from there.
    ({ x, y } = freeSpot(taken, { x, y, w: CARD_WIDTH, h: PENDING_HEIGHT }, 60, 1400, "any"));
    // What to ask about them: chosen from a menu where the connection was dropped.
    setRelAsk({ a: aId, b: bId, x, y, left: clientX, top: clientY, line: { start: l.start, end: l.end } });
  };

  const relateAs = async (kind: RelationKind) => {
    const r = relAsk;
    setRelAsk(null);
    if (!r) return;
    try {
      const res = await api.relate({ a: r.a, b: r.b, x: r.x, y: r.y, kind });
      added("relate", [res.card.id]);
      await refresh();
    } catch (e) {
      setError(`Couldn't ask about them: ${e}`);
    }
  };

  const onStagePointerMove = (e: React.PointerEvent) => {
    if (marquee) return setMarquee({ ...marquee, end: toWorld(e.clientX, e.clientY) });
    if (pan.current) {
      const p = pan.current;
      if (Math.hypot(e.clientX - p.x, e.clientY - p.y) > 6) {
        panMoved.current = true;
        // Moved before it was held: a pan, and nothing is picked up.
        letGo();
      }
      setView((v) => ({ ...v, x: p.vx + e.clientX - p.x, y: p.vy + e.clientY - p.y }));
    } else if (link) {
      setLink({ ...link, end: toWorld(e.clientX, e.clientY) });
    } else if (drag) {
      const p = toWorld(e.clientX, e.clientY);
      let dx = p.x - drag.start.x;
      let dy = p.y - drag.start.y;
      const a = drag.avoid;
      if (a) {
        const x = a.x0 + dx;
        const y = a.y0 + dy;
        const b = a.box;
        if (x < b.right && x + a.w > b.left && y < b.bottom && y + a.h > b.top) {
          // Slide out along whichever edge is nearest.
          const outs = [
            { d: x + a.w - b.left, x: b.left - a.w, y },
            { d: b.right - x, x: b.right, y },
            { d: y + a.h - b.top, x, y: b.top - a.h },
            { d: b.bottom - y, x, y: b.bottom },
          ].sort((m, n) => m.d - n.d);
          dx = outs[0].x - a.x0;
          dy = outs[0].y - a.y0;
        }
      }
      if (drag.upDown) {
        dx = 0;
        dy = Math.max(drag.upDown.minDy, dy);
      } else if (snap) {
        // Snapped: what's dragged lands with its corner on the grid; the rest of what moves with it keeps its place.
        const lead = drag.orig[drag.ids[0]];
        if (lead) (dx = Math.round((lead.x + dx) / GRID) * GRID - lead.x), (dy = Math.round((lead.y + dy) / GRID) * GRID - lead.y);
      }
      setDrag({ ...drag, dx, dy });
    } else if (draft) {
      setDraft({ ...draft, end: toWorld(e.clientX, e.clientY) });
    }
  };

  const onStagePointerUp = async (e: React.PointerEvent) => {
    pan.current = null;
    letGo();
    // A tap (a finger or pen down and up in place) on empty canvas: Draw, or Pan.
    const tap = tapStart.current;
    tapStart.current = null;
    if (tap && tap.id === e.pointerId && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 10 && Date.now() - tap.t < 400) {
      const r = stageRef.current!.getBoundingClientRect();
      setTapAsk({ x: e.clientX - r.left, y: e.clientY - r.top });
    }
    if (marquee) {
      const m = marquee;
      setMarquee(null);
      // Adds to what's already picked, so several boxes can gather things from around the canvas.
      setPicked((was) => new Set([...was, ...touchedBy(m)]));
      return;
    }
    if (link) return finishLink(link, e.clientX, e.clientY);
    if (drag) return finishMove(drag);
    if (!draft) return;
    const d = draft;
    setDraft(null);
    // The box button is for one box.
    setBoxArmed(null);
    const img = byId.get(d.imageId);
    const area = { x0: Math.min(d.start.x, d.end.x), y0: Math.min(d.start.y, d.end.y), x1: Math.max(d.start.x, d.end.x), y1: Math.max(d.start.y, d.end.y) };
    if (img?.kind === "card") return explainDiagramArea(img, area);
    if (img?.kind !== "image") return;
    if (img.doc) {
      // Boxed on a PDF's page: as fractions of the page showing, then explained on that page taken out.
      const sheet = document.querySelector(`.doc-item[data-image-id="${img.id}"] .doc-sheet`)?.getBoundingClientRect();
      if (!sheet || area.x1 - area.x0 < 8 || area.y1 - area.y0 < 8) return;
      const a = toWorld(sheet.left, sheet.top);
      const b = toWorld(sheet.right, sheet.bottom);
      const f = (v: number, lo: number, hi: number) => Math.min(1, Math.max(0, (v - lo) / (hi - lo)));
      // What to do with it is asked first, under the box: explained, a shape, or a question of your own.
      const r = stageRef.current!.getBoundingClientRect();
      const left = Math.min(r.left + view.x + area.x0 * view.scale, innerWidth - 340);
      const top = r.top + view.y + area.y1 * view.scale + 8;
      return setPdfBox({ img, at: { page: docPage(img.id), x0: f(area.x0, a.x, b.x), y0: f(area.y0, a.y, b.y), x1: f(area.x1, a.x, b.x), y1: f(area.y1, a.y, b.y) }, left, top, area });
    }
    if (area.x1 - area.x0 < 8 || area.y1 - area.y0 < 8) return;
    // A photo (of someone's own work, often): explain what's boxed, or look at the work in it.
    // Slides, papers, PDF pages and video frames are other people's: those are explained.
    if (isPhoto(img)) return setBoxAsk({ imageId: img.id, area });
    await explainArea(img, area);
  };

  /**
   * Explains a box on one of the figures a card shows from its page (the whole figure when it was tapped), as a box on
   * a picture is: its card beside the one the figure is in.
   */
  const explainFigureArea = async (card: CardItem, figure: string, rect: Rect, how?: FigureAsk) => {
    const d = diagramWorld(card.id, figure);
    const box = d ? { x: d.x + rect.x * d.w, y: d.y + rect.y * d.h, w: rect.w * d.w, h: rect.h * d.h } : null;
    const cardX = card.x + card.w + GAP;
    const cardY = slotY(cardX, Math.round(box?.y ?? card.y));
    const done = expect({ x: cardX, y: cardY, label: "", ...(box ? { box } : {}) });
    try {
      const images = await figureRegion(api.figureUrl(card.id, figure), rect);
      const res = await api.addRegion({ imageId: card.id, figure, rect, card: { x: cardX, y: cardY }, ...images, ...(how?.ask ? { ask: how.ask } : how?.shape ? { shape: how.shape, said: how.said } : {}) });
      added("box", [res.region.id]);
      await refresh();
    } catch (e) {
      setError(`Couldn't explain the figure: ${e instanceof Error ? e.message : e}`);
    } finally {
      done();
    }
  };

  /** Explains a box drawn on a diagram in a card, like a box on a picture. */
  const explainDiagramArea = async (card: CardItem, area: { x0: number; y0: number; x1: number; y1: number }) => {
    const d = diagramWorld(card.id);
    if (!d) return;
    const x0 = Math.max(d.x, area.x0);
    const y0 = Math.max(d.y, area.y0);
    const x1 = Math.min(d.x + d.w, area.x1);
    const y1 = Math.min(d.y + d.h, area.y1);
    if (x1 - x0 < 8 || y1 - y0 < 8) return;
    const rect = { x: (x0 - d.x) / d.w, y: (y0 - d.y) / d.h, w: (x1 - x0) / d.w, h: (y1 - y0) / d.h };
    const cardX = card.x + card.w + GAP;
    const cardY = slotY(cardX, Math.round(y0));
    const done = expect({ x: cardX, y: cardY, label: "", box: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } });
    try {
      const res = await api.addRegion({ imageId: card.id, rect, card: { x: cardX, y: cardY }, ...renderDiagramRegion(d.el, rect) });
      added("box", [res.region.id]);
      await refresh();
    } catch (e) {
      setError(`Couldn't send the box: ${e}`);
    } finally {
      done();
    }
  };

  /**
   * Explains an area of an image (in canvas coordinates): a box drawn on it, or the lines of words
   * selected on a PDF page, with `text` their exact words.
   */
  const explainArea = async (img: ImageItem, area: { x0: number; y0: number; x1: number; y1: number }, text?: string, look = false, ask?: string, shape?: { shape: string; said: string }) => {
    // Clamp to the image, then convert to the image's natural pixels.
    const x0 = Math.max(img.x, area.x0);
    const y0 = Math.max(img.y, area.y0);
    const x1 = Math.min(img.x + img.w, area.x1);
    const y1 = Math.min(img.y + img.h, area.y1);
    if (x1 - x0 < 8 || y1 - y0 < 8) return;
    // As drawn on the picture (turned, maybe), in the picture's own pixels.
    const rect = ownRect({ x: x0 - img.x, y: y0 - img.y, w: x1 - x0, h: y1 - y0 }, img);
    const el = imgRefs.current[img.id];
    if (!el) return;
    const cardX = img.x + img.w + GAP;
    const cardY = slotY(cardX, Math.round(y0));
    const done = expect({ x: cardX, y: cardY, label: text ?? "", ...(ask ? { text: "Reading the box for your question…" } : look ? { text: "Reading your work…" } : {}), box: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } });
    try {
      // A page just taken out is on the canvas before its picture has come (a phone's slower network): wait for it.
      if (!el.complete || !el.naturalWidth) await el.decode().catch(() => {});
      if (!el.naturalWidth) throw new Error("its picture didn't load");
      const { marked, crop } = renderRegion(el, rect, turnsOf(img));
      const res = await api.addRegion({ imageId: img.id, rect, card: { x: cardX, y: cardY }, marked, crop, ...(text ? { text } : {}), ...(ask ? { ask } : look ? { look: true } : shape ? shape : {}) });
      added(ask ? "ask about a box" : look ? "look at work" : "box", [res.region.id]);
      await refresh();
      // On a narrow screen the card lands off it, beside the photo: go to it, wide enough to read.
      const r = stageRef.current!.getBoundingClientRect();
      if ((cardX + 120) * view.scale + view.x > r.width) {
        const scale = Math.max(view.scale, Math.min(1, (r.width * 0.96) / res.card.w));
        setView({ scale, x: r.width * 0.02 - cardX * scale, y: 70 - cardY * scale });
      }
    } catch (e) {
      setError(`Couldn't send the selection: ${e}`);
    } finally {
      done();
    }
  };

  // ---- Descending from a card ----

  const descend = async (parent: CardItem, selection: string, context: string, worldY: number, piece?: string, atX?: number, mapAt?: { id: string; node: string }) => {
    // Grow the same way as the branch: a card put left of, above or below its source sends its
    // own descents further that way. Asked from a map, beside the map instead (atX).
    const dir = atX !== undefined ? "right" : dirOf(parent);
    const x = atX ?? (dir === "left" ? parent.x - GAP - CARD_WIDTH : dir === "right" ? parent.x + parent.w + GAP : parent.x);
    const vertical = dir === "below" ? parent.y + cardHeight(parent) + STACK_GAP * 2 : dir === "above" ? parent.y - STACK_GAP * 2 - PENDING_HEIGHT : null;
    const y = vertical === null ? slotY(x, Math.round(worldY - 20)) : dir === "below" ? slotY(x, Math.round(vertical)) : Math.round(vertical);
    const done = expect({ x, y, label: selection, parentId: parent.id, ...(piece ? { piece } : {}) });
    try {
      const res = await api.descend({ parentId: parent.id, selection, context, x, y, ...(piece ? { piece } : {}), ...(mapAt ? { mapAt } : {}) });
      added(`explain “${selection.slice(0, 30)}”`, [res.card.id]);
      askedHere.current.add(res.card.id);
      await refresh();
      return res.card.id;
    } catch (e) {
      setError(`Couldn't go further down: ${e}`);
    } finally {
      done();
    }
  };

  /**
   * Explain words on a map, as on a card: a card from the map's source (its page's reading, or its PDF's),
   * the box they're in as context, placed beside the map.
   */
  const explainOnMap = async (m: OutlineItem, text: string, context: string, clientY: number, node?: string) => {
    const source = byId.get(m.sourceId);
    const reading = source?.kind === "card" ? source : cards.find((c) => c.origin?.kind === "page" && c.origin.doc === m.sourceId);
    if (!reading) return setError("Couldn't find what this map is of.");
    return descend(reading, text, [m.title, context].filter(Boolean).join(" — ").slice(0, 500), toWorld(0, clientY).y, undefined, m.x + (widths[m.id] ?? m.w) + GAP, node ? { id: m.id, node } : undefined);
  };

  /** Shows a placeholder where a card is about to land, and returns a function that removes it. */
  // With the panel open, the canvas's placeholders may be under it: what's being made shows above it too, and
  // says when it's done (the user, 2026-12-29: "I don't ever get a notification that the card is being added").
  const [doneNotice, setDoneNotice] = useState(false);
  const wasExpected = useRef(0);
  useEffect(() => {
    const before = wasExpected.current;
    wasExpected.current = expected.length;
    if (!maxed || expected.length >= before) return;
    setDoneNotice(true);
    const t = setTimeout(() => setDoneNotice(false), 4000);
    return () => clearTimeout(t);
  }, [expected.length, maxed]);
  const expect = (p: Omit<Pending, "key">) => {
    const key = `${Date.now()}-${Math.random()}`;
    setExpected((all) => [...all, { ...p, key }]);
    return () => setExpected((all) => all.filter((q) => q.key !== key));
  };


  // ---- PDFs: read a page at a time, and a page taken out to work on ----

  // The page each PDF is open at, kept in this browser so it reopens where it was left.
  const [docPages, setDocPages] = useState<Record<string, number>>({});
  const docPage = (id: string) => {
    if (docPages[id]) return docPages[id];
    try {
      return Number(localStorage.getItem(`librarian.docpage.${canvasId}.${id}`)) || 1;
    } catch {
      return 1;
    }
  };
  const turnTo = (id: string, n: number) => {
    setDocPages((all) => ({ ...all, [id]: n }));
    try {
      localStorage.setItem(`librarian.docpage.${canvasId}.${id}`, String(n));
    } catch {
      // Not kept: it opens at page 1 next time.
    }
  };

  /** Takes a page out: beside the PDF, below the pages already taken from it. */
  /** Words selected in the PDF reader: their page, taken out if it isn't, then explained there. */
  const explainInDoc = async (doc: ImageItem, at: { page: number; x0: number; y0: number; x1: number; y1: number }, text: string, ask?: string, shape?: { shape: string; said: string }) => {
    const out = images.find((m) => m.pdf?.doc === doc.id && m.pdf.page === at.page) ?? (await takePage(doc, at.page));
    if (!out) return;
    // Its picture has to be on the canvas before a part of it can be read.
    for (let i = 0; i < 60 && !imgRefs.current[out.id]; i++) await new Promise((r) => setTimeout(r, 50));
    await explainArea(out, { x0: out.x + at.x0 * out.w - 4, y0: out.y + at.y0 * out.h - 4, x1: out.x + at.x1 * out.w + 4, y1: out.y + at.y1 * out.h + 4 }, text, false, ask, shape);
  };
  const takePage = async (doc: ImageItem, n: number): Promise<ImageItem | undefined> => {
    // Beside the PDF, below the pages already taken from it, wherever there's room for a whole page:
    // never on top of a card or anything else.
    let below = doc.y;
    for (const m of images) if (m.pdf?.doc === doc.id) below = Math.max(below, m.y + m.h + STACK_GAP * 2);
    const tall = Math.round((PAGE_WIDTH * (doc.naturalH || 1584)) / (doc.naturalW || 1224)) + 40;
    // A map still being drawn grows down as its boxes come: it keeps room for a whole map, not just what's drawn so far.
    const room = taken.map((t) => (byId.get(t.id)?.kind === "outline" && (byId.get(t.id) as OutlineItem).outlineState === "mapping" ? { ...t, h: Math.max(t.h, MAPPING_ROOM) } : t));
    const { x, y } = freeSpot([...room, ...promised.current], { x: doc.x + doc.w + GAP, y: below, w: PAGE_WIDTH, h: tall }, 60, 1400, "any");
    const done = expect({ x, y, label: "", text: `Taking out page ${n}…` });
    try {
      const res = await api.takePage(doc.id, n, x, y);
      added(`take out page ${n}`, [res.image.id]);
      await refresh();
      return res.image as ImageItem;
    } catch (e) {
      setError(`Couldn't take that page out: ${e}`);
    } finally {
      done();
    }
  };

  // ---- Video moments ----

  /** Stops a video: its frame and what was said land beside it, below earlier moments. */
  const stopAt = async (video: ImageItem, t: number, whole = false) => {
    // Below this video's earlier moments, each a frame with its transcript card under it.
    const x = video.x + video.w + GAP;
    let below = video.y;
    for (const m of images) {
      if (m.moment?.videoImageId !== video.id) continue;
      below = Math.max(below, m.y + m.h + STACK_GAP * 2);
      for (const c of cards) if (c.parentId === m.id) below = Math.max(below, c.y + cardHeight(c) + STACK_GAP * 2);
    }
    const y = slotY(x, below);
    const done = expect({ x, y, label: "", text: whole ? "Reading all of what the video says…" : `Grabbing the frame at ${clock(t)} and what was said…` });
    try {
      const res = await api.moment(video.id, t, x, y, whole);
      added(whole ? "the whole video as a card" : `stop at ${clock(t)}`, [...(res.image ? [res.image.id] : []), ...(res.card ? [res.card.id] : [])]);
      await refresh();
      return res;
    } catch (e) {
      setError(`Couldn't grab that moment: ${e instanceof Error ? e.message : e}`);
    } finally {
      done();
    }
  };

  /** Words selected in what a video is saying: stop there, and explain them from what was said at that moment. */
  const explainSaid = async (video: ImageItem, words: string, t: number) => {
    const res = await stopAt(video, t);
    if (!res) return;
    if (!res.card) return setError("Couldn't get what was said there, so there's nothing to explain it from.");
    await descend(res.card, words, "", res.card.y);
  };

  /** Takes a moment's video back to it: scrolls to the video and plays from there. */
  const resume = (m: NonNullable<ImageItem["moment"]>) => {
    focusOn(m.videoImageId);
    const p = players.get(m.videoImageId);
    if (!p) return;
    p.seekTo(m.t, true);
    p.playVideo();
  };

  const answer = async (card: CardItem, text: string, again = false) => {
    try {
      await api.answer(card.id, text, again);
      await refresh();
    } catch (e) {
      setError(`Couldn't send your answer: ${e}`);
    }
  };

  /** The crop of a box a card came from, drawn here: a box on a picture or a diagram is explained from it. */
  const boxImages = async (card: CardItem): Promise<{ marked: string; crop: string } | undefined> => {
    const parent = byId.get(card.parentId);
    if (parent?.kind !== "region") return undefined;
    const on = byId.get(parent.imageId);
    if (on?.kind === "card" && parent.figure) return figureRegion(api.figureUrl(on.id, parent.figure), parent.rect);
    if (on?.kind === "card") {
      const el = diagramEl(on.id);
      if (!el) throw new Error("its diagram isn't showing");
      return renderDiagramRegion(el, parent.rect);
    }
    const el = imgRefs.current[parent.imageId];
    if (!el) throw new Error("its image isn't on the canvas");
    return renderRegion(el, parent.rect, on?.kind === "image" ? turnsOf(on) : 0);
  };
  /** The card explained again in the other form: one idea, or a kind of thing. */
  const switchForm = async (card: CardItem, form: "idea" | "kind" | "depth") => {
    try {
      await api.form(card.id, form, await boxImages(card));
      await refresh();
    } catch (e) {
      setError(`Couldn't remake it: ${e}`);
    }
  };

  /** The card made again from scratch, once they've said yes to losing what it holds. */
  const redoCard = async (card: CardItem, how = "", said = how, asks: string[] = [], thinking?: string) => {
    try {
      await api.redo(card.id, await boxImages(card), how, said, asks, thinking);
      await refresh();
    } catch (e) {
      setError(`Couldn't redo it: ${e}`);
    }
  };

  const retry = async (card: CardItem, auto = false) => {
    try {
      const parent = byId.get(card.parentId);
      const on = parent?.kind === "region" ? byId.get(parent.imageId) : undefined;
      if (parent?.kind === "region" && on?.kind === "card" && parent.figure) {
        await api.retry(card.id, await boxImages(card), auto);
      } else if (parent?.kind === "region" && on?.kind === "card") {
        const el = diagramEl(on.id);
        if (!el) throw new Error("its diagram isn't showing");
        await api.retry(card.id, renderDiagramRegion(el, parent.rect), auto);
      } else if (parent?.kind === "region") {
        const el = imgRefs.current[parent.imageId];
        if (!el) throw new Error("its image isn't on the canvas");
        const img = byId.get(parent.imageId);
        await api.retry(card.id, renderRegion(el, parent.rect, img?.kind === "image" ? turnsOf(img) : 0), auto);
      } else {
        await api.retry(card.id, undefined, auto);
      }
      await refresh();
    } catch (e) {
      if (!auto) setError(`Couldn't retry: ${e}`);
    }
  };

  // The server tries failed cards again by itself; a box on a slide needs its crop from here, so
  // when one's next try is due, the page makes it.
  const autoTried = useRef(new Set<string>());
  useEffect(() => {
    const due = cards.filter((c) => c.stage === "failed" && c.retryAt && byId.get(c.parentId)?.kind === "region" && !c.origin && !c.objectKind && !c.relates);
    if (!due.length) return;
    const timers = due.map((c) =>
      setTimeout(() => {
        const key = `${c.id}@${c.retryAt}`;
        if (autoTried.current.has(key)) return;
        autoTried.current.add(key);
        void retry(c, true);
      }, Math.max(0, Date.parse(c.retryAt!) - Date.now())),
    );
    return () => timers.forEach(clearTimeout);
  });

  // ---- Collapsing ----
  // A collapsed image or card keeps its place and shows only its title; everything hanging off
  // it is out of view until it's expanded. Folded cards still hold their space, so expanding
  // never lands on top of anything.

  // ---- Stacking: front, back, forward, backward ----
  // Images and cards are drawn in stack order: their z, then the order they were added.

  const stack = shown
    .filter((i): i is ImageItem | CardItem => i.kind !== "region")
    .map((item, added) => ({ item, added }))
    .sort((a, b) => (a.item.z ?? 0) - (b.item.z ?? 0) || a.added - b.added)
    .map(({ item }) => item);
  const rank = new Map(stack.map((item, i) => [item.id, i + 1]));

  const restack = async (op: Restack) => {
    const id = selected;
    if (!id || !rank.has(id)) return;
    const order = stack.map((i) => i.id);
    const at = order.indexOf(id);
    order.splice(at, 1);
    const to = op === "front" ? order.length : op === "back" ? 0 : op === "forward" ? Math.min(order.length, at + 1) : Math.max(0, at - 1);
    order.splice(to, 0, id);
    // Renumber, and send only what changed.
    const before = new Map(stack.map((i) => [i.id, i.z ?? 0]));
    const next = order.map((oid, i) => ({ id: oid, z: i })).filter((o) => before.get(o.id) !== o.z);
    if (!next.length) return;
    const prev = next.map((o) => ({ id: o.id, z: before.get(o.id)! }));
    setItems((all) => all.map((i) => {
      const n = next.find((o) => o.id === i.id);
      return n ? { ...i, z: n.z } : i;
    }));
    try {
      await api.restack(next);
      pushStep({ label: `stack ${op}`, undo: () => api.restack(prev), redo: () => api.restack(next) });
    } catch (e) {
      setError(`Couldn't restack: ${e}`);
    }
    await refresh();
  };
  restackRef.current = restack;

  const folded = useMemo(() => {
    const out = new Set<string>();
    for (const i of items) if (i.collapsed) for (const id of subtree(i.id)) if (id !== i.id) out.add(id);
    return out;
    // `subtree` reads `items`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items]);
  const visibleRegions = regions.filter((r) => !folded.has(r.id));
  const visibleCards = cards.filter((c) => !folded.has(c.id));

  // A collapsed card is an icon of what it folds (Miniature): the cards, maps and notes below it, at an
  // eighth of their size. Each folded item belongs to the outermost collapsed card over it. A collapsed
  // image (a picture, a PDF, a page, a video) folds the same way: itself and what's on it, small.
  //
  // It's also what lets dozens of cards be on screen: at 100% and below, the miniature is a still
  // picture of the shapes, taken once, and what it folds isn't on the page at all. It's drawn live, out
  // of sight, only to take that picture (again when something in it changes), or zoomed in past 100%,
  // where what's in the cards is shown. Labels hidden when zoomed out, as on a map.
  const { miniOf, miniRoots } = useMemo(() => {
    const of = new Map<string, string>();
    const roots = new Map<string, string>();
    for (const i of items) {
      if ((i.kind !== "card" && i.kind !== "image") || !i.collapsed || i.hidden || folded.has(i.id)) continue;
      const below = subtree(i.id).filter((id) => id !== i.id);
      for (const id of below) of.set(id, i.id);
      // What it folds, all of it: the picture is taken again when any of it changes, moves, comes or goes.
      roots.set(i.id, hashOf([i.id, ...below].map((id) => JSON.stringify(byId.get(id) ?? id)).join("\u0000")));
    }
    return { miniOf: of, miniRoots: roots };
    // `subtree` and `byId` read `items`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, folded]);
  const miniShots = useRef(new Map<string, MiniShot & { sig: string }>());
  const [, setShotTaken] = useState(0);
  /** The collapsed cards whose folded items are drawn now: zoomed in past 100%, or to take their picture. */
  const liveMini = new Set([...miniRoots].filter(([id, sig]) => view.scale > 1 || miniShots.current.get(id)?.sig !== sig).map(([id]) => id));
  const miniCards = [
    ...cards.filter((c) => liveMini.has(c.id)).map((c) => ({ c, copy: true })),
    ...cards.filter((c) => liveMini.has(miniOf.get(c.id) ?? "")).map((c) => ({ c, copy: false })),
  ];
  const sizeMini = (id: string, w: number, h: number) => setMiniSize((all) => (all[id]?.w === w && all[id]?.h === h ? all : { ...all, [id]: { w, h } }));
  /** A collapsed image is drawn, out of sight, while its miniature is live: the miniature copies it too. */
  const asMiniRoot = (id: string, key: string, el: ReactNode) =>
    liveMini.has(id) ? <div key={key} className="mini-source" {...{ [MINI_OF]: id }}>{el}</div> : el;
  const unfolded = <T extends ImageItem>(img: T): T => (liveMini.has(img.id) ? { ...img, collapsed: false } : img);
  /** An item folded into a collapsed card is drawn out of sight while its miniature is live, else not at all; anything else as itself. */
  /** A thing far out: its footprint and its name, which moves it (and, clicked, opens it) like the thing itself. */
  const footprint = (id: string, attr: Record<string, string>, box: { x: number; y: number; w: number; h: number }, title: string, picture?: string, tint?: string | null) => (
    <div
      key={id}
      className={`footprint${selected === id || picked.has(id) ? " selected" : ""}`}
      {...attr}
      data-tint={tint ?? undefined}
      style={{ left: box.x, top: box.y, width: box.w, height: box.h, zIndex: rank.get(id) }}
      onPointerDown={viewOnly ? undefined : (e) => startMove(id, e)}
      title={title}
    >
      {picture && <img src={picture} alt="" draggable={false} />}
      <div className="far-title">{withMath(title)}</div>
    </div>
  );
  const inMini = (id: string, el: ReactNode) => {
    const root = miniOf.get(id) ?? (id.endsWith("~copy") ? id.slice(0, -5) : undefined);
    if (root && !liveMini.has(root)) return null;
    return root ? <div key={`mini-${id}`} className="mini-source" {...{ [MINI_OF]: root }}>{el}</div> : <Fragment key={id}>{el}</Fragment>;
  };
  // What categorize moves: each thing on the canvas not folded away, with its size as drawn.
  const thingBoxes = useMemo(() => {
    const m = new Map<string, ThingBox>();
    for (const i of shown) {
      if (i.hidden || folded.has(i.id) || (i.kind !== "card" && i.kind !== "image" && i.kind !== "outline" && i.kind !== "note")) continue;
      // A PDF's page bar hangs below the size it's kept at: as drawn, when it has been.
      const drawn = i.kind === "image" ? (stageRef.current?.querySelector<HTMLElement>(`.world [data-image-id="${CSS.escape(i.id)}"]`)?.offsetHeight ?? 0) : 0;
      const h = i.kind === "card" ? cardHeight(i) : i.kind === "image" ? Math.max(i.h, drawn) : (heights[i.id] ?? i.h ?? 70);
      // A PDF's or picture's bar sits above its box: room kept for it too.
      const top = i.kind === "image" ? ABOVE_IMAGE : 0;
      // A map is as wide as it's drawn (a wide one grows past the width it's kept at), so a border goes round all of it.
      const w = i.kind === "outline" ? Math.max(i.w, widths[i.id] ?? 0) : i.w;
      m.set(i.id, { x: i.x, y: i.y - top, w, h: h + top });
    }
    return m;
    // `cardHeight` reads `heights`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, folded, heights, widths]);
  const countries = useMemo(() => (cat?.on ? countriesOf(cat.chart, thingBoxes) : []), [cat, thingBoxes]);
  // Opening a canvas that's categorized: its borders, without sorting anything.
  useEffect(() => {
    let live = true;
    api
      .bordersPeek()
      .then((k) => live && k.chart && k.on && setCat(k as Categorized))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [api]);
  // Kept categorized, it decides where new things go: each into its kind, below what's there; where it was put first
  // is where it goes back to when categorize is turned off.
  useEffect(() => {
    if (!cat?.on || viewOnly || catBusy.current) return;
    const known = new Set(cat.chart.items.map((it) => it.ref));
    // A note left on a card isn't sorted (it goes with its card), as the server has it: never counted as new.
    const sortable = (id: string) => {
      const it = byId.get(id);
      return !(it?.kind === "note" && it.on && thingBoxes.has(it.on.id));
    };
    if (![...thingBoxes.keys()].some((id) => sortable(id) && !known.has(id))) return;
    catBusy.current = true;
    setCatSay("Sorting the new cards into their kinds…");
    const gen = catGen.current;
    const dropped = () => gen !== catGen.current;
    void (async () => {
      try {
        const k = await api.borders();
        if (dropped()) return;
        const fresh = [...thingBoxes.keys()].filter((id) => sortable(id) && !(id in k.before) && !known.has(id));
        const now = keptAt();
        const before = { ...k.before, ...Object.fromEntries(fresh.filter((id) => now[id]).map((id) => [id, now[id]])) };
        const moves = fresh.flatMap((id) => {
          const it = k.chart.items.find((x) => x.ref === id);
          if (!it) return [];
          const mates = k.chart.items.filter((x) => x.group === it.group && x.ref && x.ref !== id && !fresh.includes(x.ref) && thingBoxes.has(x.ref)).map((x) => thingBoxes.get(x.ref!)!);
          if (!mates.length) return [];
          return [{ id, x: Math.min(...mates.map((b) => b.x)), y: Math.max(...mates.map((b) => b.y + b.h)) + 60 }];
        });
        moves.splice(0, moves.length, ...itemMoves(moves));
        if (dropped()) return;
        if (moves.length) await api.move(moves);
        if (dropped()) return;
        await api.categorized(true, before);
        setCat({ ...k, before });
        if (moves.length) await refresh();
      } catch (e) {
        // Left where it was put; tried again when the canvas next changes. Said, not silent.
        if (!dropped()) setError(`Couldn't sort the new cards into their kinds (left where they are; tried again on the next change): ${e instanceof Error ? e.message : e}`);
      } finally {
        // Dropped, it's no longer what's busy: turning off is, and frees it when done.
        if (!dropped()) {
          setCatSay((now) => (now.startsWith("Sorting the new cards into") ? "" : now));
          catFree();
        }
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cat, thingBoxes, viewOnly]);

  // Kept categorized, no country sits on another: when one grows into its neighbor (a card arrived, or one filled in),
  // the overlapped country is pushed down whole, just clear. Only once things settle, never mid-drag; nothing moves
  // when nothing overlaps.
  useEffect(() => {
    if (!cat?.on || viewOnly || drag || catBusy.current) return;
    const t = setTimeout(() => {
      if (catBusy.current) return;
      const moves = separate(cat.chart, laidBoxes());
      if (!moves.length) return;
      catBusy.current = true;
      void api
        .move(itemMoves(moves))
        .then(refresh)
        .catch(() => {})
        .finally(catFree);
    }, 1000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cat, thingBoxes, viewOnly, drag]);

  /**
   * The boxes to lay out, a PDF or picture measured as it's drawn: a PDF's page bar hangs below the size it's kept at,
   * and would otherwise sit on whatever is placed under it.
   */
  const laidBoxes = () => {
    const m = new Map(thingBoxes);
    for (const [id, b] of m) {
      if (byId.get(id)?.kind !== "image") continue;
      const el = stageRef.current?.querySelector<HTMLElement>(`.world [data-image-id="${CSS.escape(id)}"]`);
      if (el?.offsetHeight) m.set(id, { ...b, h: Math.max(b.h, el.offsetHeight + ABOVE_IMAGE) });
      // (Fresh: what's kept in thingBoxes may be from before the PDF finished drawing.)
    }
    return m;
  };
  /** Where a thing goes, from where its box (with the room above a picture) goes. */
  const itemMoves = (moves: { id: string; x: number; y: number }[]) => {
    const out = moves.map((m) => (byId.get(m.id)?.kind === "image" ? { ...m, y: m.y + ABOVE_IMAGE } : m));
    // A note left on a card goes where its card goes, keeping its place beside it.
    const moved = new Map(out.map((m) => [m.id, m]));
    for (const n of items) {
      if (n.kind !== "note" || n.hidden || !n.on || moved.has(n.id)) continue;
      const to = moved.get(n.on.id);
      const was = byId.get(n.on.id);
      if (to && was && was.kind !== "region") out.push({ id: n.id, x: Math.round(n.x + to.x - was.x), y: Math.round(n.y + to.y - was.y) });
    }
    return out;
  };
  /** Where each thing is kept now. */
  const keptAt = () => Object.fromEntries([...thingBoxes.keys()].flatMap((id) => { const i = items.find((x) => x.id === id); return i && i.kind !== "region" ? [[id, { x: i.x, y: i.y }]] : []; }));

  /** Categorize on: the cards sorted (once) and moved into their kinds, where they were kept. Off: put back. */
  const categorize = async () => {
    // Turning it off never waits: whatever sorting of new cards is under way is dropped, and the cards go back now.
    if (catBusy.current && !cat?.on) {
      catQueued.current = () => void categorize();
      setCatSay("Busy a moment, then categorizing…");
      return;
    }
    const off = Boolean(cat?.on);
    if (off) {
      catGen.current++;
      catQueued.current = null;
    }
    catBusy.current = true;
    try {
      if (off) {
        setCatSay("Putting the cards back…");
        // Off from here on, so nothing starts sorting new cards in meanwhile.
        setCat((c) => c && { ...c, on: false });
        const r = await api.categorized(false);
        const moves = Object.entries(r.before).filter(([id]) => thingBoxes.has(id)).map(([id, p]) => ({ id, x: p.x, y: p.y }));
        if (moves.length) await api.move(moves);
        handPlaced.current.clear();
      } else {
        setCatSay("Sorting the cards by what they are…");
        // Counted off as the model's calls come back: "4 of 10".
        const count = setInterval(() => {
          void api
            .bordersProgress()
            .then((p) => p.of && setCatSay((now) => (now.startsWith("Sorting") ? `Sorting the cards by what they are… ${p.done} of ${p.of}` : now)))
            .catch(() => {});
        }, 500);
        const k = await api.borders().finally(() => clearInterval(count));
        const before = keptAt();
        setCatSay("Moving them into their kinds…");
        const moves = itemMoves(categorizeLayout(k.chart, laidBoxes()));
        if (moves.length) await api.move(moves, false, true);
        await api.categorized(true, before);
        setCat({ ...k, on: true, before });
        handPlaced.current.clear();
      }
      await refresh();
    } catch (e) {
      setError(`Couldn't categorize: ${e instanceof Error ? e.message : e}`);
    } finally {
      setCatSay("");
      catFree();
    }
  };

  // The split ask closes when anything else is pressed.
  useEffect(() => {
    if (!splitAsk) return;
    const away = (e: PointerEvent) => !(e.target as HTMLElement).closest?.(".split-at") && setSplitAsk(null);
    const stopAway = onTapAway(away);
    return stopAway;
  }, [splitAsk]);

  /** Categorized, tidying up lays the countries out afresh: lined up, the dead space gone, what was moved by hand too. */
  const tidyKinds = async () => {
    if (!cat?.on) return;
    if (catBusy.current) {
      catQueued.current = () => void tidyKinds();
      setCatSay("Sorting the new cards in first, then tidying up…");
      return;
    }
    catBusy.current = true;
    setCatSay("Tidying up…");
    try {
      const moves = itemMoves(categorizeLayout(cat.chart, laidBoxes()));
      if (moves.length) await api.move(moves, false, true);
      handPlaced.current.clear();
      await refresh();
    } catch (e) {
      setError(`Couldn't tidy up: ${e instanceof Error ? e.message : e}`);
    } finally {
      setCatSay("");
      catFree();
    }
  };

  /** A kind split by what the reader says (or into the kinds among it), and laid out again. */
  const splitKind = async (by: string) => {
    if (!splitAsk || !cat || catBusy.current) return;
    catBusy.current = true;
    const { path } = splitAsk;
    setSplitAsk(null);
    setCatSay("Splitting…");
    try {
      const r = await api.splitBorder(path, by);
      const moves = itemMoves(categorizeLayout(r.chart, laidBoxes()));
      if (moves.length) await api.move(moves, false, true);
      setCat({ ...cat, chart: r.chart });
      handPlaced.current.clear();
      await refresh();
    } catch (e) {
      setError(`Couldn't split it: ${e instanceof Error ? e.message : e}`);
    } finally {
      setCatSay("");
      catFree();
    }
  };

  /** A split kind put back together, and laid out again as one. */
  const unsplitKind = async (path: string) => {
    if (!cat || catBusy.current) return;
    catBusy.current = true;
    setSplitAsk(null);
    setCatSay("Putting it back together…");
    try {
      const r = await api.unsplitBorder(path);
      const moves = itemMoves(categorizeLayout(r.chart, laidBoxes()));
      if (moves.length) await api.move(moves, false, true);
      setCat({ ...cat, chart: r.chart });
      handPlaced.current.clear();
      await refresh();
    } catch (e) {
      setError(`Couldn't unsplit it: ${e instanceof Error ? e.message : e}`);
    } finally {
      setCatSay("");
      catFree();
    }
  };

  // The canvas's glossary: what the reader had defined, newest last, each kept on the card it was asked from.
  const glossary: Glossary = new Map();
  // Every place on this canvas a word was looked up, for the glossary's list: one word may be in several.
  const definedHere: { text: string; means: string; cardId: string }[] = [];
  for (const i of items)
    if (i.kind === "card" || i.kind === "image")
      for (const d of i.defined ?? []) {
        glossary.set(d.text.toLowerCase(), { text: d.text, means: d.means, cardId: i.id });
        definedHere.push({ text: d.text, means: d.means, cardId: i.id });
      }
  const define = async (c: CardItem, text: string, context: string, piece?: string) => {
    const { means } = await api.define(c.id, text, context, piece);
    void refresh();
    return means;
  };
  const bookmarked: (CardItem | OutlineItem)[] = shown.filter((i): i is CardItem | OutlineItem => (i.kind === "card" || i.kind === "outline") && Boolean(i.bookmarked));
  const cardsBelow = (id: string) => subtree(id).filter((d) => d !== id && byId.get(d)?.kind === "card").length;

  /** Bookmarks a card, or takes its bookmark off: shown at once, saved, and undoable. */
  const bookmark = async (c: CardItem | OutlineItem) => {
    const next = !c.bookmarked;
    setItems((all) => all.map((i) => (i.id === c.id ? { ...i, bookmarked: next } : i)));
    try {
      await api.bookmark(c.id, next);
      pushStep({ label: next ? "bookmark" : "remove bookmark", undo: () => api.bookmark(c.id, !next), redo: () => api.bookmark(c.id, next) });
    } catch (e) {
      setError(`Couldn't bookmark it: ${e}`);
    }
    await refresh();
  };

  const toggleCollapse = async (id: string) => {
    const item = byId.get(id);
    if (!item) return;
    const next = !item.collapsed;
    // Show the change at once; the refresh confirms it.
    setItems((all) => all.map((i) => (i.id === id ? { ...i, collapsed: next } : i)));
    try {
      await api.collapse([id], next);
      pushStep({
        label: next ? "collapse" : "expand",
        undo: () => api.collapse([id], !next),
        redo: () => api.collapse([id], next),
      });
    } catch (e) {
      setError(`Couldn't ${next ? "collapse" : "expand"}: ${e}`);
    }
    await refresh();
  };

  /** Brings an item into the middle of the view and selects it. */
  // Goals: the cards they can point at.
  const cardsById = new Map(cards.map((c) => [c.id, c] as const));
  // The goal picked as the lens, named on the button so it's plain what's framing the writing.
  const lensGoal = goals.find((g) => g.id === lens && g.status !== "dropped");

  // The timeline follows the canvas while it's open.
  useEffect(() => {
    if (!timelineOpen && !treeOpen) return;
    let live = true;
    api.timeline().then((t) => live && (setSteps(t.steps), setSpentTokens(t.tokens ?? null)), (e) => live && setError(`Couldn't load the timeline: ${e}`));
    return () => {
      live = false;
    };
  }, [timelineOpen, treeOpen, seq]);
  // When each thing first came, so pointing at a step can fade what came after it.
  const cameAt = useMemo(() => {
    const m = new Map<string, number>();
    for (const s of steps ?? []) if (s.what === "added") for (const id of s.ids) if (!m.has(id)) m.set(id, s.seq);
    return m;
  }, [steps]);
  const later = pointed ? [...cameAt].filter(([, at]) => at > pointed.seq).map(([id]) => id) : [];

  /** Shows the canvas as it was at a step of the timeline: a removal just before it happened, with what went still there. */
  const showStep = (step: TimelineStep) => {
    const seq = step.what === "removed" ? step.seq - 1 : step.seq;
    api.at(seq).then((t) => {
      setPast({ step, seq, at: t.at ?? step.at, items: t.items });
      setSelected(null);
      focusPast.current = step.ids.find((i) => t.items.some((x) => x.id === i)) ?? null;
    }, (e) => setError(`Couldn't show the canvas as it was: ${e}`));
  };

  // Once the canvas as it was is drawn, go to what the step touched.
  const focusPast = useRef<string | null>(null);
  useEffect(() => {
    if (!past || !focusPast.current) return;
    focusOn(focusPast.current);
    focusPast.current = null;
  });

  /** Makes the canvas look as it did at the step being looked at, as a step of its own (undo goes back to now). */
  const putBack = async () => {
    if (!past) return;
    const before = seq;
    const target = past.seq;
    try {
      await api.goBack(target);
      pushStep({ label: "put the canvas back as it was", undo: () => api.goBack(before), redo: () => api.goBack(target) });
      setPast(null);
      await refresh();
    } catch (e) {
      setError(`Couldn't put it back: ${e}`);
    }
  };

  /**
   * The part of the stage the panel leaves showing, in the stage's own pixels: on a desktop the panel covers
   * the left, on a phone the bottom. With no panel open, all of it.
   */
  const windowOf = (r: DOMRect, withPanel = Boolean(maxed)) => {
    // The timeline's tree, open, takes the top third: what's gone to is shown below it.
    const tree = treeOpen ? treeHeight() : 0;
    // A pane down the right (find, the timeline's list) covers that side: what's gone to is shown left of it.
    const side = document.querySelector(".find-panel, .timeline-panel")?.getBoundingClientRect();
    const right = side && innerWidth > 640 ? Math.max(0, r.right - side.left) : 0;
    if (!withPanel) return { left: 0, width: r.width - right, top: 80 + tree };
    if (innerWidth <= 640) return { left: 0, width: r.width, top: 24 + tree };
    const covered = Math.max(0, panelWidth() - r.left);
    return { left: covered, width: r.width - covered - right, top: 80 + tree };
  };

  // The panel sits over the canvas from the canvas's top edge down, under the bar above it.
  // Kept up as the bar's height changes (it wraps on a phone, fonts arrive, the phone turns), so nothing leaves a gap under it.
  useEffect(() => {
    const set = () => {
      const top = stageRef.current?.getBoundingClientRect().top ?? 0;
      document.documentElement.style.setProperty("--stage-top", `${Math.max(0, top)}px`);
    };
    set();
    const bar = stageRef.current?.parentElement?.querySelector(".toolbar");
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(set) : null;
    if (bar && ro) ro.observe(bar);
    addEventListener("resize", set);
    return () => {
      ro?.disconnect();
      removeEventListener("resize", set);
    };
  }, [maxed, treeOpen]);
  useEffect(() => {
    document.documentElement.style.setProperty("--tree-h", `${treeHeight()}px`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [treeDragged, treeOpen]);
  // Something read in the panel that's taken off the canvas closes the panel.
  useEffect(() => {
    if (maxed && loaded && !byId.has(maxed)) setMaxed(null);
  }, [maxed, loaded, byId]);
  // The tab's history step keeps what's open in the panel, closed included, so a reload opens it as it was.
  useEffect(() => {
    if (!loaded) return;
    const st = (history.state as { saseo?: { panel?: string | null } } | null)?.saseo;
    if ((st?.panel ?? null) !== maxed) history.replaceState({ ...(history.state ?? {}), saseo: { ...(st ?? {}), panel: maxed } }, "", location.href);
  }, [maxed, loaded]);

  /**
   * Opens something in the panel, and brings it into the canvas's window if it isn't in view there. Its address
   * ends in #<it>, a step in the tab's history, so Back and Forward go between what was read there.
   */
  const openPanel = (id: string, step = true) => {
    if (step && location.hash !== `#${encodeURIComponent(id)}` && location.hash !== `#${id}`) {
      history.replaceState({ ...(history.state ?? {}), saseo: { ...(history.state?.saseo ?? {}), view, selected, panel: maxed } }, "", location.href);
      history.pushState({ saseo: { to: id, panel: id } }, "", `${location.pathname}${location.search}#${id}`);
    }
    setMaxed(id);
    const item = byId.get(id);
    const el = stageRef.current;
    if (!item || item.kind === "region" || !el) return;
    const r = el.getBoundingClientRect();
    const w = windowOf(r, true);
    const left = item.x * view.scale + view.x;
    const top = item.y * view.scale + view.y;
    const inView = left >= w.left && left + 40 <= w.left + w.width && top >= 0 && top + 40 <= (innerWidth <= 640 ? innerHeight * 0.4 : r.height);
    if (!inView) glideTo(id, true);
  };

  // The pad in the panel's top row: the nearest thing that reads in the panel, each way from what's open there.
  // Where things are drawn (categorized and zoomed out, the countries are spread apart from where their cards are
  // kept), and only what's on the canvas: nothing hidden, nothing folded into a miniature.
  const mapSize = (m: OutlineItem) => ({ w: Math.max(m.w, widths[m.id] ?? 0), h: heights[m.id] ?? m.h ?? 400 });
  const panelBoxes = () =>
    shown.flatMap((i) => {
      if (("hidden" in i && i.hidden) || folded.has(i.id)) return [];
      if (i.kind === "card") return [{ id: i.id, x: i.x, y: i.y, w: i.w, h: drawnHeight(i) }];
      if (i.kind === "image" && (i.doc || (i.video && !i.camera))) return [{ id: i.id, x: i.x, y: i.y, w: i.w, h: i.h }];
      // A map's size as on the canvas, never as drawn in the panel, where it's a page of the panel's width.
      if (i.kind === "outline") return [{ id: i.id, x: i.x, y: i.y, ...mapSize(i) }];
      return [];
    });
  // Categorized, a link in a country stands in for its card there: the arrows go to it as to the card itself, and
  // from that card the next step starts where its link is (the card would be there, if it weren't kept elsewhere).
  const panelAt = useRef<{ id: string; box: { x: number; y: number; w: number; h: number } } | null>(null);
  const nextFrom = (way: Way) => {
    const links = countries.flatMap((c) => c.links.map((l) => ({ id: `link:${c.g}:${l.ref}`, ref: l.ref, x: l.x, y: l.y, w: LINK_W, h: LINK_H })));
    const all: { id: string; ref?: string; x: number; y: number; w: number; h: number }[] = [...panelBoxes(), ...links];
    const at = panelAt.current?.id === maxed ? panelAt.current.box : undefined;
    const from = at ? { id: "here", ...at } : all.find((b) => b.id === maxed);
    return from && nextWay(from, all.filter((b) => b.id !== maxed && b.ref !== maxed), way);
  };
  const panelNav = maxed
    ? {
        can: (w: Way) => Boolean(nextFrom(w)),
        go: (w: Way) => {
          const n = nextFrom(w);
          if (!n) return;
          panelAt.current = n.ref ? { id: n.ref, box: { x: n.x, y: n.y, w: n.w, h: n.h } } : null;
          openPanel(n.ref ?? n.id);
        },
      }
    : null;

  /** Like focusOn, but the view glides there, so it's plain where it went (a call finding something). */
  const glideTo = (id: string, withPanel = Boolean(maxed)) => {
    const item = byId.get(id);
    const el = stageRef.current;
    if (!item || item.kind === "region" || !el) return;
    const r = el.getBoundingClientRect();
    const win = windowOf(r, withPanel);
    const from = { ...view };
    const to = { x: win.left + win.width / 2 - (item.x + item.w / 2) * view.scale, y: win.top - item.y * view.scale };
    const t0 = performance.now();
    const ms = 700;
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / ms);
      const e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
      setView((v) => ({ ...v, x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e }));
      if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
    setSelected(id);
  };

  // References followed here look at this canvas's papers first, and go to one already on it.
  const refCanvas = useMemo(() => ({ id: canvasId, go: (itemId: string) => focusOnRef.current(itemId) }), [canvasId]);
  const focusOn = (id: string) => {
    const item = byId.get(id);
    const el = stageRef.current;
    if (!item || item.kind === "region" || !el) return;
    const r = el.getBoundingClientRect();
    const win = windowOf(r);
    setView((v) => ({ ...v, x: win.left + win.width / 2 - (item.x + item.w / 2) * v.scale, y: win.top - item.y * v.scale }));
    setSelected(id);
  };
  const focusOnRef = useRef(focusOn);
  focusOnRef.current = focusOn;

  /**
   * Goes to a card from something in another one (marked words, a link in its conversation), like an
   * anchor link on a page: the address ends in #<card>, and it's a step in the tab's history, so Back
   * returns to where you were looking and Forward goes there again.
   */
  const follow = (id: string) => {
    // With the panel open, what's followed opens there too, as picking another place does on a map.
    const to = byId.get(id);
    const panel = maxed && maxed !== id && (to?.kind === "card" || to?.kind === "outline" || (to?.kind === "image" && (to.doc || (to.video && !to.camera)))) ? id : maxed;
    if (panel !== maxed) setMaxed(panel);
    history.replaceState({ ...(history.state ?? {}), saseo: { view, selected, panel: maxed } }, "", location.href);
    history.pushState({ saseo: { to: id, panel } }, "", `${location.pathname}${location.search}#${id}`);
    focusOn(id);
  };
  const focusRef = useRef(focusOn);
  focusRef.current = focusOn;
  const byIdRef = useRef(byId);
  byIdRef.current = byId;
  const panelRef = useRef(openPanel);
  panelRef.current = openPanel;
  // Slow work done while you were in another tab: a notification and a count in the tab's title.
  const notices = useLongWorkNotices(items, name, (id) => follow(id));
  // Something just made (a map): gone to once it's on the canvas.
  useEffect(() => {
    if (wantFocus && byId.has(wantFocus)) {
      setWantFocus(null);
      follow(wantFocus);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantFocus, byId]);

  // Asked for here, and found to be a card already on the canvas: gone to, as a card just made would be looked at.
  useEffect(() => {
    for (const id of [...askedHere.current]) {
      const c = byId.get(id);
      if (c?.kind !== "card") continue;
      if (c.sameAs && byId.has(c.sameAs)) follow(c.sameAs);
      if (c.sameAs || (c.stage !== "reading" && c.stage !== "asking")) askedHere.current.delete(id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [byId]);

  // ---- Maps of sources ----

  /** Maps a PDF or a video beside it (or goes to its map, made already). */
  /** Everything on the canvas as boxes, measured where it can be: the minimap's, and where new things find room. */
  const taken = [
    ...cards.filter((c) => !folded.has(c.id)).map((c) => ({ id: c.id, kind: "card" as const, x: c.x, y: c.y, w: roomW(c), h: cardHeight(c), tint: c.tint, title: c.subject ?? c.origin?.title ?? c.selection })),
    ...images.filter((i) => !folded.has(i.id)).map((i) => ({ id: i.id, kind: "image" as const, ...imageRoom(i), title: i.pdf?.title ?? i.doc?.title ?? i.name })),
    ...notes.filter((n) => !folded.has(n.id)).map((n) => ({ id: n.id, kind: "note" as const, x: n.x, y: n.y, w: n.w, h: heights[n.id] ?? n.h ?? 70, title: n.text.split("\n")[0] })),
    ...outlines.filter((m) => !folded.has(m.id)).map((m) => ({ id: m.id, kind: "card" as const, x: m.x, y: m.y, w: widths[m.id] ?? m.w, h: heights[m.id] ?? m.h ?? 400, title: m.title })),
  ];
  useEffect(() => {
    if (!mapWhenRead) return;
    const c = byId.get(mapWhenRead);
    // A PDF is mapped once its reading is in.
    if (c?.kind === "image" && c.doc && !c.hidden) {
      if (!cards.some((r) => r.origin?.kind === "page" && r.origin.doc === c.id && r.pageText)) return;
      setMapWhenRead(null);
      return void mapIt(c, false);
    }
    if (c?.kind !== "card" || c.hidden) return void setMapWhenRead(null);
    if (!c.pageText) return;
    setMapWhenRead(null);
    void mapIt(c, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapWhenRead, byId]);
  // The math of an arXiv paper on the canvas uses the paper's own commands: they're fetched once
  // per paper, from its source, and drawing starts over with them.
  const [, setMacroTick] = useState(0);
  const askedMacros = useRef(new Set<string>());
  useEffect(() => {
    for (const i of shown) {
      const url = i.kind === "card" ? i.origin?.kind === "page" ? i.origin.url : undefined : i.kind === "image" ? (i.doc?.url ?? i.pdf?.url) : undefined;
      const id = url && /arxiv\.org\/(?:abs|pdf|html)\/([^?#\s]+?)(?:\.pdf)?(?:[?#/]|$)/.exec(url)?.[1];
      if (!id || askedMacros.current.has(id)) continue;
      askedMacros.current.add(id);
      void fetch(`/api/tex-macros/arxiv/${id}`)
        .then((r) => (r.ok ? r.json() : { macros: {} }))
        .then((r: { macros?: Record<string, string> }) => r.macros && addPaperMacros(r.macros) && setMacroTick((n) => n + 1))
        .catch(() => {});
    }
  }, [shown]);
  /** A linked page's paragraphs, as its map's chunks number them. */
  const pageParas = (id: string) => {
    const c = byId.get(id);
    return c?.kind === "card" && c.pageText ? paragraphs(c.pageText) : [];
  };
  /** A map's height before it's drawn: about what one comes to. */
  const MAP_H = 720;

  /** `go`: asked for, so the view goes to it; made on its own when a paper opens, the reader stays on the paper. */
  const mapIt = async (img: ImageItem | CardItem, go = true) => {
    const made = outlines.find((m) => m.sourceId === img.id && !m.under);
    if (made) return go ? follow(made.id) : undefined;
    try {
      // Beside the source, past its reading if it has one, wherever there's room.
      const reading = cards.filter((c) => c.origin?.kind === "page" && c.origin.doc === img.id);
      const x = Math.max(img.x + img.w, ...reading.map((r) => r.x + r.w)) + 100;
      const at = freeSpot(taken, { x, y: img.y, w: img.kind === "card" || img.doc ? CHUNK_MAP_WIDTH : OUTLINE_WIDTH, h: MAP_H }, 60, 1400, "any");
      const { outline } = await api.mapSource(img.id, at.x, at.y);
      added("map", [outline.id]);
      await refresh();
      if (go) setWantFocus(outline.id);
    } catch (e) {
      setError(`Couldn't map it: ${e}`);
    }
  };

  /** Opens a step of a map onto its own map, under it (or goes to it, opened already). */
  const openStep = async (m: OutlineItem, key: string) => {
    const made = openedSteps.get(m.id)?.get(key);
    if (made) return follow(made);
    // To its right, as a card's descents go, below the parts of it opened already.
    const opened = outlines.filter((o) => o.under?.outlineId === m.id);
    const y = opened.length ? Math.max(...opened.map((o) => o.y + (heights[o.id] ?? o.h ?? 600))) + 100 : m.y;
    try {
      const at = freeSpot(taken, { x: m.x + m.w + 160, y, w: OUTLINE_WIDTH, h: MAP_H }, 60, 1400, "any");
      const { outline } = await api.openStep(m.id, key, at.x, at.y);
      added("map a part", [outline.id]);
      await refresh();
      setWantFocus(outline.id);
    } catch (e) {
      setError(`Couldn't map that part: ${e}`);
    }
  };
  useEffect(() => {
    const on = (e: PopStateEvent) => {
      const step = (e.state as { saseo?: { view?: View; selected?: string | null; to?: string; panel?: string | null } } | null)?.saseo;
      if (step?.view) {
        setView(step.view);
        setSelected(step.selected ?? null);
        if (step && "panel" in step) setMaxed(step.panel ?? null);
      } else if (step?.panel) panelRef.current(step.panel, false);
      else if (step?.to) {
        if ("panel" in step) setMaxed(null);
        focusRef.current(step.to);
      }
      // An address with #<card> typed or pasted in: go to that card. One naming nothing here (left by a link inside a
      // page) is passed over.
      else if (location.hash.length > 1 && byIdRef.current.has(decodeURIComponent(location.hash.slice(1)))) focusRef.current(decodeURIComponent(location.hash.slice(1)));
    };
    window.addEventListener("popstate", on);
    return () => window.removeEventListener("popstate", on);
  }, []);

  // Opened at an address ending in #<card> (a link to a card): start there, not where you last looked.
  const hashDone = useRef(false);
  useEffect(() => {
    if (!loaded || hashDone.current) return;
    hashDone.current = true;
    const id = decodeURIComponent(location.hash.slice(1));
    // Reloaded (or come back to by Back or Forward), the view is as it was left: the # is only where something was
    // opened from earlier, not where they were looking. Nor is it moved to what's open in the panel.
    const how = (performance.getEntriesByType?.("navigation")[0] as PerformanceNavigationTiming | undefined)?.type;
    if (how === "reload" || how === "back_forward") return;
    if (id && byId.has(id) && id !== maxed) setFocusNext(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded]);

  useEffect(() => {
    if (focusNext && byId.has(focusNext)) {
      focusOn(focusNext);
      setFocusNext(null);
    }
  });

  // Cards about an image written before pieces pointed into their page: find those places once.
  const looked = useRef(new Set<string>());
  const mapped = useRef(new Set<string>());
  useEffect(() => {
    // Linked pages read before they were restructured whole: do that, once.
    for (const c of cards) {
      if (c.origin?.kind !== "page" || c.stage !== "done" || !c.pageText || c.sections || mapped.current.has(`s${c.id}`)) continue;
      mapped.current.add(`s${c.id}`);
      api.sections(c.id).then(refresh, () => {});
    }
    // Papers read before their theorems and lemmas had names: name them, once.
    for (const c of cards) {
      const secs = c.sections;
      if (!secs?.length || secs.some((s) => s.status === "working") || mapped.current.has(`n${c.id}`)) continue;
      if (!secs.some((s) => !s.name && s.status === "done" && statementOf(s.title)) || !outlineOf(secs.map((s) => s.title))) continue;
      mapped.current.add(`n${c.id}`);
      api.names(c.id).then(() => window.setTimeout(refresh, 30000), () => {});
    }
    // The pages a card found, checked once in the background: what surely doesn't work is struck through.
    if (!viewOnly)
      for (const c of cards) {
        if (c.stage !== "done" || !c.sources?.some((s) => !s.checked && !s.broken) || mapped.current.has(`k${c.id}`)) continue;
        mapped.current.add(`k${c.id}`);
        api.checkSources(c.id).then(refresh, () => {});
      }
    // Cards written before the course map: look up where their subject is taught, once.
    for (const c of cards) {
      if (c.stage !== "done" || !c.sem || c.taught || c.relates || c.objectKind || mapped.current.has(c.id)) continue;
      mapped.current.add(c.id);
      api.courses(c.id).then(refresh, () => {});
    }
    for (const c of cards) {
      // Also cards whose crops were made before snapping, which drifted along their lines.
      if (c.stage !== "done" || !c.sem || c.looking === "working" || (c.looking && c.snapped) || c.origin || looked.current.has(c.id)) continue;
      let p = byId.get(c.parentId);
      for (let i = 0; p?.kind === "card" && i < 50; i++) p = byId.get(p.parentId);
      if (p?.kind !== "region" && p?.kind !== "image") continue;
      looked.current.add(c.id);
      api.look(c.id).then(refresh, () => {});
    }
  });

  // A notebook just asked for (in a card's chat, or on a call) opens beside the canvas at once,
  // showing its search, and runs when it arrives. Ones already here when the canvas loaded don't.
  useEffect(() => {
    if (!loaded) return;
    const ids = cards.filter((c) => c.objectKind === "notebook").map((c) => c.id);
    if (!seenNotebooks.current) {
      seenNotebooks.current = new Set(ids);
      return;
    }
    // The newest, if several arrive at once.
    const fresh = ids.filter((id) => !seenNotebooks.current!.has(id)).at(-1);
    for (const id of ids) seenNotebooks.current.add(id);
    if (fresh) setNotebook({ id: fresh, autoRun: true });
  });

  // What each card's words have already been explained by, and what's still being explained.
  const explainedIn = new Map<string, MarkFor[]>();
  const explainingIn = new Map<string, MarkFor[]>();
  for (const p of expected) if (p.parentId) explainingIn.set(p.parentId, [...(explainingIn.get(p.parentId) ?? []), { id: "", text: p.label, ...(p.piece ? { piece: p.piece } : {}) }]);
  // Child cards still being written, by parent, with what they're doing.
  const childStages = new Map<string, Record<string, CardStage>>();
  for (const c of cards) if (isPending(c)) childStages.set(c.parentId, { ...childStages.get(c.parentId), [c.id]: c.stage });
  for (const c of visibleCards) {
    // Where its words are, as recorded when it was made; older cards are matched by what was selected.
    const mark = c.mark ?? (c.selection ? { text: c.selection } : null);
    if (!mark) continue;
    const into = isPending(c) ? explainingIn : explainedIn;
    into.set(c.parentId, [...(into.get(c.parentId) ?? []), { id: c.id, ...mark }]);
  }
  // Words asked about again elsewhere link to the card already there, as its own words do.
  for (const c of visibleCards) for (const f of c.alsoFrom ?? []) if (f.mark) explainedIn.set(f.parentId, [...(explainedIn.get(f.parentId) ?? []), { id: c.id, ...f.mark }]);

  // Work in progress that's out of view gets a pointer at the edge of the screen, so nothing
  // happens out of sight, and the view only moves if you ask it to.
  const stageBox = stageRef.current?.getBoundingClientRect();

  // Things that come while you're looking (from someone else, your other tab, or work finishing)
  // and land out of view: a marker at the edge says what came and which way, until you've seen it.
  const known = useRef<Set<string> | null>(null);
  const [arrived, setArrived] = useState<string[]>([]);
  useEffect(() => {
    if (!loaded) return;
    if (!known.current) {
      known.current = new Set(items.map((i) => i.id));
      return;
    }
    const fresh = items.filter((i) => !known.current!.has(i.id) && i.kind !== "region").map((i) => i.id);
    for (const i of items) known.current.add(i.id);
    if (fresh.length) setArrived((a) => [...a, ...fresh]);
  }, [items, loaded]);
  const arrivalBox = (i: Item) =>
    i.kind === "card" ? { x: i.x, y: i.y, w: i.w, h: drawnHeight(i) } : i.kind === "note" ? { x: i.x, y: i.y, w: i.w, h: heights[i.id] ?? 120 } : i.kind === "image" ? { x: i.x, y: i.y, w: i.w, h: i.h } : null;
  const inView = (b: { x: number; y: number; w: number; h: number }) => {
    if (!stageBox) return false;
    const sx = b.x * view.scale + view.x;
    const sy = b.y * view.scale + view.y;
    return sx + b.w * view.scale > 0 && sx < stageBox.width && sy + b.h * view.scale > 0 && sy < stageBox.height;
  };
  // Well out of view (half a screen beyond each edge): drawn as an empty box, filled as it comes in. A big canvas
  // stays quick on a slow computer.
  const away = (b: { x: number; y: number; w: number; h: number }) => {
    if (!stageBox) return false;
    const mx = stageBox.width / 2 / view.scale;
    const my = stageBox.height / 2 / view.scale;
    return !inView({ x: b.x - mx, y: b.y - my, w: b.w + 2 * mx, h: b.h + 2 * my });
  };
  // Seen (scrolled to, or it came where you were looking): its marker goes.
  const seenArrivals = arrived.filter((id) => {
    const i = byId.get(id);
    const b = i && arrivalBox(i);
    return !b || inView(b);
  });
  useEffect(() => {
    if (seenArrivals.length) setArrived((a) => a.filter((id) => !seenArrivals.includes(id)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seenArrivals.join(" ")]);
  const arrivalLabel = (i: Item) => {
    const cut = (t: string) => (t.length > 32 ? `${t.slice(0, 32)}…` : t);
    if (i.kind === "card") {
      const t = i.subject ?? i.selection;
      return t ? `“${cut(t)}” was added` : "A card was added";
    }
    if (i.kind === "note") return "A note was added";
    if (i.kind === "image") return i.camera ? "A camera view was added" : i.video ? "A video was added" : i.doc || i.pdf ? "A PDF was added" : "A picture was added";
    return "Something was added";
  };
  const offscreen = !stageBox
    ? []
    : [
        ...expected.map((p) => ({ key: p.key, id: null as string | null, x: p.x, y: p.y, label: p.label || (p.text ? "a moment" : "the box you drew") })),
        // A card waiting on the reader's answer isn't being worked on: it says so, without a spinner.
        ...visibleCards.filter(isPending).map((c) => ({ key: c.id, id: c.id as string | null, x: c.x, y: c.y, label: c.selection ?? c.subject ?? "a new card", asking: c.stage === "asking" })),
        // A card still being written has its own marker above; it gets this one when it's done.
        ...arrived.flatMap((id) => {
          const i = byId.get(id);
          const b = i && arrivalBox(i);
          if (!i || !b || (i.kind === "card" && isPending(i)) || seenArrivals.includes(id)) return [];
          return [{ key: `new-${id}`, id: id as string | null, x: b.x, y: b.y, w: b.w, h: b.h, label: arrivalLabel(i), arrival: true }];
        }),
      ].flatMap((w: { key: string; id: string | null; x: number; y: number; w?: number; h?: number; label: string; arrival?: boolean; asking?: boolean }) => {
        const sx = w.x * view.scale + view.x;
        const sy = w.y * view.scale + view.y;
        const ex = sx + (w.w ?? CARD_WIDTH) * view.scale;
        const ey = sy + (w.h ?? 120) * view.scale;
        if (ex > 0 && sx < stageBox.width && ey > 0 && sy < stageBox.height) return [];
        const dir = sy >= stageBox.height ? "↓" : ey <= 0 ? "↑" : sx >= stageBox.width ? "→" : "←";
        const m = 12;
        const left = dir === "→" ? undefined : dir === "←" ? m : Math.max(m, Math.min(sx, stageBox.width - 312));
        const top = dir === "↓" ? undefined : dir === "↑" ? m : Math.min(Math.max(sy, m + 40), stageBox.height - 60);
        return [{ ...w, dir, group: undefined as string[] | undefined, style: { left, top, right: dir === "→" ? m : undefined, bottom: dir === "↓" ? 72 : undefined } as React.CSSProperties }];
      });
  // Three or more came the same way (a camera's stills, a survey's rows): one marker says how many,
  // and goes to the newest.
  for (const dir of ["←", "→", "↑", "↓"]) {
    const came = offscreen.filter((w) => w.dir === dir && w.arrival);
    if (came.length < 3) continue;
    const newest = came[came.length - 1];
    newest.label = `${came.length} new things this way`;
    newest.group = came.map((w) => w.id!);
    for (const w of came.slice(0, -1)) offscreen.splice(offscreen.indexOf(w), 1);
  }
  // Markers on the same edge don't sit on each other: each steps clear of the one before.
  for (const dir of ["←", "→", "↑", "↓"]) {
    const on = offscreen.filter((w) => w.dir === dir);
    if (dir === "←" || dir === "→") {
      on.sort((a, b) => (a.style.top as number) - (b.style.top as number));
      on.forEach((w, k) => k && (w.style.top = Math.max(w.style.top as number, (on[k - 1].style.top as number) + 40)));
    } else {
      on.sort((a, b) => (a.style.left as number) - (b.style.left as number));
      on.forEach((w, k) => {
        const near = on.slice(0, k).filter((o) => Math.abs((o.style.left as number) - (w.style.left as number)) < 310).length;
        if (near) w.style[dir === "↑" ? "top" : "bottom"] = ((w.style[dir === "↑" ? "top" : "bottom"] as number) ?? 0) + near * 40;
      });
    }
  }

  // ---- Connectors ----

  // Strips over each survey bus, to drag it (filled in as the connectors are drawn).
  const busGrabs: React.JSX.Element[] = [];
  // Drawn over the cards: where on its source each card came from, zoomed out.
  const sourceSpots: React.JSX.Element[] = [];
  const connectorsOf = (c: CardItem): React.JSX.Element[] => {
    // A relation joins the two things it relates to its card with semshapes connectors: straight
    // runs, 45° bends, heads. What was asked (its kind) picks the shape: a Y-connector for "related",
    // a line into each column for "different" and "disagree" (a bar for opposing), a path through
    // the card for "leads to", a category line from the whole for "part of". Colours are the theme.
    if (c.relates) {
      const kind = c.relKind ?? "relates";
      const boxes = c.relates.map((id) => (folded.has(relEnd(id).id) ? null : relBox(id)));
      // A box inside a map is left the way that crosses the fewest of the map's other boxes: by its foot, or by its side
      // when its foot would run down over the boxes under it.
      const route = (b: RBox, to: Pt, level?: number) => {
        const end = relEnd(c.relates![boxes.indexOf(b as never)] ?? "");
        const foot = relRoute(b, to, level);
        if (!end.node) return foot;
        const map = byId.get(end.id);
        const others = map?.kind === "outline" ? (map.spelled?.nodes ?? []).filter((n) => n.id !== end.node).map((n) => relBox(`${end.id}~${n.id}`)).filter((r): r is RBox => !!r) : [];
        const side = relRouteSide(b, to);
        return crossings(side.d, others) < crossings(foot.d, others) ? side : foot;
      };
      const card = { x: c.x, y: c.y, w: c.w, h: drawnHeight(c) };
      const lit = hover === c.id || c.relates.some((id) => hover === id);
      const cls = (extra = "") => `connector relation rel-${kind}${extra}${lit ? " lit" : ""}`;
      const out: React.JSX.Element[] = [];
      const draw = (key: string, r: Routed | null, head: "arrow" | "bar" | "hollow" | null, extra = "") => {
        if (!r) return;
        out.push(<path key={key} d={r.d} data-card={c.id} className={cls(extra)} />);
        if (kind === "differs") out.push(<path key={`${key}-g`} d={r.d} className="connector rel-differs-gap" />);
        if (head) out.push(<path key={`${key}-h`} d={relHead(r.end, r.dir, head)} className={`rel-head rel-${kind}${head === "hollow" ? " hollow" : ""}${head === "bar" ? " bar" : ""}`} />);
      };
      if (kind === "relates") {
        // Y-connector: both run to a junction over the card, and one stem carries on into it.
        const entry = relEntry(card, boxes.find(Boolean) ?? card);
        const j = { x: entry.x, y: entry.y - 30 * entry.dir };
        boxes.forEach((b, i) => b && draw(`${c.id}-${i}`, route(b, j), null));
        out.push(<path key={`${c.id}-stem`} d={`M${j.x} ${j.y} L${entry.x} ${entry.y - 9 * entry.dir}`} className={cls()} />);
        out.push(<path key={`${c.id}-stem-h`} d={relHead({ x: entry.x, y: entry.y }, { x: 0, y: entry.dir }, "arrow")} className="rel-head rel-relates" />);
      } else if (kind === "differs" || kind === "disputes") {
        // Each into its own side of the card, kept apart: they are compared, not joined.
        boxes.forEach((b, i) => b && draw(`${c.id}-${i}`, route(b, relEntry(card, b, i === 0 ? 0.34 : 0.68), i === 0 ? 0.4 : 0.6), kind === "disputes" ? "bar" : "arrow"));
      } else if (kind === "leads") {
        // Path: from the one that leads into the card, and out of the card on into the other.
        const f = c.relFrom;
        boxes.forEach((b, i) => {
          if (!b) return;
          if (f === undefined) return draw(`${c.id}-${i}`, route(b, relEntry(card, b)), null);
          if (i === f) draw(`${c.id}-${i}`, route(b, relEntry(card, b)), "arrow");
          else draw(`${c.id}-${i}`, relRouteOut(card, b), "arrow");
        });
      } else {
        // Part of: the whole comes down as a category line; the part joins by the description bend.
        const f = c.relFrom;
        boxes.forEach((b, i) => {
          if (!b) return;
          const whole = f !== undefined && i !== f;
          draw(`${c.id}-${i}`, route(b, relEntry(card, b, i === 0 ? 0.4 : 0.6)), whole ? "arrow" : null, whole ? " rel-whole" : "");
        });
      }
      return out;
    }
    // What was said at a stopped moment describes its frame: the semshapes description connector
    // (a 45° bend off the frame, a straight bus, an arrowhead into the words), not the soft curve
    // of a descent. Routed with straight runs, so it follows wherever either is moved.
    const owner = byId.get(c.parentId);
    if (owner?.kind === "image" && owner.moment) {
      if (folded.has(owner.id)) return [];
      const lit = hover === c.id || hover === owner.id;
      const f = { left: owner.x, right: owner.x + owner.w, top: owner.y, bottom: owner.y + owner.h };
      const BEND = 14;
      const HEAD = 9;
      let d: string;
      let head: string;
      if (c.y >= f.bottom) {
        // Below (where it's put): down from near the frame's left edge.
        const x0 = f.left + 28;
        const bx = x0 + BEND;
        const by = f.bottom + BEND;
        const tx = Math.min(Math.max(bx, c.x + 20), c.x + c.w - 20);
        const ty = c.y;
        const my = Math.max(by, (by + ty) / 2);
        d = tx === bx ? `M${x0} ${f.bottom} L${bx} ${by} L${tx} ${ty - HEAD}` : `M${x0} ${f.bottom} L${bx} ${by} L${bx} ${my} L${tx} ${my} L${tx} ${ty - HEAD}`;
        head = `M${tx - 5} ${ty - HEAD} L${tx + 5} ${ty - HEAD} L${tx} ${ty} Z`;
      } else if (c.y + drawnHeight(c) <= f.top) {
        // Above: the same, upward.
        const x0 = f.left + 28;
        const bx = x0 + BEND;
        const by = f.top - BEND;
        const tx = Math.min(Math.max(bx, c.x + 20), c.x + c.w - 20);
        const ty = c.y + drawnHeight(c);
        const my = Math.min(by, (by + ty) / 2);
        d = `M${x0} ${f.top} L${bx} ${by} L${bx} ${my} L${tx} ${my} L${tx} ${ty + HEAD}`;
        head = `M${tx - 5} ${ty + HEAD} L${tx + 5} ${ty + HEAD} L${tx} ${ty} Z`;
      } else {
        // Beside: out of the frame's facing side, across, into the words' top line.
        const right = c.x >= f.right;
        const sgn = right ? 1 : -1;
        const x0 = right ? f.right : f.left;
        const y0 = f.top + 28;
        const bx = x0 + sgn * BEND;
        const by = y0 + BEND;
        const tx = right ? c.x : c.x + c.w;
        const ty = c.y + 28;
        const mx = (bx + tx) / 2;
        d = `M${x0} ${y0} L${bx} ${by} L${mx} ${by} L${mx} ${ty} L${tx - sgn * HEAD} ${ty}`;
        head = `M${tx - sgn * HEAD} ${ty - 5} L${tx - sgn * HEAD} ${ty + 5} L${tx} ${ty} Z`;
      }
      return [
        <path key={c.id} data-card={c.id} d={d} className={lit ? "connector moment-line lit" : "connector moment-line"} />,
        <path key={`${c.id}-head`} d={head} className={lit ? "moment-head lit" : "moment-head"} />,
      ];
    }
    // A survey: the approaches to a typed question in a row, on a category bus out of the card that
    // frames it (a drop and an arrow into each), and a Y-connector from them into what they add up to.
    if (c.branch) {
      const frame = byId.get(c.parentId);
      if (frame?.kind !== "card") return [];
      const row = (miniOf.has(c.id) ? cards.filter((m) => miniOf.get(m.id) === miniOf.get(c.id)) : visibleCards).filter((m) => m.parentId === frame.id && (m.branch === "method" || m.branch === "part")).sort((a, b) => a.x - b.x);
      const lit = hover === frame.id || row.some((m) => hover === m.id) || hover === c.id;
      const cls = `connector survey-line${lit ? " lit" : ""}`;
      const hcls = `survey-head${lit ? " lit" : ""}`;
      const HEAD = 9;
      const down = (x: number, y: number) => `M${x - 5} ${y - HEAD} L${x + 5} ${y - HEAD} L${x} ${y} Z`;
      if (c.branch !== "sum") {
        // Drawn once, with the first card of the row.
        if (row[0]?.id !== c.id) return [];
        // Out of the card's side, down through the gap beside it to just above the row, then across:
        // so it never runs behind another card that sits between them.
        const y0 = frame.y + 28;
        const top = Math.min(...row.map((m) => m.y));
        const busY = Math.max(y0, top - 40);
        const centers = row.map((m) => m.x + Math.min(m.w / 2, 120));
        // Leave by the side the row lies toward, and run the bus the whole width of the row, so it stays
        // whole wherever the row is moved.
        const left = (Math.min(...centers) + Math.max(...centers)) / 2 < frame.x + frame.w / 2;
        const sideX = left ? frame.x : frame.x + frame.w;
        const stubX = left ? frame.x - 32 : frame.x + frame.w + 32;
        const busD = `M${sideX} ${y0} H${stubX} V${busY} M${Math.min(stubX, ...centers)} ${busY} H${Math.max(stubX, ...centers)}`;
        const out: React.JSX.Element[] = [
          <path key={`${frame.id}-bus`} d={busD} className={cls} />,
        ];
        // Over it, unseen strips to grab (lines outside the connectors' box can't be pointed at):
        // dragging the bus up or down moves the row with it.
        const grab = (key: string, left: number, top: number, w: number, h: number) =>
          !miniLines.current &&
          busGrabs.push(
            <div
              key={key}
              className="bus-grab"
              style={{ left, top, width: w, height: h }}
              title="Drag up or down to move the row"
              onPointerDown={(e) => startBusMove(frame.id, e)}
              onPointerEnter={() => setHover(frame.id)}
              onPointerLeave={() => setHover(null)}
            />,
          );
        grab(`${frame.id}-grab-v`, stubX - 7, Math.min(y0, busY), 14, Math.abs(busY - y0));
        const bx0 = Math.min(stubX, ...centers);
        grab(`${frame.id}-grab-h`, bx0, busY - 7, Math.max(stubX, ...centers) - bx0, 14);
        row.forEach((m, i) => {
          out.push(<path key={`${m.id}-drop`} data-card={m.id} d={`M${centers[i]} ${busY} V${m.y - HEAD}`} className={cls} />);
          out.push(<path key={`${m.id}-head`} d={down(centers[i], m.y)} className={hcls} />);
        });
        return out;
      }
      // What they add up to: a line from the bottom of each into one point above it, then an arrow in.
      const jx = c.x + c.w / 2;
      const jy = c.y - 36;
      return [
        ...row.map((m) => <path key={`${c.id}-${m.id}`} d={`M${m.x + m.w / 2} ${m.y + drawnHeight(m)} L${jx} ${jy}`} className={cls} />),
        <path key={`${c.id}-in`} data-card={c.id} d={`M${jx} ${jy} V${c.y - HEAD}`} className={cls} />,
        <path key={`${c.id}-head`} d={down(jx, c.y)} className={hcls} />,
      ];
    }
    const s = sourceBox(c);
    if (!s) return [];
    const dir = dirOf(c);
    const lit = hover === c.id || hover === c.parentId || lineHover === c.id;
    // Connect the facing edges: side to side for left and right, bottom to top for above and below.
    const parent = byId.get(c.parentId);
    let midY = parent?.kind === "card" ? s.top + 28 : (s.top + s.bottom) / 2;
    let fromX: number | undefined;
    // Zoomed out, the cards look alike: a line from where on its source a card was asked from (a
    // patch over those words, and a run from them to the edge) lets where things are be remembered.
    const spot = farOut && parent?.kind === "card" && !parent.collapsed && !folded.has(parent.id) ? markSpot(parent.id, c.id) : null;
    if (spot && parent?.kind === "card") {
      const w = { x: parent.x + spot.x, y: parent.y + spot.y, w: spot.w, h: spot.h };
      const cy = w.y + w.h / 2;
      const cls = `source-run${lit ? " lit" : ""}`;
      if (dir === "left" || dir === "right") {
        midY = cy;
        const edge = dir === "left" ? s.left : s.right;
        sourceSpots.push(<path key={`${c.id}-run`} d={`M${dir === "left" ? w.x : w.x + w.w} ${cy} H${edge}`} className={cls} />);
      } else {
        fromX = w.x + w.w / 2;
        sourceSpots.push(<path key={`${c.id}-run`} d={`M${fromX} ${dir === "below" ? w.y + w.h : w.y} V${dir === "below" ? s.bottom : s.top}`} className={cls} />);
      }
      sourceSpots.push(<rect key={`${c.id}-spot`} data-spot={c.id} x={w.x - 4} y={w.y - 3} width={w.w + 8} height={w.h + 6} rx={4} className={`source-spot${lit ? " lit" : ""}`} />);
    }
    let d: string;
    let bez: { x: number; y: number }[];
    if (dir === "left" || dir === "right") {
      const from = { x: dir === "left" ? s.left : s.right, y: midY };
      const to = { x: dir === "left" ? c.x + c.w : c.x, y: c.y + 28 };
      const mx = (from.x + to.x) / 2;
      d = `M${from.x} ${from.y} C${mx} ${from.y} ${mx} ${to.y} ${to.x} ${to.y}`;
      bez = [from, { x: mx, y: from.y }, { x: mx, y: to.y }, to];
    } else {
      const from = { x: fromX ?? (s.left + s.right) / 2, y: dir === "below" ? s.bottom : s.top };
      const to = { x: c.x + c.w / 2, y: dir === "below" ? c.y : c.y + drawnHeight(c) };
      const my = (from.y + to.y) / 2;
      d = `M${from.x} ${from.y} C${from.x} ${my} ${to.x} ${my} ${to.x} ${to.y}`;
      bez = [from, { x: from.x, y: my }, { x: to.x, y: my }, to];
    }
    // Zoomed out, arrows at its thirds say which way it went: what led to what. They're drawn with the line, under
    // the cards, so where a card covers the line it covers its arrows too: line and arrows, or neither.
    const heads: React.JSX.Element[] = [];
    // Every line a card came by, alike: the arrows on all of them zoomed out, not only on those from marked words.
    if (farOut) {
      const size = 9 / view.scale;
      for (const t of [1 / 3, 2 / 3]) {
        const [a, b, e, f] = bez;
        const u = 1 - t;
        const px = u * u * u * a.x + 3 * u * u * t * b.x + 3 * u * t * t * e.x + t * t * t * f.x;
        const py = u * u * u * a.y + 3 * u * u * t * b.y + 3 * u * t * t * e.y + t * t * t * f.y;
        const dx = 3 * u * u * (b.x - a.x) + 6 * u * t * (e.x - b.x) + 3 * t * t * (f.x - e.x);
        const dy = 3 * u * u * (b.y - a.y) + 6 * u * t * (e.y - b.y) + 3 * t * t * (f.y - e.y);
        const ang = (Math.atan2(dy, dx) * 180) / Math.PI;
        heads.push(
          <path key={`${c.id}-arrow-${t.toFixed(2)}`} data-arrow={c.id} d={`M${size} 0 L${-size * 0.8} ${-size * 0.8} L${-size * 0.8} ${size * 0.8} Z`} transform={`translate(${px} ${py}) rotate(${ang})`} className={`source-arrow${lit ? " lit" : ""}`} />,
        );
      }
    }
    // Which card a line leads to, for tests and for recordings that reveal a card with its line.
    return [...hitBand(c.id, d, [c.id, c.parentId]), <path key={c.id} data-card={c.id} d={d} className={`connector descent${lit ? " lit" : ""}${spot ? " from-spot" : ""}`} />, ...heads];
  };
  // A line to a box inside a map runs over the map to reach it: drawn under, the map's card hides where it points.
  const intoMap = (c: CardItem) => Boolean(c.relates?.some((id) => relEnd(id).node));
  // A card asked for again from elsewhere (the model found it the same): a line from each other place too, drawn as its first.
  const alsoLines = (c: CardItem) =>
    (c.alsoFrom ?? [])
      .filter((f) => byId.has(f.parentId) && !folded.has(f.parentId))
      .flatMap((f, n) =>
        connectorsOf({ ...c, parentId: f.parentId, mark: f.mark, context: f.context, branch: undefined, relates: undefined }).map((el) => cloneElement(el, { key: `${String(el.key)}~also${n}` })),
      );
  // Cards the quiet check joined (the same thing, or one bearing on the other): the cross-link, a thin dashed curve,
  // no arrowhead, no words; neither leads to the other (SHAPES, Proposal 3).
  const visibleIds = new Set(visibleCards.map((c) => c.id));
  const crossLinks = visibleCards.flatMap((a) =>
    (a.joined ?? [])
      .filter((id) => visibleIds.has(id) && !folded.has(id) && !folded.has(a.id))
      .map((id) => {
        const b = byId.get(id) as CardItem;
        const [l, r] = a.x <= b.x ? [a, b] : [b, a];
        const side = l.x + l.w <= r.x;
        const from = side ? { x: l.x + l.w, y: l.y + 28 } : { x: l.x + l.w / 2, y: l.y + drawnHeight(l) };
        const to = side ? { x: r.x, y: r.y + 28 } : { x: r.x + r.w / 2, y: r.y };
        const d = side
          ? `M${from.x} ${from.y} C${(from.x + to.x) / 2} ${from.y} ${(from.x + to.x) / 2} ${to.y} ${to.x} ${to.y}`
          : `M${from.x} ${from.y} C${from.x} ${(from.y + to.y) / 2} ${to.x} ${(from.y + to.y) / 2} ${to.x} ${to.y}`;
        const lit = hover === a.id || hover === id;
        return <path key={`join-${a.id}-${id}`} data-join={`${a.id} ${id}`} d={d} className={`connector cross-link${lit ? " lit" : ""}`} />;
      }),
  );
  const connectors = [...visibleCards.filter((c) => !intoMap(c)).flatMap(connectorsOf), ...visibleCards.flatMap(alsoLines), ...crossLinks];
  const mapConnectors = visibleCards.filter(intoMap).flatMap(connectorsOf);
  // The lines among what a collapsed card folds, drawn with it, out of sight, for its miniature: the
  // collapsed card drawn as its expanded copy is, and nothing for the page to find by.
  miniLines.current = true;
  const foldedLines = new Map<string, React.JSX.Element[]>();
  for (const c of cards) {
    const root = miniOf.get(c.id);
    if (root && liveMini.has(root)) foldedLines.set(root, [...(foldedLines.get(root) ?? []), ...connectorsOf(c).map((el) => cloneElement(el, { "data-card": undefined } as Record<string, unknown>))]);
  }
  miniLines.current = false;

  // A map hangs from its source; a part's map from the label it opened.
  const outlineLines = outlines.flatMap((m) => {
    // Folded into a collapsed card or image: its line is drawn in the icon, not out on the canvas.
    if (folded.has(m.id)) return [];
    const lit = hover === m.id;
    if (m.under) {
      const parent = byId.get(m.under.outlineId);
      if (parent?.kind !== "outline") return [];
      const el = document.querySelector<HTMLElement>(`[data-outline-id="${CSS.escape(parent.id)}"]`);
      const lab = el?.querySelector<HTMLElement>(`[data-key="${CSS.escape(m.under.key)}"]`);
      if (!el || !lab) return [];
      const a = el.getBoundingClientRect();
      const b = lab.getBoundingClientRect();
      const k = el.offsetWidth / (a.width || 1);
      const from = { x: parent.x + (b.left - a.left + b.width / 2) * k, y: parent.y + (b.bottom - a.top) * k };
      const to = { x: m.x + 60, y: m.y };
      const my = (from.y + to.y) / 2;
      const d = `M${from.x} ${from.y} C${from.x} ${my} ${to.x} ${my} ${to.x} ${to.y}`;
      return [...hitBand(`ol-${m.id}`, d, [m.id, m.under.outlineId]), <path key={`ol-${m.id}`} d={d} className={`connector outline-line${lit || lineHover === `ol-${m.id}` ? " lit" : ""}`} />];
    }
    // What one Map it made is one category: its cards, the first and its facets, side by side as equals. The source
    // reaches them by one bus (a line to a bar, an arrow down into each), drawn once, from the first.
    const first = m.facetOf ? byId.get(m.facetOf) : undefined;
    if (first?.kind === "outline" && !first.hidden) return [];
    const facets = outlines.filter((f) => f.facetOf === m.id && !folded.has(f.id));
    if (facets.length) {
      const src = byId.get(m.sourceId);
      if (src?.kind !== "image" && src?.kind !== "card") return [];
      const members = [m, ...facets];
      // Into the middle of each as it's drawn: a map is as wide as its boxes make it, not its stored width. One packed
      // under another is reached where nothing sits above it: the gap where the card above it ends.
      const wide = (f: OutlineItem) => relBox(f.id)?.w ?? f.w;
      const centers = members.map((f) => {
        const over = members.filter((o) => o !== f && o.y + (o.h ?? 0) <= f.y && o.x < f.x + wide(f) && f.x < o.x + wide(o));
        const clear = (x: number) => !over.some((o) => x > o.x - 20 && x < o.x + wide(o) + 20);
        const tries = [f.x + wide(f) / 2, ...over.map((o) => o.x + wide(o) + 40), f.x + 20];
        return tries.find((x) => x >= f.x + 20 && x <= f.x + wide(f) - 20 && clear(x)) ?? f.x + wide(f) / 2;
      });
      const top = Math.min(...members.map((f) => f.y));
      // From the source's foot when the cards are under it. Beside it, out of its circle, up and over what's between
      // (its reading), so the bus is seen to come from the source and nothing else.
      const foot = src.y + (src.kind === "image" ? src.h : cardHeight(src));
      const below = foot <= top - 50;
      const barY = below ? top - 40 : Math.min(top, src.y) - 60;
      const from = below ? { x: src.x + src.w / 2, y: foot } : { x: src.x + src.w, y: src.y + 40 };
      const kx = below ? from.x : from.x + 24;
      const trunk = `M${from.x} ${from.y} H${kx} V${barY}`;
      const bar = `M${Math.min(kx, ...centers)} ${barY} H${Math.max(kx, ...centers)}`;
      const ids = members.map((f) => f.id);
      const on = members.some((f) => hover === f.id) || lineHover === `ol-${m.id}`;
      return [
        ...hitBand(`ol-${m.id}`, `${trunk} ${bar}`, [...ids, m.sourceId]),
        <path key={`ol-${m.id}`} data-bus={m.id} d={`${trunk} ${bar}`} className={`connector map-bus${on ? " lit" : ""}`} />,
        ...members.map((f, i) => (
          <path key={`ol-${m.id}-${f.id}`} data-bus-to={f.id} d={`M${centers[i]} ${barY} V${f.y - 2} M${centers[i] - 6} ${f.y - 10} L${centers[i]} ${f.y - 2} L${centers[i] + 6} ${f.y - 10}`} className={`connector map-bus${on ? " lit" : ""}`} />
        )),
      ];
    }
    const src = byId.get(m.sourceId);
    if (src?.kind !== "image" && src?.kind !== "card") return [];
    const from = { x: src.x + src.w, y: src.y + 40 };
    const to = { x: m.x, y: m.y + 22 };
    const mx = (from.x + to.x) / 2;
    const d = `M${from.x} ${from.y} C${mx} ${from.y} ${mx} ${to.y} ${to.x} ${to.y}`;
    return [...hitBand(`ol-${m.id}`, d, [m.id, m.sourceId]), <path key={`ol-${m.id}`} d={d} className={`connector outline-line${lit || lineHover === `ol-${m.id}` ? " lit" : ""}`} />];
  });

  // A page or a video added from a card that found it: a line back to that card, from its nearer side.
  const foundLines = shown.flatMap((i) => {
    if (!i.foundBy || i.hidden || (i.kind !== "card" && i.kind !== "image") || folded.has(i.id)) return [];
    const by = byId.get(i.foundBy);
    // Found from a card, or from a box on a page (a reference whose paper was fetched).
    if ((by?.kind !== "card" && by?.kind !== "region") || by.hidden || folded.has(by.id)) return [];
    const a = by.kind === "region" ? regionWorld(by) : relBox(by.id);
    const b = relBox(i.id);
    if (!a || !b) return [];
    const right = b.x >= a.x + a.w / 2;
    const from = { x: right ? a.x + a.w : a.x, y: a.y + 40 };
    const to = { x: right ? b.x : b.x + b.w, y: b.y + 22 };
    const mx = (from.x + to.x) / 2;
    const d = `M${from.x} ${from.y} C${mx} ${from.y} ${mx} ${to.y} ${to.x} ${to.y}`;
    return [...hitBand(`fb-${i.id}`, d, [i.id, by.id]), <path key={`fb-${i.id}`} data-found={i.id} d={d} className={`connector outline-line${hover === i.id || hover === by.id || lineHover === `fb-${i.id}` ? " lit" : ""}`} />];
  });

  // A PDF and its reading, side by side: a line from the one to the other, so they read as one thing.
  const readingLines = cards.flatMap((c) => {
    if (c.origin?.kind !== "page" || !c.origin.doc || folded.has(c.id)) return [];
    const doc = byId.get(c.origin.doc);
    if (doc?.kind !== "image" || doc.hidden || folded.has(doc.id)) return [];
    const a = relBox(doc.id);
    const b = relBox(c.id);
    if (!a || !b) return [];
    const right = b.x >= a.x + a.w / 2;
    const from = { x: right ? a.x + a.w : a.x, y: a.y + 40 };
    const to = { x: right ? b.x : b.x + b.w, y: b.y + 40 };
    const mx = (from.x + to.x) / 2;
    const d = `M${from.x} ${from.y} C${mx} ${from.y} ${mx} ${to.y} ${to.x} ${to.y}`;
    return [...hitBand(`rd-${c.id}`, d, [c.id, doc.id]), <path key={`rd-${c.id}`} data-reading={c.id} d={d} className={`connector outline-line${hover === c.id || hover === doc.id || lineHover === `rd-${c.id}` ? " lit" : ""}`} />];
  });

  // A note hangs from what it's about by a dotted line, from that thing's nearer side.
  const noteLines = notes.flatMap((n) => {
    if (!n.on || folded.has(n.on.id)) return [];
    const box = relBox(n.on.id);
    if (!box) return [];
    const right = n.x >= box.x + box.w / 2;
    const from = { x: right ? box.x + box.w : box.x, y: box.y + Math.min(28, box.h / 2) };
    const to = { x: right ? n.x : n.x + n.w, y: n.y + 18 };
    const mx = (from.x + to.x) / 2;
    const lit = hover === n.id || hover === n.on.id;
    return [<path key={`note-${n.id}`} data-card={n.id} d={`M${from.x} ${from.y} C${mx} ${from.y} ${mx} ${to.y} ${to.x} ${to.y}`} className={lit ? "connector note-line lit" : "connector note-line"} />];
  });

  /** Opens a new note: beside what's selected (and about it), else in the middle of the screen. */
  const startNote = () => {
    const sel = selected ? byId.get(selected) : undefined;
    if (sel && (sel.kind === "card" || sel.kind === "image")) {
      const below = notes.filter((n) => n.on?.id === sel.id).reduce((y, n) => Math.max(y, n.y + (heights[n.id] ?? 120) + 16), sel.y);
      setNoteDraft({ x: sel.x + sel.w + 32, y: below, on: { id: sel.id } });
      return;
    }
    const r = stageRef.current?.getBoundingClientRect();
    const c = r ? toWorld(r.left + r.width / 2 - 140 * view.scale, r.top + r.height / 3) : { x: 0, y: 0 };
    setNoteDraft({ x: Math.round(c.x), y: Math.round(c.y) });
  };
  startNoteRef.current = startNote;

  const saveNote = async (text: string) => {
    const d = noteDraft;
    setNoteDraft(null);
    if (!d) return;
    try {
      const { note } = await api.addNote({ text, x: d.x, y: d.y, ...(d.on ? { on: d.on } : {}) });
      pushStep({ label: "note", undo: () => api.hide([note.id]), redo: () => api.show([note.id]) });
      await refresh();
    } catch (e) {
      setError(`Couldn't save the note: ${e}`);
    }
  };

  const rewordNote = async (n: NoteItem, text: string) => {
    try {
      await api.editNote(n.id, text);
      pushStep({ label: "edit note", undo: () => api.editNote(n.id, n.text), redo: () => api.editNote(n.id, text) });
      await refresh();
    } catch (e) {
      setError(`Couldn't save the note: ${e}`);
    }
  };

  const draftRect = draft && {
    x: Math.min(draft.start.x, draft.end.x),
    y: Math.min(draft.start.y, draft.end.y),
    w: Math.abs(draft.end.x - draft.start.x),
    h: Math.abs(draft.end.y - draft.start.y),
  };

  if (notFound) return <NoAccess canvasId={canvasId} onIn={() => (setNotFound(false), void refresh())} />;

  // Everything that happened, in order: beside undo and redo (which step through it), or with the
  // panels for someone who can only look.
  // Two views of it, each on or off on its own: the list beside the canvas, and the tree across its top third.
  const findButton = (
    <button type="button" className={finding ? "on find-open" : "secondary find-open"} title={finding ? "Close the search" : "Find on this canvas (/)"} aria-label="Find on this canvas" aria-pressed={finding} onClick={() => setFinding(!finding)}>
      <i className="bi bi-search" aria-hidden />
    </button>
  );
  // The timeline's two views, each on or off on its own: the list beside the canvas, and the tree across its top third.
  // Picking either closes the menu it's in: what it opened is to be looked at, not the menu.
  const timelineItems = (close: () => void, classic = false) => (
    <>
          <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={timelineOpen}
            className={`tb-item${classic ? " classic" : ""} tl-toggle-list`}
            title="Everything that happened here, in order, beside the canvas. Point at a step to see it on the canvas"
            onClick={() => {
              setTimelineOpen(!timelineOpen);
              setPointed(null);
              if (timelineOpen) setPast(null);
              else setFinding(false);
              close();
            }}
          >
            <i className={`${classic ? "classic-check " : ""}bi ${timelineOpen ? "bi-check-square" : "bi-square"}`} aria-hidden />
            <span>Timeline</span>
          </button>
          <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={treeOpen}
            className={`tb-item${classic ? " classic" : ""} tl-toggle-tree`}
            title="The timeline as a tree, across the top of the canvas: one row for each thing made, each under what it came from"
            onClick={() => (setTreeOpen(!treeOpen), close())}
          >
            <i className={`${classic ? "classic-check " : ""}bi ${treeOpen ? "bi-check-square" : "bi-square"}`} aria-hidden />
            <span>Tree</span>
          </button>
    </>
  );
  /** For someone who can only look: the timeline alone, as an icon. */
  const timelineButton = (
    <ToolMenu
      className={`timeline-btn${timelineOpen || treeOpen ? " lit" : ""}`}
      align="right"
      title="What happened here, in order: as a list, or as a tree"
      label={
        <svg viewBox="0 0 16 16" aria-label="Timeline" width="14" height="14">
          <circle cx="8" cy="8" r="6.2" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <path d="M8 4.6V8l2.4 1.6" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      }
    >
      {(close) => timelineItems(close)}
    </ToolMenu>
  );
  /** The classic Edit: undo, redo, and the timeline they step through. */
  const editMenu = (
    <ToolMenu label="Edit" className={`timeline-btn edit-menu${timelineOpen || treeOpen ? " lit" : ""}`} title="Undo, redo, and what happened here, in order">
      {(close) => (
        <>
          <button type="button" role="menuitem" className="tb-item classic" disabled={!nextUndo} onClick={() => (undo(), close())}>
            <span className="classic-check" aria-hidden>↶</span>
            <span>{nextUndo ? `Undo ${nextUndo.label}` : "Undo"}</span>
            <kbd>Ctrl+Z</kbd>
          </button>
          <button type="button" role="menuitem" className="tb-item classic" disabled={!nextRedo} onClick={() => (redo(), close())}>
            <span className="classic-check" aria-hidden>↷</span>
            <span>{nextRedo ? `Redo ${nextRedo.label}` : "Redo"}</span>
            <kbd>Ctrl+Shift+Z</kbd>
          </button>
          <div className="tb-menu-rule" role="separator" />
          {!viewOnly && (
            <>
              <button
                type="button"
                role="menuitem"
                className="tb-item classic move-out"
                disabled={!selected && picked.size === 0}
                title="Cut what's selected, with everything that hangs off it, and paste it into a canvas of its own, with links between the two"
                onClick={() => (void moveOut(), close())}
              >
                <i className="classic-check bi bi-box-arrow-up-right" aria-hidden />
                <span>Move to a new canvas</span>
              </button>
              <button
                type="button"
                role="menuitem"
                className="tb-item classic copy-out"
                disabled={!selected && picked.size === 0}
                title="Copy what's selected, with everything that hangs off it, into a canvas of its own, and go there; it stays here too"
                onClick={() => (void copyOut(), close())}
              >
                <i className="classic-check bi bi-copy" aria-hidden />
                <span>Copy to a new canvas</span>
              </button>
              <div className="tb-menu-rule" role="separator" />
            </>
          )}
          {timelineItems(close, true)}
        </>
      )}
    </ToolMenu>
  );

  return (
    <PanelNav.Provider value={panelNav}>
    <RefCanvas.Provider value={refCanvas}>
    <div className="canvas-page">
      <div className="toolbar">
        <a className="brand" {...linkTo("/canvases")} title="All canvases" aria-label="Saseo: all canvases">
          <Logo />
          <span className="brand-name">Saseo</span>
        </a>
        <span className="muted crumb-sep">/</span>
        <CanvasName name={name} onRename={rename} />
        <CanvasSwitcher currentId={canvasId} />
        {role !== "owner" && (
          <span className="role-chip" title={`Shared with you${ownerName ? ` by ${ownerName}` : ""}${viewOnly ? " to look at" : ": what you change is marked as yours"}`}>
            {viewOnly ? "View only" : "Shared with you"}
          </span>
        )}
        <span className="spacer" />
        {/* Making: what goes on the canvas, the call that does it with you, and taking it back. */}
        {!viewOnly && (
        <div className="tb-group tb-make" role="group" aria-label="Add to the canvas">
          {/* Everything that puts something on the canvas, in one menu. */}
          <ToolMenu label="Add" className="add-menu" title="Put something on the canvas">
            {(close) => (
              <>
                <button
                  type="button"
                  role="menuitem"
                  className="tb-item add-btn"
                  disabled={shown.length === 0}
                  title={shown.length ? "Add a link, a PDF, a video, a question, or papers from arXiv (+)" : "The canvas is empty: start in the box in the middle"}
                  onClick={() => (setDockOpen(true), close())}
                >
                  <MenuIcon name="link" />
                  <span>Link, PDF, video or question</span>
                  <kbd>+</kbd>
                </button>
                <PhotoButton onPhoto={(f) => (addPhoto(f), close())} className="tb-item" label="Photo" />
                <button type="button" role="menuitem" className="tb-item camera-btn" title="Put your camera on the canvas, live: hold your paper up to it and snap what you want explained" onClick={() => (addCamera(), close())}>
                  <MenuIcon name="camera" />
                  <span>Camera</span>
                </button>
                <button type="button" role="menuitem" className="tb-item canvas-add-btn" title="Put another of your canvases here, to connect it to what's on this one" onClick={() => (setPickingCanvas(true), close())}>
                  <MenuIcon name="canvas" />
                  <span>Another canvas</span>
                </button>
                {me?.mailIn && (
                  <button type="button" role="menuitem" className="tb-item mail-add-btn" title="Email a PDF, a picture or a link, and it lands on this canvas" onClick={() => (setMailingIn(true), close())}>
                    <MenuIcon name="mail" />
                    <span>By email</span>
                  </button>
                )}
                <button
                  type="button"
                  role="menuitem"
                  className="tb-item note-add-btn"
                  title={selected ? "Leave a note about what's selected (N)" : "Leave a note on the canvas (N)"}
                  onClick={() => (startNote(), close())}
                >
                  <MenuIcon name="note" />
                  <span>Note</span>
                  <kbd>N</kbd>
                </button>
              </>
            )}
          </ToolMenu>

          <div className="history">
            {editMenu}
            {findButton}
          </div>
          {canCall && (
            <button
              type="button"
              className={calling ? "on call-btn" : "secondary call-btn"}
              title={calling ? "On a call: click to hang up" : "Call: talk with the librarian while you point at things"}
              aria-label={calling ? "On a call" : "Call"}
              onClick={() => setCalling(!calling)}
            >
              <i className={calling ? "bi bi-telephone-fill" : "bi bi-telephone"} aria-hidden />
            </button>
          )}
        </div>
        )}
        {/* Moving around: the zoom. */}
        <div className="tb-group" role="group" aria-label="View">
          {/* Find sits with the timeline; where that's not shown (looking only), beside the zoom. */}
          {viewOnly && findButton}
          <ZoomDrop
            scale={view.scale}
            onZoom={(scale) => {
              // About the middle of what's showing: it stays put as the rest grows or shrinks around it.
              const r = stageRef.current?.getBoundingClientRect();
              const px = (r?.width ?? innerWidth) / 2;
              const py = (r?.height ?? innerHeight) / 2;
              setView((v) => ({ scale, x: px - ((px - v.x) * scale) / v.scale, y: py - ((py - v.y) * scale) / v.scale }));
            }}
            onReset={() => setView(defaultView())}
            min={minZoom()}
            max={MAX_ZOOM}
            resetTitle="Back to where the canvas starts, at 100%"
          />
        </div>
        {/* Arranging: what's in front of what, and pulling apart what overlaps. */}
        {!viewOnly && (
        <div className="tb-group" role="group" aria-label="Arrange">
          <ToolMenu label="Arrange" className="arrange-menu" title="What's in front of what, and pulling apart what overlaps">
            {(close) => (
              <>
                <button
                  type="button"
                  role="menuitem"
                  className="tb-item untangle"
                  title={cat?.on ? "Line the cards up in their countries again, with no dead space" : "Lay the cards out by how they connect, so nothing overlaps (Ctrl+Z undoes it)"}
                  onClick={() => (void (cat?.on ? tidyKinds() : untangle()), close())}
                >
                  <MenuIcon name="untangle" />
                  <span>Tidy up</span>
                </button>
                <button
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={snap}
                  className="tb-item snap-grid"
                  title="What you drag lands on the dots, so things line up"
                  onClick={() => {
                    setSnap(!snap);
                    try {
                      localStorage.setItem("librarian.snap", snap ? "0" : "1");
                    } catch {}
                  }}
                >
                  <i className={`bi ${snap ? "bi-check-square" : "bi-square"}`} aria-hidden />
                  <span>Snap to grid</span>
                </button>
                <button
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={Boolean(cat?.on)}
                  className="tb-item categorize"
                  title={cat?.on ? "Put the cards back where they were" : "Move the cards into countries of the kinds of thing they are; turned off, they go back"}
                  onClick={() => (void categorize(), close())}
                >
                  <i className={`bi ${cat?.on ? "bi-check-square" : "bi-square"}`} aria-hidden />
                  <span>Categorize</span>
                </button>
                <hr />
                {(
                  [
                    ["front", "Bring to front", "Ctrl+Shift+]"],
                    ["forward", "Bring forward", "Ctrl+]"],
                    ["backward", "Send backward", "Ctrl+["],
                    ["back", "Send to back", "Ctrl+Shift+["],
                  ] as const
                ).map(([op, label, keys]) => (
                  <button key={op} type="button" role="menuitem" className="tb-item" disabled={!selected} onClick={() => (restack(op), close())}>
                    <MenuIcon name={op} />
                    <span>{label}</span>
                    <kbd>{keys}</kbd>
                  </button>
                ))}
              </>
            )}
          </ToolMenu>
        </div>
        )}
        {/* The panel on the side. */}
        <div className="tb-group tb-joined" role="group" aria-label="Goals">
          {viewOnly && timelineButton}
          {bookmarked.length > 0 && <Bookmarks cards={bookmarked} onShow={focusOn} />}
          {!viewOnly && <GlossaryList open={glossaryOpen} setOpen={setGlossaryOpen} at={glossaryAt} defined={definedHere} onShow={focusOn} others={api.otherGlossaries} onRemove={(places, text) => Promise.all(places.map((p) => api.undefine(p.cardId, text, p.canvasId))).then(refresh, (e) => setError(`Couldn't take it out: ${e}`))} />}
          <button
            type="button"
            className={goalsOpen ? "on goals-btn" : "secondary goals-btn"}
            title={lensGoal ? `Written for: ${lensGoal.text}` : "Pick a goal: what's written next is written for it"}
            onClick={() => {
              setGoalsOpen(!goalsOpen);
              try {
                localStorage.setItem("librarian.goalsOpen", goalsOpen ? "0" : "1");
              } catch {}
            }}
          >
            {lensGoal ? `Goal: ${lensGoal.text.length > 32 ? `${lensGoal.text.slice(0, 31)}…` : lensGoal.text}` : "Goals"}
          </button>
          {role === "owner" && me.accounts && (
            <button
              type="button"
              className={shareOpen ? "on share-btn" : "secondary share-btn"}
              title={members.length ? `Share this canvas with someone (${members.length} on it)` : "Share this canvas with someone"}
              aria-label={`Share${members.length ? ` · ${members.length}` : ""}${requests.length ? `, ${requests.length} asking to join` : ""}`}
              onClick={() => setShareOpen(!shareOpen)}
            >
              <i className="bi bi-share" aria-hidden />
              {members.length ? <span className="share-count">{members.length}</span> : null}
              {requests.length ? <span className="share-asking" title={`${requests.length} asking to join`}>{requests.length}</span> : null}
            </button>
          )}
          <ToolMenu label="?" className="help-menu" title="How to use Saseo" align="right">
            {(close) => (
              <>
                {/* Help is the tutorials; the written tips stand in until there are some. */}
                <Tutorials onPick={viewOnly ? undefined : (id) => (void addTutorial(id), close())} />
                {(admin || !me.accounts) && (
                  <>
                    <hr />
                    <a role="menuitem" className="tb-item" {...linkTo("/settings")}>
                      <MenuIcon name="settings" />
                      <span>Settings</span>
                    </a>
                  </>
                )}
              </>
            )}
          </ToolMenu>
          {me.accounts && me.user && !anonymous && (
            <button type="button" className="secondary profile-btn" title={`Your profile (${me.user.email}): your models, Zotero, appearance, signing out`} aria-label="Your profile" onClick={() => navigate("/profile")}>
              <i className="bi bi-person-circle" aria-hidden />
            </button>
          )}
          {/* Where the profile would be, once signed in. */}
          {anonymous && (
            <span className="save-link">
              <a {...signLink("/signin")}>Sign in</a>
            </span>
          )}
        </div>
      </div>
      {changes && changes.length > 0 && !reviewing && (
        <div className="banner changes-banner">
          {names(changes)} made {changes.length} change{changes.length > 1 ? "s" : ""} since you were last here.{" "}
          <button type="button" className="link" onClick={() => setReviewing(true)}>
            Go through them
          </button>{" "}
          <button type="button" className="link" onClick={doneReviewing}>
            Keep them all
          </button>
        </div>
      )}
      {trashedAt && (
        <div className="banner">
          This canvas is in the trash. Nothing on it is deleted.{" "}
          <button
            type="button"
            className="link"
            onClick={async () => {
              await canvasesApi.trash(canvasId, false);
              setTrashedAt(undefined);
            }}
          >
            Restore it
          </button>
        </div>
      )}
      {past && (
        <div className="banner past-banner">
          The canvas as it was {new Date(past.at ?? past.step.at).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" })}.{" "}
          {role !== "viewer" && (
            <button type="button" onClick={putBack} title="Make the canvas look like this again. Nothing is lost: undo, or the timeline, brings now back">
              Put it back like this
            </button>
          )}{" "}
          <button type="button" className="secondary" onClick={() => setPast(null)}>
            Back to now
          </button>
        </div>
      )}
      {notices.offer && (
        <div className="notify-offer" role="dialog" aria-label="Notifications">
          <i className="bi bi-bell-fill" aria-hidden /> This is taking a while. Get a notification when it's done?
          <button type="button" className="notify-yes" onClick={() => void notices.allow()}>
            Notify me
          </button>
          <button type="button" className="notify-no" onClick={notices.decline}>
            No thanks
          </button>
        </div>
      )}
      {reader}
      {offline && (
        <div className="banner offline-banner" role="status">
          <span className="spinner" /> Lost the connection to Saseo. Trying again…
        </div>
      )}
      {error && (
        <div className="banner fail" onClick={() => setError(null)}>
          {error} <span className="muted">(click to dismiss)</span>
        </div>
      )}
      <div
        ref={stageRef}
        className={`stage ${inkOn ? "mode-ink" : panning ? "mode-pan" : "mode-select"}`}
        // Snapping, the dots are the grid: in the canvas's own units, moving and scaling with it.
        style={snap ? { backgroundSize: `${GRID * view.scale}px ${GRID * view.scale}px`, backgroundPosition: `${view.x}px ${view.y}px` } : undefined}
        onDragOver={(e) => e.preventDefault()}
        onDrop={onDrop}
        onWheel={onWheel}
        onPointerDown={onStagePointerDown}
        onPointerDownCapture={onStagePointerDownCapture}
        onPointerMove={onStagePointerMove}
        onPointerUp={onStagePointerUp}
        onPointerCancel={letGo}
      >
        {Object.entries(pointers).map(([client, p]) => (
          <div key={`pointer-${client}`} className="peer-pointer" style={{ left: view.x + p.x * view.scale, top: view.y + p.y * view.scale, ["--peer" as string]: colourFor(p.user) }} aria-hidden>
            <svg width="18" height="22" viewBox="0 0 18 22">
              <path d="M1 1 L1 18 L5.5 13.8 L8.6 21 L11.6 19.7 L8.6 12.6 L15 12.6 Z" />
            </svg>
            <span className="peer-name">{p.name}</span>
          </div>
        ))}
        {offscreen.map((w) => (
          <button
            key={w.key}
            type="button"
            className={w.arrival ? "offscreen arrival" : w.asking ? "offscreen asking" : "offscreen"}
            style={w.style}
            title={`Show it: ${w.arrival ? w.label : w.asking ? `a question for you about “${w.label}”` : `explaining “${w.label}”`}`}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => {
              if (w.arrival && w.id) {
                const gone = w.group ?? [w.id];
                setArrived((a) => a.filter((id) => !gone.includes(id)));
                return follow(w.id);
              }
              if (w.id) return focusOn(w.id);
              const r = stageRef.current!.getBoundingClientRect();
              setView((v) => ({ ...v, x: r.width / 2 - (w.x + CARD_WIDTH / 2) * v.scale, y: 80 - w.y * v.scale }));
            }}
          >
            {/* One look for all of them: which way, what's going on there (a spinner while it's being written, a
                warning sign when it waits on you), then the words on one line (the user, 2026-12-30: "tidier and
                more consistent"; "show the triangle with the exclamation point"). */}
            <span className="offscreen-dir" aria-hidden>{w.dir}</span>
            {w.asking ? <i className="bi bi-exclamation-triangle-fill offscreen-ask" aria-hidden /> : !w.arrival && <span className="spinner" />}
            <span className="offscreen-words">
              {w.arrival ? withMath(w.label) : w.asking ? <>A question for you about “{withMath(w.label)}”</> : <>Explaining “{withMath(w.label)}”</>}
            </span>
          </button>
        ))}
        {loaded && shown.length === 0 && !expected.length && !handedOver && phoneStart && !viewOnly && (
          <div className="phone-start" onPointerDown={(e) => e.stopPropagation()}>
            {canCall && (
              <button type="button" className="phone-call" onClick={() => (leavePhoneStart(), setCalling(true))}>
                Hop on a call
              </button>
            )}
            <button
              type="button"
              className="phone-add secondary"
              onClick={() => {
                leavePhoneStart();
                setTimeout(() => document.querySelector<HTMLInputElement>(".empty .start-box input")?.focus(), 50);
              }}
            >
              Add something
            </button>
            <button type="button" className="phone-camera secondary" onClick={() => (leavePhoneStart(), void addCamera())}>
              Open camera
            </button>
          </div>
        )}
        {loaded && shown.length === 0 && !expected.length && !handedOver && !(phoneStart && !viewOnly) && (
          // An empty canvas asks where to start, in the middle of the screen where the eye is.
          <div className="empty" data-pan="1">
            <h2 data-pan="1">What's confusing you?</h2>
            <StartBox onStart={startFrom} big />
            <PhotoButton onPhoto={addPhoto} label="Take a photo" />
            <p className="muted" data-pan="1">
              Paste the slide, the paper or the lecture link, or just type the words that lost you. Then drag a box over the
              part that made no sense.
            </p>
          </div>
        )}
        {/* Adding something new (a link, a PDF, a question) opens from the toolbar's Add, under it,
            and closes again once it's used or left. */}
        {loaded && shown.length > 0 && dockOpen && (
          <div className="start-dock">
            <StartBox onStart={startFrom} onClose={() => setDockOpen(false)} onArxiv={(q) => setArxivOpen(q)} />
          </div>
        )}
        {finding && (
          <FindBar
            world={() => stageRef.current?.querySelector(".world") ?? null}
            stage={() => stageRef.current}
            view={view}
            setView={setView}
            version={seq}
            canvasId={canvasId}
            belowTree={treeOpen}
            onClose={() => setFinding(false)}
            search={(q, scopes, signal) => api.find(q, scopes, signal)}
            onGo={(hit) => {
              // A PDF opens at the page the words were on.
              if (hit.page) turnTo(hit.id, hit.page);
              setPast(null);
              follow(hit.id);
            }}
          />
        )}
        {catSay && (
          <div className="cat-status" role="status">
            {catSay}
          </div>
        )}
        {tapAsk && !inkOn && (
          <div className="tap-ask" style={{ left: tapAsk.x, top: tapAsk.y }} onPointerDown={(e) => e.stopPropagation()}>
            <button type="button" className="tap-draw" onClick={startInk}>
              Draw
            </button>
            <button type="button" className="secondary tap-pan" onClick={() => setTapAsk(null)}>
              Pan
            </button>
          </div>
        )}
        {inkOn && (
          <div className="ink-hud" role="status" onPointerDown={(e) => e.stopPropagation()}>
            <span>Drawing</span>
            <span className="ink-wait" title={`Back to panning ${INK_IDLE / 1000} seconds after you stop drawing`}>
              <span className="ink-wait-fill" style={{ width: `${((inkLeft ?? INK_IDLE) / INK_IDLE) * 100}%` }} />
            </span>
            <button type="button" className="secondary ink-done" onClick={() => void finishInk()}>
              Done
            </button>
          </div>
        )}
        <Minimap
          boxes={taken}
          view={view}
          stageRef={stageRef}
          selected={selected}
          onCenter={(x, y) => {
            const el = stageRef.current;
            if (!el) return;
            // The middle of what the panel leaves showing.
            const win = windowOf(el.getBoundingClientRect());
            const h = maxed && innerWidth <= 640 ? el.clientHeight * 0.4 : el.clientHeight;
            setView((v) => ({ ...v, x: win.left + win.width / 2 - x * v.scale, y: h / 2 - y * v.scale }));
          }}
        />
        <div
          className={cat?.on ? "world categorized" : "world"}
          // --zoom lets handles keep the same size on screen at any zoom.
          style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`, ["--zoom" as string]: view.scale }}
        >
          {blinking && (() => {
            const e = CSS.escape(blinking);
            return <style>{`.world [data-card-id="${e}"], .world [data-note-id="${e}"], .world [data-image-id="${e}"] { animation: found-blink 0.5s ease-in-out 5; }`}</style>;
          })()}
          {/* The timeline's step being pointed at: what it touched, outlined; what came after it, faded. */}
          {pointed && later.length > 0 && (
            <style>{`${later.map((id) => { const e = CSS.escape(id); return `.world [data-card-id="${e}"], .world [data-note-id="${e}"], .world [data-image-id="${e}"]`; }).join(", ")} { opacity: 0.12; transition: opacity 0.15s; }`}</style>
          )}
          {(pointed ?? past?.step)?.ids.map((id) => {
            const item = byId.get(id);
            if (!item || item.kind === "region") return null;
            const h = item.kind === "card" ? cardHeight(item) : item.kind === "note" || item.kind === "outline" ? (heights[item.id] ?? item.h ?? 70) : item.h;
            return <div key={`tl-${id}`} className="timeline-mark" data-for={id} style={{ left: item.x - 8, top: item.y - 8, width: item.w + 16, height: h + 16 }} />;
          })}
          {/* What others changed since you last looked, outlined in their colour until gone through. */}
          {(changes ?? []).map((c) => {
            const item = byId.get(c.id);
            if (!item || item.kind === "region" || c.what === "removed" || c.what === "goal") return null;
            const h = item.kind === "card" ? cardHeight(item) : item.kind === "note" || item.kind === "outline" ? (heights[item.id] ?? item.h ?? 70) : item.h;
            return (
              <div
                key={`${c.what}:${c.id}`}
                className="change-mark"
                style={{ left: item.x - 6, top: item.y - 6, width: item.w + 12, height: h + 12, ["--who" as string]: colourFor(c.by.id) }}
              >
                <span className="change-tag">
                  {c.by.name} {c.what === "added" ? "added this" : c.what === "moved" ? "moved this" : c.what === "restored" ? "put this back" : "changed this"}
                </span>
              </div>
            );
          })}
          {[...foldedLines].map(([root, lines]) => (
            // Placed at the world's origin with no size, so it doesn't count toward the miniature's span.
            <div key={`mini-lines-${root}`} className="mini-source" {...{ [MINI_OF]: root }}>
              <div className="mini-lines">
                <svg className="connectors">{lines}</svg>
              </div>
            </div>
          ))}
          {countries.map((c) => {
            // The same size on screen at any zoom, as the kind's own name is.
            const band = 34 / view.scale;
            const ctop = c.y;
            // Its name stands above its border at one size on screen, so zoomed out it reaches into whatever's above.
            // Then, as on a map, it's written inside its country instead, on a band of its color, over the tops of
            // what's there (by then only empty boxes).
            const nameW = Math.min(NAME_MAX(), c.name.length * 12.5 + 44) / view.scale;
            const nameH = 34 / view.scale;
            const above = { x: c.x, y: ctop - nameH, w: nameW, h: nameH };
            const hits = (b: { x: number; y: number; w: number; h: number }, a: { x: number; y: number; w: number; h: number }) => b.x < a.x + a.w && a.x < b.x + b.w && b.y < a.y + a.h && a.y < b.y + b.h;
            const inside =
              countries.some((o) => o.g !== c.g && hits(o, above)) || [...thingBoxes].some(([id, b]) => !c.ids.includes(id) && hits(b, above));
            /** A kind's name, to drag its things by, with Split (or Unsplit) after its last word, as the country's. */
            const head = (k: { path: string; name: string; ids: string[]; count: number; split: boolean }) => {
              const words = k.name.split(" ");
              const last = words.pop() ?? "";
              const grab = viewOnly ? undefined : (e: React.PointerEvent) => startMove(k.ids[0], e, k.ids);
              const hint = viewOnly ? undefined : `Drag to move the ${k.name.toLowerCase()} together`;
              const asked = splitAsk?.path === k.path;
              return (
                <>
                  {words.length > 0 && (
                    <span className="country-name" title={hint} onPointerDown={grab}>
                      {words.join(" ")}{" "}
                    </span>
                  )}
                  <span className="country-tail">
                    <span className="country-name" title={hint} onPointerDown={grab}>
                      {last}
                    </span>
                    {!viewOnly && k.split && (
                      <span className="split-at">
                        <button type="button" className="split-btn secondary" aria-label="Unsplit" title={`Unsplit ${k.name.toLowerCase()}: put its kinds back together`} onClick={() => void unsplitKind(k.path)}>
                          <i className="bi bi-arrows-angle-contract" aria-hidden />
                        </button>
                      </span>
                    )}
                    {!viewOnly && !k.split && k.count >= 2 && (
                      <span className="split-at">
                        <button
                          type="button"
                          className={`split-btn ${asked ? "on" : "secondary"}`}
                          aria-label="Split"
                          title={`Split ${k.name.toLowerCase()}`}
                          aria-expanded={asked}
                          onClick={() => (setSplitBy(""), setSplitAsk(asked ? null : { path: k.path, name: k.name }))}
                        >
                          <i className="bi bi-arrows-angle-expand" aria-hidden />
                        </button>
                        {asked && (
                          // Where it was asked for, as the + offers its shapes: the kinds among them, or what to split by.
                          <span className="grow-menu split-menu" role="menu" onPointerDown={(e) => e.stopPropagation()}>
                            <span className="grow-focus">Split {k.name.toLowerCase()}</span>
                            <button type="button" role="menuitem" className="split-kinds" onClick={() => (setSplitBy(""), void splitKind(""))}>
                              Into the kinds among them
                            </button>
                            <form
                              className="grow-ask"
                              onSubmit={(e) => {
                                e.preventDefault();
                                if (splitBy.trim()) void splitKind(splitBy);
                              }}
                            >
                              <input autoFocus value={splitBy} onChange={(e) => setSplitBy(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setSplitAsk(null)} placeholder="Or by what? (how they're used, when…)" aria-label={`Split ${k.name} by`} />
                            </form>
                          </span>
                        )}
                      </span>
                    )}
                  </span>
                </>
              );
            };
            return (
            <Fragment key={`country-${c.g}`}>
              <div className={`country${inside ? " name-inside" : ""}`} style={{ left: c.x, top: ctop, width: c.w, height: c.h + (c.y - ctop), ["--country" as string]: `var(--fig-${(c.g % 6) + 1})` }}>
                <div className="country-head" onContextMenu={(e) => e.preventDefault()}>
                  {head({ path: String(c.g), name: c.name, ids: c.ids, count: c.count, split: c.split })}
                </div>
              </div>
              {(() => {
                // Each kind's name is written inside the bottom of its border, outermost first; one that would
                // land on a name already written (the kind it's in ends just below it) goes up above that one.
                // Only the kinds it's inside can be under it: a kind beside it has its own box, and its name stays in it.
                const written: { path: string; x: number; y: number; w: number; h: number }[] = [];
                return c.subs.map((sub) => {
                const w = Math.min(Math.min(NAME_MAX(), sub.name.length * 9.5 + 60) / view.scale, sub.w);
                let up = 0;
                for (let k = 0; k < 8; k++) {
                  const r = { x: sub.x, y: sub.y + sub.h - band - up, w, h: band };
                  const b = written.find((o) => sub.path.startsWith(`${o.path}.`) && hits(o, r));
                  if (!b) break;
                  up = sub.y + sub.h - b.y;
                }
                written.push({ path: sub.path, x: sub.x, y: sub.y + sub.h - band - up, w, h: band });
                return (
                <div key={sub.path} className="country-zone name-inside" style={{ left: sub.x, top: sub.y, width: sub.w, height: sub.h, ["--zw" as string]: sub.w, ["--zh" as string]: sub.h, ["--country" as string]: `var(--fig-${(c.g % 6) + 1})` }}>
                  <div className="country-head country-sub" style={up ? { marginBottom: up } : undefined} onContextMenu={(e) => e.preventDefault()}>
                    {head(sub)}
                  </div>
                </div>
                );
                });
              })()}
              {c.links.map((l) => (
                <button
                  key={l.ref}
                  type="button"
                  className="country-link"
                  title={`Also one of these; its place is with the others of its kind. Go to it`}
                  style={{ left: l.x, top: l.y, width: LINK_W, height: LINK_H, ["--country" as string]: `var(--fig-${(c.g % 6) + 1})` }}
                  onClick={() => {
                    // Gone to from its link: the panel's arrows carry on from here, where it stands in.
                    panelAt.current = { id: l.ref, box: { x: l.x, y: l.y, w: LINK_W, h: LINK_H } };
                    follow(l.ref);
                  }}
                >
                  <i className="bi bi-arrow-return-right" aria-hidden />
                  <span>{l.name}</span>
                </button>
              ))}
            </Fragment>
            );
          })}
          <svg className="connectors">
            {connectors}
            {noteLines}
            {outlineLines}
            {foundLines}
            {readingLines}
          </svg>
          {busGrabs}
          {notes.map((n) => inMini(n.id,
            <Note
              key={n.id}
              note={n}
              aboutName={n.on ? noteAboutName(byId.get(n.on.id)) : undefined}
              z={rank.get(n.id)}
              selected={selected === n.id || picked.has(n.id)}
              lit={hover === n.id || (!!n.on && hover === n.on.id)}
              moving={!!drag?.ids.includes(n.id)}
              onGrab={(e) => startMove(n.id, e)}
              onHover={(on) => setHover(on ? n.id : null)}
              onHeight={(h) => setHeights((all) => (all[n.id] === h ? all : { ...all, [n.id]: h }))}
              onSave={(text) => rewordNote(n, text)}
              onRemove={() => remove(n.id, "remove note")}
              onFocus={focusOn}
              history={() => api.noteHistory(n.id)}
            />,
          ))}
          {outlines.map((m) => (iconic || away({ x: m.x, y: m.y, w: Math.max(m.w, widths[m.id] ?? 0), h: heights[m.id] ?? m.h ?? 400 })) && maxed !== m.id && !m.collapsed && !miniOf.has(m.id) ? footprint(m.id, { "data-outline-id": m.id }, { x: m.x, y: m.y, w: Math.max(m.w, widths[m.id] ?? 0), h: heights[m.id] ?? m.h ?? 400 }, m.title ?? "Map", undefined, m.tint) : inMini(m.id,
            <OutlineView
              key={m.id}
              item={m}
              onPortDown={viewOnly || m.under ? undefined : (e) => startLink(m.id, "right", e)}
              onNodePortDown={viewOnly || m.under ? undefined : (node, e) => startLink(`${m.id}~${node}`, "right", e)}
              lit={outlineLit.get(m.id) ?? NO_LIT}
              opened={new Set(openedSteps.get(m.id)?.keys() ?? [])}
              z={rank.get(m.id)}
              selected={selected === m.id || picked.has(m.id)}
              moving={!!drag?.ids.includes(m.id)}
              onGrab={(e) => (maxed === m.id ? undefined : startMove(m.id, e))}
              onSpotGrab={viewOnly ? undefined : (e) => startMove(m.id, e)}
              maximized={maxed === m.id}
              spot={mapSize(m)}
              onMaximize={() => (maxed === m.id ? setMaxed(null) : openPanel(m.id))}
              onHeight={(h, w) => {
                setHeights((all) => (all[m.id] === h ? all : { ...all, [m.id]: h }));
                setWidths((all) => (all[m.id] === w ? all : { ...all, [m.id]: w }));
                // Drawn whole, its size is kept on it, so zoomed out it's this size whether or not it's drawn then.
                if (!viewOnly && m.outlineState === "done" && !m.collapsed && (Math.abs(m.w - w) > 4 || Math.abs((m.h ?? 0) - h) > 4)) keepMapSize(m.id, w, h);
              }}
              onOpen={(key) => void openStep(m, key)}
              onRetry={() => void api.retryOutline(m.id).then(refresh, (e) => setError(`Couldn't map it: ${e}`))}
              onRevise={viewOnly ? undefined : (thinking) => void api.reviseOutline(m.id, thinking).then(refresh, (e) => setError(`Couldn't revise it: ${e}`))}
              onRemove={() => remove(m.id, "remove map")}
              onToggleCollapse={() => toggleCollapse(m.id)}
              onBookmark={viewOnly ? undefined : () => bookmark(m)}
              onTint={viewOnly ? undefined : (t) => tint(m, t)}
              onFocusCard={follow}
              onExplain={(text, context, clientY, node) => void explainOnMap(m, text, context, clientY, node)}
              onSourceAt={(at) => {
                // A box's bookmark: the PDF turned to its page, or the video playing from its moment.
                const src = byId.get(m.sourceId);
                if (src?.kind !== "image") return;
                if (src.doc && at.page) return void (turnTo(src.id, at.page), follow(src.id));
                if (src.video && at.t !== undefined) resume({ videoImageId: src.id, t: at.t } as NonNullable<ImageItem["moment"]>);
              }}
              mapLit={mapLit.get(m.id)}
              onGrow={(r) => api.extend(m.id, r).then(({ ext }) => (grewStep(m.id, ext.id), refresh()), (e) => setError(`Couldn't grow that: ${e}`))}
              onCheck={viewOnly ? undefined : (id, action) => api.check(m.id, id, action).then(refresh, (e) => setError(`Couldn't do that: ${e}`))}
              onUngrow={(extId) => api.unextend(m.id, extId).then(({ taken }) => (ungrewStep(m.id, extId, taken), refresh()), (e) => setError(`Couldn't take that away: ${e}`))}
              onAsk={async (text) => {
                try {
                  await api.chat(m.id, text);
                  await refresh();
                } catch (e) {
                  setError(`Couldn't send: ${e}`);
                }
              }}
              paras={m.unit === "para" ? pageParas(m.sourceId) : undefined}
            />,
          ))}
          {mapConnectors.length > 0 && <svg className="connectors over-maps">{mapConnectors}</svg>}
          {sourceSpots.length > 0 && <svg className="connectors source-spots">{sourceSpots}</svg>}
          {inks.map((k) => (
            <svg
              key={k.id}
              className={`ink-item ${selected === k.id || picked.has(k.id) ? "selected" : ""}`}
              data-ink-id={k.id}
              style={{ left: k.x, top: k.y, width: k.w, height: k.h }}
              viewBox={`0 0 ${k.w} ${k.h}`}
            >
              <path className="ink-hit" d={inkPath(k.strokes)} onPointerDown={(e) => !inkOn && startMove(k.id, e)} />
              <path className="ink-edge" d={inkPath(k.strokes)} strokeWidth={INK_WIDTH + 4} />
              <path className="ink-line" d={inkPath(k.strokes)} strokeWidth={INK_WIDTH} />
            </svg>
          ))}
          {(inkDone.length > 0 || inkLive) && (
            <svg className="ink-item ink-draft" style={{ left: 0, top: 0, width: 1, height: 1 }}>
              <path className="ink-edge" d={inkPath(inkLive ? [...inkDone, inkLive] : inkDone)} strokeWidth={INK_WIDTH + 4} />
              <path className="ink-line" d={inkPath(inkLive ? [...inkDone, inkLive] : inkDone)} strokeWidth={INK_WIDTH} />
            </svg>
          )}
          {noteDraft && (
            <Note
              key="note-draft"
              note={{ kind: "note", id: "draft", text: "", by: "you", at: new Date().toISOString(), x: noteDraft.x, y: noteDraft.y, w: NOTE_WIDTH, context: { via: "canvas", seq: 0 }, ...(noteDraft.on ? { on: noteDraft.on } : {}) }}
              editing
              // Being written: in front of everything, as it will be once saved (the newest is on top).
              z={stack.length + 1}
              selected={false}
              lit={false}
              moving={false}
              onGrab={() => {}}
              onHover={() => {}}
              onHeight={() => {}}
              onSave={saveNote}
              onCancel={() => setNoteDraft(null)}
              onRemove={() => setNoteDraft(null)}
              onFocus={focusOn}
              history={() => Promise.reject(new Error("not saved yet"))}
            />
          )}

          {/* A collapsed video or camera is drawn in its miniature as a dark frame (its picture, if it has one), never as a player. */}
          {images
            .filter((img) => (img.video || img.camera) && liveMini.has(img.id))
            .map((img) =>
              asMiniRoot(img.id, `mini-media-${img.id}`, (
                <div className="mini-media" style={{ left: img.x, top: img.y, width: img.w, height: img.h }}>
                  {img.asset && !img.camera ? <img src={assetUrl(img.asset)} alt="" draggable={false} /> : null}
                </div>
              )),
            )}
          {images
            .filter((img) => img.video && (!img.collapsed || maxed === img.id))
            .map((img) => {
              const player = (inPanel: boolean) => (
              <VideoPlayer
                key={img.id}
                item={img}
                inPanel={inPanel}
                onPanel={() => (inPanel ? setMaxed(null) : openPanel(img.id))}
                z={rank.get(img.id)}
                selected={selected === img.id || picked.has(img.id)}
                onStop={async (t) => void (await stopAt(img, t, t < 1))}
                canvasId={canvasId}
                onExplain={viewOnly ? undefined : (words, t) => explainSaid(img, words, t)}
                onNeedCopy={() => api.hostVideo(img.id).then(refresh, (e) => setError(`Couldn't fetch a copy of the video: ${e}`))}
                onResize={(e) => startVideoResize(img.id, e)}
                autoPlay={autoPlayId === img.id}
                onMap={() => void mapIt(img)}
                mapped={outlines.some((m) => m.sourceId === img.id && !m.under)}
                far={iconic && !inPanel}
              />
              );
              // Watched in the panel, as a PDF is read there: its place on the canvas marked.
              if (maxed === img.id)
                return (
                  <Fragment key={img.id}>
                    <PanelSpot x={img.x} y={img.y} w={img.w} h={img.h + STOP_BAR} z={rank.get(img.id)} title={img.video!.title} onGrab={viewOnly ? undefined : (e) => startMove(img.id, e)} />
                    <MaxPage title={img.video!.title} onRestore={() => setMaxed(null)}>
                      {player(true)}
                    </MaxPage>
                  </Fragment>
                );
              return player(false);
            })}
          {images
            .filter((img) => img.camera && !img.collapsed)
            .map((img) => (
              <CameraView
                key={img.id}
                item={img}
                z={rank.get(img.id)}
                selected={selected === img.id || picked.has(img.id)}
                startOn={cameraStart === img.id}
                onSnap={(file) => snapFrom(img, file)}
                share={viewers > 1}
                remoteAt={frames[img.id]}
                frameUrl={`/api/canvases/${encodeURIComponent(canvasId)}/camera/${img.id}/frame`}
                onFrame={(jpeg) => fetch(`/api/canvases/${encodeURIComponent(canvasId)}/camera/${img.id}/frame?client=${clientId}`, { method: "POST", headers: { "content-type": "image/jpeg" }, body: jpeg }).then(() => {})}
                onResize={(e) => startVideoResize(img.id, e)}
              />
            ))}
          {images
            .filter((img) => img.doc)
            .map((img) => {
              const reader = (inPanel: boolean) => (
              <PdfReader
                key={img.id}
                item={inPanel ? { ...img, collapsed: false } : unfolded(img)}
                inPanel={inPanel}
                onPanel={() => (inPanel ? setMaxed(null) : openPanel(img.id))}
                page={docPage(img.id)}
                zoom={inPanel ? 1 : view.scale}
                z={rank.get(img.id)}
                selected={selected === img.id || picked.has(img.id)}
                onPage={(n) => turnTo(img.id, n)}
                onResize={(e) => startVideoResize(img.id, e)}
                onSelectText={(text, rect, at) => setPdfSel(text && rect && at ? { imageId: img.id, text, rect, at } : null)}
                onBox={inPanel && !viewOnly ? (at, screen) => setPdfBox({ img, at, ...screen }) : undefined}
                boxHeld={pdfBox?.img.id === img.id && !pdfBox.area}
                boxes={inPanel ? items.flatMap((r) => {
                  const pg = r.kind === "region" && !r.hidden ? byId.get(r.imageId) : undefined;
                  if (r.kind !== "region" || pg?.kind !== "image" || pg.hidden || pg.pdf?.doc !== img.id) return [];
                  return [{ id: r.id, page: pg.pdf.page, x: r.rect.x / pg.naturalW, y: r.rect.y / pg.naturalH, w: r.rect.w / pg.naturalW, h: r.rect.h / pg.naturalH }];
                }) : undefined}
                onMap={() => void mapIt(img)}
                mapped={outlines.some((m) => m.sourceId === img.id && !m.under)}
                references={docRefs[img.id]}
                onAddLink={viewOnly ? undefined : (url) => startFrom(url, besideAsked(img, img.h), img.id).then(() => {})}
                loadAlso={() => api.docAlsoCited(img.id).then((r) => r.also)}
              />
              );
              // Read in the panel: its place on the canvas marked, the PDF itself in the panel.
              if (maxed === img.id)
                return (
                  <Fragment key={img.id}>
                    <PanelSpot x={img.x} y={img.y} w={img.w} h={img.h + PAGER_BAR} z={rank.get(img.id)} title={img.doc!.title} onGrab={viewOnly ? undefined : (e) => startMove(img.id, e)} />
                    <MaxPage title={img.doc!.title} onRestore={() => setMaxed(null)}>
                      {reader(true)}
                    </MaxPage>
                  </Fragment>
                );
              // Far out: its page as a picture, nothing else built.
              if (iconic && !img.collapsed && !miniOf.has(img.id))
                return footprint(img.id, { "data-image-id": img.id }, { x: img.x, y: img.y, w: img.w, h: img.h + PAGER_BAR }, img.doc!.title || img.name, img.asset ? assetUrl(img.asset) : undefined);
              return asMiniRoot(img.id, `mini-doc-${img.id}`, reader(false));
            })}
          {images.filter((img) => !img.video && !img.doc && !img.camera).map((img) => asMiniRoot(img.id, `mini-img-${img.id}`, (
            <Fragment key={img.id}>
            <img
              ref={(el) => {
                imgRefs.current[img.id] = el;
              }}
              src={assetUrl(img.asset)}
              alt={img.name}
              draggable={false}
              data-image-id={img.id}
              className={`source-image ${selected === img.id || picked.has(img.id) ? "selected" : ""} ${link && link.from !== img.id ? "link-target" : ""}`}
              // A collapsed image stays loaded (retry reads its pixels) but out of view. A turned one is
              // drawn at its own proportions and turned about its middle, filling its footprint.
              style={{ ...turnedStyle(img), display: img.collapsed && !liveMini.has(img.id) ? "none" : undefined, zIndex: rank.get(img.id) }}
              onPointerDown={(e) => {
                // Holding Space, the event bubbles to the stage, which pans. So does a finger, unless the picture's box button is on.
                if (e.button !== 0 || panning) return;
                e.stopPropagation();
                if (e.pointerType === "touch" && boxArmed !== img.id) return fingerPan(e);
                const p = toWorld(e.clientX, e.clientY);
                setDraft({ imageId: img.id, start: p, end: p });
                stageRef.current?.setPointerCapture(e.pointerId);
              }}
            />
            {img.pdf && !img.collapsed && (
              // A page taken out resizes like a PDF or a video: its right edge, or the grip at its corner.
              <div className="page-resize" style={{ left: img.x, top: img.y, width: img.w, height: img.h, zIndex: (rank.get(img.id) ?? 0) + 1 }}>
                <div className="video-resize" title="Drag to make this page bigger or smaller" onPointerDown={(e) => startVideoResize(img.id, e)} />
                <div className="video-resize-grip" title="Drag to make this page bigger or smaller" onPointerDown={(e) => startVideoResize(img.id, e)} />
              </div>
            )}
            </Fragment>
          )))}
          {images.filter((img) => img.pdf).map((img) => asMiniRoot(img.id, `mini-pdf-${img.id}`,
            <PdfPage
              key={`pdf-${img.id}`}
              img={unfolded(img)}
              zoom={view.scale}
              z={rank.get(img.id)}
              onSelectText={(text, rect) => setPdfSel(text && rect ? { imageId: img.id, text, rect } : null)}
              docFile={(() => {
                const d = img.pdf!.doc ? byId.get(img.pdf!.doc) : undefined;
                return d?.kind === "image" && d.doc && !d.hidden ? d.doc.file : undefined;
              })()}
              onDocPage={img.pdf!.doc ? (n) => (turnTo(img.pdf!.doc!, n), follow(img.pdf!.doc!)) : undefined}
            />,
          ))}
          {/* A collapsed image's miniature: itself and what's on it, small, under its bar. */}
          {images.filter((img) => folding(img)).map((img) => (
            <div
              key={`image-fold-${img.id}`}
              className="card-item image-folded"
              style={{ left: img.x, top: img.y, width: foldedW(img), height: foldedH(img), zIndex: rank.get(img.id) }}
              onPointerDown={(e) => startMove(img.id, e)}
            />
          ))}
          {images.filter((img) => folding(img)).map((img) => (
            <div
              key={`image-mini-${img.id}`}
              className="image-mini"
              style={{ left: img.x + FOLD_PAD, top: img.y + FOLD_HEAD, zIndex: (rank.get(img.id) ?? 0) + 1 }}
              title={`${cardsBelow(img.id)} ${cardsBelow(img.id) === 1 ? "card" : "cards"} folded; zoom in to see them`}
              onPointerDown={(e) => startMove(img.id, e)}
            >
              <Miniature
                of={img.id}
                stage={stageRef}
                version={miniRoots.get(img.id)!}
                live={liveMini.has(img.id)}
                shot={miniShots.current.get(img.id)}
                onShot={(shot) => {
                  const sig = miniRoots.get(img.id);
                  if (!sig) return;
                  miniShots.current.set(img.id, { ...shot, sig });
                  setShotTaken((n) => n + 1);
                }}
                onSize={(w, h) => sizeMini(img.id, w, h)}
                wordless={view.scale <= 1}
                onLabel={peekAt(img.id)}
              />
            </div>
          ))}
          {images.filter((img) => folding(img) || view.scale >= GRIPLESS).map((img) => (
            <div
              key={`grip-${img.id}`}
              className={`image-grip${folding(img) ? " folded" : ""}${folding(img) && miniPeek?.of === img.id ? " peeking" : ""}`}
              data-image-id={img.id}
              // Same size on screen at any zoom: it's the only handle an image has.
              style={
                folding(img)
                  ? // Collapsed: inside its rectangle, at the canvas's scale, like a collapsed card's head.
                    { left: img.x + FOLD_PAD, top: img.y + 8, width: foldedW(img) - 2 * FOLD_PAD, zIndex: (rank.get(img.id) ?? 0) + 1 }
                  : {
                      left: img.x,
                      top: img.y - GRIP / view.scale,
                      width: img.w * view.scale,
                      transform: `scale(${1 / view.scale})`,
                      transformOrigin: "0 0",
                      zIndex: rank.get(img.id),
                    }
              }
              title="Drag to move this image with its boxes and explanations"
              onPointerDown={(e) => {
                if ((e.target as HTMLElement).closest("button")) return;
                startMove(img.id, e);
              }}
            >
              <button
                type="button"
                className="fold-btn"
                aria-expanded={!img.collapsed}
                title={img.collapsed ? "Expand this image and its explanations" : "Collapse this image and everything on it"}
                onClick={() => toggleCollapse(img.id)}
              >
                {img.collapsed ? "▸" : "▾"}
              </button>
              {folding(img) && miniPeek?.of === img.id && <span className="image-name peek">{miniPeek.label}</span>}
              {/* Where it's from: the icon goes there; the words are the grip, like the rest of the bar (a
                  finger on the title moves the box, which is what a finger on it is most often for). No handle of
                  its own: the whole bar moves it, as a card's head does. */}
              {(() => {
                const href = img.doc
                  ? img.doc.url
                  : img.pdf && !(img.pdf.doc && byId.has(img.pdf.doc))
                    ? `${img.pdf.url}#page=${img.pdf.page}`
                    : img.source
                      ? img.source.url
                      : img.video && !img.moment && !img.video.videoId.startsWith("saseo-")
                        ? `https://www.youtube.com/watch?v=${img.video.videoId}`
                        : undefined;
                return href ? (
                  <a className="grip-link" href={href} target="_blank" rel="noreferrer" title="Open the original" aria-label="Open the original" onPointerDown={(e) => e.stopPropagation()}>
                    <i className="bi bi-box-arrow-up-right" aria-hidden />
                  </a>
                ) : null;
              })()}{" "}
              {img.doc ? (
                <>
                  {/* Read in the panel: with the other tools on the left, before the title, where a card keeps the same button. */}
                  {!img.collapsed && (
                    <button
                      type="button"
                      className={`link max-btn grip-panel${maxed === img.id ? " on" : ""}`}
                      onClick={() => (maxed === img.id ? setMaxed(null) : openPanel(img.id))}
                      title={maxed === img.id ? "Close the panel (Esc)" : "Read this PDF in the panel"}
                      aria-label={maxed === img.id ? "Close the panel" : "Read in the panel"}
                    >
                      <i className={`bi ${maxed === img.id ? "bi-layout-sidebar-inset" : "bi-layout-sidebar"}`} aria-hidden />
                    </button>
                  )}
                  <span className="image-name" title={img.doc.title}>
                    {withMath(img.doc.title)} · {img.doc.pages} pages
                  </span>
                </>
              ) : img.pdf?.doc && byId.has(img.pdf.doc) ? (
                // A page taken out is also a bookmark: it takes the PDF back to this page.
                <>
                  <button
                    type="button"
                    className={`resume-btn${view.scale < 1 ? " icon-only" : ""}`}
                    title={`Back to the PDF, open at page ${img.pdf.page}`}
                    aria-label={`Back to the PDF, open at page ${img.pdf.page}`}
                    onClick={() => {
                      turnTo(img.pdf!.doc!, img.pdf!.page);
                      focusOn(img.pdf!.doc!);
                    }}
                  >
                    {/* Zoomed out, the bar has no room for words: the page-from-a-document icon alone. */}
                    {view.scale < 1 ? <i className="bi bi-file-earmark-break" aria-hidden /> : <>↩ p.{img.pdf.page}</>}
                  </button>{" "}
                  <span className="image-name" title={img.pdf.title}>
                    {withMath(img.pdf.title)}
                  </span>
                </>
              ) : img.pdf ? (
                <span className="image-name" title={img.pdf.title}>
                  p.{img.pdf.page} of {img.pdf.pages} · {withMath(img.pdf.title)}
                </span>
              ) : img.source ? (
                <span className="image-name" title={img.source.title}>
                  arXiv {img.source.id} · p.{img.source.page} · {withMath(img.source.title)}
                </span>
              ) : img.moment ? (
                // A moment is also a bookmark: ▶ takes the video back here.
                <>
                  <button type="button" className="resume-btn" title="Back to the video, playing from this moment" onClick={() => resume(img.moment!)}>
                    ▶ {clock(img.moment.t)}
                  </button>{" "}
                  <span className="image-name" title={img.moment.title}>
                    {withMath(img.moment.title)}
                  </span>
                </>
              ) : img.video && !img.collapsed && !img.camera && !img.moment ? (
                <>
                  {/* Watch in the panel: where a PDF and a card keep the same button. */}
                  <button
                    type="button"
                    className={`link max-btn grip-panel${maxed === img.id ? " on" : ""}`}
                    onClick={() => (maxed === img.id ? setMaxed(null) : openPanel(img.id))}
                    title={maxed === img.id ? "Close the panel (Esc)" : "Watch this video in the panel"}
                    aria-label={maxed === img.id ? "Close the panel" : "Watch in the panel"}
                  >
                    <i className={`bi ${maxed === img.id ? "bi-layout-sidebar-inset" : "bi-layout-sidebar"}`} aria-hidden />
                  </button>
                  <span className="image-name" title={img.video.title}>
                    ▶ {img.video.title}
                    {img.video.channel && !img.video.videoId.startsWith("saseo-") ? ` · ${img.video.channel}` : ""}
                  </span>
                </>
              ) : img.video && img.video.videoId.startsWith("saseo-") ? (
                // Saseo's own: there's no YouTube page to go to.
                <span className="image-name" title={img.video.title}>▶ {img.video.title}</span>
              ) : img.video ? (
                <span className="image-name" title={img.video.title}>
                  ▶ {img.video.title}
                  {img.video.channel ? ` · ${img.video.channel}` : ""}
                </span>
              ) : (
                // A long name (a phone's file name) shortens with "…", so the buttons after it stay in reach.
                <span className="image-name" title={img.topic ?? img.name}>
                  {img.topic ?? img.name}
                </span>
              )}
              {/* As on a PDF: by a finger, a drag on a picture moves the canvas; this makes the next drag draw a box. */}
              {!img.camera && !img.video && !img.doc && !viewOnly && !img.collapsed && (
                <button
                  type="button"
                  className={`icon-btn doc-box-btn image-box-btn${boxArmed === img.id ? " on" : ""}`}
                  onClick={() => setBoxArmed(boxArmed === img.id ? null : img.id)}
                  title={boxArmed === img.id ? "Drag on the picture to box part of it (press again to stop)" : "Box part of the picture"}
                  aria-label="Box part of the picture"
                  aria-pressed={boxArmed === img.id}
                >
                  <i className="bi bi-bounding-box" aria-hidden />
                </button>
              )}
              {/* A photo taken sideways: turn it, and its boxes turn with it. */}
              {!img.camera && !img.video && !img.doc && !viewOnly && !img.collapsed && (
                <span className="image-turn">
                  <button type="button" title="Turn the picture to the left" aria-label="Turn left" onClick={() => api.rotateImage(img.id, -1).then(refresh, (e) => setError(`Couldn't turn the picture: ${e}`))}>
                    ↺
                  </button>
                  <button type="button" title="Turn the picture to the right" aria-label="Turn right" onClick={() => api.rotateImage(img.id, 1).then(refresh, (e) => setError(`Couldn't turn the picture: ${e}`))}>
                    ↻
                  </button>
                </span>
              )}
              {img.camera ? (
                <CloseButton onClick={() => remove(img.id, "close the camera")} label="Close the camera" title="Close the camera (Ctrl+Z brings it back)" className="camera-close" />
              ) : (
                !viewOnly && (
                  // In the title line, above the picture: clear of the circle on its edge and of what's drawn on it.
                  <ActionButton
                    kind="remove"
                    className="image-close"
                    title={img.video ? "Remove this video (Ctrl+Z brings it back)" : "Remove this image and everything on it (Ctrl+Z brings it back)"}
                    label={img.video ? "Remove this video" : "Remove this image"}
                    onClick={() => remove(img.id, img.video ? "remove video" : "remove image")}
                  />
                )
              )}
            </div>
          ))}
          {/* The circle on a slide's right edge: drag it to another slide or a card to ask how they relate. */}
          {images.filter((img) => !img.collapsed && !img.camera).map((img) => (
            <div
              key={`port-${img.id}`}
              className="port image-port port-right"
              title="Drag to another slide or card to ask how they are related"
              // Centered on the edge point; drawn after the image at the same level, so on top of it.
              style={{ left: img.x + img.w, top: img.y + 28, zIndex: rank.get(img.id) }}
              onPointerDown={(e) => startLink(img.id, "right", e)}
            />
          ))}


          {[...visibleRegions, ...regions.filter((r) => liveMini.has(miniOf.get(r.id) ?? ""))].map((r) => inMini(r.id, (() => {
            const w = regionWorld(r);
            if (!w) return null;
            const card = cards.find((c) => c.parentId === r.id);
            const lit = hover === r.id || (card && hover === card.id);
            return (
              <div
                key={r.id}
                data-region-id={r.id}
                // On a figure in a card, taps and drags go to the figure, which boxes itself.
                className={`region${lit ? " lit" : ""}${r.figure ? " on-figure" : ""}`}
                // Boxes stack with their image.
                style={{ left: w.x, top: w.y, width: w.w, height: w.h, zIndex: (rank.get(r.imageId) ?? 0) + (byId.get(r.imageId)?.kind === "card" ? 1 : 0) }}
                onPointerEnter={() => setHover(r.id)}
                onPointerLeave={() => setHover(null)}
                onPointerDown={(e) => {
                  // A new box can start inside an earlier one (by a finger, with the picture's box button on).
                  if (e.button !== 0 || panning) return;
                  e.stopPropagation();
                  if (e.pointerType === "touch" && boxArmed !== r.imageId) return fingerPan(e);
                  const p = toWorld(e.clientX, e.clientY);
                  setDraft({ imageId: r.imageId, start: p, end: p });
                  stageRef.current?.setPointerCapture(e.pointerId);
                }}
              >
                {lit && (
                  <ActionButton
                    kind="remove"
                    className="region-remove"
                    title="Remove this box and its explanations (Ctrl+Z brings it back)"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => remove(r.id, "remove box")}
                  />
                )}
              </div>
            );
          })()))}

          {marquee && (
            <div
              className="marquee"
              style={{
                left: Math.min(marquee.start.x, marquee.end.x),
                top: Math.min(marquee.start.y, marquee.end.y),
                width: Math.abs(marquee.end.x - marquee.start.x),
                height: Math.abs(marquee.end.y - marquee.start.y),
                borderWidth: 1.5 / view.scale,
              }}
            />
          )}
          {(link ?? relAsk?.line) && (
            <svg className="connectors link-preview">
              <path d={`M${(link ?? relAsk!.line).start.x} ${(link ?? relAsk!.line).start.y} L${(link ?? relAsk!.line).end.x} ${(link ?? relAsk!.line).end.y}`} className="connector relation lit" />
            </svg>
          )}

          {expected.map((p) => (
            <Fragment key={p.key}>
              {p.box && <div className="region sending" style={{ left: p.box.x, top: p.box.y, width: p.box.w, height: p.box.h, zIndex: 99999 }} />}
              {/* No wider than what's left of the screen to its right, so it isn't cut off on a phone. */}
              <div className="ghost-card" style={{ left: p.x, top: p.y, width: Math.max(240, Math.min(CARD_WIDTH, ((stageRef.current?.clientWidth ?? innerWidth) - 16 - view.x) / view.scale - p.x)) }}>
                <span className="spinner" />
                {p.text ?? (p.label ? <>Explaining “{p.label.length > 60 ? `${p.label.slice(0, 60)}…` : p.label}”…</> : "Reading the box you drew…")}
              </div>
            </Fragment>
          ))}

          {peek &&
            (() => {
              const img = byId.get(peek.imageId);
              if (img?.kind !== "image" || img.collapsed) return null;
              const r = shownRect(peek.rect, img);
              return <div className="region peek" style={{ left: img.x + r.x, top: img.y + r.y, width: r.w, height: r.h, zIndex: 99999 }} />;
            })()}

          {/* A box drawn on a PDF on the canvas stays drawn while what to do with it is chosen. */}
          {pdfBox?.area && <div className="region drafting pdf-box-held" style={{ left: pdfBox.area.x0, top: pdfBox.area.y0, width: pdfBox.area.x1 - pdfBox.area.x0, height: pdfBox.area.y1 - pdfBox.area.y0, zIndex: 99998 }} />}
          {boxAsk && (() => {
            const img = byId.get(boxAsk.imageId);
            if (img?.kind !== "image") return null;
            const a = boxAsk.area;
            const go = (look: boolean) => (setBoxAsk(null), void explainArea(img, a, undefined, look));
            const ask = (q: string) => (setBoxAsk(null), void explainArea(img, a, undefined, false, q));
            return (
              <>
                <div className="region drafting" style={{ left: a.x0, top: a.y0, width: a.x1 - a.x0, height: a.y1 - a.y0, zIndex: 99998 }} />
                <div
                  className="box-ask"
                  style={{ left: a.x0, top: a.y1 + 8, zIndex: 99999, transform: `scale(${1 / view.scale})`, transformOrigin: "0 0" }}
                  onPointerDown={(e) => e.stopPropagation()}
                  onKeyDown={(e) => e.key === "Escape" && setBoxAsk(null)}
                >
                  {boxAsk.asking === undefined ? (
                    <>
                      <button type="button" autoFocus onClick={() => go(false)} title="Explain what's in the box">
                        Explain this
                      </button>
                      <button type="button" className="secondary" onClick={() => go(true)} title="Read the work in the box: what you're doing, what it's called, and where to read more">
                        Look at my work
                      </button>
                      <button type="button" className="secondary" onClick={() => setBoxAsk({ ...boxAsk, asking: "" })} title="Ask your own question about what's in the box">
                        Ask…
                      </button>
                    </>
                  ) : (
                    <form
                      className="box-ask-form"
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (boxAsk.asking?.trim()) ask(boxAsk.asking.trim());
                      }}
                    >
                      <input
                        autoFocus
                        value={boxAsk.asking}
                        onChange={(e) => setBoxAsk({ ...boxAsk, asking: e.target.value })}
                        placeholder="Ask about what's in the box"
                        aria-label="Your question about the box"
                      />
                      <button type="submit" disabled={!boxAsk.asking?.trim()}>
                        Ask
                      </button>
                    </form>
                  )}
                  <CloseButton onClick={() => setBoxAsk(null)} label="Cancel" />
                </div>
              </>
            );
          })()}
          {draftRect && (
            // Above everything while drawing, or the image it's drawn on hides it.
            <div className="region drafting" style={{ left: draftRect.x, top: draftRect.y, width: draftRect.w, height: draftRect.h, zIndex: 99999 }} />
          )}

          {[...visibleCards.map((c) => ({ c, copy: false })), ...miniCards].map(({ c, copy }) => inMini(copy ? c.id + "~copy" : c.id,
            <Card
              key={c.id}
              card={copy || maxed === c.id ? { ...c, collapsed: false } : miniOf.has(c.id) || !miniRoots.has(c.id) ? c : { ...c, w: roomW(c) }}
              copy={copy}
              miniature={!copy && miniRoots.has(c.id) ? <Miniature
                  of={c.id}
                  stage={stageRef}
                  version={miniRoots.get(c.id)!}
                  live={liveMini.has(c.id)}
                  shot={miniShots.current.get(c.id)}
                  onShot={(shot) => {
                    const sig = miniRoots.get(c.id);
                    if (!sig) return;
                    miniShots.current.set(c.id, { ...shot, sig });
                    setShotTaken((n) => n + 1);
                  }}
                  wordless={view.scale <= 1} onSize={(w, h) => sizeMini(c.id, w, h)} onLabel={peekAt(c.id)} /> : undefined}
              peek={!copy && miniPeek?.of === c.id ? miniPeek.label : undefined}
              foldedCount={c.collapsed ? cardsBelow(c.id) : 0}
              onToggleCollapse={() => toggleCollapse(c.id)}
              lit={hover === c.id || hover === c.parentId || goalLit.has(c.id) || atLineEnd(c.id)}
              onHover={(on) => setHover(on ? c.id : null)}
              onHeight={(h) => {
                if (copy) return void (copyHeights.current[c.id] = h);
                setHeights((all) => (all[c.id] === h ? all : { ...all, [c.id]: h }));
                keepCardHeight(c, h);
              }}
              onDescend={(text, context, clientY, piece, clientX) => descend(c, text, context, cardWorldY(c.id, clientY), piece, clientX === undefined ? undefined : toWorld(clientX, clientY).x)}
              onHighlights={!viewOnly ? (h) => void setHighlights(c, h) : undefined}
              onNoteOn={!viewOnly ? (words, piece, clientY) => noteOnWords(c, words, piece, clientY) : undefined}
              onDefine={!viewOnly ? (text, context, piece) => define(c, text, context, piece) : undefined}
              glossary={glossary}
              onRetry={() => retry(c)}
              onRedo={(how, said, asks, thinking) => redoCard(c, how, said, asks, thinking)}
              onSwitchForm={(form) => void switchForm(c, form)}
              onReshape={() => api.reshape(c.id).then(refresh, (e) => setError(`Couldn't draw its shapes: ${e}`))}
              onAnswer={(text, again) => answer(c, text, again)}
              onFocus={follow}
              onVersionBack={(n) => api.versionBack(c.id, n).then(refresh, (e) => setError(`Couldn't bring that back: ${e}`))}
              onObjectBack={() => api.objectBack(c.id).then(refresh, (e) => setError(`Couldn't bring that back: ${e}`))}
              references={c.origin?.kind === "page" && c.origin.doc ? docRefs[c.origin.doc] : undefined}
              onDocPage={c.origin?.kind === "page" && c.origin.doc ? (page) => (turnTo((c.origin as { doc: string }).doc, page), follow((c.origin as { doc: string }).doc)) : undefined}
              onRepairPicture={role === "viewer" ? undefined : (view, error, knobs) => api.repairPicture(c.id, view, error, knobs).then((r) => !r.already, () => false)}
              onSplitCluster={role === "viewer" ? undefined : (group) => api.splitCluster(c.id, group).then(() => {}, (e) => setError(`Couldn't split that group: ${e instanceof Error ? e.message : e}`))}
              onAddPaper={(paper) => startFrom(paperLink(paper), besideAsked(c, cardHeight(c)), c.id).then(() => {})}
              onAddLink={(url) => startFrom(url, besideAsked(c, cardHeight(c)), c.id).then(() => {})}
              onPlayVideo={(videoId, url) => playOnCanvas(c, videoId, url)}
              onOpenGlossary={viewOnly ? undefined : openGlossary}
              onFigureBox={viewOnly ? undefined : (figure, rect, _el, how) => void explainFigureArea(c, figure, rect, how)}
              onPlaceImage={async (asset, name) => {
                const blob = await fetch(assetUrl(asset)).then((r) => (r.ok ? r.blob() : Promise.reject(new Error(`HTTP ${r.status}`))));
                const x = c.x + c.w + GAP;
                await placeImage(new File([blob], name.slice(0, 80) || "picture", { type: blob.type }), { x, y: slotY(x, c.y) });
              }}
              onOpenNotebook={() => setNotebook({ id: c.id, autoRun: false })}
              onAsk={async (text) => {
                try {
                  await api.chat(c.id, text);
                  await refresh();
                } catch (e) {
                  setError(`Couldn't send: ${e}`);
                }
              }}
              onStop={() => api.stopChat(c.id).then(refresh, (e) => setError(`Couldn't stop: ${e}`))}
              onChatRetry={() => api.retryChat(c.id).then(refresh, (e) => setError(`Couldn't retry: ${e}`))}
              onChatEdit={(index, text) => api.editChat(c.id, index, text).then(refresh, (e) => setError(`Couldn't send: ${e}`))}
              openedWorking={cards.some((k) => k.parentId === c.id && k.branch === "part" && isPending(k))}
              onGrab={(e) => (!copy && maxed === c.id ? undefined : startMove(c.id, e))}
              onSpotGrab={copy || viewOnly ? undefined : (e) => startMove(c.id, e)}
              maximized={!copy && maxed === c.id}
              spotH={drawnHeight(c)}
              onMaximize={copy ? undefined : () => (maxed === c.id ? setMaxed(null) : openPanel(c.id))}
              farOut={farOut && !(!copy && maxed === c.id)}
              bare={!copy && (iconic || (maxed !== c.id && away({ x: c.x, y: c.y, w: c.w, h: cardHeight(c) }))) && !c.collapsed && !miniOf.has(c.id) ? { h: cardHeight(c) } : undefined}
              onResize={(e) => startResize(c.id, e)}
              resizeArmed={resizeArmed === c.id}
              onPortDown={(side, e) => startLink(c.id, side, e)}
              onBookmark={() => bookmark(c)}
              onTint={(t) => tint(c, t)}
              onMap={c.origin?.kind === "page" && !c.origin.doc && c.pageText ? () => void mapIt(c) : undefined}
              mapped={outlines.some((m) => m.sourceId === c.id)}
              {...(c.gdoc
                ? {
                    onGdocCheck: () => api.gdocCheck(c.id).then((r) => (r.changed ? refresh() : undefined)),
                    onGdocDraft: (ask: string) => api.gdocDraft(c.id, ask),
                    onGdocWrite: (after: string, text: string) => api.gdocWrite(c.id, after, text).then(refresh),
                  }
                : {})}
              linking={!!link && link.from !== c.id}
              relatesNames={c.relates?.map((id, k) => {
                const end = relEnd(id);
                const box = mapBox(byId.get(end.id), end.node);
                if (box) return box.name;
                const s = byId.get(id);
                return s?.kind === "card" ? (s.subject ?? "this") : s?.kind === "image" ? (s.topic ?? s.name) : (c.relatesNames?.[k] ?? "a removed card");
              })}
              moving={drag?.ids.includes(c.id) ?? false}
              z={rank.get(c.id) ?? 0}
              selected={selected === c.id || picked.has(c.id)}
              lookImage={c.lookImage ? (byId.get(c.lookImage) as ImageItem | undefined) : undefined}
              onPeek={setPeek}
              onGrow={(r) => api.extend(c.id, r).then(({ ext }) => (grewStep(c.id, ext.id), refresh()), (e) => setError(`Couldn't grow that: ${e}`))}
              onCheck={viewOnly || copy ? undefined : (id, action) => api.check(c.id, id, action).then(refresh, (e) => setError(`Couldn't do that: ${e}`))}
              onUngrow={(extId) => api.unextend(c.id, extId).then(({ taken }) => (ungrewStep(c.id, extId, taken), refresh()), (e) => setError(`Couldn't take that away: ${e}`))}
              onRetrySections={viewOnly ? undefined : () => void api.sections(c.id).then(refresh, (e) => setError(`Couldn't draw those sections again: ${e}`))}
              explained={explainedIn.get(c.id) ?? NONE}
              explaining={explainingIn.get(c.id) ?? NONE}
              childStages={childStages.get(c.id) ?? NO_STAGES}
              onRemove={() => remove(c.id, `remove “${(c.subject ?? "card").slice(0, 30)}”`)}
            />,
          ))}
        </div>
      </div>
      {docGloss &&
        createPortal(
          <div className="gloss-pop doc-gloss" role="dialog" aria-label={`What “${docGloss.text}” means`} style={{ left: Math.min(docGloss.left, innerWidth - 340), top: docGloss.top }}>
            <b>{withMath(docGloss.text)}</b>
            {docGloss.means ? <p>{withMath(docGloss.means)}</p> : docGloss.failed ? <p className="fail small">Couldn't define it just now. Try again?</p> : <p className="muted"><span className="spinner" /> Defining it…</p>}
            {docGloss.means &&
              (viewOnly ? (
                <span className="muted small">In the glossary</span>
              ) : (
                <button type="button" className="link small gloss-open" onClick={() => (openGlossary(docGloss.text), setDocGloss(null))}>
                  In the glossary
                </button>
              ))}
          </div>,
          document.body,
        )}
      {pdfBox &&
        createPortal(
          <div
            className="pdf-sel pdf-box-menu"
            style={{ left: pdfBox.left, top: pdfBox.top }}
            // All of it on screen: one ending near the bottom moves up till it fits.
            ref={(el) => {
              if (!el) return;
              keepOnScreen(el);
              const h = el.offsetHeight;
              el.style.top = `${Math.max(8, Math.min(pdfBox.top, innerHeight - h - 8))}px`;
            }}
          >
            <GrowMenu
              // On a touch screen its question box waits to be tapped: focused, the keyboard would cover the menu.
              autoFocus={!window.matchMedia?.("(pointer: coarse)").matches}
              // A shape picked: the box is explained, and the shape grows from that, about what's in the box.
              onGrow={(r) => {
                if (!r.shape) return;
                const { img, at } = pdfBox;
                setPdfBox(null);
                void explainInDoc(img, at, "", undefined, { shape: r.shape, said: r.said ?? r.shape });
              }}
              onAsk={(q) => {
                const { img, at } = pdfBox;
                setPdfBox(null);
                void explainInDoc(img, at, "", q);
              }}
              lead={
                <button
                  type="button"
                  role="menuitem"
                  title="Explain what's in the box on a card of its own"
                  onClick={() => {
                    const { img, at } = pdfBox;
                    setPdfBox(null);
                    void explainInDoc(img, at, "");
                  }}
                >
                  <AddCardIcon />
                  Explain
                </button>
              }
            />
          </div>,
          document.body,
        )}
      {maxed && (expected.length > 0 || doneNotice) &&
        createPortal(
          <div className="panel-notice" role="status">
            {expected.length ? (
              expected.map((p) => (
                <span key={p.key} className="panel-notice-one">
                  <span className="spinner" />
                  {p.text ?? (p.label ? <>Explaining “{p.label.length > 60 ? `${p.label.slice(0, 60)}…` : p.label}”…</> : "Reading the box you drew…")}
                </span>
              ))
            ) : (
              <span className="panel-notice-one">Done: it's on the canvas.</span>
            )}
          </div>,
          document.body,
        )}
      {/* On the page itself, not in the canvas's layer: the side panel is above that, and a PDF read there selects too. */}
      {pdfSel && createPortal(
        <div ref={pdfSelBox} className={`pdf-sel${pdfSelMoving ? " moving" : ""}`} style={{ left: pdfSel.rect.left, top: pdfSelTop(pdfSel.rect) }} onMouseDown={(e) => e.preventDefault()}>
          {/* A reference: what the reader wants is the work it points to. */}
          {pdfRef?.text === pdfSel.text &&
            pdfRef.entries.map((r, i) => {
              const img = byId.get(pdfSel.imageId);
              return (
                <div key={i} className="pdf-ref">
                  <span className="pdf-ref-entry" title={r.entry}>
                    {r.n ? <strong>[{r.n}] </strong> : null}
                    <EntryText entry={r.entry} />
                  </span>
                  <RefWay
                    entry={r.entry}
                    href={r.href}
                    from={img?.kind === "image" ? (img.pdf?.doc ?? img.id) : undefined}
                    onRead={
                      img?.kind === "image"
                        ? (to) => {
                            setPdfSel(null);
                            window.getSelection()?.removeAllRanges();
                            return startFrom(to, besideAsked(img, img.h), img.id).then(() => {}, () => {});
                          }
                        : undefined
                    }
                  />
                </div>
              );
            })}
          <button
            type="button"
            className="descend pdf-explain"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              const img = byId.get(pdfSel.imageId);
              const s = pdfSel;
              setPdfSel(null);
              window.getSelection()?.removeAllRanges();
              if (img?.kind !== "image") return;
              // Selected in the whole PDF: explained on its page, taken out (or already out), as if selected there.
              if (img.doc && s.at) return void explainInDoc(img, s.at, s.text);
              const a = toWorld(s.rect.left, s.rect.top);
              const b = toWorld(s.rect.right, s.rect.bottom);
              void explainArea(img, { x0: a.x - 4, y0: a.y - 4, x1: b.x + 4, y1: b.y + 4 }, s.text);
            }}
          >
            Explain “{pdfSel.text.length > 60 ? `${pdfSel.text.slice(0, 60)}…` : pdfSel.text}”
          </button>
          {(() => {
            // The reader's own, in the whole PDF: highlight the words (or take it off), or leave a note about them.
            const img = byId.get(pdfSel.imageId);
            const at = pdfSel.at;
            if (viewOnly || img?.kind !== "image" || !img.doc || !at) return null;
            const same = (t: string) => t.replace(/\s+/g, " ").trim().toLowerCase();
            const lit = (img.highlights ?? []).find((h) => h.page === at.page && same(h.text).includes(same(pdfSel.text)));
            const done = () => (setPdfSel(null), window.getSelection()?.removeAllRanges());
            return (
              <>
                <button
                  type="button"
                  className="descend secondary descend-mine"
                  title="What these words mean, as they're used here: kept in the canvas's glossary"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    const text = pdfSel.text.replace(/\s+/g, " ").trim().slice(0, 300);
                    // The words around them on the page, so they're defined as this PDF uses them.
                    const context = wordsAround(text);
                    const spot = { text, left: pdfSel.rect.left, top: pdfSel.rect.bottom + 8 };
                    setDocGloss(spot);
                    api.defineDoc(img.id, text, context).then(
                      ({ means }) => (setDocGloss((g) => (g?.text === text ? { ...spot, means } : g)), void refresh()),
                      () => setDocGloss((g) => (g?.text === text ? { ...spot, failed: true } : g)),
                    );
                    done();
                  }}
                >
                  <DefineIcon /> Define
                </button>
                {at.boxes.length > 0 && (
                  <button
                    type="button"
                    className="descend secondary descend-mine"
                    title={lit ? "Take the highlight off these words" : "Highlight these words, for yourself"}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      const all = img.highlights ?? [];
                      void setDocHighlights(img, lit ? all.filter((h) => h !== lit) : [...all, { page: at.page, text: pdfSel.text.slice(0, 4000), boxes: at.boxes }]);
                      done();
                    }}
                  >
                    <HighlightIcon /> {lit ? "Remove highlight" : "Highlight"}
                  </button>
                )}
                <button
                  type="button"
                  className="descend secondary descend-mine"
                  title="Leave a note about these words"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    noteOnDoc(img, pdfSel.text.slice(0, 2000), pdfSel.rect.top);
                    done();
                  }}
                >
                  <NoteIcon /> Note
                </button>
              </>
            );
          })()}
          {/* Not explained: the paper these words cite, found and added. For when they weren't taken for a reference. */}
          <button
            type="button"
            className="descend secondary pdf-find"
            title="Don't explain: find the paper this cites and add it"
            aria-label="Find the paper this cites and add it"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              const img = byId.get(pdfSel.imageId);
              const text = pdfSel.text;
              setPdfSel(null);
              window.getSelection()?.removeAllRanges();
              if (img?.kind === "image") void findAndAdd(img, text);
            }}
          >
            <i className="bi bi-globe2" aria-hidden /> Find it
          </button>
          <PdfAsk
            onAsk={(q) => {
              const img = byId.get(pdfSel.imageId);
              const s = pdfSel;
              setPdfSel(null);
              window.getSelection()?.removeAllRanges();
              if (img?.kind !== "image") return;
              if (img.doc && s.at) return void explainInDoc(img, s.at, s.text, q);
              const a = toWorld(s.rect.left, s.rect.top);
              const b = toWorld(s.rect.right, s.rect.bottom);
              void explainArea(img, { x0: a.x - 4, y0: a.y - 4, x1: b.x + 4, y1: b.y + 4 }, s.text, false, q);
            }}
          />
        </div>,
        document.body,
      )}
      {notebook && byId.get(notebook.id)?.kind === "card" && (
        <OnTop>
        <NotebookPanel
          card={byId.get(notebook.id) as CardItem}
          autoRun={notebook.autoRun}
          onSave={(cells) => api.saveNotebook(notebook.id, cells)}
          onRunRemote={(language, code) => api.runCell(notebook.id, language, code)}
          onRestartRemote={(language) => api.restartCells(notebook.id, language)}
          onShowCard={() => focusOn(notebook.id)}
          onClose={() => setNotebook(null)}
        />
        </OnTop>
      )}
      {calling && <CallBar canvasId={canvasId} onCamera={addCamera} onShow={(id, blink) => {
            if (blink) glideTo(id);
            else focusOn(id);
            if (blink) {
              setBlinking(id);
              setTimeout(() => setBlinking((b) => (b === id ? null : b)), 2600);
            }
          }} serverVoice={!!me.speech?.tts} serverEars={!!me.speech?.stt}
          onChanged={(removed) => {
            if (removed?.length) pushStep({ label: "remove (on the call)", undo: () => api.show(removed), redo: () => api.hide(removed) });
            void refresh();
          }} onPage={(id, n) => {
            turnTo(id, n);
            glideTo(id);
          }} onOpened={(id) => {
            setFocusNext(id);
            void refresh();
          }} onClose={() => setCalling(false)} carried={carried} onFresh={async (text) => {
            // A new canvas, on what they said if anything; this one stays as it is.
            try {
              const c = await canvasesApi.create("");
              if (text) giveTypedStart(c.id, text);
              try {
                sessionStorage.setItem(CALL_CARRY, c.id);
              } catch {}
              navigate(`/c/${c.id}`);
            } catch (e) {
              setError(`Couldn't start a new canvas: ${e}`);
            }
          }} />}
      {reviewing && changes && (
        <OnTop>
        <ChangesPanel
          changes={changes}
          onShow={(c) => focusOn(c.id)}
          onUndo={undoChange}
          onKeep={keepChange}
          onDone={doneReviewing}
        />
        </OnTop>
      )}
      {picked.size > 0 && (
        <div className="picked-bar" role="toolbar">
          <span>
            {picked.size} selected <span className="muted small">· drag one to move them all{/* No Shift on a touch screen (the user, 2026-12-28). */}{window.matchMedia?.("(pointer: coarse)").matches ? "" : " · Shift-drag to add more"}</span>
          </span>
          <button type="button" className="danger" onClick={deletePicked} title="Delete them and what hangs off them (Delete). Undo brings them back.">
            Delete
          </button>
          <button type="button" className="link" onClick={() => setPicked(new Set())}>
            Cancel
          </button>
        </div>
      )}
      {relAsk && <RelationMenu at={relAsk} onPick={relateAs} onCancel={() => setRelAsk(null)} />}
      {shareOpen && (
        <OnTop>
        <ShareDialog
          name={name}
          links={links}
          members={members}
          aiReaders={aiReaders}
          onAddLink={async (r) => {
            await api.addLink(r);
            await refresh();
          }}
          onRemoveLink={async (t) => {
            await api.removeLink(t);
            await refresh();
          }}
          onRemoveMember={async (id) => {
            await api.removeMember(id);
            await refresh();
          }}
          requests={requests}
          onAnswer={async (id, role) => {
            await api.answerRequest(id, role);
            await refresh();
          }}
          onClose={() => setShareOpen(false)}
        />
        </OnTop>
      )}
      {timelineOpen && (
        <OnTop>
        <TimelinePanel
          belowTree={treeOpen}
          steps={steps}
          tokens={spentTokens}
          present={(id) => items.some((i) => i.id === id)}
          opened={past?.step.seq}
          onPoint={setPointed}
          onShow={showStep}
          onClose={() => {
            setTimelineOpen(false);
            setPointed(null);
            setPast(null);
          }}
        />
        </OnTop>
      )}
      {treeOpen && steps && (
        <OnTop>
        <TimelineTree
          steps={steps}
          present={(id) => items.some((i) => i.id === id)}
          current={selected}
          onGo={(id) => {
            setPast(null);
            follow(id);
          }}
          onShowPast={showStep}
          onClose={() => {
            treeHover(null);
            setTreeOpen(false);
          }}
          onHover={treeHover}
          height={treeHeight()}
          onResize={(h, done) => {
            setTreeDragged(h);
            if (done)
              try {
                localStorage.setItem("librarian.treeHeight", String(h));
              } catch {
                /* kept for this visit only */
              }
          }}
        />
        </OnTop>
      )}
      {goalsOpen && (
        <OnTop>
        <GoalsPanel
          goals={goals}
          cards={cardsById}
          lens={lens}
          onPick={(id) => {
            const was = lens ?? null;
            setLens(id ?? undefined);
            api.pickLens(id).then(() => {
              pushStep({ label: id ? "look through a goal" : "look through no goal", undo: () => api.pickLens(was), redo: () => api.pickLens(id) });
              return refresh();
            }, (e) => setError(`Couldn't pick that goal: ${e}`));
          }}
          onAdd={(text, parentId) =>
            api.addGoal(text, parentId).then(({ goal }) => {
              const was = lens ?? null;
              setLens(goal.id);
              pushStep({
                label: "add a goal",
                undo: () => api.changeGoal(goal.id, { status: "dropped" }).then(() => api.pickLens(was)),
                redo: () => api.changeGoal(goal.id, { status: "open" }).then(() => api.pickLens(goal.id)),
              });
              return refresh();
            }, (e) => setError(`Couldn't add that goal: ${e}`))
          }
          onChange={(goal, change) =>
            api.changeGoal(goal.id, change).then(({ goal: now }) => {
              pushStep({ label: change.text ? "reword a goal" : change.status ? `mark a goal ${change.status}` : "move a goal", undo: () => api.changeGoal(goal.id, { restore: goal }), redo: () => api.changeGoal(goal.id, { restore: now }) });
              return refresh();
            }, (e) => setError(`Couldn't change that goal: ${e}`))
          }
          onLight={(ids) => setGoalLit(new Set(ids))}
          onClose={() => {
            setGoalsOpen(false);
            setGoalLit(new Set());
            try {
              localStorage.setItem("librarian.goalsOpen", "0");
            } catch {}
          }}
        />
        </OnTop>
      )}
      {mailingIn && me?.mailIn && <OnTop><MailIn address={me.mailIn} canvasId={canvasId} onClose={() => setMailingIn(false)} /></OnTop>}
      {pickingCanvas && <OnTop><CanvasPicker here={canvasId} onPick={(c) => addCanvasCard(c)} onClose={() => setPickingCanvas(false)} /></OnTop>}
      {arxivOpen !== false && <OnTop><ArxivPanel initial={arxivOpen} onAdd={(paper) => startFrom(paperLink(paper)).then(() => {})} onClose={() => setArxivOpen(false)} /></OnTop>}
    </div>
    </RefCanvas.Provider>
    </PanelNav.Provider>
  );
}

/** A canvas turned a quarter `t` times clockwise. */
function turned(src: HTMLCanvasElement, t: number): HTMLCanvasElement {
  if (!t) return src;
  const out = document.createElement("canvas");
  const odd = t % 2 === 1;
  out.width = odd ? src.height : src.width;
  out.height = odd ? src.width : src.height;
  const c = out.getContext("2d")!;
  c.translate(out.width / 2, out.height / 2);
  c.rotate((t * Math.PI) / 2);
  c.drawImage(src, -src.width / 2, -src.height / 2);
  return out;
}

/**
 * Builds the two images the model reads: the page with the box drawn on it, and the box enlarged.
 * A picture shown turned is sent the way it's shown, so the model reads it the right way up.
 */
function renderRegion(img: HTMLImageElement, rect: Rect, turn = 0): { marked: string; crop: string } {
  return renderRegionOf(img, img.naturalWidth, img.naturalHeight, rect, turn);
}

/** A figure a card shows from its page, by its picture's address. */
function figureEl(cardId: string, src: string): HTMLImageElement | null {
  const card = document.querySelector(`.card-item[data-card-id="${CSS.escape(cardId)}"]`);
  return [...(card?.querySelectorAll<HTMLImageElement>(".box-figure img") ?? [])].find((i) => i.getAttribute("src") === src) ?? null;
}

/** A box on a figure (its rect in fractions of the picture), from the picture fetched through Saseo. */
async function figureRegion(url: string, rect: Rect): Promise<{ marked: string; crop: string }> {
  const img = new Image();
  img.src = url;
  await img.decode().catch(() => {
    throw new Error("its picture couldn't be fetched");
  });
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  return renderRegionOf(img, w, h, { x: rect.x * w, y: rect.y * h, w: rect.w * w, h: rect.h * h });
}

/** The diagram in a card, by its id: the picture its SVG is drawn as. */
function diagramEl(cardId: string): HTMLImageElement | null {
  return document.querySelector<HTMLImageElement>(`.card-item[data-card-id="${CSS.escape(cardId)}"] .object-diagram img`);
}

/** A box on a diagram (its rect in fractions of the picture): the SVG drawn sharp at twice its size on white, then boxed. */
function renderDiagramRegion(el: HTMLImageElement, rect: Rect): { marked: string; crop: string } {
  const w = Math.round(el.clientWidth * 2);
  const h = Math.round(el.clientHeight * 2);
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const cx = c.getContext("2d")!;
  cx.fillStyle = "#fff";
  cx.fillRect(0, 0, w, h);
  cx.drawImage(el, 0, 0, w, h);
  return renderRegionOf(c, w, h, { x: rect.x * w, y: rect.y * h, w: rect.w * w, h: rect.h * h });
}

function renderRegionOf(img: CanvasImageSource, naturalWidth: number, naturalHeight: number, rect: Rect, turn = 0): { marked: string; crop: string } {
  const page = document.createElement("canvas");
  const k = Math.min(1, 1280 / naturalWidth);
  page.width = Math.round(naturalWidth * k);
  page.height = Math.round(naturalHeight * k);
  const pc = page.getContext("2d")!;
  pc.fillStyle = "#fff";
  pc.fillRect(0, 0, page.width, page.height);
  pc.drawImage(img, 0, 0, page.width, page.height);
  pc.strokeStyle = "#e01e1e";
  pc.lineWidth = Math.max(3, Math.round(page.width / 300));
  pc.strokeRect(rect.x * k, rect.y * k, rect.w * k, rect.h * k);

  const crop = document.createElement("canvas");
  // Enlarge small selections so the model can read them.
  const up = Math.min(4, Math.max(1, 768 / Math.max(rect.w, rect.h)));
  crop.width = Math.round(rect.w * up);
  crop.height = Math.round(rect.h * up);
  const cc = crop.getContext("2d")!;
  cc.imageSmoothingQuality = "high";
  cc.fillStyle = "#fff";
  cc.fillRect(0, 0, crop.width, crop.height);
  cc.drawImage(img, rect.x, rect.y, rect.w, rect.h, 0, 0, crop.width, crop.height);

  return { marked: turned(page, turn).toDataURL("image/jpeg", 0.88), crop: turned(crop, turn).toDataURL("image/png") };
}

/**
 * Where a picture's element goes: its footprint on the canvas, or, turned, an element of the
 * picture's own proportions centered in the footprint and turned about its middle.
 */
function turnedStyle(img: ImageItem): React.CSSProperties {
  const t = turnsOf(img);
  if (!t) return { left: img.x, top: img.y, width: img.w, height: img.h };
  const [w, h] = t % 2 ? [img.h, img.w] : [img.w, img.h];
  return { left: img.x + (img.w - w) / 2, top: img.y + (img.h - h) / 2, width: w, height: h, transform: `rotate(${t * 90}deg)` };
}

/** The canvas's name, edited in place: click it, type, press Enter or click away. */
/** What a note is about, by name, for its "on …" line. */
function noteAboutName(i: Item | undefined): string | undefined {
  if (!i) return undefined;
  const t = i.kind === "card" ? (i.subject ?? i.selection ?? i.request ?? i.origin?.title) : i.kind === "image" ? (i.video?.title ?? i.moment?.title ?? i.pdf?.title ?? i.topic ?? i.name) : undefined;
  if (!t) return undefined;
  const one = t.replace(/\s+/g, " ").trim();
  return `“${one.length > 40 ? `${one.slice(0, 39)}…` : one}”`;
}

function CanvasName({ name, onRename }: { name: string; onRename: (name: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(name);
  if (!editing)
    return (
      <button
        type="button"
        className="canvas-name"
        title="Rename this canvas (its URL stays the same)"
        onClick={() => {
          setDraft(name);
          setEditing(true);
        }}
      >
        {name || "…"}
      </button>
    );
  const done = () => {
    setEditing(false);
    onRename(draft);
  };
  return (
    <input
      className="canvas-name-input"
      autoFocus
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={done}
      onKeyDown={(e) => {
        if (e.key === "Enter") done();
        if (e.key === "Escape") setEditing(false);
      }}
    />
  );
}

/** Jump to another canvas, start a new one, or go to the list, without leaving the toolbar. */
/**
 * Where a dropdown goes on the screen: under its button, kept inside the window. Fixed, not hung
 * below the toolbar, which on a phone scrolls sideways and would clip it.
 */
/** Once a dropdown is drawn, slides it back inside the window by however much it spills over. */
function keepOnScreen(el: HTMLElement | null) {
  if (!el) return;
  el.style.transform = "";
  const r = el.getBoundingClientRect();
  const vw = window.innerWidth;
  const shift = r.right > vw - 8 ? vw - 8 - r.right : r.left < 8 ? 8 - r.left : 0;
  if (shift) el.style.transform = `translateX(${Math.max(8 - r.left, shift)}px)`;
}

function dropBelow(button: HTMLElement, align: "left" | "right", width = 300): React.CSSProperties {
  const r = button.getBoundingClientRect();
  const vw = window.innerWidth;
  return align === "right"
    ? { position: "fixed", top: r.bottom + 6, right: Math.max(8, vw - r.right), left: "auto" }
    : { position: "fixed", top: r.bottom + 6, left: Math.max(8, Math.min(r.left, vw - width - 8)) };
}

function CanvasSwitcher({ currentId }: { currentId: string }) {
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState<React.CSSProperties>({});
  const [list, setList] = useState<CanvasSummary[] | null>(null);
  useEffect(() => {
    if (!open) return;
    canvasesApi.list().then(setList, () => setList([]));
    const close = (e: PointerEvent) => {
      if (!(e.target as HTMLElement).closest(".switcher")) setOpen(false);
    };
    const stopAway = onTapAway(close);
    return stopAway;
  }, [open]);
  const others = (list ?? []).filter((c) => !c.trashedAt && c.id !== currentId);
  return (
    <div className="switcher">
      <button type="button" className="link switcher-toggle" title="Switch canvas" aria-expanded={open} onClick={(e) => (setAt(dropBelow(e.currentTarget, "left")), setOpen(!open))}>
        {open ? "▲" : "▼"}
      </button>
      {open && (
        <div className="switcher-menu" role="menu" style={at} ref={keepOnScreen}>
          {list === null ? (
            <p className="muted small">Loading…</p>
          ) : (
            others.slice(0, 12).map((c) => (
              <a key={c.id} role="menuitem" {...linkTo(`/c/${c.id}`)} className="switcher-item" onClick={(e) => (linkTo(`/c/${c.id}`).onClick(e), setOpen(false))}>
                <span>{c.name}</span>
                <span className="muted small">{ago(c.updatedAt)}</span>
              </a>
            ))
          )}
          {list && others.length === 0 && <p className="muted small">No other canvases yet.</p>}
          <hr />
          <button
            type="button"
            role="menuitem"
            className="link switcher-item"
            onClick={async () => {
              const c = await canvasesApi.create("");
              navigate(`/c/${c.id}`);
            }}
          >
            + New canvas
          </button>
          <a role="menuitem" {...linkTo("/")} className="switcher-item">
            All canvases
          </a>
          <hr />
          <button
            type="button"
            role="menuitem"
            className="link switcher-item danger"
            onClick={async () => {
              const name = (list ?? []).find((c) => c.id === currentId)?.name ?? "this canvas";
              if (!window.confirm(`Delete “${name}” for good? Everything on it is erased, and this can't be undone.`)) return;
              await canvasesApi.remove(currentId);
              navigate("/");
            }}
          >
            Delete this canvas
          </button>
        </div>
      )}
    </div>
  );
}

const typedKey = (canvasId: string) => `librarian.start.${canvasId}`;
/** Hands what was typed on the home page to the canvas made for it. */
/** A call going on to the canvas just started from it: that canvas's id. */
const CALL_CARRY = "saseo.call-carry";
export function giveTypedStart(canvasId: string, input: string, map = false) {
  try {
    sessionStorage.setItem(typedKey(canvasId), input);
    if (map) sessionStorage.setItem(`${typedKey(canvasId)}.map`, "1");
  } catch {}
}
/** Whether something typed elsewhere is waiting to start this canvas. */
function hasTypedStart(canvasId: string): boolean {
  try {
    return sessionStorage.getItem(typedKey(canvasId)) !== null;
  } catch {
    return false;
  }
}
function takeTypedStart(canvasId: string): { input: string; map: boolean } | null {
  try {
    const v = sessionStorage.getItem(typedKey(canvasId));
    const map = sessionStorage.getItem(`${typedKey(canvasId)}.map`) === "1";
    sessionStorage.removeItem(typedKey(canvasId));
    sessionStorage.removeItem(`${typedKey(canvasId)}.map`);
    return v ? { input: v, map } : null;
  } catch {
    return null;
  }
}

/** A link to read or a question to explain: a start that isn't an image. */
export function StartBox({ onStart, big = false, onClose, onArxiv }: { onStart: (input: string) => Promise<unknown>; big?: boolean; onClose?: () => void; onArxiv?: (query: string) => void }) {
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form
      className={big ? "start-box big" : "start-box"}
      onPointerDown={(e) => e.stopPropagation()}
      onSubmit={async (e) => {
        e.preventDefault();
        if (!value.trim() || busy) return;
        setBusy(true);
        await onStart(value.trim());
        setBusy(false);
        setValue("");
        onClose?.();
      }}
    >
      <input
        value={value}
        disabled={busy}
        autoFocus={big || Boolean(onClose)}
        onKeyDown={(e) => e.key === "Escape" && onClose?.()}
        onBlur={() => !value.trim() && !busy && onClose?.()}
        placeholder={big ? "A link to read, or a question to explain…" : "Paste a link (a page, a PDF, a video) or type a question… or drop an image anywhere"}
        title="Paste a link (e.g. a Wikipedia page) to read it here, or type a question to have it explained"
        onChange={(e) => setValue(e.target.value)}
      />
      {onArxiv && (
        <button
          type="button"
          className="start-arxiv"
          // Pressing it mustn't blur the box first, which would close it.
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            onArxiv(/^https?:\/\//.test(value.trim()) ? "" : value.trim());
            setValue("");
            onClose?.();
          }}
          title="Search arXiv for papers, then add the pages you want"
        >
          {value.trim() && !/^https?:\/\//.test(value.trim()) ? `Search arXiv for “${value.trim().slice(0, 40)}”` : "Search arXiv for papers"}
        </button>
      )}
    </form>
  );
}

/** One-click starting points, for a first visit. */
export function Examples({ onPick, label = "Or try an example:" }: { onPick: (ex: Example) => void; label?: string }) {
  const [busy, setBusy] = useState<string | null>(null);
  return (
    <div className="examples">
      <span className="muted small">{label}</span>
      {EXAMPLES.map((ex) => (
        <button
          key={ex.key}
          type="button"
          className="example"
          disabled={busy !== null}
          onClick={async () => {
            setBusy(ex.key);
            try {
              await onPick(ex);
            } finally {
              setBusy(null);
            }
          }}
        >
          <span className="example-kind">{ex.kind}</span>
          <span className="example-title">{busy === ex.key ? "Starting…" : ex.title}</span>
        </button>
      ))}
    </div>
  );
}

/** Where a connection was dropped: what the reader wants to know about the two things. */
function RelationMenu({ at, onPick, onCancel }: { at: { left: number; top: number }; onPick: (kind: RelationKind) => void; onCancel: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const away = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) onCancel();
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onCancel();
    const stopAway = onTapAway(away);
    window.addEventListener("keydown", esc);
    ref.current?.querySelector("button")?.focus();
    return () => {
      stopAway();
      window.removeEventListener("keydown", esc);
    };
  }, [onCancel]);
  // Beside the drop point, kept on screen.
  const W = 260;
  const H = 44 * RELATION_KINDS.length + 52;
  const left = Math.max(8, Math.min(at.left + 12, window.innerWidth - W - 8));
  const top = Math.max(8, Math.min(at.top - 20, window.innerHeight - H - 8));
  return (
    <div ref={ref} className="relation-menu" role="menu" style={{ left, top, width: W }}>
      {RELATION_KINDS.map((k) => (
        <button key={k} type="button" role="menuitem" className={`relation-choice rel-${k}`} onClick={() => onPick(k)}>
          <svg className="relation-swatch" viewBox="0 0 28 12" aria-hidden="true">
            <RelationSample kind={k} />
          </svg>
          {RELATION_ASK[k]}
        </button>
      ))}
      <button type="button" className="link small relation-cancel" onClick={onCancel}>
        Cancel
      </button>
    </div>
  );
}

/** A short run of each kind's line, as the menu shows it beside its question. */
function RelationSample({ kind }: { kind: RelationKind }) {
  const cls = `connector relation rel-${kind}`;
  if (kind === "differs")
    return (
      <>
        <path d="M2 6 H26" className={cls} />
        <path d="M2 6 H26" className="connector rel-differs-gap" />
      </>
    );
  if (kind === "disputes")
    return (
      <>
        <path d="M2 6 H24" className={cls} />
        <path d="M24 1 V11" className={`${cls} rel-mark`} />
      </>
    );
  if (kind === "leads")
    return (
      <>
        <path d="M2 6 H20" className={cls} />
        <path d="M19 2 L26 6 L19 10 Z" className={`rel-head rel-${kind}`} />
      </>
    );
  if (kind === "within")
    return (
      <>
        <path d="M2 6 H19" className={cls} />
        <path d="M19 2 L26 6 L19 10 Z" className={`rel-head hollow rel-${kind}`} />
      </>
    );
  return <path d="M2 6 H26" className={cls} />;
}

// ---- Relation connectors: semshapes runs between boxes ----

type RBox = { x: number; y: number; w: number; h: number };
type Pt = { x: number; y: number };
/** A routed connector: its path, where it ends, and the way it is travelling there. */
type Routed = { d: string; end: Pt; dir: Pt };

/**
 * Where a connector meets the card: its top when the thing is above it, its bottom when below,
 * at `at` of its width. `dir` is the way the line travels into it (1 down, -1 up).
 */
function relEntry(card: RBox, from: RBox, at = 0.5): Pt & { dir: number } {
  const x = card.x + card.w * at;
  return from.y + from.h / 2 <= card.y + card.h / 2 ? { x, y: card.y, dir: 1 } : { x, y: card.y + card.h, dir: -1 };
}

/** Straight runs with 45° corners: out of a box vertically, across, and into `to` vertically. */
function relRoute(from: RBox, to: Pt, level = 0.5): Routed {
  const down = to.y >= from.y + from.h / 2;
  const p = { x: from.x + from.w / 2, y: down ? from.y + from.h : from.y };
  const dir = down ? 1 : -1;
  const m = p.y + (to.y - p.y) * level;
  const dx = to.x - p.x;
  if (Math.abs(dx) < 2) return { d: `M${p.x} ${p.y} V${to.y}`, end: to, dir: { x: 0, y: dir } };
  const sx = Math.sign(dx);
  const r = Math.min(14, Math.abs(dx) / 2, Math.abs(m - p.y), Math.abs(to.y - m));
  return { d: `M${p.x} ${p.y} V${m - dir * r} L${p.x + sx * r} ${m} H${to.x - sx * r} L${to.x} ${m + dir * r} V${to.y}`, end: to, dir: { x: 0, y: dir } };
}

/**
 * From a box inside a map: out of its side facing where it goes, across at its own height, then down (or up) into it.
 * Out of its foot, the line would run down through the boxes under it on the map.
 */
function relRouteSide(from: RBox, to: Pt): Routed {
  const right = to.x >= from.x + from.w / 2;
  const sx = right ? 1 : -1;
  const p = { x: right ? from.x + from.w : from.x, y: from.y + from.h / 2 };
  const dir = to.y >= p.y ? 1 : -1;
  // Straight across first, past the box, so it's seen leaving the box's side.
  const tx = (to.x - p.x) * sx < 24 ? p.x + sx * 24 : to.x;
  const r = Math.min(14, Math.abs(tx - p.x) / 2, Math.abs(to.y - p.y) / 2);
  const end = { x: tx, y: to.y };
  return { d: `M${p.x} ${p.y} H${tx - sx * r} L${tx} ${p.y + dir * r} V${to.y}${tx !== to.x ? ` H${to.x}` : ""}`, end: tx !== to.x ? to : end, dir: { x: 0, y: dir } };
}

/** How many of these boxes a connector (straight runs: M, H, V, L) passes through. */
function crossings(d: string, boxes: RBox[]): number {
  const pts: Pt[] = [];
  let at: Pt = { x: 0, y: 0 };
  for (const [, cmd, args] of d.matchAll(/([MLHV])([^MLHV]*)/g)) {
    const n = args.trim().split(/[\s,]+/).map(Number);
    at = cmd === "H" ? { x: n[0], y: at.y } : cmd === "V" ? { x: at.x, y: n[0] } : { x: n[0], y: n[1] };
    pts.push(at);
  }
  const hits = (r: RBox) =>
    pts.some((a, i) => {
      const b = pts[i + 1];
      if (!b) return false;
      // Along the run, a step at a time: enough for runs between boxes a few pixels apart.
      const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 4));
      for (let k = 0; k <= steps; k++) {
        const x = a.x + ((b.x - a.x) * k) / steps;
        const y = a.y + ((b.y - a.y) * k) / steps;
        if (x > r.x + 2 && x < r.x + r.w - 2 && y > r.y + 2 && y < r.y + r.h - 2) return true;
      }
      return false;
    });
  return boxes.filter(hits).length;
}

/** Out of the card's side toward a box, across, and into the box from below (or above). */
function relRouteOut(card: RBox, to: RBox): Routed {
  const tx = to.x + to.w / 2;
  const right = tx > card.x + card.w / 2;
  const p = { x: right ? card.x + card.w : card.x, y: card.y + 48 };
  const above = to.y + to.h <= p.y;
  const ty = above ? to.y + to.h : to.y;
  const dir = above ? -1 : 1;
  const sx = right ? 1 : -1;
  if ((tx - p.x) * sx < 16) {
    // The box is straight over the card's edge: up (or down) and in.
    return { d: `M${p.x} ${p.y} H${p.x + sx * 16} V${ty}`, end: { x: p.x + sx * 16, y: ty }, dir: { x: 0, y: dir } };
  }
  const r = Math.min(14, Math.abs(tx - p.x) / 2, Math.abs(ty - p.y) / 2);
  return { d: `M${p.x} ${p.y} H${tx - sx * r} L${tx} ${p.y + dir * r} V${ty}`, end: { x: tx, y: ty }, dir: { x: 0, y: dir } };
}

/** A connector's head at `p`, travelling `dir`: an arrow, a bar across it, or a hollow triangle. */
function relHead(p: Pt, dir: Pt, kind: "arrow" | "bar" | "hollow"): string {
  const L = 11;
  const W = 6;
  const bx = p.x - dir.x * L;
  const by = p.y - dir.y * L;
  const nx = -dir.y;
  const ny = dir.x;
  if (kind === "bar") return `M${p.x + nx * 9} ${p.y + ny * 9} L${p.x - nx * 9} ${p.y - ny * 9}`;
  return `M${bx + nx * W} ${by + ny * W} L${p.x} ${p.y} L${bx - nx * W} ${by - ny * W} Z`;
}

/** The toolbar's list of bookmarked cards: pick one to go to it. */
type GlossaryPlace = { cardId: string; canvasId?: string; canvasName?: string };
type OtherTerm = { text: string; means: string; canvasId: string; canvasName: string; cardId: string };

/**
 * The glossary: every word the reader had defined, on this canvas first, then on their other canvases (a larger topic
 * spans canvases). A word once, with what it means and every place it was looked up, each a link: one word may be in
 * several cards and canvases. A panel down the right, where find is.
 */
function GlossaryList({ open, setOpen, at, defined, onShow, others, onRemove }: { at?: { word: string } | null; open: boolean; setOpen: (open: boolean) => void; defined: { text: string; means: string; cardId: string }[]; onShow: (id: string) => void; onRemove: (places: GlossaryPlace[], text: string) => Promise<unknown>; others: () => Promise<{ terms: OtherTerm[] }> }) {
  const [words, setWords] = useState("");
  const [elsewhere, setElsewhere] = useState<OtherTerm[]>([]);
  useEffect(() => void (at && setWords(at.word)), [at]);
  useEffect(() => {
    let live = true;
    others().then((r) => live && setElsewhere(r.terms), () => {});
    return () => void (live = false);
  }, [others, open]);
  // By word: what it means (as said here first), and where.
  const byWord = new Map<string, { text: string; means: string; here: boolean; places: GlossaryPlace[] }>();
  for (const d of defined) {
    const k = d.text.trim().toLowerCase();
    const e = byWord.get(k) ?? { text: d.text, means: d.means, here: true, places: [] };
    e.places.push({ cardId: d.cardId });
    byWord.set(k, e);
  }
  for (const t of elsewhere) {
    const k = t.text.trim().toLowerCase();
    const e = byWord.get(k) ?? { text: t.text, means: t.means, here: false, places: [] };
    e.places.push({ cardId: t.cardId, canvasId: t.canvasId, canvasName: t.canvasName });
    byWord.set(k, e);
  }
  const all = [...byWord.values()].sort((a, b) => a.text.localeCompare(b.text));
  if (!all.length) return null;
  const has = (t: { text: string; means: string }) => !words.trim() || `${t.text} ${t.means}`.toLowerCase().includes(words.trim().toLowerCase());
  // Taken out everywhere it was looked up; what's from other canvases leaves the list here at once.
  const remove = (e: { text: string; places: GlossaryPlace[] }) =>
    void onRemove(e.places, e.text).then(() => setElsewhere((x) => x.filter((t) => t.text.trim().toLowerCase() !== e.text.trim().toLowerCase())));
  const row = (e: (typeof all)[number]) => (
    <li key={e.text} className="glossary-row">
      <div className="find-hit glossary-entry">
        <span className="find-hit-title">{withMath(e.text)}</span>
        <span className="find-hit-snippet muted small">{withMath(e.means)}</span>
        <span className="glossary-places small">
          {e.places.map((p, i) =>
            p.canvasId ? (
              <a key={i} className="glossary-place" href={`/c/${p.canvasId}#${p.cardId}`} title={`Go to where you looked it up, on ${p.canvasName}`}>
                {p.canvasName}
              </a>
            ) : (
              <button key={i} type="button" className="link glossary-place" title="Go to where you looked it up" onClick={() => onShow(p.cardId)}>
                here
              </button>
            ),
          )}
        </span>
      </div>
      <ActionButton kind="remove" className="glossary-remove" title="Take it out of the glossary, everywhere it was looked up" label={`Take ${e.text} out of the glossary`} onClick={() => remove(e)} />
    </li>
  );
  const here = all.filter((e) => e.here && has(e));
  const there = all.filter((e) => !e.here && has(e));
  return (
    <>
      <button type="button" className={open ? "on" : "secondary"} aria-expanded={open} title="The words you had defined, here and on your other canvases" onClick={() => setOpen(!open)}>
        Glossary · {all.length}
      </button>
      {/* On the page, not in the toolbar: its buttons are the panel's, not the toolbar's. */}
      {open &&
        createPortal(
          <div className="find-panel glossary-panel" role="complementary" aria-label="Glossary" onPointerDown={(e) => e.stopPropagation()} onWheel={(e) => e.stopPropagation()}>
            <div className="find-bar" role="search">
              <i className="bi bi-journal-text muted find-glass" aria-hidden />
              <input autoFocus value={words} placeholder="Glossary" aria-label="Filter the glossary" onChange={(e) => setWords(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setOpen(false)} />
              <CloseButton onClick={() => setOpen(false)} title="Close (Esc)" />
            </div>
            <div className="find-groups">
              {!here.length && !there.length && <p className="muted small find-none">No word here says that.</p>}
              {here.length > 0 && (
                <section className="find-group" aria-label="This canvas">
                  <h3>
                    This canvas <span className="muted">{here.length}</span>
                  </h3>
                  <ul>{here.map(row)}</ul>
                </section>
              )}
              {there.length > 0 && (
                <section className="find-group" aria-label="Your other canvases">
                  <h3>
                    Your other canvases <span className="muted">{there.length}</span>
                  </h3>
                  <ul>{there.map(row)}</ul>
                </section>
              )}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}

function Bookmarks({ cards, onShow }: { cards: (CardItem | OutlineItem)[]; onShow: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState<React.CSSProperties>({});
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const stopAway = onTapAway(away);
    return stopAway;
  }, [open]);
  return (
    <div className="bookmarks" ref={ref}>
      <button type="button" className={open ? "on" : "secondary"} aria-expanded={open} title="What you bookmarked" onClick={(e) => (setAt(dropBelow(e.currentTarget, "right")), setOpen(!open))}>
        Bookmarks · {cards.length}
      </button>
      {open && (
        <div className="switcher-menu bookmarks-menu" role="menu" style={at} ref={keepOnScreen}>
          {cards.map((c) => (
            <button
              key={c.id}
              type="button"
              role="menuitem"
              className="link switcher-item"
              onClick={() => {
                setOpen(false);
                onShow(c.id);
              }}
            >
              <span>{c.kind === "outline" ? `Map: ${c.title}` : (c.subject ?? c.selection ?? "A card")}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}


/** Takes a photo with the camera (on a phone), or picks a picture (elsewhere). */
/** Small line icons in front of menu items, drawn in the text's color. */
const MENU_ICONS: Record<string, ReactNode> = {
  link: <path d="M6.6 9.4a2.6 2.6 0 0 0 3.7 0l2.3-2.3a2.6 2.6 0 0 0-3.7-3.7l-.8.8M9.4 6.6a2.6 2.6 0 0 0-3.7 0L3.4 8.9a2.6 2.6 0 0 0 3.7 3.7l.8-.8" />,
  photo: (
    <>
      <path d="M2 5h2.5l1.2-1.8h4.6L11.5 5H14v8H2z" />
      <circle cx="8" cy="9" r="2.4" />
    </>
  ),
  camera: (
    <>
      <rect x="1.8" y="4.2" width="8.6" height="7.6" rx="1.4" />
      <path d="M10.4 7.2 14.2 5v6l-3.8-2.2" />
    </>
  ),
  note: <path d="M10.6 2.6l2.8 2.8-7.6 7.6H3v-2.8zM9.2 4l2.8 2.8" />,
  canvas: (
    <>
      <rect x="1.8" y="2.6" width="8.4" height="7" rx="1.2" />
      <path d="M5.8 13.4h7.2a1.2 1.2 0 0 0 1.2-1.2V6.6" />
    </>
  ),
  untangle: <path d="M3 3h6v4H3zM7 9h6v4H7zM10 3.5v3M8.5 5H11.5" />,
  front: <path d="M3 3h10M8 13V5.6M5.2 8.4 8 5.6l2.8 2.8" />,
  forward: <path d="M8 13V4M5 7l3-3 3 3" />,
  backward: <path d="M8 3v9M5 9l3 3 3-3" />,
  back: <path d="M3 13h10M8 3v7.4M5.2 7.6 8 10.4l2.8-2.8" />,
  settings: (
    <>
      <circle cx="8" cy="8" r="2.2" />
      <path d="M8 1.8v1.6M8 12.6v1.6M1.8 8h1.6M12.6 8h1.6M3.6 3.6l1.1 1.1M11.3 11.3l1.1 1.1M3.6 12.4l1.1-1.1M11.3 4.7l1.1-1.1" />
    </>
  ),
  play: <path d="M5 3.5v9l7.5-4.5z" />,
  mail: (
    <>
      <rect x="1.8" y="3.4" width="12.4" height="9.2" rx="1.2" />
      <path d="M2.2 4.2 8 8.8l5.8-4.6" />
    </>
  ),
  grid: <path d="M2.5 2.5h4.5v4.5H2.5zM9 2.5h4.5v4.5H9zM2.5 9h4.5v4.5H2.5zM9 9h4.5v4.5H9z" />,
};
/**
 * Adding by email: the address, this canvas's id, and a way to start the email (its subject names the
 * canvas). The librarian reads what they write, so they can say where it goes ("to the right of the lecture").
 */
function MailIn({ address, canvasId, onClose }: { address: string; canvasId: string; onClose: () => void }) {
  const subject = `Add to canvas ${canvasId}`;
  const [copied, setCopied] = useState(false);
  return (
    <div className="panel-backdrop" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="panel mail-in" role="dialog" aria-label="Add by email">
        <div className="panel-head">
          <h2>Add by email</h2>
          <CloseButton onClick={onClose} />
        </div>
        <p>
          Share anything with <b className="mail-in-address">{address}</b> to get it on the canvas. This canvas's id is
        </p>
        <p className="mail-in-subject">
          <code>{canvasId}</code>
          <button type="button" className="link small" onClick={() => void navigator.clipboard?.writeText(canvasId).then(() => setCopied(true))}>
            {copied ? "Copied" : "Copy"}
          </button>
        </p>
        <a className="mail-in-write" href={`mailto:${address}?subject=${encodeURIComponent(subject)}`}>
          Attach something by email
        </a>
      </div>
    </div>
  );
}

function MenuIcon({ name }: { name: keyof typeof MENU_ICONS }) {
  return (
    <svg className="tb-icon" viewBox="0 0 16 16" aria-hidden>
      {MENU_ICONS[name]}
    </svg>
  );
}

/** The ? menu's tips, one per line, for the device in hand: a phone has no Space key or scroll wheel. */
function HelpTips() {
  const touch = typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches;
  const tips: [string, string][] = touch
    ? [
        ["Explain a part of a picture", "drag a box over it"],
        ["Explain some words", "press and hold to select them"],
        ["Add a photo of your work", "+ Add, then Photo"],
        ["Move around", "drag with a finger"],
        ["Zoom", "pinch"],
      ]
    : [
        ["Explain a part of a picture", "drag a box over it"],
        ["Explain some words", "select them"],
        ["Add an image", "drop or paste it"],
        ["Move around", "hold Space and drag"],
        ["Zoom", "Ctrl + scroll"],
      ];
  return (
    <>
      <p className="muted small tb-section">Tips</p>
      <ul className="tb-tips">
        {tips.map(([what, how]) => (
          <li key={what}>
            <span>{what}</span>
            <span className="muted">{how}</span>
          </li>
        ))}
      </ul>
    </>
  );
}

type Tutorial = { videoId: string; title: string; duration: number };
/** The tutorials, asked for once as a canvas opens, so the ? menu has them the moment it opens. */
let tutorialsKnown: Tutorial[] | null = null;
let tutorialsAsked: Promise<Tutorial[]> | null = null;
/** Whether the server has the canvas of all the tutorials ready to copy. */
let tutorialsCanvas = false;
export function loadTutorials(): Promise<Tutorial[]> {
  tutorialsAsked ??= Promise.all([canvasesApi.tutorials(), canvasesApi.preparedExamples().catch(() => ({ prepared: [] as string[] }))]).then(
    ([r, ex]) => ((tutorialsCanvas = ex.prepared.includes("tutorials")), (tutorialsKnown = r.tutorials)),
    () => {
      tutorialsAsked = null; // asked again next time
      return [];
    },
  );
  return tutorialsAsked;
}

/** Saseo's tutorials, in the ? menu: each goes on the canvas as a video, to watch and try alongside. */
function Tutorials({ onPick }: { onPick?: (videoId: string) => void }) {
  const [list, setList] = useState<Tutorial[] | null>(tutorialsKnown);
  useEffect(() => {
    if (!tutorialsKnown) void loadTutorials().then(setList);
  }, []);
  if (list === null) return null;
  if (!list.length || !onPick) return <HelpTips />;
  const mins = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
  return (
    <>
      <p className="muted small tb-section">Tutorials</p>
      {tutorialsCanvas && (
        <button
          type="button"
          role="menuitem"
          className="tb-item"
          title="A canvas of your own with every tutorial on it, and a couple of cards to try them on"
          onClick={async () => {
            const c = await canvasesApi.openExample("tutorials", "Saseo tutorials");
            navigate(`/c/${c.id}`);
          }}
        >
          <MenuIcon name="grid" />
          <span>All of them on one canvas</span>
        </button>
      )}
      {list.map((t) => (
        <button key={t.videoId} type="button" role="menuitem" className="tb-item tutorial-item" onClick={() => onPick(t.videoId)}>
          <MenuIcon name="play" />
          <span>{t.title}</span>
          <span className="muted small">{mins(t.duration)}</span>
        </button>
      ))}
    </>
  );
}

/**
 * A toolbar button that opens a short menu under it; a click outside or Escape closes it, and each
 * item closes it when chosen (`close`).
 */
function ToolMenu({ label, title, className = "", align = "left", children }: { label: ReactNode; title: string; className?: string; align?: "left" | "right"; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement | null>(null);
  // Placed on the screen under its button: on a phone the toolbar scrolls sideways, which would
  // clip a list hanging below it.
  const [at, setAt] = useState<React.CSSProperties>({});
  const toggle = (e: React.MouseEvent<HTMLButtonElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const vw = window.innerWidth;
    setAt(align === "right" ? { top: r.bottom + 6, right: Math.max(8, vw - r.right) } : { top: r.bottom + 6, left: Math.max(8, Math.min(r.left, vw - 260)) });
    setOpen(!open);
  };
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node) && !list.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const stopAway = onTapAway(away);
    window.addEventListener("keydown", esc);
    return () => {
      stopAway();
      window.removeEventListener("keydown", esc);
    };
  }, [open]);
  return (
    <div className={`tb-menu ${className}`} ref={ref}>
      <button type="button" className={open ? "on tb-menu-toggle" : "secondary tb-menu-toggle"} title={title} aria-haspopup="menu" aria-expanded={open} onClick={toggle}>
        {label}
      </button>
      {open && (
        // On the page itself, over every pane, wherever its button is.
        createPortal(
          <div
            className={`tb-menu-list ${align}${className ? ` ${className.split(" ")[0]}-list` : ""}`}
            role="menu"
            style={at}
            ref={(el) => {
              list.current = el;
              keepOnScreen(el);
            }}
          >
            {children(() => setOpen(false))}
          </div>,
          document.body,
        )
      )}
    </div>
  );
}

function PhotoButton({ onPhoto, label = "Photo", className = "secondary" }: { onPhoto: (f: File) => void; label?: string; className?: string }) {
  return (
    <label className={`${className} photo-btn`} title="Take a photo of your work (or pick one), then box the part to explain or look at">
      <svg viewBox="0 0 16 16" aria-hidden>
        <path d="M2 5h2.5l1.2-1.8h4.6L11.5 5H14v8H2z" />
        <circle cx="8" cy="9" r="2.4" />
      </svg>
      {label}
      <input
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) onPhoto(f);
        }}
      />
    </label>
  );
}

/** A picture of one's own (a photo, a scan, a screenshot): not a page from a paper or PDF, nor a video's frame. */
const isPhoto = (img: ImageItem) => !img.pdf && !img.moment && !img.source && !img.video && !img.doc && !img.camera;

/**
 * A phone photo is 12 megapixels or more: shrunk to 2400 pixels on its long side, which keeps
 * handwriting sharp for reading and is quick to send. The browser applies the photo's rotation.
 */
async function shrinkPhoto(file: File): Promise<File> {
  if (!file.type.startsWith("image/")) throw new Error("that isn't a picture");
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 2400 / Math.max(bmp.width, bmp.height));
  if (k === 1 && file.size < 3_000_000) {
    bmp.close();
    return file;
  }
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * k);
  c.height = Math.round(bmp.height * k);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  const blob = await new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("couldn't shrink it"))), "image/jpeg", 0.88));
  return new File([blob], (file.name || "photo").replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" });
}
