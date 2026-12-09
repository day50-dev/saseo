// A diagnostic in the desktop's bottom-left corner: how fast the model is streaming right now, all work on
// the server together, averaged over the last fifteen seconds (server/llm.ts). Not shown on a phone.
import { useEffect, useState } from "react";

export function Rate() {
  const [tps, setTps] = useState<number | null>(null);
  useEffect(() => {
    let live = true;
    const look = () =>
      void fetch("/api/llm/rate")
        .then((r) => (r.ok ? (r.json() as Promise<{ tps: number }>) : null))
        .then((r) => live && setTps(r ? r.tps : null))
        .catch(() => live && setTps(null));
    look();
    const t = window.setInterval(() => document.visibilityState === "visible" && look(), 3000);
    return () => {
      live = false;
      window.clearInterval(t);
    };
  }, []);
  if (tps === null) return null;
  return (
    <div className="llm-rate" title="Tokens a second the model is streaming, all work together, over the last 15 seconds">
      {tps} tps
    </div>
  );
}
