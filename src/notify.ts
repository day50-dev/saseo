// Telling you when slow work is done. A card or a map can take minutes; if one took longer than LONG_MS and
// you've gone to another tab, a notification says it's ready (or has a question, or didn't finish), and
// the tab's title counts what you haven't seen. Quick work, or work you watched finish, says nothing. A question
// waiting for your answer is counted in the title however it came, until it's answered.
// Permission is asked for only once something has run past LONG_MS, when the reason is plain.
import { useEffect, useRef, useState } from "react";
import type { Item } from "../shared/canvas.ts";

export const LONG_MS = 90_000;
const DECLINED = "librarian.notify.declined";

const working = (i: Item) =>
  !i.hidden &&
  ((i.kind === "card" && (i.stage === "reading" || i.stage === "searching" || i.stage === "writing" || i.stage === "checking")) ||
    (i.kind === "outline" && i.outlineState === "mapping"));

const nameOf = (i: Item) => {
  const t = i.kind === "card" ? (i.subject ?? i.origin?.title ?? i.selection ?? "") : i.kind === "outline" ? (i.title ?? "") : "";
  return t.length > 70 ? `${t.slice(0, 70)}…` : t;
};

/** What to say about a slow thing that just stopped working. */
function sayDone(i: Item): string {
  const n = nameOf(i);
  if (i.kind === "outline") return i.outlineState === "failed" ? `The map of “${n}” couldn't be drawn` : `The map of “${n}” is ready`;
  if (i.kind === "card" && i.stage === "asking") return `“${n}” has a question for you`;
  if (i.kind === "card" && i.stage === "failed") return `“${n}” didn't finish`;
  return `“${n}” is ready`;
}

/**
 * Whether a notification can be shown from this page while it's in the background. Not on a phone:
 * a phone's browser shows them only through a service worker and freezes background tabs, so the
 * promise couldn't be kept; it isn't made.
 */
const supported = () => {
  if (typeof window === "undefined" || !("Notification" in window)) return false;
  const mobile = (navigator as Navigator & { userAgentData?: { mobile?: boolean } }).userAgentData?.mobile ?? /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
  return !mobile;
};
const declined = () => {
  try {
    return localStorage.getItem(DECLINED) === "1";
  } catch {
    return false;
  }
};

/**
 * Watches the canvas's slow work. Returns whether to offer notifications now (something has run past
 * LONG_MS and the browser hasn't been asked yet), and the answers to that offer.
 */
export function useLongWorkNotices(items: Item[], title: string, goTo: (id: string) => void) {
  const started = useRef(new Map<string, number>());
  const [unseen, setUnseen] = useState(0);
  const [slow, setSlow] = useState(false);
  const [asked, setAsked] = useState(() => !supported() || Notification.permission !== "default" || declined());
  const goRef = useRef(goTo);
  goRef.current = goTo;

  useEffect(() => {
    const now = Date.now();
    const byId = new Map(items.map((i) => [i.id, i]));
    for (const i of items) if (working(i) && !started.current.has(i.id)) started.current.set(i.id, now);
    for (const [id, t] of [...started.current]) {
      const i = byId.get(id);
      if (i && working(i)) continue;
      started.current.delete(id);
      if (!i || i.hidden || now - t < LONG_MS || !document.hidden) continue;
      // A question is counted while it waits (below), not as something seen or unseen.
      if (!(i.kind === "card" && i.stage === "asking")) setUnseen((n) => n + 1);
      if (supported() && Notification.permission === "granted") {
        try {
          const note = new Notification(sayDone(i), { body: title ? `On “${title}” in Saseo` : "In Saseo", tag: `saseo-${id}` });
          note.onclick = () => {
            window.focus();
            goRef.current(id);
            note.close();
          };
        } catch {
          // This browser shows them only another way; the title's count still says it.
        }
      }
    }
    if (!started.current.size) setSlow(false);
  }, [items, title]);

  // Something has been working past the threshold: the moment to offer.
  useEffect(() => {
    const tick = setInterval(() => {
      const now = Date.now();
      setSlow([...started.current.values()].some((t) => now - t >= LONG_MS));
    }, 5000);
    return () => clearInterval(tick);
  }, []);

  // The title counts what finished while you were away, until you come back, and every question waiting for an
  // answer, until it's answered (the user, 2027-01-01: "if a question appears we should do the document.title like (1)").
  const questions = items.filter((i) => i.kind === "card" && !i.hidden && i.stage === "asking").length;
  useEffect(() => {
    const n = unseen + questions;
    document.title = `${n ? `(${n}) ` : ""}${title ? `${title} · Saseo` : "Saseo"}`;
  }, [unseen, questions, title]);
  useEffect(() => {
    const back = () => !document.hidden && setUnseen(0);
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, []);

  return {
    offer: slow && !asked,
    allow: async () => {
      setAsked(true);
      if (supported()) await Notification.requestPermission().catch(() => "denied");
    },
    decline: () => {
      setAsked(true);
      try {
        localStorage.setItem(DECLINED, "1");
      } catch {
        // Asked again next time.
      }
    },
  };
}
