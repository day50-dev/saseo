// A call with the librarian: just talk while you point at anything on the canvas (a piece of a
// diagram, a card, words you've selected). No button: the microphone stays open and hears when
// you start and stop speaking, so your hand stays on the document. It answers aloud, and grows
// or opens cards as it goes.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { substantive } from "../shared/canvas.ts";
import { pickedNumber } from "./callWords.ts";
import { withoutEcho } from "./echo.ts";
import { players } from "./youtube.ts";
import { selectedText, textWithTex } from "./MathText.tsx";

/** `saw`: the camera frame the librarian looked at for this answer. */
type Turn = { role: "you" | "librarian"; text: string; saw?: string } | { role: "sent"; n: number; text: string; seen: boolean };

/** The camera on the canvas, when one is on. */
const liveCamera = () => document.querySelector<HTMLVideoElement>(".camera-item video.camera-live");

/** A frame from the camera, at most 1600 pixels on its long side: sharp enough for handwriting. */
function grabFrame(v: HTMLVideoElement | null): string | undefined {
  if (!v || !v.videoWidth) return undefined;
  const k = Math.min(1, 1600 / Math.max(v.videoWidth, v.videoHeight));
  const c = document.createElement("canvas");
  c.width = Math.round(v.videoWidth * k);
  c.height = Math.round(v.videoHeight * k);
  c.getContext("2d")?.drawImage(v, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.82);
}
type State = "starting" | "listening" | "talking" | "hearing" | "thinking" | "speaking" | "muted";

export interface Pointing {
  cardId?: string;
  key?: string;
  pieceText?: string;
  selection?: string;
  /** The sentence or line the selection sits in, so "this part" can be read in place. */
  selectionContext?: string;
  /** A thing inside a figure, as the figure names it (its data-f): "place 2 of 4: Berlin". */
  figure?: string;
}

/** A thing the librarian numbered on screen for you to pick. */
type Mark = { n: number; cardId: string; key?: string; label: string };

/** Things on the canvas a call can point at: cards, and notes (a note's id travels as `cardId`). */
const ITEM = '.card-item, .note-item:not([data-note-id="draft"])';
const itemEl = (id: string) => document.querySelector<HTMLElement>(`.card-item[data-card-id="${id}"], .note-item[data-note-id="${id}"]`);
const itemId = (el: HTMLElement) => el.dataset.cardId ?? el.dataset.noteId;
const PLAYING = 1; // YouTube's state for playing (our own copy reports it the same way)

/** The videos on the canvas: how far in each is, and whether it's playing, on screen or under the pointer. */
function videosNow() {
  return [...players].map(([id, p]) => {
    const el = document.querySelector<HTMLElement>(`.video-item[data-video-id="${id}"]`);
    const r = el?.getBoundingClientRect();
    let t = 0;
    let playing = false;
    try {
      t = Math.round(p.getCurrentTime() * 10) / 10;
      playing = p.getPlayerState() === PLAYING;
    } catch {}
    return {
      id,
      t,
      ...(playing ? { playing } : {}),
      ...(r && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight ? { visible: true } : {}),
      ...(el?.matches(":hover") ? { pointed: true } : {}),
    };
  });
}

/** A pointing in a few words, for what you did lately ("looked at …", "clicked …"). */
function describe(p: Pointing): string {
  const card = p.cardId ? itemEl(p.cardId) : null;
  if (card?.classList.contains("note-item")) return `the note "${card.querySelector(".note-text")?.textContent?.trim().slice(0, 80) ?? ""}"`;
  const title = card?.querySelector(".sem-title, .card-head h3")?.textContent?.replace(/^[▾▸]\s*/, "").trim().slice(0, 80) || "a card";
  const what = p.figure ?? (p.pieceText ? `"${p.pieceText.slice(0, 80)}"` : "");
  return what ? `${what} on "${title}"` : `the card "${title}"`;
}
const sameSpot = (a?: Pointing, b?: Pointing) => a?.cardId === b?.cardId && a?.key === b?.key && a?.figure === b?.figure;

const PIECE = "[data-a], [data-x]";

/** An element's words (with its math as TeX), leaving out buttons like a piece's "+". */
function plain(el: Element): string {
  const copy = el.cloneNode(true) as Element;
  for (const b of [...copy.querySelectorAll("button")]) b.remove();
  return textWithTex(copy).replace(/\s+/g, " ").trim();
}

/** What's being pointed at: the selection if there is one, else the piece under the pointer. */
function pointingAt(hovered: Element | null): Pointing {
  const sel = window.getSelection();
  const node = sel && !sel.isCollapsed && sel.anchorNode ? (sel.anchorNode instanceof Element ? sel.anchorNode : sel.anchorNode.parentElement) : null;
  // Words selected in the call bar itself aren't about the canvas.
  const anchor = node && !node.closest(".call-bar") ? node : null;
  const text = anchor && sel ? selectedText(sel).replace(/\s+/g, " ").trim().slice(0, 1500) : "";
  const line = anchor?.closest(".sem-step, .sem-desc, .sem-part, .sem-together, .sem-aside, .facet p, .chat-text, .source-para, p, li");
  const context = line ? plain(line).slice(0, 800) : "";
  const el = (text ? anchor : null) ?? hovered;
  const card = el?.closest<HTMLElement>(ITEM);
  const selected = text ? { selection: text, ...(context && context !== text ? { selectionContext: context } : {}) } : {};
  if (!card) return selected;
  // A note is read whole: its words are what's pointed at.
  if (card.classList.contains("note-item")) {
    const words = card.querySelector(".note-text")?.textContent?.trim() ?? "";
    return { cardId: itemId(card), ...(words ? { pieceText: words.slice(0, 500) } : {}), ...selected };
  }
  const figure = el?.closest<HTMLElement>("[data-f]")?.dataset.f;
  const piece = el?.closest<HTMLElement>(PIECE);
  const key = piece?.dataset.a ?? piece?.dataset.x;
  // Section headings ("cat-why") count as pieces; the title and decorations don't.
  const usable = key && key !== "title" && key !== "aside" ? key : undefined;
  return {
    cardId: itemId(card),
    ...(usable ? { key: usable, pieceText: plain(piece!).slice(0, 500) } : {}),
    ...(figure ? { figure: figure.slice(0, 300) } : {}),
    ...selected,
  };
}

// ---- Hearing speech in an open microphone ----
// Loudness against a running estimate of the room's noise: speech starts when it's well above
// for a moment, and ends after a pause. A little audio from before the start is kept, so the
// first word isn't clipped. The audio goes out as 16 kHz mono WAV.

// The browser's own recognizer (Chrome, Edge, Safari), when there is one: no audio leaves for our
// servers, and words show as they're said.
type Recognition = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onspeechstart: (() => void) | null;
  onstart: (() => void) | null;
};
/** Whether a call can happen here: something to hear you, and something to speak. */
export const canCallWith = (server?: { tts: boolean; stt: boolean }) =>
  Boolean((browserSTT() || server?.stt) && (server?.tts || "speechSynthesis" in window));

const browserSTT = () => {
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
};

const FRAME = 2048;
const PRE_ROLL_MS = 350;
const START_MS = 120; // this long above the threshold starts an utterance
const END_MS = 900; // this long of quiet ends it
const MIN_MS = 350; // shorter than this is a cough or a click

function wav(chunks: Float32Array[], rate: number): Blob {
  const out = 16000;
  const total = chunks.reduce((n, c) => n + c.length, 0);
  const n = Math.floor((total * out) / rate);
  const all = new Float32Array(total);
  let o = 0;
  for (const c of chunks) {
    all.set(c, o);
    o += c.length;
  }
  const buf = new ArrayBuffer(44 + n * 2);
  const v = new DataView(buf);
  const str = (at: number, s: string) => [...s].forEach((ch, i) => v.setUint8(at + i, ch.charCodeAt(0)));
  str(0, "RIFF");
  v.setUint32(4, 36 + n * 2, true);
  str(8, "WAVEfmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, out, true);
  v.setUint32(28, out * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, "data");
  v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) {
    const s = Math.max(-1, Math.min(1, all[Math.floor((i * rate) / out)]));
    v.setInt16(44 + i * 2, s * 0x7fff, true);
  }
  return new Blob([buf], { type: "audio/wav" });
}

type Voice = "server" | "browser";
/** How long the natural voice has to answer before the browser's speaks instead. */
const NATURAL_WAIT_MS = 5000;
const VOICE_KEY = "librarian.callVoice";
// A browser whose own recognizer failed here (often silently, as on Android Chrome) is remembered,
// so later calls go straight to the server's and nothing said at the start is lost finding out.
const EARS_KEY = "librarian.callEarsFailed";
const EARS_MEMORY_MS = 30 * 24 * 3600 * 1000;
function browserEarsFailedHere(): boolean {
  try {
    return Date.now() - Number(localStorage.getItem(EARS_KEY) ?? 0) < EARS_MEMORY_MS;
  } catch {
    return false;
  }
}
function rememberBrowserEarsFailed() {
  try {
    localStorage.setItem(EARS_KEY, String(Date.now()));
  } catch {}
}
function forgetBrowserEarsFailed() {
  try {
    localStorage.removeItem(EARS_KEY);
  } catch {}
}
/** Before listening for speech, this long measuring the room's own noise. */
const SETTLE_MS = 500;
const WAIT_KEY = "librarian.callWait";
const FOLD_KEY = "librarian.callFolded";
const SILENT_KEY = "librarian.callSilent";
const HELLOS = ["Hi! What are we looking at?", "Hey there. What's on your mind?", "Hello! What can I help with?", "Hi, I'm here. What are we working on?"];
/** How long a pause before what you said is sent, in seconds: short for quick back-and-forth, longer to think. */
export const WAITS = [0.5, 0.75, 1, 1.5, 2, 3, 4, 5, 7, 10];
const DEFAULT_WAIT = 1.5;
function loadWait(): number {
  try {
    const v = Number(localStorage.getItem(WAIT_KEY));
    if (WAITS.includes(v)) return v;
  } catch {}
  return DEFAULT_WAIT;
}

export function CallBar({
  canvasId,
  serverVoice,
  serverEars = false,
  onChanged,
  onOpened,
  onPage,
  onClose,
  onCamera,
  onShow,
  onFresh,
  carried = false,
}: {
  canvasId: string;
  serverVoice: boolean;
  /** The server can recognise speech: used when the browser can't (or its recognizer fails). */
  serverEars?: boolean;
  /** The canvas changed; `removed` is what the librarian took off it (for Undo). */
  onChanged: (removed?: string[]) => void;
  /** The librarian put something new on the canvas: show it. */
  onOpened?: (id: string) => void;
  /** Turns a PDF on the canvas to a page and goes to it. */
  onPage?: (id: string, n: number) => void;
  onClose: () => void;
  /** Put the camera on the canvas (or bring it into view). */
  onCamera?: () => void;
  /** Bring something on the canvas into view (a video it plays); `blink` when they asked where it is. */
  onShow?: (id: string, blink?: boolean) => void;
  /** Start a new canvas (on what they said, if anything) and go on with the call there. */
  onFresh?: (text: string) => void;
  /** Carried over from the canvas they just left: no hello, it's the same call. */
  carried?: boolean;
}) {
  // The librarian's voice: the browser's own (instant) or the server's (Kokoro; nicer, slower).
  const [voice, setVoice] = useState<Voice>(() => {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(VOICE_KEY);
    } catch {}
    // The browser's voice by default: old-fashioned, but it starts speaking at once.
    return serverVoice && saved === "server" ? "server" : "browser";
  });
  const pickVoice = (v: Voice) => {
    setVoice(v);
    try {
      localStorage.setItem(VOICE_KEY, v);
    } catch {}
  };
  // The conversation can be folded away, leaving the status and controls, to see the canvas.
  const [folded, setFoldedState] = useState(() => {
    try {
      return localStorage.getItem(FOLD_KEY) === "1";
    } catch {
      return false;
    }
  });
  const setFolded = (f: boolean) => {
    setFoldedState(f);
    try {
      localStorage.setItem(FOLD_KEY, f ? "1" : "0");
    } catch {}
  };
  const [state, setState] = useState<State>("starting");
  // Whether the microphone really is on: the recognizer has said it started, or the server's has the
  // microphone open. "Listening" is said only then.
  const earsLive = useRef(false);
  const listeningOr = () => (muted.current ? "muted" : earsLive.current ? "listening" : "starting");
  // It hasn't come on by itself: a button starts it (on a phone, a tap is what lets it start).
  const [stuck, setStuck] = useState(false);
  const startEars = useRef<() => void>(() => {});
  const [turns, setTurns] = useState<Turn[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pointed, setPointed] = useState<Pointing>({});
  const [level, setLevel] = useState(0);
  // The pause before sending, and how much of it is left (null while nothing is waiting to go).
  const [wait, setWaitState] = useState(loadWait);
  const waitRef = useRef(wait);
  waitRef.current = wait;
  const setWait = (dir: -1 | 1) => {
    const i = WAITS.indexOf(waitRef.current);
    const next = WAITS[Math.max(0, Math.min(WAITS.length - 1, (i < 0 ? WAITS.indexOf(DEFAULT_WAIT) : i) + dir))];
    setWaitState(next);
    try {
      localStorage.setItem(WAIT_KEY, String(next));
    } catch {}
  };
  const [left, setLeft] = useState<number | null>(null);
  /** Sends what's waiting at once, without the rest of the pause. */
  const sendNow = useRef<() => void>(() => {});
  const hovered = useRef<Element | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const turnsRef = useRef<Turn[]>([]);
  turnsRef.current = turns;
  // Typed or pasted into the call: numbered, and given to the librarian with what you next say.
  const [typed, setTyped] = useState("");
  const send = () => {
    const text = typed.trim();
    if (!text) return;
    const n = turnsRef.current.filter((t) => t.role === "sent").length + 1;
    setTurns((t) => [...t, { role: "sent", n, text: text.slice(0, 4000), seen: false }]);
    setTyped("");
  };
  // Sent as your turn now, without speaking (somewhere quiet, a library, say): what's typed, or else what was shown and
  // not seen yet. It's the one way to ask about the whole canvas, so it mustn't wait for a voice.
  // The librarian's voice, off: answers in words on screen only. Sending typed text turns it off (they typed instead of
  // speaking: somewhere quiet), visibly, and it stays off until they turn it back on.
  // Remembered from call to call: whether it greets aloud depends on it.
  const [silent, setSilentState] = useState(() => {
    try {
      return localStorage.getItem(SILENT_KEY) === "1";
    } catch {
      return false;
    }
  });
  const setSilent = (on: boolean) => {
    setSilentState(on);
    try {
      localStorage.setItem(SILENT_KEY, on ? "1" : "0");
    } catch {}
  };
  const quiet = useRef(silent);
  quiet.current = silent;
  const sendTyped = () => {
    const text = typed.trim().slice(0, 4000);
    const unseen = turnsRef.current.flatMap((t) => (t.role === "sent" && !t.seen ? [t] : []));
    if (!text && !unseen.length) return;
    setTyped("");
    const say = text || `Look at text ${unseen[unseen.length - 1].n}.`;
    quiet.current = true;
    setSilent(true);
    const pointing = about(null);
    const context = contextFor(Date.now(), Date.now() + 1);
    queue.current = queue.current.then(() => heard(say, pointing, context));
  };
  const stateRef = useRef<State>("starting");
  // The camera is the one on the canvas, live. A frame is kept from while they talk (where the
  // pen is as they say "this"), and goes with what they said; the librarian looks at it only when
  // their words need it.
  const frame = useRef<{ url: string; at: number } | null>(null);
  stateRef.current = state;
  const muted = useRef(false);
  // What you pointed at while saying it: the last thing on a card, during the utterance.
  const during = useRef<Pointing | null>(null);
  // The last words selected, and when: a selection made just before speaking counts even if a
  // click has since cleared it.
  const lastSel = useRef<{ p: Pointing; at: number } | null>(null);
  const startedAt = useRef(0);
  /** What an utterance was about: the selection first (now, or made shortly before), else the pointer. */
  const about = (pointer: Pointing | null): Pointing => {
    const now = pointingAt(hovered.current);
    if (now.selection) return now;
    const last = lastSel.current;
    if (last && last.at >= startedAt.current - 15_000) return last.p;
    return pointer ?? now;
  };
  // Where the pointer has been (each change, with when), for what "this" meant as it was said;
  // and what you did lately, for when the librarian asks.
  const timeline = useRef<{ t: number; p: Pointing }[]>([]);
  const recent = useRef<{ t: number; what: string }[]>([]);
  const note = (what: string, t = Date.now()) => {
    recent.current = [...recent.current, { t, what }].slice(-12);
  };
  const [marks, setMarks] = useState<Mark[]>([]);
  const marksRef = useRef<Mark[]>([]);
  marksRef.current = marks;
  // The places in a video the librarian found, and which it played last, for "the next one".
  const places = useRef<{ video: string; ts: number[]; at: number } | null>(null);
  /** What the page knows besides the words, for an utterance from `start` to `end`. */
  const contextFor = (start: number, end: number) => {
    const tl = timeline.current;
    // The spot under the pointer as they began, then every change while they spoke.
    const before = [...tl].reverse().find((e) => e.t <= start);
    const during = tl.filter((e) => e.t > start && e.t <= end);
    const visible = [...document.querySelectorAll<HTMLElement>(ITEM)]
      .filter((el) => {
        const r = el.getBoundingClientRect();
        return r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight;
      })
      .map((el) => itemId(el)!)
      .filter(Boolean);
    return {
      timeline: [...(before ? [{ at: 0, p: before.p }] : []), ...during.map((e) => ({ at: e.t - start, p: e.p }))].slice(-12),
      spoke: Math.max(1, end - start),
      visible,
      recent: recent.current.map((r) => ({ ago: end - r.t, what: r.what })),
      ...(marksRef.current.length ? { marks: marksRef.current } : {}),
      ...(players.size ? { videos: videosNow() } : {}),
      ...(places.current ? { places: places.current } : {}),
    };
  };
  // Utterances are answered one at a time, in order.
  const queue = useRef<Promise<void>>(Promise.resolve());
  // This call, by an id of its own: the server keeps its turns, so a later call can refer back to it.
  const [callId] = useState(() => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);
  // The tokens the answer has received so far, shown with "Thinking…", as a card shows its own.
  const [tokens, setTokens] = useState(0);
  useEffect(() => {
    if (state !== "thinking") return setTokens(0);
    const t = setInterval(() => {
      fetch(`/api/canvases/${encodeURIComponent(canvasId)}/call/tokens?call=${encodeURIComponent(callId)}`)
        .then((r) => r.json())
        .then((r: { tokens?: number }) => setTokens(r.tokens ?? 0))
        .catch(() => {});
    }, 700);
    return () => clearInterval(t);
  }, [state, canvasId, callId]);

  // Follow the pointer, outlining the piece it's on, so it's clear what "this" will mean.
  useEffect(() => {
    let lit: Element | null = null;
    const move = (e: PointerEvent) => {
      const t = (e.target as Element | null)?.closest?.(PIECE) ?? (e.target as Element | null)?.closest?.(ITEM) ?? null;
      if (!t || !t.closest(ITEM)) return;
      hovered.current = e.target as Element;
      if (lit !== t) {
        lit?.classList.remove("call-pointed");
        t.classList.add("call-pointed");
        lit = t;
      }
      const p = pointingAt(hovered.current);
      setPointed(p);
      if (during.current && p.cardId) during.current = p;
      const last = timeline.current.at(-1);
      if (!sameSpot(last?.p, p)) {
        const now = Date.now();
        // Rested there a while: that counts as looking at it.
        if (last?.p.cardId && now - last.t >= 1200) note(`looked at ${describe(last.p)}`, last.t);
        timeline.current = [...timeline.current.filter((e) => e.t > now - 30_000), { t: now, p }].slice(-40);
      }
    };
    // Clicks anywhere on a card, even where the card keeps the click to itself.
    const down = (e: PointerEvent) => {
      const el = e.target as Element | null;
      if (!el?.closest?.(ITEM) || el.closest(".call-bar")) return;
      const p = pointingAt(el);
      const what = (el.closest("button, a") as HTMLElement | null)?.innerText?.trim().slice(0, 60);
      note(`clicked ${what ? `"${what}" on ` : ""}${describe(p)}`);
    };
    // Selecting words shows at once what "this" now means.
    const selected = () => {
      const p = pointingAt(hovered.current);
      if (p.selection) {
        if (lastSel.current?.p.selection !== p.selection) {
          // Dragging out a selection is one action, not one per word.
          const prev = recent.current.at(-1);
          if (prev?.what.startsWith("selected ") && Date.now() - prev.t < 3000) recent.current = recent.current.slice(0, -1);
          note(`selected "${p.selection.slice(0, 120)}"`);
        }
        lastSel.current = { p, at: Date.now() };
        setPointed(p);
      }
    };
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerdown", down, true);
    document.addEventListener("selectionchange", selected);
    return () => {
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerdown", down, true);
      document.removeEventListener("selectionchange", selected);
      lit?.classList.remove("call-pointed");
    };
  }, []);

  // While the librarian speaks, the microphone is ignored: what it hears then is mostly the
  // librarian itself. Interrupt (the Mute button's place, or M) cuts it off and listens again.
  const deaf = useRef(false);
  /** Drops whatever the recognizer half-heard (the librarian's tail), so it starts clean. */
  const flush = useRef<() => void>(() => {});
  const interrupt = () => {
    hush();
    deaf.current = false;
    flush.current();
  };

  /** Stops the librarian mid-sentence, whichever voice it's using. */
  const hush = () => {
    audio.current?.pause();
    if ("speechSynthesis" in window) speechSynthesis.cancel();
  };

  // Hung up: nothing more is said, not what's playing nor what's still on its way (the user, 2026-12-28).
  const ended = useRef(false);
  const fetching = useRef(new Set<AbortController>());
  useEffect(
    () => () => {
      ended.current = true;
      for (const c of fetching.current) c.abort();
      hush();
    },
    [], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const browserSay = (text: string) =>
    new Promise<void>((resolve) => {
      if (ended.current) return resolve();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = navigator.language || "en-US";
      u.rate = 1.05;
      u.onend = () => resolve();
      u.onerror = () => resolve();
      speechSynthesis.cancel();
      speechSynthesis.speak(u);
    });

  const speak = async (text: string) => {
    if (ended.current) return;
    setState("speaking");
    if (voice === "browser") return browserSay(text);
    // The natural voice has a few seconds to answer; slower (or down), the browser's says this line. The next line tries
    // the natural voice again.
    const slow = new AbortController();
    fetching.current.add(slow);
    const timer = setTimeout(() => slow.abort(), NATURAL_WAIT_MS);
    let blob: Blob;
    try {
      const r = await fetch("/api/speech/say", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text }), signal: slow.signal });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      blob = await r.blob();
    } catch {
      clearTimeout(timer);
      fetching.current.delete(slow);
      if (ended.current) return;
      if (!("speechSynthesis" in window)) return setError("The natural voice isn't answering, and this browser has no voice of its own.");
      setError(`The natural voice didn't answer within ${NATURAL_WAIT_MS / 1000} seconds, so the browser's voice said that.`);
      return browserSay(text);
    }
    clearTimeout(timer);
    fetching.current.delete(slow);
    if (ended.current) return;
    try {
      const url = URL.createObjectURL(blob);
      audio.current?.pause();
      const a = new Audio(url);
      audio.current = a;
      await new Promise<void>((resolve) => {
        a.onended = () => resolve();
        a.onerror = () => resolve();
        a.onpause = () => resolve();
        a.play().catch(() => resolve());
      });
      URL.revokeObjectURL(url);
    } catch (e) {
      setError(`Couldn't speak: ${e}`);
    }
  };

  type Ctx = ReturnType<typeof contextFor> & { picked?: number };
  // What failed to send, sent again by a tap on its error.
  const again = useRef<(() => void) | null>(null);
  const heard = async (said: Blob | string, pointing: Pointing, context?: Ctx) => {
    again.current = null;
    setError(null);
    setState("hearing");
    try {
      let text = typeof said === "string" ? said : "";
      if (typeof said !== "string") {
        const l = await fetch(`/api/speech/listen?cid=${encodeURIComponent(canvasId)}`, { method: "POST", body: said });
        const r = (await l.json()) as { text?: string; error?: string; unavailable?: boolean };
        // The server's recognizer is down: the browser's own listens from now on (that bit has to be said again).
        if (r.unavailable && earsBackRef.current()) return;
        if (r.error) throw new Error(r.error);
        text = yours(r.text ?? "");
      }
      // A number while things are numbered on screen picks one.
      const picked = marksRef.current.length ? (context?.picked ?? pickedNumber(text)) : undefined;
      if (!substantive(text) && picked === undefined) return;
      const before = turnsRef.current;
      setTurns([...before, { role: "you", text }]);
      setState("thinking");
      // What was typed goes as its own list; the spoken history is just what was said.
      // The frame from while they spoke (or now, if none was kept), when the camera is on.
      const kept = frame.current && Date.now() - frame.current.at < 20_000 ? frame.current.url : undefined;
      const live = liveCamera();
      const camera = live ? (kept ?? grabFrame(live)) : undefined;
      frame.current = null;
      const sent = before.flatMap((t) => (t.role === "sent" ? [{ n: t.n, text: t.text, ...(t.seen ? {} : { fresh: true }) }] : [])).slice(-10);
      const history = before.filter((t) => t.role !== "sent").map((t) => ({ role: t.role, text: t.text }));
      // What was said is sent again, a moment apart, while the server is briefly away (restarting, say); after that,
      // the error is shown, and a tap on it sends it once more.
      const send = () =>
        fetch(`/api/canvases/${encodeURIComponent(canvasId)}/call`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ text, pointing, history, call: callId, context: { ...context, ...(picked !== undefined ? { picked } : {}), ...(sent.length ? { sent } : {}), ...(camera ? { camera } : {}) } }),
        });
      let r: Response | null = null;
      for (const wait of [1000, 2000, 4000, 0]) {
        r = await send().catch(() => null);
        if (r && r.status < 500) break;
        if (wait) await new Promise((ok) => setTimeout(ok, wait));
      }
      if (!r || r.status >= 500)
        again.current = () => {
          // Said once: the try that failed comes out before it's sent again.
          const t = turnsRef.current;
          const k = t.findLastIndex((x) => x.role === "you" && x.text === text);
          if (k >= 0) turnsRef.current = [...t.slice(0, k), ...t.slice(k + 1)];
          void heard(text, pointing, context);
        };
      if (!r) throw new Error("Couldn't reach Saseo");
      const { say, did, removed, marks: numbered, opened, saw, play, page, show, fresh, ignored } = (await r.json()) as {
        say: string;
        did?: string;
        removed?: string[];
        marks?: Mark[];
        opened?: string;
        saw?: boolean;
        play?: { id: string; t: number; places?: number[] };
        page?: { id: string; n: number };
        show?: string;
        fresh?: { text: string };
        ignored?: boolean;
      };
      // It was the video talking, not you.
      if (ignored) {
        setTurns((t) => {
          const k = t.findLastIndex((x) => x.role === "you" && x.text === text);
          return k >= 0 ? [...t.slice(0, k), ...t.slice(k + 1)] : t;
        });
        return;
      }
      // It has seen what was typed now.
      if (sent.some((t) => t.fresh)) setTurns((all) => all.map((t) => (t.role === "sent" && !t.seen ? { ...t, seen: true } : t)));
      // Numbers last one turn: they're new, or gone.
      setMarks(numbered ?? []);
      if (!say) return;
      setTurns((t) => [...t, { role: "librarian", text: say, ...(saw && camera ? { saw: camera } : {}) }]);
      // Its words count as echo while it speaks, and for a few seconds after (the recognizer is late).
      const spoken = { text: say, until: Infinity };
      speaking.current = [...speaking.current.filter((x) => x.until > Date.now()), spoken].slice(-3);
      echoClear.current = () => (spoken.until = Date.now() + 4000);
      if (did) onChanged(removed);
      if (opened) onOpened?.(opened);
      // "Where did I put…": go to it, and it blinks.
      if (show) onShow?.(show, true);
      // "Where in the paper…": the PDF turned to that page, and gone to.
      if (page) onPage?.(page.id, page.n);
      // A video to play from a moment: it waits there while the librarian says what it is, then plays.
      const player = play ? players.get(play.id) : undefined;
      if (play && player) {
        places.current = play.places?.length ? { video: play.id, ts: play.places, at: Math.max(0, play.places.findIndex((x) => Math.abs(x - play.t) < 1)) } : null;
        player.pauseVideo();
        player.seekTo(play.t, true);
        void hearVideo(play.id);
        const el = document.querySelector(`.video-item[data-video-id="${play.id}"]`)?.getBoundingClientRect();
        if (!el || el.right < 0 || el.bottom < 0 || el.left > innerWidth || el.top > innerHeight) onShow?.(play.id);
      }
      // Its voice is off: the answer is on screen only.
      if (quiet.current) {
        if (play && player) player.playVideo();
        echoClear.current();
        if (fresh) onFresh?.(fresh.text);
        return;
      }
      deaf.current = true;
      await speak(say);
      // Looked up again: while it spoke, the video may have gone over to Saseo's own copy (YouTube refused it),
      // and the player it had is gone.
      if (play && player) players.get(play.id)?.playVideo();
      if (deaf.current) {
        // A moment for the room (and the recognizer) to catch up, then a clean start.
        await new Promise((r) => setTimeout(r, 350));
        flush.current();
        deaf.current = false;
      }
      echoClear.current();
      // Said first, then off to the new canvas.
      if (fresh) onFresh?.(fresh.text);
    } catch (e) {
      setError(again.current ? "Saseo didn't answer that" : String(e));
    } finally {
      setState(listeningOr());
    }
  };

  // Once the microphone is first open, it answers aloud (its voice on): the sound that says "talk now".
  const greeted = useRef(carried);
  useEffect(() => {
    if (greeted.current || state !== "listening") return;
    greeted.current = true;
    // Picked up like a phone: a hello, and over to them. With its voice off, the hello is on screen only.
    const say = HELLOS[Math.floor(Math.random() * HELLOS.length)];
    if (quiet.current) return void setTurns((t) => [...t, { role: "librarian", text: say }]);
    queue.current = queue.current.then(async () => {
      setTurns((t) => [...t, { role: "librarian", text: say }]);
      const spoken = { text: say, until: Infinity };
      speaking.current = [...speaking.current.filter((x) => x.until > Date.now()), spoken].slice(-3);
      deaf.current = true;
      await speak(say);
      await new Promise((r) => setTimeout(r, 350));
      flush.current();
      deaf.current = false;
      spoken.until = Date.now() + 4000;
      setState(listeningOr());
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  // What the librarian has just said, so the recognizer can tell its voice from yours.
  const speaking = useRef<{ text: string; until: number }[]>([]);
  const echoClear = useRef<() => void>(() => {});
  // What the videos on the canvas say, by item id: while one plays, the microphone hears it too, and
  // what it says around where it's at is taken out like the librarian's own voice.
  const videoWords = useRef(new Map<string, { t: number; text: string }[]>());
  const hearVideo = async (id: string) => {
    if (videoWords.current.has(id)) return;
    videoWords.current.set(id, []);
    try {
      const r = await fetch(`/api/canvases/${encodeURIComponent(canvasId)}/videos/${encodeURIComponent(id)}/transcript`);
      if (r.ok) videoWords.current.set(id, ((await r.json()) as { caps: { t: number; text: string }[] }).caps);
      else videoWords.current.delete(id);
    } catch {
      videoWords.current.delete(id);
    }
  };
  const videoEchoes = () =>
    [...players].flatMap(([id, p]) => {
      let t = 0;
      try {
        if (p.getPlayerState() !== PLAYING) return [];
        t = p.getCurrentTime();
      } catch {
        return [];
      }
      void hearVideo(id);
      return (videoWords.current.get(id) ?? []).filter((c) => c.t > t - 60 && c.t < t + 20).map((c) => c.text);
    });
  const echoes = () => speaking.current.filter((x) => x.until > Date.now()).map((x) => x.text);
  /** What was heard, without the librarian's own voice in it. */
  const yours = (heard: string) => {
    const said = echoes();
    const mine = said.length ? withoutEcho(heard, said) : heard.trim();
    const video = videoEchoes();
    return video.length ? withoutEcho(mine, video, false) : mine;
  };
  const [BrowserSTT] = useState(browserSTT);
  // Who hears you: the browser's recognizer (it shows your words as you speak), or the server's.
  // A browser that has one may still not be able to use it (Chromium without Google's speech
  // service, many embedded browsers): then it says so with an error, and the server takes over.
  const [ears, setEarsState] = useState<"browser" | "server">(BrowserSTT && !(serverEars && browserEarsFailedHere()) ? "browser" : "server");
  // Said once, on the call where the browser's failed; later calls just use the server's.
  const [switched, setSwitched] = useState(false);
  const setEars = (e: "server") => {
    rememberBrowserEarsFailed();
    setSwitched(true);
    setEarsState(e);
  };
  // The server's recognizer isn't answering: back to the browser's own, when it has one.
  const [earsBack, setEarsBack] = useState(false);
  const earsBackRef = useRef<() => boolean>(() => false);
  earsBackRef.current = () => {
    if (!BrowserSTT) return false;
    forgetBrowserEarsFailed();
    setSwitched(false);
    setEarsBack(true);
    setEarsState("browser");
    return true;
  };
  const [interim, setInterim] = useState("");
  // What you've said so far in this turn (the recognizer's finished phrases), held until the pause runs out.
  const [held, setHeld] = useState("");
  // While they talk, the newest frame, once a second.
  const talkingNow = state === "talking" || !!held || !!interim;
  useEffect(() => {
    if (!talkingNow) return;
    const keep = () => {
      const url = grabFrame(liveCamera());
      if (url) frame.current = { url, at: Date.now() };
    };
    keep();
    const t = setInterval(keep, 1000);
    return () => clearInterval(t);
  }, [talkingNow]);


  // The browser's recognizer, listening the whole call.
  useEffect(() => {
    if (!BrowserSTT || ears !== "browser") return;
    let stopped = false;
    const rec = new BrowserSTT();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = navigator.language || "en-US";
    flush.current = () => rec.abort(); // onend starts it again
    // Phrases are held, not sent: what you say is sent once you've paused for the chosen wait.
    let text = "";
    let deadline: number | null = null;
    const reset = () => {
      text = "";
      deadline = null;
      setHeld("");
      setInterim("");
      setLeft(null);
    };
    const fire = () => {
      const said = text.trim();
      const pointing = about(during.current);
      const context = contextFor(startedAt.current, Date.now());
      during.current = null;
      reset();
      // Noise, a stray syllable, or nothing: not a question. Back to listening, quietly.
      if (!substantive(said)) {
        setState((st) => (st === "talking" ? "listening" : st));
        return;
      }
      queue.current = queue.current.then(() => heard(said, pointing, context));
    };
    sendNow.current = () => {
      if (text.trim()) fire();
    };
    const tick = setInterval(() => {
      if (deadline === null) return;
      const ms = deadline - Date.now();
      if (ms <= 0) fire();
      else setLeft(ms / 1000);
    }, 50);
    rec.onspeechstart = () => {
      if (muted.current || deaf.current) return;
      if (!during.current) {
        startedAt.current = Date.now();
        during.current = pointingAt(hovered.current);
      }
    };
    let networkErrors = 0;
    rec.onresult = (e) => {
      networkErrors = 0;
      lastResult = Date.now();
      loudMs = 0;
      if (muted.current || deaf.current) return;
      let fin = "";
      let part = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) fin += r[0].transcript;
        else part += r[0].transcript;
      }
      const live = yours(fin || part);
      if (!live) return;
      if (!during.current) {
        startedAt.current = Date.now();
        during.current = pointingAt(hovered.current);
      }
      if (stateRef.current === "listening") setState("talking");
      const done = yours(fin);
      if (done) {
        text = `${text} ${done}`.trim();
        setHeld(text);
      }
      setInterim(part.trim() ? yours(part) : "");
      // Still talking: the clock waits. A finished phrase starts it.
      if (part.trim()) {
        deadline = null;
        setLeft(null);
      } else if (text) {
        deadline = Date.now() + waitRef.current * 1000;
        setLeft(waitRef.current);
      }
    };
    rec.onerror = (e) => {
      // "no-speech" and "aborted" only end this stretch of listening; onend starts the next.
      // Refused while they were in another app: not a refusal of the microphone. Back here, it starts again.
      if (e.error === "not-allowed" && (document.hidden || Date.now() - awayAt < 3000)) return;
      if (e.error === "not-allowed") {
        stopped = true;
        stopMeter();
        setError("The browser didn't allow the microphone.");
      } else if (e.error === "network" && ++networkErrors < 3) {
        // A phone's recognizer drops its connection now and then: started again (onend), it carries on.
      } else if (e.error === "network" || e.error === "service-not-allowed" || e.error === "language-not-supported" || e.error === "audio-capture") {
        // Its recognizer can't work here: hand over to the server's, or say why nothing is heard.
        stopped = true;
        rec.abort();
        stopMeter();
        if (serverEars) setEars("server");
        else setError("This browser can't recognise speech here. Try Chrome or Edge.");
      }
    };
    // It stops by itself after a while (on a phone, after every pause); for the whole call it keeps
    // being started again. "Listening" is said only while it really is: when it's off for more than a
    // moment, the call says it's opening the microphone, until it's back.
    let live = false;
    let offSince = Date.now();
    // Away in another app the browser won't let it listen: it waits, and starts again on the way back.
    let awayAt = document.hidden ? Date.now() : 0;
    const away = () => {
      if (document.hidden) awayAt = Date.now();
      else begin();
    };
    document.addEventListener("visibilitychange", away);
    const begin = () => {
      if (stopped || live || document.hidden) return;
      try {
        rec.start();
      } catch {
        // Still winding down from the last stretch: try again shortly.
        setTimeout(begin, 300);
      }
    };
    rec.onstart = () => {
      live = true;
      earsLive.current = true;
      setStuck(false);
      if (stateRef.current === "starting") setState(listeningOr());
    };
    rec.onend = () => {
      live = false;
      earsLive.current = false;
      offSince = Date.now();
      if (!stopped) setTimeout(begin, 100);
    };
    const watch = setInterval(() => {
      if (stopped || live || Date.now() - offSince < 1500) return;
      if (stateRef.current === "listening") setState("starting");
      if (Date.now() - offSince > 3000) setStuck(true);
      begin();
    }, 500);
    // From a tap: started right there, in the tap, which a phone allows when it wouldn't otherwise.
    startEars.current = () => {
      offSince = Date.now();
      try {
        rec.start();
      } catch {
        rec.abort();
        setTimeout(begin, 200);
      }
    };
    // The recognizer says nothing about what the microphone hears, so the call measures it too:
    // for the level meter, and to notice a recognizer that never answers (some browsers' don't,
    // without any error): after a few seconds of you talking and nothing back, the server's takes over.
    let lastResult = Date.now();
    let loudMs = 0;
    // Typing or looking at another tab isn't speaking: keys click into the microphone, and a hidden tab's recognizer
    // goes quiet. Either starts the count again.
    let asideAt = 0;
    const aside = () => {
      asideAt = Date.now();
      loudMs = 0;
    };
    document.addEventListener("keydown", aside, true);
    document.addEventListener("visibilitychange", aside);
    let meterStream: MediaStream | null = null;
    let meterCtx: AudioContext | null = null;
    let meter: ReturnType<typeof setInterval> | null = null;
    const stopMeter = () => {
      if (meter) clearInterval(meter);
      meterStream?.getTracks().forEach((t) => t.stop());
      void meterCtx?.close().catch(() => {});
    };
    void (async () => {
      // On a phone the microphone has one holder at a time: opened again here, it would cut off the
      // recognizer. There, the recognizer alone hears you.
      if (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) return;
      try {
        meterStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      } catch {
        return;
      }
      if (stopped) return stopMeter();
      meterCtx = new AudioContext();
      const an = meterCtx.createAnalyser();
      an.fftSize = 2048;
      meterCtx.createMediaStreamSource(meterStream).connect(an);
      const buf = new Float32Array(an.fftSize);
      let floor = 0.005;
      let last = performance.now();
      meter = setInterval(() => {
        if (stopped) return stopMeter();
        an.getFloatTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
        const rms = Math.sqrt(sum / buf.length);
        setLevel(Math.min(1, rms / 0.15));
        const now = performance.now();
        const dt = now - last;
        last = now;
        const threshold = Math.max(floor * 3.5, 0.012);
        if (rms < threshold) floor = rms < floor ? floor * 0.9 + rms * 0.1 : floor * 0.995 + rms * 0.005;
        if (muted.current || deaf.current || stateRef.current === "speaking") return;
        if (document.hidden || Date.now() - asideAt < 3000) return;
        // Speech without words back, lately: loud time fades while it's quiet, so pauses and silence never add up.
        loudMs = rms > threshold ? loudMs + dt : Math.max(0, loudMs - dt / 2);
        if (loudMs > 4000 && Date.now() - lastResult > 6000 && Date.now() - asideAt > 6000) {
          stopped = true;
          rec.abort();
          stopMeter();
          if (serverEars) setEars("server");
          // Chrome's and Edge's recognizers run on their makers' servers: quiet there, it's the network, not the browser.
          else if (/Chrome|Edg\//.test(navigator.userAgent))
            setError(`The microphone hears you, but no words are coming back: the browser's speech recognition runs on ${/Edg\//.test(navigator.userAgent) ? "Microsoft's" : "Google's"} servers, which aren't answering from here. Type in the box above meanwhile, or hang up and call again.`);
          else setError("The microphone hears you, but this browser's speech recognition isn't answering. Chrome or Edge recognize speech here; meanwhile, type in the box above.");
        }
      }, 80);
    })();
    setState("starting");
    begin();
    return () => {
      stopped = true;
      earsLive.current = false;
      document.removeEventListener("keydown", aside, true);
      document.removeEventListener("visibilitychange", aside);
      document.removeEventListener("visibilitychange", away);
      stopMeter();
      clearInterval(tick);
      clearInterval(watch);
      rec.abort();
      hush();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ears]);

  // Otherwise: an open microphone, sent to the server's recognizer.
  useEffect(() => {
    if (ears !== "server") return;
    let stopped = false;
    let ctx: AudioContext | null = null;
    let stream: MediaStream | null = null;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      } catch {
        setError("The browser didn't allow the microphone.");
        return;
      }
      if (stopped) return stream.getTracks().forEach((t) => t.stop());
      ctx = new AudioContext();
      const src = ctx.createMediaStreamSource(stream);
      const proc = ctx.createScriptProcessor(FRAME, 1, 1);
      const rate = ctx.sampleRate;
      const frameMs = (FRAME / rate) * 1000;
      const pre: Float32Array[] = [];
      let floor = 0.005;
      let above = 0;
      let quiet = 0;
      let speech: Float32Array[] | null = null;
      let shown = 0;
      // The room's noise, measured before listening: the floor starts from it, not from a guess.
      let settling = SETTLE_MS;
      let settleSum = 0;
      let settleN = 0;
      let forced = false;
      sendNow.current = () => {
        if (speech) forced = true;
      };
      proc.onaudioprocess = (ev) => {
        const x = new Float32Array(ev.inputBuffer.getChannelData(0));
        let sum = 0;
        for (let i = 0; i < x.length; i++) sum += x[i] * x[i];
        const rms = Math.sqrt(sum / x.length);
        const now = performance.now();
        if (now - shown > 80) {
          shown = now;
          setLevel(Math.min(1, rms / 0.15));
        }
        if (settling > 0) {
          settling -= frameMs;
          settleSum += rms;
          settleN++;
          if (settling <= 0) {
            floor = Math.max(0.002, settleSum / settleN);
            earsLive.current = true;
            setState(listeningOr());
          }
          return;
        }
        if (muted.current || deaf.current) {
          speech = null;
          above = 0;
          return;
        }
        // While the librarian talks, it takes clearly louder speech to cut in (its own voice
        // mostly comes back cancelled, but not entirely).
        const talking = stateRef.current === "speaking";
        const threshold = Math.max(floor * 3.5, 0.012) * (talking ? 2.5 : 1);
        if (!speech) {
          // The noise floor follows the room: quickly down, slowly up.
          floor = rms < floor ? floor * 0.9 + rms * 0.1 : floor * 0.995 + rms * 0.005;
          pre.push(x);
          while (pre.length * frameMs > PRE_ROLL_MS) pre.shift();
          above = rms > threshold ? above + frameMs : 0;
          if (above >= START_MS) {
            speech = [...pre];
            quiet = 0;
            startedAt.current = Date.now();
            during.current = pointingAt(hovered.current);
            setState("talking");
          }
          return;
        }
        speech.push(x);
        quiet = rms > threshold * 0.7 ? 0 : quiet + frameMs;
        const long = speech.length * frameMs;
        const end = Math.max(END_MS, waitRef.current * 1000);
        // Repainted with the level meter (shown was just set), not on every frame.
        if (shown === now) setLeft(quiet > 150 ? Math.max(0, (end - quiet) / 1000) : null);
        if (quiet >= end || long > 60_000 || forced) {
          forced = false;
          setLeft(null);
          const said = speech;
          speech = null;
          above = 0;
          const pointing = about(during.current);
          during.current = null;
          if (long - quiet < MIN_MS) {
            setState((s) => (s === "talking" ? "listening" : s));
            return;
          }
          const blob = wav(said, rate);
          const context = contextFor(startedAt.current, Date.now() - quiet);
          queue.current = queue.current.then(() => heard(blob, pointing, context));
        }
      };
      src.connect(proc);
      // A ScriptProcessor only runs while connected to an output; it writes silence.
      // It says it's listening once the room has been measured.
      proc.connect(ctx.destination);
    })();
    return () => {
      stopped = true;
      earsLive.current = false;
      stream?.getTracks().forEach((t) => t.stop());
      void ctx?.close();
      hush();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ears]);

  const toggleMute = () => {
    muted.current = !muted.current;
    if (stateRef.current === "listening" || stateRef.current === "talking" || stateRef.current === "muted") setState(listeningOr());
  };

  // M mutes and unmutes (not while typing somewhere).
  useEffect(() => {
    const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || ["INPUT", "TEXTAREA"].includes(t.tagName));
    const down = (e: KeyboardEvent) => {
      if ((e.key === "m" || e.key === "M") && !e.repeat && !e.metaKey && !e.ctrlKey && !typing(e.target)) (stateRef.current === "speaking" ? interrupt : toggleMute)();
    };
    window.addEventListener("keydown", down);
    return () => window.removeEventListener("keydown", down);
  });

  // The log follows what's being said, as it grows.
  const logRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [held, interim, turns]);

  const where = pointed.selection ? `your selection “${pointed.selection.slice(0, 50)}${pointed.selection.length > 50 ? "…" : ""}”` : pointed.pieceText ? `“${pointed.pieceText.slice(0, 50)}…”` : "";
  const status = {
    starting: "Opening the microphone…",
    listening: where ? `Listening. Pointing at ${where}` : "Listening",
    talking:
      left !== null
        ? "Sending when the bar runs out. Keep talking to add more, or click the bar to send now"
        : where
          ? `Hearing you, about ${where}`
          : "Hearing you…",
    hearing: BrowserSTT ? "Got it…" : "Working out what you said…",
    thinking: "Thinking…",
    speaking: "Speaking. You're muted until it's done: Interrupt (M) to cut in",
    muted: "Muted (M to unmute)",
  }[state];

  /** Picks a numbered thing by clicking its number: a turn of its own, as if they'd said it. */
  const pick = (m: Mark) => {
    const context = { ...contextFor(Date.now(), Date.now() + 1), picked: m.n };
    queue.current = queue.current.then(() => heard(`Number ${m.n}`, { cardId: m.cardId, ...(m.key ? { key: m.key } : {}) }, context));
  };

  // On the page itself, not inside the canvas: above everything on it, the minimap included, so hanging up is always in reach.
  return createPortal(
    <div className="call-bar" onPointerDown={(e) => e.stopPropagation()}>
      {marks.length > 0 && <Marks marks={marks} onPick={pick} />}
      {!folded && (
        <div className="call-log" ref={logRef}>
        {turns.slice(-6).map((t, i) =>
          t.role === "sent" ? (
            <div key={i} className="call-turn sent">
              <span className="call-sent">
                [text {t.n}: <span className="call-sent-text">{t.text}</span>]
              </span>
              {!t.seen && <span className="muted small"> (the librarian will see this the next time you speak, or now with Send now)</span>}
            </div>
          ) : (
            <div key={i} className={`call-turn ${t.role}`}>
              {t.saw && <img className="call-saw" src={t.saw} alt="What the librarian looked at through your camera" title="What the librarian looked at through your camera" />}
              <span className="call-who">{t.role === "you" ? "You" : "Librarian"}</span> {t.text}
            </div>
          ),
        )}
        {ears === "browser" && earsBack && (
          <div className="muted small call-ears">The server's speech recognition isn't answering, so your browser is listening instead. Say that last bit again.</div>
        )}
        {ears === "server" && switched && (
          <div className="muted small call-ears">This browser's speech recognition didn't work, so the server is listening instead: your words appear when you pause.</div>
        )}
        {(held || interim) && (
          <div className="call-turn you live">
            <span className="call-who">You</span> {held}
            {interim && <i className="call-interim"> {interim}</i>}
          </div>
        )}
        {!turns.length && !held && !interim && (
          <div className="call-turn muted">
            Just talk. Keep your hand on the canvas: point at a piece and say “break this down”, “why?”, or “what does this word mean?”.
          </div>
        )}
        </div>
      )}
      {!folded && (
      <form
        className="call-type"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <input
          type="text"
          value={typed}
          maxLength={4000}
          placeholder="Paste a link or type something to show the librarian…"
          aria-label="Text for the librarian"
          onChange={(e) => setTyped(e.target.value)}
        />
        <button
          type="button"
          className="small call-send-now"
          disabled={!typed.trim() && !turns.some((t) => t.role === "sent" && !t.seen)}
          onClick={sendTyped}
          title="Send it as your turn now, without speaking"
        >
          Send now
        </button>
      </form>
      )}
      {/* What's happening, on a line of its own so it's never squeezed out by the buttons. */}
      <div className="call-status-line">
        <span className="call-status">
          {(state === "hearing" || state === "thinking" || state === "starting") && <span className="spinner" />} {status}
          {state === "thinking" && tokens > 0 && <span className="muted"> · {tokens.toLocaleString()} tokens</span>}
          {stuck && state === "starting" && (
            <button type="button" className="call-start-mic" onClick={() => startEars.current()}>
              Start the microphone
            </button>
          )}

        </span>
        <button type="button" className="call-fold" onClick={() => setFolded(!folded)} aria-expanded={!folded} title={folded ? "Show the conversation" : "Hide the conversation"} aria-label={folded ? "Show the conversation" : "Hide the conversation"}>
          <span aria-hidden>{folded ? "▸" : "▾"}</span>
        </button>
        {error &&
          (again.current ? (
            <button
              type="button"
              className="link call-error"
              title="Send what you said again"
              onClick={() => {
                const go = again.current;
                again.current = null;
                setError(null);
                go?.();
              }}
            >
              {error}. Tap to try again.
            </button>
          ) : (
            <span className="call-error">{error}</span>
          ))}
      </div>
      {marks.length > 0 && (
        <div className="call-choices">
          <span className="muted small">Say or click one:</span>
          {marks.map((m) => (
            <button key={m.n} type="button" className="secondary" onClick={() => pick(m)}>
              <b>{m.n}</b> {m.label}
            </button>
          ))}
        </div>
      )}
      <div className="call-controls">
        <span className={`call-mic ${state}`} title={state === "muted" ? "Muted" : state === "speaking" ? "Not listening while the librarian speaks" : state === "starting" ? "Starting the microphone" : "The microphone is open"}>
          <span className="call-level" style={{ transform: `scaleY(${state === "muted" || state === "speaking" ? 0.08 : Math.max(0.08, level)})` }} />
        </span>
        {serverVoice && "speechSynthesis" in window ? (
          <select
            className="call-voice"
            value={voice}
            onChange={(e) => pickVoice(e.target.value as Voice)}
            title="The librarian's voice: the browser's starts at once; the natural one sounds better but takes a moment"
          >
            <option value="browser">Browser voice</option>
            <option value="server">Natural voice</option>
          </select>
        ) : (
          <span className="call-spacer" />
        )}
        <Countdown wait={wait} left={left} onLess={() => setWait(-1)} onMore={() => setWait(1)} onSendNow={() => sendNow.current()} />
        {/* The call's own buttons: on a phone, a row of their own. */}
        <span className="call-actions">
        {/* One place, one key: while it speaks, this cuts it off; otherwise it mutes. */}
        <button
          type="button"
          className={state === "speaking" ? "call-mute interrupting" : `secondary call-mute${state === "muted" ? " off" : ""}`}
          onClick={state === "speaking" ? interrupt : toggleMute}
          title={state === "speaking" ? "Stop it talking and listen to you (M)" : state === "muted" ? "Unmute (M)" : "Mute (M)"}
          aria-label={state === "speaking" ? "Interrupt" : state === "muted" ? "Unmute" : "Mute"}
        >
          <i className={`bi ${state === "speaking" ? "bi-stop-fill" : state === "muted" ? "bi-mic-mute" : "bi-mic"}`} aria-hidden />
        </button>
        <button
          type="button"
          className={`secondary call-speak${silent ? " off" : ""}`}
          aria-pressed={!silent}
          aria-label="Librarian's voice"
          onClick={() => {
            // Off while it's talking: it stops now.
            if (!silent && state === "speaking") interrupt();
            setSilent(!silent);
          }}
          title={silent ? "The librarian answers in words on screen only. Click to hear it again." : "The librarian answers aloud. Click to have it answer on screen only (somewhere quiet)."}
        >
          <i className={`bi ${silent ? "bi-volume-mute" : "bi-volume-up"}`} aria-hidden />
        </button>
        {onCamera && (
          <button
            type="button"
            className="secondary call-cam"
            title="Put your camera on the canvas: hold your paper or board up to it and ask “is this right?”. The librarian looks when your words need it."
            aria-label="Camera"
            onClick={onCamera}
          >
            <i className="bi bi-camera-video" aria-hidden />
          </button>
        )}
        <button type="button" className="call-end" onClick={onClose} title="Hang up" aria-label="Hang up">
          <i className="bi bi-telephone-x" aria-hidden />
        </button>
        </span>
      </div>
    </div>,
    document.body,
  );
}

/** The numbers the librarian put on screen, each on its card or piece, kept in place as the canvas moves. */
function Marks({ marks, onPick }: { marks: Mark[]; onPick: (m: Mark) => void }) {
  const [at, setAt] = useState<Record<number, { x: number; y: number; w: number; h: number } | null>>({});
  useEffect(() => {
    let raf = 0;
    const outlined: Element[] = [];
    const find = (m: Mark) => {
      const card = itemEl(m.cardId);
      if (!card) return null;
      return (m.key && card.querySelector(`[data-a="${m.key}"], [data-x="${m.key}"]`)) || card;
    };
    for (const m of marks) {
      const el = find(m);
      if (el) {
        el.classList.add("call-marked");
        outlined.push(el);
      }
    }
    const tick = () => {
      const next: Record<number, { x: number; y: number; w: number; h: number } | null> = {};
      for (const m of marks) {
        const r = find(m)?.getBoundingClientRect();
        next[m.n] = r ? { x: r.left, y: r.top, w: r.width, h: r.height } : null;
      }
      setAt(next);
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => {
      cancelAnimationFrame(raf);
      outlined.forEach((el) => el.classList.remove("call-marked"));
    };
  }, [marks]);
  // On the page itself: the call bar is transformed, which would pin these to it.
  return createPortal(
    <>
      {marks.map((m) => {
        const r = at[m.n];
        if (!r) return null;
        // Off screen: held at the edge, with an arrow pointing the way to it.
        const left = Math.min(innerWidth - 40, Math.max(4, r.x - 14));
        const top = Math.min(innerHeight - 40, Math.max(56, r.y - 14));
        const off = r.x + r.w < 0 ? "←" : r.x > innerWidth ? "→" : r.y + r.h < 56 ? "↑" : r.y > innerHeight ? "↓" : "";
        return (
          <button key={m.n} type="button" className={`call-mark${off ? " off" : ""}`} style={{ left, top }} title={`${m.label}: click, or say "${m.n}"`} onClick={() => onPick(m)}>
            {off === "←" || off === "↑" ? off : ""}
            {m.n}
            {off === "→" || off === "↓" ? off : ""}
          </button>
        );
      })}
    </>,
    document.body,
  );
}

/**
 * The pause before what you said is sent: a bar that shrinks to nothing as the pause runs out,
 * with − and + to make it shorter or longer (some things take more thought before they're done).
 * Clicking the bar sends at once.
 */
function Countdown({ wait, left, onLess, onMore, onSendNow }: { wait: number; left: number | null; onLess: () => void; onMore: () => void; onSendNow: () => void }) {
  const frac = left === null ? 1 : Math.max(0, Math.min(1, left / wait));
  const label = (n: number) => (n < 1 ? `${n * 1000} ms` : `${n} s`);
  return (
    <div className="call-wait" role="group" aria-label="Pause before sending">
      <button type="button" className="secondary call-wait-btn" onClick={onLess} disabled={wait <= WAITS[0]} title="Send sooner after you stop talking" aria-label="Shorter pause">
        −
      </button>
      <button
        type="button"
        className={`call-wait-bar ${left !== null ? "running" : ""}`}
        onClick={onSendNow}
        disabled={left === null}
        title={left !== null ? "Sending when this runs out: click to send now" : `Sends ${label(wait)} after you stop talking`}
        aria-label={left !== null ? `Sending in ${left.toFixed(1)} seconds; click to send now` : `Pause before sending: ${label(wait)}`}
      >
        <span className="call-wait-fill" style={{ transform: `scaleX(${frac})` }} />
        <span className="call-wait-label">{left !== null ? `${left.toFixed(1)} s` : label(wait)}</span>
      </button>
      <button type="button" className="secondary call-wait-btn" onClick={onMore} disabled={wait >= WAITS[WAITS.length - 1]} title="Wait longer after you stop talking, to think" aria-label="Longer pause">
        +
      </button>
    </div>
  );
}
