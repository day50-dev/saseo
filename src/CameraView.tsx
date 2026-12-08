// A live camera on the canvas, built like the YouTube player so there's one thing to learn: the
// picture, and under it the same Stop here and ask bar (its speech-bubble icon). Stopping snaps the frame into a photo
// beside it, to box what you want explained. It resizes like a video, and Flip switches cameras
// (front and back on a phone). Whoever opens the canvas sees their own camera here.
import { useEffect, useRef, useState } from "react";
import type { ImageItem } from "../shared/canvas.ts";
import { STOP_BAR } from "./VideoPlayer.tsx";

/** A frame at full size, as a JPEG file. */
async function snapFrame(v: HTMLVideoElement): Promise<File | null> {
  if (!v.videoWidth) return null;
  const c = document.createElement("canvas");
  c.width = v.videoWidth;
  c.height = v.videoHeight;
  c.getContext("2d")?.drawImage(v, 0, 0);
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.9));
  return blob ? new File([blob], `Camera ${new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}.jpg`, { type: "image/jpeg" }) : null;
}

export function CameraView({
  item,
  z,
  selected,
  startOn = false,
  onSnap,
  onResize,
  share = false,
  remoteAt,
  frameUrl,
  onFrame,
}: {
  item: ImageItem;
  z: number | undefined;
  selected: boolean;
  /** Start the camera at once (it was just put here); otherwise wait for a click, so opening a canvas never turns a camera on. */
  startOn?: boolean;
  /** A frame snapped: put it on the canvas as a photo. */
  onSnap: (file: File) => Promise<void>;
  onResize: (e: React.PointerEvent) => void;
  /** Another copy of the canvas is open (your other device): share a still about once a second. */
  share?: boolean;
  /** When the newest still from this camera on another device arrived, if one has. */
  remoteAt?: number;
  /** Where that still is. */
  frameUrl?: string;
  onFrame?: (jpeg: Blob) => Promise<void>;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const [on, setOn] = useState(startOn);
  // Which camera: the back one first (it faces the paper); Flip goes through the others.
  const [which, setWhich] = useState<{ facing: "environment" | "user"; device?: string }>({ facing: "environment" });
  const [cameras, setCameras] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!on) return;
    let stopped = false;
    setError("");
    const video = which.device ? { deviceId: { exact: which.device } } : { facingMode: { ideal: which.facing } };
    navigator.mediaDevices
      .getUserMedia({ video: { ...video, width: { ideal: 1920 }, height: { ideal: 1080 } } })
      .then(
        async (s) => {
          if (stopped) return s.getTracks().forEach((t) => t.stop());
          stream.current = s;
          if (videoRef.current) {
            videoRef.current.srcObject = s;
            await videoRef.current.play().catch(() => {});
          }
          const all = await navigator.mediaDevices.enumerateDevices().catch(() => []);
          setCameras(all.filter((d) => d.kind === "videoinput").length);
        },
        (e) => {
          setError(`Couldn't open the camera: ${e instanceof Error ? e.message : e}`);
          setOn(false);
        },
      );
    return () => {
      stopped = true;
      stream.current?.getTracks().forEach((t) => t.stop());
      stream.current = null;
    };
  }, [on, which]);

  // While it's on and another copy of the canvas is open, a still about once a second goes to it.
  const sendFrame = useRef(onFrame);
  sendFrame.current = onFrame;
  useEffect(() => {
    if (!on || !share) return;
    let busyNow = false;
    const t = setInterval(() => {
      const v = videoRef.current;
      if (!v?.videoWidth || busyNow || !sendFrame.current) return;
      const k = Math.min(1, 1280 / Math.max(v.videoWidth, v.videoHeight));
      const c = document.createElement("canvas");
      c.width = Math.round(v.videoWidth * k);
      c.height = Math.round(v.videoHeight * k);
      c.getContext("2d")?.drawImage(v, 0, 0, c.width, c.height);
      busyNow = true;
      c.toBlob((b) => {
        if (!b) return void (busyNow = false);
        void sendFrame.current!(b).finally(() => (busyNow = false));
      }, "image/jpeg", 0.75);
    }, 1000);
    return () => clearInterval(t);
  }, [on, share]);
  // The other device's camera, while its stills keep coming (looked at again every few seconds).
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!remoteAt) return;
    const t = setInterval(() => setNow(Date.now()), 3000);
    return () => clearInterval(t);
  }, [remoteAt]);
  const remote = !on && remoteAt !== undefined && Math.max(now, remoteAt) - remoteAt < 15_000 && frameUrl ? `${frameUrl}?t=${remoteAt}` : null;

  const flip = async () => {
    const all = (await navigator.mediaDevices.enumerateDevices().catch(() => [])).filter((d) => d.kind === "videoinput");
    const now = stream.current?.getVideoTracks()[0]?.getSettings().deviceId;
    const next = all.length > 1 ? all[(all.findIndex((d) => d.deviceId === now) + 1) % all.length] : undefined;
    setWhich({ facing: which.facing === "environment" ? "user" : "environment", ...(next?.deviceId ? { device: next.deviceId } : {}) });
  };

  const snap = async () => {
    const v = videoRef.current;
    if ((!v && !remote) || busy) return;
    setBusy(true);
    try {
      // From the other device: its newest still.
      const file = v
        ? await snapFrame(v)
        : await fetch(remote!).then(async (r) => (r.ok ? new File([await r.blob()], `Camera ${new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}.jpg`, { type: "image/jpeg" }) : null));
      if (file) await onSnap(file);
    } finally {
      setBusy(false);
    }
  };

  // The picture is the other way round from the front camera: shown as in a mirror, as people expect.
  const mirrored = which.facing === "user" && !which.device;
  return (
    <div
      className={`video-item camera-item ${selected ? "selected" : ""}`}
      data-image-id={item.id}
      style={{ left: item.x, top: item.y, width: item.w, zIndex: z, display: item.collapsed ? "none" : undefined }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="video-frame" style={{ height: item.h }}>
        {on ? (
          <video ref={videoRef} className={`video-own camera-live ${mirrored ? "mirrored" : ""}`} muted playsInline autoPlay aria-label="Your camera" />
        ) : remote ? (
          <div className="camera-remote">
            <img src={remote} alt="Your other device's camera" draggable={false} />
            <span className="camera-remote-note">
              From your other device, a picture a second ·{" "}
              <button type="button" className="link" onClick={() => setOn(true)}>
                use this one's camera
              </button>
            </span>
          </div>
        ) : (
          <div className="video-wait camera-off">
            <button type="button" onClick={() => setOn(true)}>
              Turn on the camera
            </button>
            {error && <p className="small camera-error">{error}</p>}
          </div>
        )}
      </div>
      <div className="video-bar" style={{ height: STOP_BAR }}>
        <button type="button" className="video-stop doc-icon" disabled={(!on && !remote) || busy} onClick={snap} title="Stop here and ask: snap this frame onto the canvas, to box what you want explained" aria-label="Stop here and ask">
          {busy ? <span className="spinner" /> : <i className="bi bi-chat-left-text" aria-hidden />}
        </button>
        <button type="button" className="secondary camera-flip" disabled={!on} onClick={flip} title={cameras > 1 ? "Switch to the other camera" : "Switch cameras (this device may have only one)"}>
          ⟲ Flip
        </button>
        {on && (
          <button type="button" className="link small" onClick={() => setOn(false)} title="Turn the camera off (it stays here to turn on again)">
            Turn off
          </button>
        )}
        <span className="muted small">{busy ? "Snapping the frame…" : "Stop, then box anything in the frame."}</span>
      </div>
      <div className="video-resize" title="Drag to make this bigger or smaller" onPointerDown={onResize} />
      <div className="video-resize-grip" title="Drag to make this bigger or smaller" onPointerDown={onResize} />
    </div>
  );
}
