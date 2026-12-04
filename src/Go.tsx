// saseo.app/go, where the trailer's QR code leads: a fresh canvas, opened for a phone, offering the three
// ways in that work best there (a call, something added, the camera).
import { useEffect, useState } from "react";
import { canvasesApi } from "./canvasApi.ts";

export function Go() {
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    canvasesApi.create("").then(
      (c) => {
        history.replaceState(null, "", `/c/${c.id}?phone=1`);
        window.dispatchEvent(new PopStateEvent("popstate"));
      },
      (e) => setError(String(e)),
    );
  }, []);
  return <main className="go-page">{error ? <p className="fail">Couldn't open a canvas: {error}</p> : <p className="muted">Opening a canvas…</p>}</main>;
}
