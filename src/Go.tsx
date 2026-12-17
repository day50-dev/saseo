// saseo.app/go, where the trailer's QR code leads: a fresh canvas, opened for a phone, offering the three
// ways in that work best there (a call, something added, the camera). With ?start=<link> (a suggestion's email),
// a fresh canvas that starts by reading that link, as if it had been typed on the home page.
import { useEffect, useState } from "react";
import { giveTypedStart } from "./Canvas.tsx";
import { canvasesApi } from "./canvasApi.ts";

export function Go() {
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    canvasesApi.create("").then(
      (c) => {
        const start = new URLSearchParams(location.search).get("start");
        if (start) giveTypedStart(c.id, start);
        history.replaceState(null, "", start ? `/c/${c.id}` : `/c/${c.id}?phone=1`);
        window.dispatchEvent(new PopStateEvent("popstate"));
      },
      (e) => setError(String(e)),
    );
  }, []);
  return <main className="go-page">{error ? <p className="fail">Couldn't open a canvas: {error}</p> : <p className="muted">Opening a canvas…</p>}</main>;
}
