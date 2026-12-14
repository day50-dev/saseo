// What's put on top of the canvas (a pane, a dialog, the side panel, the timeline's tree) stacks by when it was opened:
// the latest is on top, whatever it is. Each is placed on the page itself, one level above everything opened before it.
// Menus go above them all (z 3000000), being what's in hand right now.
import { type ReactNode, useState } from "react";
import { createPortal } from "react-dom";

let opened = 0;
/** The next level up: for something just opened. */
export const nextLevel = () => 1_000_000 + ++opened;

export function OnTop({ children }: { children: ReactNode }) {
  const [z] = useState(nextLevel);
  return createPortal(
    <div className="on-top" style={{ position: "relative", zIndex: z }}>
      {children}
    </div>,
    document.body,
  );
}
