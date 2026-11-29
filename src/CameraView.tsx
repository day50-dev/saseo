// A live camera on the canvas, built like the YouTube player so there's one thing to learn: the
// picture, and under it the same "Stop here and ask" bar. Stopping snaps the frame into a photo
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
}: {
  item: ImageItem;
  z: number | undefined;
  selected: boolean;
  /** Start the camera at once (it was just put here); otherwise wait for a click, so opening a canvas never turns a camera on. */
  startOn?: boolean;
  /** A frame snapped: put it on the canvas as a photo. */
  onSnap: (file: File) => Promise<void>;
  onResize: (e: React.PointerEvent) => void;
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

  const flip = async () => {
    const all = (await navigator.mediaDevices.enumerateDevices().catch(() => [])).filter((d) => d.kind === "videoinput");
    const now = stream.current?.getVideoTracks()[0]?.getSettings().deviceId;
    const next = all.length > 1 ? all[(all.findIndex((d) => d.deviceId === now) + 1) % all.length] : undefined;
    setWhich({ facing: which.facing === "environment" ? "user" : "environment", ...(next?.deviceId ? { device: next.deviceId } : {}) });
  };

  const snap = async () => {
    const v = videoRef.current;
    if (!v || busy) return;
    setBusy(true);
    try {
      const file = await snapFrame(v);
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
        <button type="button" className="video-stop" disabled={!on || busy} onClick={snap} title="Snap this frame onto the canvas, to box what you want explained">
          {busy ? (
            <>
              <span className="spinner" /> Snapping the frame…
            </>
          ) : (
            "⏸ Stop here and ask"
          )}
        </button>
        <button type="button" className="secondary camera-flip" disabled={!on} onClick={flip} title={cameras > 1 ? "Switch to the other camera" : "Switch cameras (this device may have only one)"}>
          ⟲ Flip
        </button>
        {on && (
          <button type="button" className="link small" onClick={() => setOn(false)} title="Turn the camera off (it stays here to turn on again)">
            Turn off
          </button>
        )}
        <span className="muted small">Then box anything in the frame.</span>
      </div>
      <div className="video-resize" title="Drag to make this bigger or smaller" onPointerDown={onResize} />
      <div className="video-resize-grip" title="Drag to make this bigger or smaller" onPointerDown={onResize} />
    </div>
  );
}
