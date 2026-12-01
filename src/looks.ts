// Spots in a photo that a card's pieces point at (card.looks).
import type { Rect } from "../shared/canvas.ts";

/**
 * Which pieces show their spot in the photo: each spot once, at the first piece (in reading order)
 * that points there. A photo of a single formula has every piece pointing at the same place, and
 * the same crop nine times tells you nothing.
 */
export function distinctLooks(looks: Record<string, Rect> | undefined): Set<string> {
  const out = new Set<string>();
  if (!looks) return out;
  const rank = (k: string) => {
    const [kind, n] = k.split("-");
    return (["why", "what", "part", "together", "here"].indexOf(kind) + 1) * 1000 + (Number(n) || 0);
  };
  const overlap = (a: Rect, b: Rect) => {
    const w = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
    const h = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
    return (w * h) / (a.w * a.h + b.w * b.h - w * h || 1);
  };
  const shown: Rect[] = [];
  for (const key of Object.keys(looks).sort((a, b) => rank(a) - rank(b))) {
    const r = looks[key];
    if (shown.some((s) => overlap(s, r) > 0.6)) continue;
    shown.push(r);
    out.add(key);
  }
  return out;
}
