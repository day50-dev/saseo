// A formal pass over the math in what the model wrote. Each formula has to parse (KaTeX, as the page
// draws it), and LaTeX has to sit inside math delimiters, not loose in the words ("s_2 = |V_{AB}|^2 \to 0").
// Checking is mechanical; mending is the model's: the strings that fail go back to it, all at once, to be
// written with every formula delimited and parsing, the words left alone. A mend is kept only if it
// passes the same check and keeps the words; otherwise the string stays as it was.
import katex from "katex";
import type { Endpoint } from "./config.ts";
import { chatJson } from "./llm.ts";
import { repairTex } from "../shared/tex.ts";

/** Math as the page reads it: \( \), \[ \], $$ $$ and $ $. */
const SPANS = /\\\(([\s\S]+?)\\\)|\\\[([\s\S]+?)\\\]|\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g;
/** Keys whose strings aren't prose: links, ids, files. */
const SKIP = new Set(["url", "href", "id", "src", "asset", "videoId", "searcher", "file", "doi", "arxiv", "svg"]);

const parses = (tex: string) => {
  try {
    katex.renderToString(repairTex(tex), { throwOnError: true, strict: "ignore", trust: false });
    return true;
  } catch {
    return false;
  }
};

/** What's wrong with a string's math, or null: a formula that doesn't parse, or LaTeX outside any formula. */
export function mathFault(s: string): string | null {
  if (!/[\\_^$]/.test(s)) return null;
  for (const m of s.matchAll(SPANS)) {
    const tex = m[1] ?? m[2] ?? m[3] ?? m[4] ?? "";
    if (!parses(tex)) return `doesn't parse: ${tex.slice(0, 80)}`;
  }
  const loose = s.replace(SPANS, " ");
  const bare = /\\[a-zA-Z]{2,}|[A-Za-z0-9}|)\]][_^](\{|[A-Za-z0-9])/.exec(loose);
  return bare ? `LaTeX outside a formula: ${loose.slice(Math.max(0, bare.index - 20), bare.index + 30)}` : null;
}

/** The plain words of a string: what a mend mustn't lose. */
const words = (s: string) =>
  s
    .replace(SPANS, " ")
    .split(/\s+/)
    .filter((w) => !/[\\_^{}|=]/.test(w))
    .map((w) => w.replace(/[^A-Za-z]/g, "").toLowerCase())
    .filter((w) => w.length >= 3);

function keepsWords(was: string, now: string): boolean {
  const before = words(was);
  if (!before.length) return true;
  const after = new Set(words(now));
  return before.filter((w) => after.has(w)).length >= before.length * 0.8;
}

/** Every prose string in a value, with a way to put a mended one back. */
function strings(v: unknown, out: { get: () => string; set: (s: string) => void }[] = [], key = ""): typeof out {
  if (SKIP.has(key)) return out;
  if (Array.isArray(v)) v.forEach((x, i) => (typeof x === "string" ? out.push({ get: () => v[i] as string, set: (s) => (v[i] = s) }) : strings(x, out)));
  else if (v && typeof v === "object")
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
      if (SKIP.has(k)) continue;
      if (typeof x === "string") out.push({ get: () => (v as Record<string, string>)[k], set: (s) => ((v as Record<string, string>)[k] = s) });
      else strings(x, out, k);
    }
  return out;
}

/** Whether anything in a value has a math fault: the check that decides whether the mending pass runs. */
export const hasMathFault = (value: unknown): boolean => strings(structuredClone(value)).some((s) => mathFault(s.get()));

/**
 * Has the model mend the math that fails the check in everything written for a card. Returns a mended
 * copy (the original is left alone); without a model, or when nothing fails, the value as it was.
 */
export async function mathPass<T>(llm: Endpoint | null, value: T): Promise<T> {
  if (!llm) return value;
  const copy = structuredClone(value);
  const all = strings(copy);
  const bad = all.map((s) => ({ s, fault: mathFault(s.get()) })).filter((x) => x.fault);
  if (!bad.length) return value;
  try {
    const r = await chatJson<{ fixed?: unknown }>(llm, [
      {
        role: "system",
        content: `You check the math markup in text that will be drawn with KaTeX. Each string below has a fault: a formula that doesn't parse, or LaTeX written loose in the words instead of inside math delimiters.
Rewrite each string so that every mathematical expression, symbol and variable is inside \\( \\) (or \\[ \\] for a displayed equation), and every formula is LaTeX that KaTeX accepts. Change nothing else: the same words, in the same order, saying the same thing. Don't add, explain or drop anything.
Return JSON only: {"fixed": ["...", "..."]}, one string per input, in the same order.`,
      },
      { role: "user", content: JSON.stringify(bad.map((b, i) => ({ n: i + 1, fault: b.fault, text: b.s.get() }))) },
    ]);
    const fixed = Array.isArray(r.fixed) ? r.fixed : [];
    bad.forEach((b, i) => {
      const f = fixed[i];
      if (typeof f !== "string" || !f.trim()) return;
      const was = b.s.get();
      if (!mathFault(f) && keepsWords(was, f)) b.s.set(f);
    });
    return copy;
  } catch {
    // The pass is a mend: when it can't run, what was written stands.
    return value;
  }
}
