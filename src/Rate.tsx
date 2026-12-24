// A diagnostic in the desktop's bottom-left corner: how fast the model is streaming right now, all work on
// the server together, averaged over the last fifteen seconds (server/llm.ts), told by the server when it changes. Not shown on a phone.
import { useEffect, useState } from "react";
import { onSite } from "./siteEvents.ts";

export function Rate() {
  const [tps, setTps] = useState<number | null>(null);
  useEffect(() => onSite("rate", (r) => setTps((r as { tps: number }).tps)), []);
  if (tps === null) return null;
  return (
    <div className="llm-rate" title="Tokens a second the model is streaming, all work together, over the last 15 seconds">
      {tps} tps
    </div>
  );
}
