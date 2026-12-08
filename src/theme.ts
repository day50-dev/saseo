// Light or dark: the system's choice by default, or one picked on the profile page and kept in this browser.
// The stylesheet's dark look lives in @media (prefers-color-scheme: dark) blocks; a pick switches those blocks
// on ("all") or off ("not all") where they are, so there's one dark look, not a copy of it.
import { useEffect, useState } from "react";

export type Theme = "system" | "light" | "dark";
const KEY = "librarian.theme";
const DARK = "prefers-color-scheme: dark";
const original = new WeakMap<CSSMediaRule, string>();
const listeners = new Set<() => void>();

export function savedTheme(): Theme {
  try {
    const t = localStorage.getItem(KEY);
    return t === "light" || t === "dark" ? t : "system";
  } catch {
    return "system";
  }
}

/** Whether the page is dark now, by the pick or by the system. */
export function isDark(): boolean {
  const t = savedTheme();
  return t === "dark" || (t === "system" && matchMedia(`(${DARK})`).matches);
}

function switchRules(rules: CSSRuleList, t: Theme) {
  for (const r of Array.from(rules)) {
    if (r instanceof CSSMediaRule) {
      const was = original.get(r) ?? r.media.mediaText;
      if (was.includes(DARK)) {
        original.set(r, was);
        const want = t === "dark" ? "all" : t === "light" ? "not all" : was;
        if (r.media.mediaText !== want) r.media.mediaText = want;
      }
      switchRules(r.cssRules, t);
    }
  }
}

function apply(t = savedTheme()) {
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      switchRules(sheet.cssRules, t);
    } catch {
      // Another site's stylesheet: not ours to read.
    }
  }
  document.documentElement.dataset.theme = t;
  listeners.forEach((f) => f());
}

/** Picks a theme for this browser and applies it at once. */
export function setTheme(t: Theme) {
  try {
    if (t === "system") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, t);
  } catch {
    // Not kept: it lasts until the page is closed.
  }
  apply(t);
}

/** Applies the pick now, and to stylesheets that arrive later (a page's own CSS loaded on the way). */
export function startTheme() {
  apply();
  for (const l of Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]'))) l.addEventListener("load", () => apply());
  new MutationObserver((changes) => {
    if (changes.some((c) => Array.from(c.addedNodes).some((n) => n instanceof HTMLStyleElement || n instanceof HTMLLinkElement))) {
      apply();
      for (const l of Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]'))) l.addEventListener("load", () => apply(), { once: true });
    }
  }).observe(document.head, { childList: true });
  matchMedia(`(${DARK})`).addEventListener("change", () => listeners.forEach((f) => f()));
}

/** The theme picked, kept current. */
export function useTheme(): Theme {
  const [t, setT] = useState(savedTheme);
  useEffect(() => {
    const f = () => setT(savedTheme());
    listeners.add(f);
    return () => void listeners.delete(f);
  }, []);
  return t;
}
