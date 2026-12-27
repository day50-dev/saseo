// F-ONE-ACTION: remove, trash, delete, edit and duplicate are each one ActionButton, one icon per job, so they
// can't drift apart again ("40 ways to do something that should be 1").
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

test("no remove, edit, rename, duplicate or trash is drawn by hand: every one is ActionButton", () => {
  const bad: string[] = [];
  for (const f of readdirSync("src").filter((f) => f.endsWith(".tsx") && f !== "ActionButton.tsx")) {
    const text = readFileSync(`src/${f}`, "utf8");
    // (A swatch's "no tint", a choice in a menu, isn't a remove.) A raw button whose whole face is a ×, ✕ or ✎, or the word Edit, Rename, Duplicate or Trash.
    for (const m of text.matchAll(/<button\b(?:=>|[^>])*>\s*(×|✕|✎|Edit|Rename|Duplicate|Trash)\s*<\/button>/g)) if (!/menuitemradio/.test(m[0])) bad.push(`${f}: ${m[0].replace(/\s+/g, " ").slice(0, 100)}`);
    if (/className="[^"]*\bremove-btn\b/.test(text)) bad.push(`${f}: remove-btn`);
  }
  assert.deepEqual(bad, []);
});
