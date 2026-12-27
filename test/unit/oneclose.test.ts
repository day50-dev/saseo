// F-ONE-CLOSE: every close is CloseButton, so they can't drift apart again ("40 ways to do something that should be 1").
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

test("no close is drawn by hand: every one is CloseButton", () => {
  const bad: string[] = [];
  for (const f of readdirSync("src").filter((f) => f.endsWith(".tsx") && f !== "CloseButton.tsx")) {
    const text = readFileSync(`src/${f}`, "utf8");
    // A raw button that says it closes. (The panel toggle, an icon of the panel, isn't a close: it's Card's max-btn.)
    for (const m of text.matchAll(/<button\b[^>]*?(aria-label|title)="(Close|Dismiss|Not now|Cancel)\b[^"]*"/g)) if (!/max-btn/.test(m[0])) bad.push(`${f}: ${m[0].slice(0, 90)}`);
    if (/className="[^"]*\bpanel-close\b/.test(text)) bad.push(`${f}: panel-close`);
  }
  assert.deepEqual(bad, []);
});
