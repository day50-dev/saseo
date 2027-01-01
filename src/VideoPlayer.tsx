// A YouTube video on the canvas, playing in place, with a button to stop where it lost you.
// When the uploader doesn't allow embedding, it plays our own copy instead (fetched by the server).
import { CloseButton } from "./CloseButton.tsx";
import { useEffect, useRef, useState } from "react";
import { clock, type CopyProgress, type ImageItem } from "../shared/canvas.ts";
import { assetUrl } from "./canvasApi.ts";
import { players, type YTPlayer, youtubeApi } from "./youtube.ts";
import { PanelPad } from "./PanelPad.tsx";
import { FullButton } from "./Card.tsx";

export const STOP_BAR = 40; // world pixels under the video taken by its Stop bar
export const SAID_H = 96; // and by what's being said, under the bar (on screen, like the bar)

// The IFrame API's errors for "the owner doesn't allow playing this on other sites".
const NOT_EMBEDDABLE = new Set([101, 150, 152, 153]);

// Moved into the panel or back, a player is made again: it picks up where the last one was, playing if it was.
const handoff = new Map<string, { t: number; playing: boolean }>();
const keep = (id: string, p: YTPlayer | undefined) => {
  if (!p) return;
  try {
    handoff.set(id, { t: p.getCurrentTime(), playing: p.getPlayerState() === 1 });
  } catch {}
};
const resume = (id: string, p: YTPlayer) => {
  const h = handoff.get(id);
  if (!h) return;
  handoff.delete(id);
  if (h.t > 0) p.seekTo(h.t, true);
  if (h.playing) p.playVideo();
};

export function VideoPlayer({
  item,
  z,
  selected,
  onStop,
  onNeedCopy,
  onResize,
  autoPlay = false,
  onMap,
  mapped,
  far,
  canvasId,
  onExplain,
  inPanel = false,
  onPanel,
}: {
  canvasId: string;
  /** Read in the panel, beside the canvas, rather than in its place on it. */
  inPanel?: boolean;
  /** In the panel: its button to close it. */
  onPanel?: () => void;
  /** Words selected in what was said, near `t` seconds in: stop there and explain them. */
  onExplain?: (words: string, t: number) => Promise<void>;
  item: ImageItem;
  /** Start playing as soon as it's ready (it was just chosen from a set of videos). */
  autoPlay?: boolean;
  z: number | undefined;
  selected: boolean;
  /** Stop at this many seconds in: capture the moment. */
  onStop: (t: number) => Promise<void>;
  /** YouTube won't play it here: ask the server for our own copy. */
  onNeedCopy: () => void;
  /** Its corner or right edge is being dragged: bigger or smaller. */
  onResize: (e: React.PointerEvent) => void;
  /** Map it (or, once it has one, go to its map): an icon in its own bar, as on a PDF. */
  onMap?: () => void;
  mapped?: boolean;
  /** Zoomed far out, where words can't be read: what's said isn't shown, as on cards (the user, 2026-12-30). */
  far?: boolean;
}) {
  const v = item.video!;
  const [blocked, setBlocked] = useState(false);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const own = v.hosted === "ready";
  // Not playable here yet: the uploader disallows embedding, the player refused, or the server is fetching a copy for either reason.
  const waiting = !own && (v.embeddable === false || blocked || (Boolean(v.why) && v.hosted !== undefined));

  const stop = async () => {
    const p = players.get(item.id);
    if (!p || busy) return;
    p.pauseVideo();
    setBusy(true);
    try {
      await onStop(p.getCurrentTime());
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className={`video-item ${selected ? "selected" : ""}${inPanel ? " in-panel" : ""}`}
      data-video-id={item.id}
      style={inPanel ? undefined : { left: item.x, top: item.y, width: item.w, zIndex: z, display: item.collapsed ? "none" : undefined }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {inPanel && (
        // As a PDF's in the panel: its button and × on top, the title under them.
        <div className="doc-head">
          <span className="doc-head-tools">
            {onPanel && (
              <button type="button" className="icon-btn max-btn on" onClick={onPanel} title="Close the panel (Esc)" aria-label="Close the panel">
                <i className="bi bi-layout-sidebar-inset" aria-hidden />
              </button>
            )}
            <PanelPad />
            <FullButton />
          </span>
          {onPanel && (
            <CloseButton onClick={onPanel} label="Close the panel" title="Close the panel (Esc)" />
          )}
          <span className="doc-head-title" title={v.title}>
            ▶ {v.title}
          </span>
        </div>
      )}
      <div className="video-frame" style={inPanel ? { aspectRatio: `${item.w} / ${item.h}` } : { height: item.h }}>
        {own ? (
          <OwnCopy item={item} onReady={() => setReady(true)} />
        ) : waiting ? (
          <div className="video-wait" style={{ backgroundImage: item.asset ? `url(${assetUrl(item.asset)})` : undefined }}>
            <CopyStatus item={item} onRetry={onNeedCopy} />
          </div>
        ) : (
          <YouTubeEmbed
            item={item}
            onReady={() => {
              setReady(true);
              if (autoPlay) players.get(item.id)?.playVideo();
            }}
            onBlocked={() => {
              setBlocked(true);
              setReady(false);
              onNeedCopy();
            }}
          />
        )}
      </div>
      <div className="video-bar" style={{ height: STOP_BAR }}>
        <button type="button" className="video-stop doc-icon" disabled={!ready || busy || waiting} onClick={stop} title="Stop here and ask: pause, and put this moment on the canvas (the frame, and what was said around it). Before it starts: a card for the whole video, as for a PDF" aria-label="Stop here and ask">
          {busy ? <span className="spinner" /> : <i className="bi bi-chat-left-text" aria-hidden />}
        </button>
        {onMap && (
          <button type="button" className={`doc-icon doc-map video-map${mapped ? " on" : ""}`} onClick={onMap} title={mapped ? "Go to its map" : "Map this video"} aria-label={mapped ? "Its map" : "Map it"}>
            <i className="bi bi-diagram-3" aria-hidden />
          </button>
        )}
        <span className="muted small">{busy ? "Getting the frame and what was said…" : v.audio ? "Stop, then select words from what was said." : `${own && !v.videoId.startsWith("saseo-") ? "Playing the librarian's copy. " : ""}Stop, then box anything in the frame, or select words from what was said.`}</span>
      </div>
      <Said item={item} canvasId={canvasId} onExplain={onExplain} far={far} />
      {!inPanel && <div className="video-resize" title="Drag to make this video bigger or smaller" onPointerDown={onResize} />}
      {!inPanel && <div className="video-resize-grip" title="Drag to make this video bigger or smaller" onPointerDown={onResize} />}
    </div>
  );
}

function YouTubeEmbed({ item, onReady, onBlocked }: { item: ImageItem; onReady: () => void; onBlocked: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const cb = useRef({ onReady, onBlocked });
  cb.current = { onReady, onBlocked };
  const videoId = item.video!.videoId;

  useEffect(() => {
    let gone = false;
    const el = document.createElement("div");
    host.current?.append(el);
    youtubeApi().then((YT) => {
      if (gone) return;
      const p = new YT.Player(el, {
        // YouTube's privacy-enhanced player: no YouTube cookies until the video is played.
        host: "https://www.youtube-nocookie.com",
        videoId,
        width: "100%",
        height: "100%",
        playerVars: { rel: 0, modestbranding: 1, playsinline: 1 },
        events: {
          onReady: () => {
            resume(item.id, p);
            cb.current.onReady();
          },
          onError: (e) => {
            if (NOT_EMBEDDABLE.has(e.data ?? 0)) cb.current.onBlocked();
          },
        },
      });
      players.set(item.id, p);
    });
    return () => {
      gone = true;
      keep(item.id, players.get(item.id));
      players.get(item.id)?.destroy();
      players.delete(item.id);
      el.remove();
    };
  }, [videoId, item.id]);

  return <div className="video-host" ref={host} />;
}

/** Our own copy, in a plain video element, driven through the same calls as YouTube's player. */
function OwnCopy({ item, onReady }: { item: ImageItem; onReady: () => void }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const p: YTPlayer = {
      getCurrentTime: () => el.currentTime,
      pauseVideo: () => el.pause(),
      playVideo: () => void el.play().catch(() => {}),
      seekTo: (s) => {
        el.currentTime = s;
      },
      getPlayerState: () => (el.paused ? 2 : 1),
      destroy: () => {},
    };
    players.set(item.id, p);
    return () => {
      keep(item.id, p);
      players.delete(item.id);
    };
  }, [item.id]);
  // Until it plays: Saseo's own open on their title card, so that first frame is their picture. Another's
  // first frame is often black, so its thumbnail stands in.
  const own = /^saseo-/.test(item.video!.videoId);
  const src = `/api/videos/${item.video!.videoId}.mp4`;
  return (
    <video
      ref={ref}
      className="video-own"
      src={own ? `${src}#t=0.001` : src}
      poster={!own && item.asset ? assetUrl(item.asset) : undefined}
      controls
      preload="metadata"
      onLoadedMetadata={() => {
        const p = players.get(item.id);
        if (p) resume(item.id, p);
        onReady();
      }}
    />
  );
}

const mb = (n: number) => `${(n / 1e6).toFixed(n < 1e7 ? 1 : 0)} MB`;

function duration(s: number): string {
  if (s < 60) return `${Math.round(s)} s`;
  const m = Math.round(s / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}

/** Why the video isn't playing yet, and how the download of our copy is going. */
function CopyStatus({ item, onRetry }: { item: ImageItem; onRetry: () => void }) {
  const v = item.video!;
  const [p, setP] = useState<CopyProgress | null>(null);
  const failed = v.hosted === "failed";

  useEffect(() => {
    if (failed) return;
    let gone = false;
    const tick = async () => {
      try {
        const r = await fetch(`/api/video-progress/${v.videoId}`);
        if (r.ok && !gone) setP((await r.json()) as CopyProgress);
      } catch {}
    };
    void tick();
    const t = setInterval(tick, 1000);
    return () => {
      gone = true;
      clearInterval(t);
    };
  }, [v.videoId, failed]);

  const why =
    v.why === "player-refused"
      ? "YouTube refused to play this video on another site,"
      : "This video's owner doesn't allow it to be played on other sites,";
  const part = p?.phase === "sound" || v.audio ? "the sound" : "the picture";
  let status: React.ReactNode;
  if (failed) {
    status = (
      <>
        The download failed{v.hostError ? `: ${v.hostError}` : "."}{" "}
        <button type="button" onClick={onRetry}>
          Try again
        </button>
      </>
    );
  } else if (!p || p.phase === "starting") status = "Starting the download…";
  else if (p.phase === "joining") status = v.audio ? "Putting the sound under its cover art…" : "Putting the picture and sound together…";
  else if (p.phase === "ready") status = "Downloaded; starting it…";
  else if (p.phase === "failed") status = `The download failed${p.error ? `: ${p.error}` : "."}`;
  else
    status = [
      `Downloading ${part}`,
      p.percent !== undefined ? `${Math.floor(p.percent)}%` : "",
      p.bytes !== undefined && p.total ? `${mb(p.bytes)} of ${mb(p.total)}` : p.bytes !== undefined ? mb(p.bytes) : "",
      p.speed ? `${mb(p.speed)}/s` : "",
      p.eta !== undefined ? `about ${duration(p.eta)} left` : "",
    ]
      .filter(Boolean)
      .join(" · ");

  const showBar = !failed && p && (p.phase === "video" || p.phase === "sound") && p.percent !== undefined;
  return (
    <div className={`video-wait-note ${failed ? "failed" : ""}`}>
      <div className="video-wait-why">
        {v.audio ? "The librarian is downloading this episode to play here." : <>{why} so the librarian is downloading a copy to play here instead.</>}
      </div>
      <div className="video-wait-status">
        {!failed && <span className="spinner" />} {status}
      </div>
      {showBar && (
        <div className="video-wait-bar" role="progressbar" aria-valuenow={Math.floor(p!.percent!)} aria-valuemin={0} aria-valuemax={100}>
          <div style={{ width: `${p!.percent}%` }} />
        </div>
      )}
    </div>
  );
}

type Line = { t: number; text: string };

/**
 * What's being said, under the video, following it as it plays: the lecture's own words, selectable, so a part that
 * lost you can be asked about even when the picture is only the lecturer. Its lines are the captions (or what was
 * heard of our copy); selecting words offers Explain, which stops there and explains them from the lecture.
 */
function Said({ item, canvasId, onExplain, far }: { item: ImageItem; canvasId: string; onExplain?: (words: string, t: number) => Promise<void>; far?: boolean }) {
  const [lines, setLines] = useState<Line[] | null>(null);
  // Being listened to (it has no captions): seconds heard so far, or null when it isn't.
  const [heard, setHeard] = useState<number | null>(null);
  const [now, setNow] = useState(0);
  const [picked, setPicked] = useState<{ words: string; t: number; x: number; y: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  // The transcript, again now and then while it's still being heard.
  useEffect(() => {
    let gone = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = async () => {
      try {
        const r = await fetch(`/api/canvases/${encodeURIComponent(canvasId)}/videos/${encodeURIComponent(item.id)}/transcript`);
        if (!r.ok || gone) return;
        const j = (await r.json()) as { caps: Line[]; piece?: number; upTo?: number; done?: boolean; hearing?: boolean };
        setLines(j.caps);
        setHeard(j.hearing ? (j.upTo ?? 0) : null);
        if (j.hearing) timer = setTimeout(load, 10_000);
        else if (!j.caps.length) timer = setTimeout(load, 20_000);
      } catch {
        if (!gone) timer = setTimeout(load, 20_000);
      }
    };
    void load();
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [canvasId, item.id]);

  // Where the video is, twice a second; still while paused, so the words stay put to select.
  useEffect(() => {
    const tick = setInterval(() => {
      const p = players.get(item.id);
      if (!p) return;
      try {
        const t = p.getCurrentTime();
        if (Number.isFinite(t)) setNow((was) => (Math.abs(was - t) > 0.4 ? t : was));
      } catch {}
    }, 500);
    return () => clearInterval(tick);
  }, [item.id]);

  // The last minute up to where it is, the newest at the bottom.
  const shown = (lines ?? []).filter((l) => l.t <= now + 1 && l.t >= now - 60);
  const last = shown.at(-1)?.t;
  useEffect(() => {
    const el = box.current;
    if (el && !picked) el.scrollTop = el.scrollHeight;
  }, [last, picked]);

  const onUp = () => {
    const sel = window.getSelection();
    const words = sel?.toString().replace(/\s+/g, " ").trim() ?? "";
    const el = box.current;
    if (!sel || !words || !el || !sel.rangeCount || !el.contains(sel.anchorNode)) return setPicked(null);
    // Stopped at the end of the line the selection ends in, so what was said around it is all there.
    const end = (sel.focusNode instanceof Element ? sel.focusNode : sel.focusNode?.parentElement)?.closest<HTMLElement>("[data-t]");
    const t = Math.max(Number(end?.dataset.t ?? now), now);
    const r = sel.getRangeAt(0).getBoundingClientRect();
    const c = el.getBoundingClientRect();
    const scale = c.width / el.offsetWidth || 1;
    setPicked({ words: words.slice(0, 1000), t, x: (r.left - c.left) / scale, y: (r.bottom - c.top) / scale + el.scrollTop });
  };

  const explain = async () => {
    if (!picked || !onExplain || busy) return;
    players.get(item.id)?.pauseVideo();
    setBusy(true);
    try {
      await onExplain(picked.words, picked.t);
    } finally {
      setBusy(false);
      setPicked(null);
      window.getSelection()?.removeAllRanges();
    }
  };

  return (
    <div className="video-said" style={{ height: SAID_H, visibility: far ? "hidden" : undefined }} ref={box} onMouseUp={onUp} onTouchEnd={() => setTimeout(onUp, 0)}>
      {lines === null ? (
        <span className="muted small">Getting what's said…</span>
      ) : heard !== null && (!lines.length || !shown.length) ? (
        <span className="muted small video-hearing">
          <span className="spinner" /> It has no captions, so Saseo is listening to it: {clock(heard)}
          {item.video?.duration ? ` of ${clock(item.video.duration)}` : ""} heard so far.
        </span>
      ) : !lines.length ? (
        <span className="muted small">No captions for this video yet.</span>
      ) : !shown.length ? (
        <span className="muted small">What's said shows here as it plays.</span>
      ) : (
        shown.map((l) => (
          <span key={l.t} data-t={l.t} className="said-line">
            {l.text}{" "}
          </span>
        ))
      )}
      {picked && onExplain && (
        <button type="button" className="said-explain" style={{ left: Math.max(0, picked.x), top: picked.y + 4 }} onMouseDown={(e) => e.preventDefault()} onClick={() => void explain()} disabled={busy}>
          {busy ? <span className="spinner" /> : <i className="bi bi-question-circle" aria-hidden />} Explain
        </button>
      )}
    </div>
  );
}
