// Saseo was deployed again since this tab loaded: said, with a way to reload. Never reloaded for you, since that could
// lose something half typed. Checked every few minutes and when the tab comes back into view.
import { useEffect, useState } from "react";

/** The build this tab is running: its main script, which is named by its contents. None in development. */
const running = () => document.querySelector<HTMLScriptElement>('script[type="module"][src*="/assets/index-"]')?.getAttribute("src") ?? null;

const EVERY_MS = 3 * 60_000;

export function Updated() {
  const [newer, setNewer] = useState(false);
  const [closed, setClosed] = useState(false);
  useEffect(() => {
    const mine = running();
    if (!mine) return;
    const check = () =>
      fetch("/api/version", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((v: { build?: string | null } | null) => v?.build && v.build !== mine && setNewer(true))
        .catch(() => {});
    const t = setInterval(check, EVERY_MS);
    const back = () => document.visibilityState === "visible" && void check();
    document.addEventListener("visibilitychange", back);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", back);
    };
  }, []);
  if (!newer || closed) return null;
  return (
    <div className="updated-note" role="status">
      <span>Saseo was updated.</span>
      <button type="button" className="small" onClick={() => location.reload()}>
        Reload
      </button>
      <button type="button" className="panel-close" onClick={() => setClosed(true)} aria-label="Not now" title="Not now">
        <i className="bi bi-x-lg" aria-hidden />
      </button>
    </div>
  );
}
