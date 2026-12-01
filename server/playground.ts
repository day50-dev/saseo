// Playgrounds (docs/PLAYGROUND.md): a picture with knobs, for an idea that makes sense once you can
// push on it. The model writes the knobs and readouts as data, and each picture as a short script
// that the page runs in a locked box. Here the reply is checked: knobs are well formed, readouts
// are math Saseo can read, and each script at least parses (it's never run on the server).
import type { PlayKnob, PlayReadout, PlayView, PlayWhen, Playground } from "../shared/canvas.ts";
import { compile } from "../shared/expr.ts";
import { HELPERS_DOC } from "../shared/playbox.ts";
import { loadConfig } from "./config.ts";
import { chatJson } from "./llm.ts";

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() && Number.isFinite(Number(v)) ? Number(v) : undefined);

const PLAYGROUND = `You make a playground for a reader studying a topic: a picture with knobs, so they can see what each
quantity does by changing it. Make it for what they asked, in the context of the card.

Choose the knobs that matter (at most 8; switches, at most 12): the quantities a reader would want to push on. Give each a
plain "meaning" saying what it does in the picture, not what it's called. Start every knob at a value from a real,
typical case, with a range that shows the interesting behavior. Knob types:
- "range": a number between min and max, moved in steps of "step".
- "whole": a whole number between min and max (a dimension, a count).
- "choice": one of "options" (a list of short words). Its value is the option's text.
- "switch": on or off (true or false): a part that's there or not, an effect that's on or off.
A knob that only matters for some value of another can say "shownWhen": {"knob": "<id>", "is": ["<option>"]} (or "min"/"max").
Knob ids are short names used in scripts and readouts (letters, digits and _). Don't use e or pi as an id.

Draw it in one to three views. Each view is a script, drawing in a box of its own.
${HELPERS_DOC}
A view may apply only for some knob values: "when": {"knob": "<id>", "min": ..., "max": ...} or {"knob": "<id>", "is": [...]}.
Give a view a "height" in pixels (160 to 520; the width is about 560). Prefer one clear picture to several busy ones.
Show the thing itself where you can (the objects, and what acts on them), and a graph where the idea is a relation.
Mark what matters in it, and use kit.say for numbers that come from the picture's own working (a count, a result of
iterating). Don't say again what a readout already shows.

Readouts are numbers that follow the knobs, written as plain math over the knob ids, like "2*pi*sqrt(L/g0)"
(functions: sin cos tan exp ln log sqrt abs min max floor ceil; a choice counts as its position from 0, a switch as 1 or 0).
Put a readout in "when" to show it only sometimes. Give each a short label and a unit if it has one.

"formula" is the formula in TeX between $…$ (leave it out if there isn't one). "symbols" says, for each symbol in it,
what it is in plain words. "tryThis" is two or three things to try, as short instructions.
Everything is for someone who walked out of a lecture lost: plain words, no jargon the picture doesn't show.

Return JSON only:
{"title": "...", "caption": "one sentence on what this shows", "formula": "$...$",
 "symbols": [{"symbol": "$...$", "meaning": "..."}],
 "knobs": [{"id": "...", "label": "...", "meaning": "...", "type": "range", "min": 0, "max": 10, "step": 0.1, "value": 1, "unit": ""}],
 "views": [{"id": "...", "caption": "...", "height": 320, "script": "..."}],
 "readouts": [{"label": "...", "expr": "...", "unit": "", "digits": 3}],
 "tryThis": ["..."]}`;

const ID = /^[A-Za-z_][A-Za-z0-9_]{0,23}$/;

function when(v: unknown, ids: Set<string>): PlayWhen | undefined {
  const w = (v ?? null) as Record<string, unknown> | null;
  if (!w || typeof w !== "object" || !ids.has(str(w.knob))) return undefined;
  const is = Array.isArray(w.is) ? w.is.filter((x) => typeof x === "string" || typeof x === "boolean").slice(0, 12) : undefined;
  const out: PlayWhen = { knob: str(w.knob) };
  if (num(w.min) !== undefined) out.min = num(w.min);
  if (num(w.max) !== undefined) out.max = num(w.max);
  if (is?.length) out.is = is as (string | boolean)[];
  return out.min !== undefined || out.max !== undefined || out.is ? out : undefined;
}

function knobOf(v: unknown): PlayKnob | null {
  const k = (v ?? {}) as Record<string, unknown>;
  const id = str(k.id);
  const type = (["range", "whole", "choice", "switch"] as const).find((t) => t === k.type);
  if (!ID.test(id) || !type) return null;
  const base = { id, label: (str(k.label) || id).slice(0, 40), ...(str(k.meaning) ? { meaning: str(k.meaning).slice(0, 200) } : {}), ...(str(k.unit) ? { unit: str(k.unit).slice(0, 16) } : {}) };
  if (type === "switch") return { ...base, type, value: k.value === true || k.value === "true" || k.value === 1 };
  if (type === "choice") {
    const options = (Array.isArray(k.options) ? k.options : []).map((o) => str(o).slice(0, 30)).filter(Boolean).slice(0, 8);
    if (options.length < 2) return null;
    const value = options.includes(str(k.value)) ? str(k.value) : options[0];
    return { ...base, type, options, value };
  }
  let min = num(k.min);
  let max = num(k.max);
  if (min === undefined || max === undefined || !(max > min)) return null;
  if (type === "whole") {
    min = Math.ceil(min);
    max = Math.floor(max);
    if (!(max > min) || max - min > 10000) return null;
  }
  const step = type === "whole" ? 1 : num(k.step) && num(k.step)! > 0 ? Math.min(num(k.step)!, (max - min) / 2) : (max - min) / 200;
  let value = num(k.value) ?? (min + max) / 2;
  value = Math.min(max, Math.max(min, type === "whole" ? Math.round(value) : value));
  return { ...base, type, min, max, step, value };
}

/** A script that doesn't parse is caught here; one that parses but fails says so in its box. */
function parses(script: string): string | null {
  try {
    // Builds the function to check its syntax, and never calls it.
    new Function("k", "kit", script);
    return null;
  } catch (err) {
    return err instanceof Error ? err.message : String(err);
  }
}

export function readPlayground(r: Record<string, unknown>, request: string): { playground: Playground; broken: string[] } {
  const knobs: PlayKnob[] = [];
  for (const k of Array.isArray(r.knobs) ? r.knobs.slice(0, 16) : []) {
    const knob = knobOf(k);
    if (knob && !knobs.some((x) => x.id === knob.id)) knobs.push(knob);
  }
  const ids = new Set(knobs.map((k) => k.id));
  for (const k of Array.isArray(r.knobs) ? r.knobs : []) {
    const knob = knobs.find((x) => x.id === str((k as Record<string, unknown>)?.id));
    const w = when((k as Record<string, unknown>)?.shownWhen, ids);
    if (knob && w && w.knob !== knob.id) knob.shownWhen = w;
  }
  const broken: string[] = [];
  const views: PlayView[] = [];
  for (const [i, v] of (Array.isArray(r.views) ? r.views.slice(0, 3) : []).entries()) {
    const view = (v ?? {}) as Record<string, unknown>;
    const script = typeof view.script === "string" ? view.script.slice(0, 16000) : "";
    if (!script.trim()) continue;
    const bad = parses(script);
    if (bad) {
      broken.push(`view ${i + 1}: ${bad}`);
      continue;
    }
    const height = Math.round(Math.min(520, Math.max(160, num(view.height) ?? 320)));
    const w = when(view.when, ids);
    views.push({ id: str(view.id).slice(0, 30) || `view${i + 1}`, ...(str(view.caption) ? { caption: str(view.caption).slice(0, 300) } : {}), ...(w ? { when: w } : {}), height, script });
  }
  const readouts: PlayReadout[] = [];
  for (const x of Array.isArray(r.readouts) ? r.readouts.slice(0, 8) : []) {
    const o = (x ?? {}) as Record<string, unknown>;
    const expr = str(o.expr);
    if (!expr) continue;
    try {
      compile(expr, [...ids]);
    } catch {
      continue;
    }
    const w = when(o.when, ids);
    const digits = num(o.digits);
    readouts.push({ label: (str(o.label) || expr).slice(0, 60), expr, ...(str(o.unit) ? { unit: str(o.unit).slice(0, 16) } : {}), ...(digits !== undefined ? { digits: Math.min(8, Math.max(0, Math.round(digits))) } : {}), ...(w ? { when: w } : {}) });
  }
  const symbols = (Array.isArray(r.symbols) ? r.symbols : [])
    .map((s) => (s ?? {}) as Record<string, unknown>)
    .map((s) => ({ symbol: str(s.symbol).slice(0, 80), meaning: str(s.meaning).slice(0, 240) }))
    .filter((s) => s.symbol && s.meaning)
    .slice(0, 12);
  const tryThis = (Array.isArray(r.tryThis) ? r.tryThis : []).map((t) => str(t).slice(0, 200)).filter(Boolean).slice(0, 4);
  return {
    playground: {
      title: str(r.title).slice(0, 120) || request,
      ...(str(r.caption) ? { caption: str(r.caption).slice(0, 400) } : {}),
      ...(str(r.formula) ? { formula: str(r.formula).slice(0, 600) } : {}),
      ...(symbols.length ? { symbols } : {}),
      knobs,
      views,
      ...(readouts.length ? { readouts } : {}),
      ...(tryThis.length ? { tryThis } : {}),
    },
    broken,
  };
}

export async function makePlayground(request: string, about: string, previous?: Playground): Promise<Playground> {
  const config = await loadConfig();
  const ask = [`They asked for: ${request}`, `The card it's about: ${about.slice(0, 2000)}`, previous && `The playground they had, to change as they ask:\n${JSON.stringify(previous).slice(0, 12000)}`]
    .filter(Boolean)
    .join("\n\n");
  const messages = [
    { role: "system" as const, content: PLAYGROUND },
    { role: "user" as const, content: ask },
  ];
  let r = await chatJson<Record<string, unknown>>(config.llm, messages);
  let read = readPlayground(r, request);
  // A script that doesn't parse gets one more try, with what was wrong.
  if (read.broken.length || !read.playground.views.length) {
    try {
      const again = await chatJson<Record<string, unknown>>(config.llm, [
        ...messages,
        { role: "assistant", content: JSON.stringify(r).slice(0, 20000) },
        { role: "user", content: `${read.broken.length ? `These scripts don't parse as JavaScript: ${read.broken.join("; ")}.` : "There was no picture."} Return the whole playground again, fixed, as JSON only.` },
      ]);
      const second = readPlayground(again, request);
      if (second.playground.views.length >= read.playground.views.length) {
        r = again;
        read = second;
      }
    } catch {
      // Keep what parsed.
    }
  }
  if (!read.playground.knobs.length && !read.playground.views.length) throw new Error("No playground came back. Try asking differently.");
  if (!read.playground.views.length) throw new Error("The picture's script couldn't be read. Try again.");
  return read.playground;
}

/**
 * A picture whose script failed in a reader's browser (a method the library doesn't have, say): the
 * model gets the playground and the exact error, and rewrites that one script. Null when it can't.
 */
export async function repairView(pg: Playground, viewId: string, error: string, knobs: Record<string, unknown>, earlier: string[] = []): Promise<string | null> {
  const view = pg.views.find((v) => v.id === viewId);
  if (!view) return null;
  const config = await loadConfig();
  const ask = [
    `The playground:\n${JSON.stringify(pg).slice(0, 14000)}`,
    `In the browser, the view "${viewId}" failed with this error:\n${error.slice(0, 500)}`,
    `The knobs were: ${JSON.stringify(knobs).slice(0, 600)}`,
    earlier.length ? `Earlier rewrites of this script failed too, with:\n${earlier.map((e) => `- ${e.slice(0, 300)}`).join("\n")}\nDon't repeat what caused those: change the approach where you need to.` : "",
    `Note that JSXGraph reads a string given as a coordinate, a function term or a value as math to evaluate: put words and labels only where text is expected (a "text" element's content, a "name").`,
    `Rewrite that view's script so it works. Use only methods you are sure exist in JSXGraph 1.14 and D3 7, or draw it another way you are sure of (a plain canvas works too). Return JSON only: {"script": "..."}`,
  ]
    .filter(Boolean)
    .join("\n\n");
  try {
    const r = await chatJson<{ script?: string }>(config.llm, [
      { role: "system", content: PLAYGROUND },
      { role: "user", content: ask },
    ]);
    const script = typeof r.script === "string" ? r.script.slice(0, 16000) : "";
    return script.trim() && !parses(script) ? script : null;
  } catch {
    return null;
  }
}
