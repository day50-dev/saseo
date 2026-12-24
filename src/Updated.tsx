// Saseo was deployed again since this tab loaded: said, with a way to reload. Never reloaded for you, since that could
// lose something half typed. Heard from the server each time the tab connects to it, which a deploy (a restart) makes it do again.
import { useEffect, useState } from "react";
import { onSite } from "./siteEvents.ts";

/** The build this tab is running: its main script, which is named by its contents. None in development. */
const running = () => document.querySelector<HTMLScriptElement>('script[type="module"][src*="/assets/index-"]')?.getAttribute("src") ?? null;

export function Updated() {
  const [newer, setNewer] = useState(false);
  const [closed, setClosed] = useState(false);
  useEffect(() => {
    const mine = running();
    if (!mine) return;
    return onSite("version", (v) => {
      const build = (v as { build?: string | null }).build;
      if (build && build !== mine) setNewer(true);
    });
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
