// Thin clients for the configured LLM (OpenAI-compatible, or Anthropic's API: anthropic.ts) and System One endpoints.
import { anthropicChat, anthropicStream } from "./anthropic.ts";
import { isProblem, problemText } from "../shared/problem.ts";
import { AsyncLocalStorage } from "node:async_hooks";
import type { Endpoint } from "./config.ts";
import { spent } from "./spend.ts";

/**
 * Counts the tokens every model call makes while a card's job runs, calls made side by side
 * included, so the card can show the whole job working, not just its longest write.
 */
interface Meter {
  done: number;
  flowing: Set<{ n: number }>;
  report: (tokens: number) => void;
}
const meter = new AsyncLocalStorage<Meter>();

/**
 * A stop the reader can press: every model call made inside `job`, and in anything it starts (the
 * cards a conversation opens), is cancelled when `signal` aborts.
 */
const stopper = new AsyncLocalStorage<AbortSignal>();
export function stoppable<T>(signal: AbortSignal, job: () => Promise<T>): Promise<T> {
  return stopper.run(signal, job);
}
/** Whether the work this runs in was stopped by the reader. */
export const wasStopped = () => stopper.getStore()?.aborted ?? false;

/** Runs `job`, reporting the tokens all its model calls have received so far as they come. */
export function metered<T>(report: (tokens: number) => void, job: () => Promise<T>): Promise<T> {
  return meter.run({ done: 0, flowing: new Set(), report }, job);
}

function tally(m: Meter) {
  let n = m.done;
  for (const f of m.flowing) n += f.n;
  m.report(n);
}

/** Adds a finished reply to the job's count. */
function counted(tokens: number) {
  const m = meter.getStore();
  if (!m) return;
  m.done += tokens;
  tally(m);
}

type Part = { type: "text"; text: string } | { type: "image_url"; image_url: { url: string } };
export interface Message {
  role: "system" | "user" | "assistant";
  content: string | Part[];
}

function headers(ep: Endpoint): Record<string, string> {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  if (ep.apiKey) h.Authorization = `Bearer ${ep.apiKey}`;
  return h;
}

/**
 * fetch, tried once more when the connection itself drops ("fetch failed": reset, refused, DNS).
 * Not on a timeout or an HTTP error: those are answers, and repeating them only adds waiting.
 */
async function send(url: string, init: RequestInit): Promise<Response> {
  // A model server answers where it was asked; a redirect could point anywhere, even inside our network.
  init = { ...init, redirect: "error" };
  const stop = stopper.getStore();
  if (stop) {
    if (stop.aborted) throw new DOMException("Stopped", "AbortError");
    init = { ...init, signal: init.signal ? AbortSignal.any([init.signal, stop]) : stop };
  }
  try {
    return await fetch(url, init);
  } catch (err) {
    if (!(err instanceof TypeError)) throw err;
    await new Promise((r) => setTimeout(r, 1000));
    return fetch(url, init);
  }
}

/**
 * A request the load balancer sent somewhere slow is cancelled and asked again (it's routed afresh):
 * once streaming, under twenty tokens a second, or past fifteen minutes in all; one cut off partway is
 * asked again too. Tried three times in all. (Two minutes in all was too short: a heavy thinking task
 * runs several thousand tokens of reasoning at 70 a second before it writes anything.)
 */
export const SLOW_MS = Number(process.env.LIBRARIAN_LLM_SLOW_MS) || 15 * 60_000;
export const MIN_TPS = 20;
/** How long a stream runs, from its first token, before its rate is judged. */
const TPS_GRACE_MS = Number(process.env.LIBRARIAN_LLM_TPS_GRACE_MS) || 5_000;
const ATTEMPTS = 3;
class Slow extends Error {}
/** A reply that went round in a loop, saying the same thing over and over: stopped, and asked again. */
class Looping extends Error {}

/**
 * Whether the end of what a model has written is one passage over and over: the same run of characters
 * (from a few to a thousand long) repeated back to back, at least three times and over a good stretch.
 * Mechanics only: repetition, not what it says.
 */
export function looping(text: string): boolean {
  const tail = text.slice(-6000);
  const n = tail.length;
  for (let p = 1; p <= 1000 && p * 3 <= n; p++) {
    const unit = tail.slice(n - p);
    let k = 1;
    while ((k + 1) * p <= n && tail.slice(n - (k + 1) * p, n - k * p) === unit) k++;
    // Short units (a run of dashes, a table's rule) need a long stretch; longer ones, a few times over.
    if (k >= 3 && k * p >= (p < 20 ? 2000 : 1200) && unit.trim()) return true;
  }
  return false;
}
/** "130 s: 2400 tokens (2100 thinking) at 21.4/s, first after 6 s" */
const pace_ = (t0: number, first: number, tokens: number, thought: number) => {
  const s = (Date.now() - t0) / 1000;
  const rate = first ? (tokens * 1000) / Math.max(1, Date.now() - first) : 0;
  return `${s.toFixed(0)} s: ${tokens} tokens (${thought} thinking) at ${rate.toFixed(1)}/s, ${first ? `first after ${((first - t0) / 1000).toFixed(0)} s` : "none arrived"}`;
};

/**
 * How many requests the model is asked at once, across the whole server; the rest wait their turn. Without a
 * cap, every canvas's work at once (a restart resumes it all) split the model's output so thin that each
 * stream fell under MIN_TPS, was cancelled and asked again, and nothing finished.
 */
export const AT_ONCE = Number(process.env.LIBRARIAN_LLM_AT_ONCE) || 40;
let running = 0;
const waiting: (() => void)[] = [];
async function turn(): Promise<() => void> {
  if (running >= AT_ONCE) await new Promise<void>((r) => waiting.push(r));
  else running++;
  let done = false;
  return () => {
    if (done) return;
    done = true;
    const next = waiting.shift();
    if (next) next();
    else running--;
  };
}
/** Requests running and waiting for their turn, for diagnostics. */
export const modelLoad = () => ({ running, waiting: waiting.length });

/** Runs one attempt with a watchdog: aborted as Slow past SLOW_MS, or when `rate()` says it's too slow. */
async function watched<T>(attempt: (signal: AbortSignal, seen: (tokens: number, thinking?: number) => void) => Promise<T>): Promise<T> {
  for (let n = 1; ; n++) {
    // Waiting for a turn isn't counted against it: the clock starts when it's asked.
    const free = await turn();
    const t0 = Date.now();
    let thought = 0;
    const watch = new AbortController();
    // The rate is judged from the first token on: before it, a long prompt is still being read, and the
    // fifteen-minute limit covers a reply that never starts.
    let first = 0;
    let tokens = 0;
    const slow = (why: string) => watch.abort(new Slow(why));
    const cap = setTimeout(() => slow(`no reply in ${Math.round(SLOW_MS / 1000)} s`), SLOW_MS);
    const pace = setInterval(() => {
      if (!first) return;
      const ms = Date.now() - first;
      if (ms >= TPS_GRACE_MS && (tokens * 1000) / ms < MIN_TPS) slow(`${((tokens * 1000) / ms).toFixed(1)} tokens/s`);
    }, 1000);
    try {
      const out = await attempt(watch.signal, (k, th) => {
        if (!first && k > 0) first = Date.now();
        tokens = k;
        if (th !== undefined) thought = th;
      });
      // A long one that finished: what it was spending its time on, to tune the limits by.
      if (Date.now() - t0 > 60_000) console.warn(`LLM: took ${pace_(t0, first, tokens, thought)}`);
      return out;
    } catch (err) {
      // Too slow, or the stream was cut off partway ("terminated": the connection dropped mid-reply).
      const cut = err instanceof TypeError && /terminated|socket|ECONNRESET|other side closed/i.test(`${err.message} ${String((err as { cause?: unknown }).cause ?? "")}`);
      const loop = err instanceof Looping;
      const why = loop ? "the reply went into a loop, repeating itself" : watch.signal.aborted && watch.signal.reason instanceof Slow ? watch.signal.reason.message : cut ? "the reply was cut off" : null;
      if (!why) throw err;
      console.warn(`LLM: cut after ${pace_(t0, first, tokens, thought)}`);
      if (n >= ATTEMPTS) throw new Error(loop ? `LLM: the reply went into a loop ${ATTEMPTS} times` : `LLM: too slow ${ATTEMPTS} times (${why})`);
      console.warn(`LLM: ${why}; asking again (${n + 1} of ${ATTEMPTS})`);
    } finally {
      clearTimeout(cap);
      clearInterval(pace);
      free();
    }
  }
}

/** Endpoints that refused JSON mode (by base URL): asked plainly from then on. */
const noJsonMode = new Set<string>();
/** Servers that refused a reasoning_effort (by base URL and level): asked without it from then on. */
const noEffort = new Set<string>();

/**
 * One reply. `json` asks the endpoint for JSON mode (response_format), which keeps a model from
 * answering in prose (it may, given an image of math); an endpoint that refuses it is asked again
 * without, and remembered.
 */
export async function chat(ep: Endpoint, messages: Message[], timeoutMs = ep.timeoutSeconds * 1000, json: Json = false): Promise<string> {
  if (!ep.baseUrl || !ep.model) throw new Error("The language model isn't configured (Settings)");
  if (ep.protocol === "anthropic") {
    const text = await anthropicChat(ep, messages, timeoutMs);
    counted(Math.round(text.length / 4));
    spent(Math.round(text.length / 4));
    return text;
  }
  // Asked as a stream even though the whole reply is wanted: tokens are seen as they come, so a
  // request that's thinking is told from one that's dead, and both limits apply (watched).
  let tokens = 0;
  const text = await streamOnce({ ...ep, timeoutSeconds: timeoutMs / 1000 }, messages, (_t, k) => (tokens = k), json);
  counted(tokens);
  return text;
}

/** Text a reasoning model shows, without its <think> sections, including one still open. */
const visible = (text: string) => text.replace(/<think>[\s\S]*?(<\/think>|$)/g, "");

/**
 * Streams a reply, calling `onText` with everything visible so far as it arrives, and the tokens
 * received so far (thinking included: a reasoning model shows nothing for a while, but is working).
 * Falls back to a plain request if the endpoint doesn't stream. Resolves with the whole visible
 * reply. `json` asks for JSON mode, as `chat` does.
 */
export async function chatStream(ep: Endpoint, messages: Message[], onText: (soFar: string, tokens: number) => void, json: Json = false): Promise<string> {
  const m = meter.getStore();
  if (!m) return streamOnce(ep, messages, onText, json);
  const mine = { n: 0 };
  m.flowing.add(mine);
  try {
    return await streamOnce(ep, messages, (soFar, tokens) => {
      mine.n = tokens;
      tally(m);
      onText(soFar, tokens);
    }, json);
  } finally {
    m.flowing.delete(mine);
    m.done += mine.n;
  }
}

async function streamOnce(ep: Endpoint, messages: Message[], onText: (soFar: string, tokens: number) => void, json: Json): Promise<string> {
  if (!ep.baseUrl || !ep.model) throw new Error("The language model isn't configured (Settings)");
  if (ep.protocol === "anthropic") return anthropicStream(ep, messages, onText);
  // Watched: too slow (under twenty tokens a second, or fifteen minutes) is cancelled and asked again.
  return watched((signal, seen) => streamAttempt(ep, messages, (soFar, tokens, thinking) => (seen(tokens, thinking), onText(soFar, tokens)), json, signal));
}

/**
 * A JSON answer is given by calling a tool, answer(), not written as the reply: asked to put its answer
 * in a call, a model doesn't mix talk, its instructions or anything else in with it. An endpoint that
 * refuses tools is asked in JSON mode instead, and remembered.
 */
const answerTool = (schema: Record<string, unknown>) => ({
  type: "function",
  function: {
    name: "answer",
    description:
      "Give your whole answer here. The arguments ARE the JSON object the instructions describe: its keys at the top level, exactly as described, not wrapped in another key.",
    parameters: schema,
  },
});
/**
 * JSON asked for: { schema } through answer() with the answer's own schema, its types (else JSON mode); true or
 * "plain" in JSON mode.
 */
export type Json = boolean | "plain" | { schema: Record<string, unknown> };
const noToolMode = new Set<string>();

/**
 * A model filling answer() sometimes puts its whole answer under one made-up key ({"object": {…}},
 * {"answer": {…}}): unwrapped, so what was asked for is at the top. A real one-field answer is kept.
 */
const WRAPPERS = new Set(["object", "answer", "json", "result", "response", "data", "output", "arguments", "parameters"]);
function unwrapped<T>(v: T): T {
  if (!v || typeof v !== "object" || Array.isArray(v)) return v;
  const keys = Object.keys(v);
  const only = keys.length === 1 ? (v as Record<string, unknown>)[keys[0]] : undefined;
  return destringified(keys.length === 1 && WRAPPERS.has(keys[0].toLowerCase()) && only && typeof only === "object" && !Array.isArray(only) ? (only as T) : v);
}

/** A field the model wrote as JSON in a string ({"blocks": "[{...}]"}, common in tool-call arguments) is the list or object it spells. */
export function destringified<T>(v: T): T {
  if (!v || typeof v !== "object" || Array.isArray(v)) return v;
  const out: Record<string, unknown> = { ...(v as Record<string, unknown>) };
  for (const [k, x] of Object.entries(out)) {
    if (typeof x !== "string" || !/^\s*[[{]/.test(x)) continue;
    try {
      const parsed = JSON.parse(x) as unknown;
      if (parsed && typeof parsed === "object") out[k] = parsed;
    } catch {
      // Not JSON after all: text that starts with a bracket.
    }
  }
  return out as T;
}

async function streamAttempt(ep: Endpoint, messages: Message[], onText: (soFar: string, tokens: number, thinking?: number) => void, json: Json, watch: AbortSignal): Promise<string> {
  // Through answer() only with the answer's own schema: a forced call to an object schema that names no keys can
  // only be {} on a server that holds it to its schema (every one, measured 2026-12-10). Without one, JSON mode.
  const toolMode = typeof json === "object" && !noToolMode.has(ep.baseUrl);
  const jsonMode = Boolean(json) && !toolMode && !noJsonMode.has(ep.baseUrl);
  const effort = ep.effort && !noEffort.has(`${ep.baseUrl} ${ep.effort}`) ? ep.effort : undefined;
  const res = await send(`${ep.baseUrl}/chat/completions`, {
    method: "POST",
    headers: headers(ep),
    // The watch (fifteen minutes, and the speed check) decides when a reply has taken too long; the
    // endpoint's own timeout in Settings can only make that longer.
    signal: AbortSignal.any([AbortSignal.timeout(Math.max(ep.timeoutSeconds * 1000, SLOW_MS + 5000)), watch]),
    body: JSON.stringify({
      model: ep.model,
      messages,
      temperature: 0.3,
      stream: true,
      ...(toolMode ? { tools: [answerTool((json as { schema: Record<string, unknown> }).schema)], tool_choice: { type: "function", function: { name: "answer" } } } : {}),
      ...(jsonMode ? { response_format: { type: "json_object" } } : {}),
      ...(effort ? { reasoning_effort: effort } : {}),
    }),
  });
  if (!res.ok) {
    const body = await res.text();
    if (effort && (res.status === 400 || res.status === 422) && /reasoning|effort/i.test(body)) {
      noEffort.add(`${ep.baseUrl} ${effort}`);
      return streamAttempt(ep, messages, onText, json, watch);
    }
    if (toolMode && (res.status === 400 || res.status === 422 || /tool|function/i.test(body))) {
      noToolMode.add(ep.baseUrl);
      return streamAttempt(ep, messages, onText, json, watch);
    }
    if (jsonMode && (res.status === 400 || res.status === 422 || /response_format|json/i.test(body))) {
      noJsonMode.add(ep.baseUrl);
      return streamAttempt(ep, messages, onText, false, watch);
    }
    throw new Error(modelRefused("language model", `${ep.baseUrl}/chat/completions`, ep.model, res.status, body, { own: ep.own, where: "Settings → Inference model" }));
  }
  if (!res.body || !(res.headers.get("content-type") ?? "").includes("event-stream")) {
    const data = await res.json();
    const message = data?.choices?.[0]?.message;
    const call = message?.tool_calls?.[0]?.function?.arguments;
    const raw = call !== undefined ? (typeof call === "string" ? call : JSON.stringify(call)) : String(message?.content ?? "");
    const text = call !== undefined ? raw.trim() : visible(raw).trim();
    const n = data?.usage?.completion_tokens ?? Math.round(raw.length / 4);
    countRate(n);
    onText(text, n);
    return text;
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let text = "";
  // Servers send about a token per piece; reasoning arrives in its own field on some.
  let tokens = 0;
  let thinking = 0;
  let thoughtChars = 0;
  let called = "";
  let metered = 0;
  // Checked for a loop every couple of thousand characters, the thinking too (kept only as its tail).
  let thoughtTail = "";
  let checked = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    const seen = thoughtChars + text.length + called.length;
    if (seen - checked >= 2000) {
      checked = seen;
      if (looping(text) || looping(called) || looping(thoughtTail)) {
        await reader.cancel().catch(() => {});
        throw new Looping("looping");
      }
    }
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      const data = line.replace(/^data:\s*/, "").trim();
      if (!line.startsWith("data:") || !data || data === "[DONE]") continue;
      try {
        const d = JSON.parse(data)?.choices?.[0]?.delta;
        // The answer, given by calling answer(): its arguments arrive in pieces.
        const args = d?.tool_calls?.[0]?.function?.arguments;
        if (typeof args === "string" && args) {
          called += args;
          tokens = Math.max(tokens + 1, Math.round((thoughtChars + text.length + called.length) / 4));
          onText(called, tokens, thinking);
        }
        const delta = d?.content;
        const thought = d?.reasoning_content ?? d?.reasoning;
        // Tokens are counted from the text (about four characters each): a server may send several in one piece.
        if (typeof thought === "string" && thought) {
          thoughtChars += thought.length;
          thoughtTail = (thoughtTail + thought).slice(-6000);
          thinking = Math.max(thinking + 1, Math.round(thoughtChars / 4));
          tokens = Math.max(tokens + 1, Math.round((thoughtChars + text.length) / 4));
          onText(visible(text), tokens, thinking);
        }
        if (typeof delta === "string" && delta) {
          text += delta;
          const before = tokens;
          tokens = Math.max(tokens + 1, Math.round((thoughtChars + text.length) / 4));
          // Thinking inline (<think>…) counts as thinking too.
          if (/<think>(?![\s\S]*<\/think>)/.test(text)) thinking += tokens - before;
          onText(visible(text), tokens, thinking);
        }
      } catch {
        // A keep-alive or a partial line; the next read completes it.
      }
      if (tokens > metered) (countRate(tokens - metered), (metered = tokens));
    }
  }
  // Answered through the call: that's the answer, whatever else was said.
  if (called.trim()) return called.trim();
  return visible(text).trim();
}

/** Every streamed token, as it comes, across all model work: for the running rate the desktop shows. */
const METER_MS = 15_000;
const heard: { at: number; n: number }[] = [];
function countRate(n: number) {
  spent(n);
  const now = Date.now();
  heard.push({ at: now, n });
  while (heard.length && heard[0].at < now - METER_MS) heard.shift();
}
/** Tokens a second the model has streamed, over the last fifteen seconds (all requests together). */
export function tokensPerSecond(): number {
  const since = Date.now() - METER_MS;
  return Math.round(heard.filter((h) => h.at >= since).reduce((a, h) => a + h.n, 0) / (METER_MS / 1000));
}

// LaTeX commands that start with a letter JSON reads as an escape: "\\frac" would become a form feed
// and "rac", "\\nabla" a newline and "abla". Models often forget to double these backslashes.
const TEX_COMMANDS = new Set(
  ("beta bar bf big bigl bigr Big Bigl Bigr bigg binom bmod boldsymbol bot bowtie box bullet backslash " +
    "frac forall flat footnotesize frak frown " +
    "nabla neq nu ni notin not neg nearrow nexists natural nolimits nonumber " +
    "rho right rangle rightarrow Rightarrow rightleftharpoons rm rceil rfloor rvert rVert restriction " +
    "tau theta times text textbf textit textrm texttt tilde to top triangle triangleq tfrac therefore tiny Theta").split(" "),
);

/** Doubles backslashes that begin a LaTeX command rather than a JSON escape. */
export function repairTexEscapes(json: string): string {
  return json.replace(/\\\\|\\([a-zA-Z]+)|\\(?=[^"\\/bfnrtu])/g, (m, word: string | undefined) => {
    if (m === "\\") return "\\\\"; // a lone backslash before a character JSON can't escape: \( \[ \, \{
    if (!word) return m; // an already doubled backslash
    if (!"bfnrtu".includes(word[0]) || TEX_COMMANDS.has(word)) return `\\${m}`;
    return m;
  });
}

/**
 * Escapes quote marks a model left bare inside a string ("that "twice" is the eigenvalue"): inside a
 * string, a quote that isn't followed by , } ] or : can't be the string's end, so it's part of it.
 */
export function repairStrayQuotes(json: string): string {
  let out = "";
  let inString = false;
  for (let i = 0; i < json.length; i++) {
    const c = json[i];
    if (inString && c === "\\") {
      out += c + (json[i + 1] ?? "");
      i++;
      continue;
    }
    if (c === '"') {
      if (!inString) inString = true;
      else {
        let j = i + 1;
        while (j < json.length && /\s/.test(json[j])) j++;
        if (j < json.length && !",}]:".includes(json[j])) {
          out += '\\"';
          continue;
        }
        inString = false;
      }
    }
    out += c;
  }
  return out;
}

/** Parses a model's JSON object, mending LaTeX backslashes and bare quotes inside strings when it must. */
export function parseLenient<T>(text: string): T {
  const fixed = repairTexEscapes(text);
  try {
    return JSON.parse(fixed) as T;
  } catch (err) {
    try {
      return JSON.parse(repairStrayQuotes(fixed)) as T;
    } catch {
      throw err;
    }
  }
}

/** Asks for JSON and parses the first object in the reply, tolerating code fences and prose around it. */
/**
 * A reply written in a model's tool-call format rather than as the JSON asked for: each <function=name> is the key
 * `name`, with its parameters (only one: that value alone). A function written as a JSON object is that object. Null
 * when there are none.
 */
export function asToolCalls(text: string): Record<string, unknown> | null {
  const out: Record<string, unknown> = {};
  let found = false;
  for (const m of text.matchAll(/<function=([^>\n]+?)\s*>([\s\S]*?)(?=<\/function>|<function=|$)/g)) {
    const name = m[1].trim();
    if (name.startsWith("{")) {
      try {
        Object.assign(out, parseLenient<Record<string, unknown>>(name));
        found = true;
      } catch {}
      continue;
    }
    const args: Record<string, unknown> = {};
    for (const p of m[2].matchAll(/<parameter=([^>\s]+)\s*>([\s\S]*?)<\/parameter>/g)) {
      const v = p[2].replace(/^\n|\n$/g, "");
      try {
        args[p[1]] = /^\s*[[{]/.test(v) ? JSON.parse(v) : v.trim();
      } catch {
        args[p[1]] = v;
      }
    }
    const vals = Object.values(args);
    out[name] = vals.length === 0 ? true : vals.length === 1 ? vals[0] : args;
    found = true;
  }
  return found ? out : null;
}

/**
 * `onTokens`, when given, streams the first try and reports the tokens received as they come. So
 * does a call inside a card's job (`metered`), which the card shows.
 */
export async function chatJson<T>(ep: Endpoint, messages: Message[], onTokens?: (tokens: number, soFar: string) => void, schema?: Record<string, unknown>): Promise<T> {
  const ask = (json: Json) =>
    onTokens || meter.getStore() ? chatStream(ep, messages, (t, n) => onTokens?.(n, t), json) : chat(ep, messages, undefined, json);
  // An empty object is never a real answer: asked once in JSON mode instead (the same way again rarely helps).
  const empty = (t: string) => /^\s*(\{\s*\}\s*)*$/.test(t);
  const how: Json = schema ? { schema } : true;
  let text = await ask(how);
  if (empty(text)) {
    console.warn("LLM: an empty answer; asking in JSON mode");
    text = await ask("plain");
  }
  // A reply that won't parse gets one more try, told why (a long reply sometimes slips).
  for (let attempt = 0; ; attempt++) {
    // Written as a tool call instead (<function=search> <parameter=query> … </parameter>): it's the same JSON.
    const called = /^\s*<(tool_call|function=)/.test(text) ? asToolCalls(text) : null;
    if (called) return unwrapped(called as T);
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    let problem: string;
    if (start < 0 || end <= start) problem = "There was no JSON object in it.";
    else {
      try {
        return unwrapped(parseLenient<T>(text.slice(start, end + 1)));
      } catch (err) {
        // Written twice, or talked on after: the first whole object is the answer.
        for (let b = text.indexOf("}", start); b > start && b < end; b = text.indexOf("}", b + 1)) {
          try {
            return unwrapped(parseLenient<T>(text.slice(start, b + 1)));
          } catch {}
        }
        problem = `It wasn't valid JSON: ${err instanceof Error ? err.message : err}.`;
        console.warn("malformed JSON from the LLM:", problem, "\n", text.slice(start, end + 1));
      }
    }
    if (attempt >= 1) throw new Error(start < 0 || end <= start ? `LLM didn't return JSON: ${text.slice(0, 200)}` : `LLM returned malformed JSON: ${text.slice(start, start + 200)}`);
    text = await chat(ep, [
      ...messages,
      { role: "assistant", content: text },
      { role: "user", content: `That reply couldn't be used: ${problem} Give your answer to my request again, in exactly the JSON shape the instructions ask for, as one JSON object: double quotes, no comments, no trailing commas, plain numbers.` },
    ], undefined, how);
  }
}

/** One System One choice question; returns the chosen option and the model's confidence in it. */
// The decision model drops connections when asked many questions at once ("fetch failed" for all twelve of three
// cards' readings, 2026-12-27), while four at a time are answered: so no more than four go at once, the rest wait.
const DECIDE_AT_ONCE = 4;
let deciding = 0;
const decideQueue: (() => void)[] = [];
async function decideSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (deciding >= DECIDE_AT_ONCE) await new Promise<void>((r) => decideQueue.push(r));
  deciding++;
  try {
    return await fn();
  } finally {
    deciding--;
    decideQueue.shift()?.();
  }
}

export async function decideChoice(
  ep: Endpoint,
  state: unknown,
  instructions: string,
  criteria: Record<string, string>,
): Promise<{ choice: string; confidence: number }> {
  const res = await decideSlot(() => send(`${ep.baseUrl}/systemone`, {
    method: "POST",
    headers: headers(ep),
    signal: AbortSignal.timeout(ep.timeoutSeconds * 1000),
    body: JSON.stringify({ model: ep.model, state, questions: { q: { type: "choice", instructions, criteria } } }),
  }));
  if (!res.ok) throw new Error(await decisionError(res, ep));
  const a = (await res.json())?.answers?.q;
  if (typeof a?.choice !== "string") throw new Error("System One: no choice in response");
  return { choice: a.choice, confidence: typeof a.confidence === "number" ? a.confidence : 0 };
}

/** Why the decision model's server said no, a 404 saying what to fix. */
async function decisionError(res: Response, ep: Endpoint): Promise<string> {
  const body = (await res.text()).slice(0, 200);
  return modelRefused("decision model", `${ep.baseUrl}/systemone`, ep.model, res.status, body, { own: ep.own, where: "Settings → Decision model" });
}

export const systemOneConfigured = (ep: Endpoint) => Boolean(ep.baseUrl && ep.model);

/** One yes/no System One question; returns the probability of yes. */
export async function decideYesNo(ep: Endpoint, state: unknown, instructions: string): Promise<number> {
  const res = await decideSlot(() => send(`${ep.baseUrl}/systemone`, {
    method: "POST",
    headers: headers(ep),
    signal: AbortSignal.timeout(ep.timeoutSeconds * 1000),
    body: JSON.stringify({ model: ep.model, state, questions: { q: { type: "noul", instructions } } }),
  }));
  if (!res.ok) throw new Error(await decisionError(res, ep));
  const p = (await res.json())?.answers?.q?.noul;
  if (typeof p !== "number") throw new Error("System One: no answer in response");
  return p;
}

/**
 * A model's server saying no, as a problem (shared/problem.ts): what it means in plain words and what the person
 * seeing it can do, a link to where it's fixed, and the technicals (the address asked, the model named, what came
 * back) for whoever wants them (the user, 2026-12-30). Whose server it is decides the advice: their own (fix it in
 * Profile → Models), the form they're filling in (fix it there), or Saseo's (not their doing; whoever runs it gets
 * where its setting is, in the details). "HTTP nnn" is in the details, for what reads the status.
 */
export function modelRefused(
  what: string,
  url: string,
  model: string,
  status: number,
  body: string,
  whose: { own?: boolean; here?: boolean; where: string },
): string {
  const title = /<title[^>]*>([^<]*)<\/title>/i.exec(body)?.[1]?.trim();
  const page = title !== undefined || /^\s*<(!doctype|html)/i.test(body);
  const said = page ? "" : body.trim().replace(/\s+/g, " ").slice(0, 300);
  const v1 = /\/v\d+\//.test(url) || /\/api\//.test(url) ? "" : " Most model servers' addresses end in /v1.";
  // What it means, and so what's wrong.
  const meaning = page
    ? `That address is a website, not a model's API, so the address is likely wrong.${v1}`
    : status === 401 || status === 403
      ? "It turned down the key: it's wrong, expired, or missing."
      : status === 404
        ? `Nothing is served at that address, or it has no model named “${model}”.${v1}`
        : status === 405
          ? `That address doesn't take model requests, so the address is likely wrong.${v1}`
          : status === 400 || status === 422
            ? `It didn't take the request: the model name (“${model}”) may be wrong for it.`
            : status === 429
              ? "It's busy, or the key's limit is used up, for now."
              : status >= 500
                ? "It had an error of its own."
                : "It said no.";
  const passing = status === 429 || status >= 500;
  const details = [
    `Asked: ${url}`,
    `Model: ${model || "(none)"}`,
    `Answer: HTTP ${status}${page ? `, a web page${title ? ` titled “${title}”` : ""}` : ""}`,
    ...(said ? [`It said: ${said}`] : []),
    ...(whose.own || whose.here ? [] : [`For whoever runs this Saseo: ${meaning} Check that server, or the address and model in ${whose.where}.`]),
  ].join("\n");
  if (whose.here) return problemText({ plain: `The ${what} didn't answer. ${meaning} ${passing ? "Try again in a while." : "Change the address, key or model, then Try it."}`, details });
  if (whose.own)
    return problemText({
      plain: `Your own ${what} didn't answer. ${meaning}${passing ? " Try again in a while." : ""}`,
      details,
      fix: { href: "/profile#models", label: "Fix it in your models" },
    });
  return problemText({
    plain: `Saseo's ${what} didn't answer. It's on Saseo's side, nothing you did: try again in a while, or use a model of your own.`,
    details,
    fix: { href: "/profile#models", label: "Use your own model" },
  });
}

/**
 * Why a request to the model failed, in plain words a reader can act on: too slow, refused, busy, unreadable. What
 * isn't one of these is said as it came.
 */
export function whyFailed(err: unknown): string {
  const m = err instanceof Error ? err.message : String(err);
  const http = /HTTP (\d{3})/.exec(m)?.[1];
  if (/too slow/i.test(m)) return "the model took too long to answer, three times";
  if (/into a loop/i.test(m)) return "the model's answer kept repeating itself";
  if (/isn't configured/i.test(m)) return "no language model is set up (Settings)";
  if (/didn't return JSON|malformed JSON/i.test(m)) return "the model's answer wasn't in a form Saseo could read";
  if (http === "429") return "the model's server is busy right now (HTTP 429)";
  if (http === "401" || http === "403") return `the model's server turned down the key (HTTP ${http}); if it's your own model, check it in your profile`;
  // Already says what was asked and where to fix it.
  // Already says what was asked, what it means and what to do.
  if (isProblem(m)) return m;
  if (http === "404") return "the model's server doesn't know that model or address (HTTP 404)";
  if (http === "413") return "the page is too long for the model (HTTP 413)";
  if (http && http >= "500") return `the model's server had an error (HTTP ${http})`;
  if (/fetch failed|ECONNREFUSED|ENOTFOUND|ETIMEDOUT|socket/i.test(m)) return "Saseo couldn't reach the model's server";
  return m;
}
