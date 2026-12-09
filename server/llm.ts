// Thin clients for the configured LLM (OpenAI-compatible, or Anthropic's API: anthropic.ts) and System One endpoints.
import { anthropicChat, anthropicStream } from "./anthropic.ts";
import { AsyncLocalStorage } from "node:async_hooks";
import type { Endpoint } from "./config.ts";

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
 * past two minutes, or, once streaming, under ten tokens a second; one cut off partway is asked again
 * too. Tried three times in all.
 */
export const SLOW_MS = Number(process.env.LIBRARIAN_LLM_SLOW_MS) || 120_000;
export const MIN_TPS = 10;
/** How long a stream runs, from its first token, before its rate is judged. */
const TPS_GRACE_MS = Number(process.env.LIBRARIAN_LLM_TPS_GRACE_MS) || 5_000;
const ATTEMPTS = 3;
class Slow extends Error {}
/** "130 s: 2400 tokens (2100 thinking) at 21.4/s, first after 6 s" */
const pace_ = (t0: number, first: number, tokens: number, thought: number) => {
  const s = (Date.now() - t0) / 1000;
  const rate = first ? (tokens * 1000) / Math.max(1, Date.now() - first) : 0;
  return `${s.toFixed(0)} s: ${tokens} tokens (${thought} thinking) at ${rate.toFixed(1)}/s, ${first ? `first after ${((first - t0) / 1000).toFixed(0)} s` : "none arrived"}`;
};

/** Runs one attempt with a watchdog: aborted as Slow past SLOW_MS, or when `rate()` says it's too slow. */
async function watched<T>(attempt: (signal: AbortSignal, seen: (tokens: number, thinking?: number) => void) => Promise<T>): Promise<T> {
  for (let n = 1; ; n++) {
    const t0 = Date.now();
    let thought = 0;
    const watch = new AbortController();
    // The rate is judged from the first token on: before it, a long prompt is still being read, and the
    // two-minute limit covers a reply that never starts.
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
      const why = watch.signal.aborted && watch.signal.reason instanceof Slow ? watch.signal.reason.message : cut ? "the reply was cut off" : null;
      if (!why) throw err;
      console.warn(`LLM: cut after ${pace_(t0, first, tokens, thought)}`);
      if (n >= ATTEMPTS) throw new Error(`LLM: too slow ${ATTEMPTS} times (${why})`);
      console.warn(`LLM: ${why}; asking again (${n + 1} of ${ATTEMPTS})`);
    } finally {
      clearTimeout(cap);
      clearInterval(pace);
    }
  }
}

/** Endpoints that refused JSON mode (by base URL): asked plainly from then on. */
const noJsonMode = new Set<string>();

/**
 * One reply. `json` asks the endpoint for JSON mode (response_format), which keeps a model from
 * answering in prose (it may, given an image of math); an endpoint that refuses it is asked again
 * without, and remembered.
 */
export async function chat(ep: Endpoint, messages: Message[], timeoutMs = ep.timeoutSeconds * 1000, json = false): Promise<string> {
  if (!ep.baseUrl || !ep.model) throw new Error("The language model isn't configured (Settings)");
  if (ep.protocol === "anthropic") {
    const text = await anthropicChat(ep, messages, timeoutMs);
    counted(Math.round(text.length / 4));
    return text;
  }
  const jsonMode = json && !noJsonMode.has(ep.baseUrl);
  // Not streamed, so only the two-minute limit applies: the whole reply counts as its tokens at the end.
  const res = await watched(async (signal, seen) => {
    void seen; // no rate to judge without a stream: only the two-minute limit
    const r = await send(`${ep.baseUrl}/chat/completions`, {
      method: "POST",
      headers: headers(ep),
      signal: AbortSignal.any([AbortSignal.timeout(timeoutMs), signal]),
      body: JSON.stringify({ model: ep.model, messages, temperature: 0.3, ...(jsonMode ? { response_format: { type: "json_object" } } : {}) }),
    });
    // The body is read inside the watch, so a reply that trickles in is cut off too.
    const body = await r.text();
    return { ok: r.ok, status: r.status, body };
  });
  if (!res.ok) {
    const body = res.body;
    if (jsonMode && (res.status === 400 || res.status === 422 || /response_format|json/i.test(body))) {
      noJsonMode.add(ep.baseUrl);
      return chat(ep, messages, timeoutMs, false);
    }
    const hint = res.status === 404 && !/\/v\d+$/.test(ep.baseUrl) ? ` (try the base URL ${ep.baseUrl}/v1 in Settings)` : "";
    throw new Error(`LLM: HTTP ${res.status}${hint} ${body.slice(0, 300)}`.trim());
  }
  const data = JSON.parse(res.body);
  const text = data?.choices?.[0]?.message?.content;
  if (typeof text !== "string") throw new Error("LLM: response had no message content");
  counted(data?.usage?.completion_tokens ?? Math.round(text.length / 4));
  return text.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
}

/** Text a reasoning model shows, without its <think> sections, including one still open. */
const visible = (text: string) => text.replace(/<think>[\s\S]*?(<\/think>|$)/g, "");

/**
 * Streams a reply, calling `onText` with everything visible so far as it arrives, and the tokens
 * received so far (thinking included: a reasoning model shows nothing for a while, but is working).
 * Falls back to a plain request if the endpoint doesn't stream. Resolves with the whole visible
 * reply. `json` asks for JSON mode, as `chat` does.
 */
export async function chatStream(ep: Endpoint, messages: Message[], onText: (soFar: string, tokens: number) => void, json = false): Promise<string> {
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

async function streamOnce(ep: Endpoint, messages: Message[], onText: (soFar: string, tokens: number) => void, json: boolean): Promise<string> {
  if (!ep.baseUrl || !ep.model) throw new Error("The language model isn't configured (Settings)");
  if (ep.protocol === "anthropic") return anthropicStream(ep, messages, onText);
  // Watched: too slow (two minutes, or under ten tokens a second) is cancelled and asked again.
  return watched((signal, seen) => streamAttempt(ep, messages, (soFar, tokens, thinking) => (seen(tokens, thinking), onText(soFar, tokens)), json, signal));
}

async function streamAttempt(ep: Endpoint, messages: Message[], onText: (soFar: string, tokens: number, thinking?: number) => void, json: boolean, watch: AbortSignal): Promise<string> {
  const jsonMode = json && !noJsonMode.has(ep.baseUrl);
  const res = await send(`${ep.baseUrl}/chat/completions`, {
    method: "POST",
    headers: headers(ep),
    signal: AbortSignal.any([AbortSignal.timeout(ep.timeoutSeconds * 1000), watch]),
    body: JSON.stringify({ model: ep.model, messages, temperature: 0.3, stream: true, ...(jsonMode ? { response_format: { type: "json_object" } } : {}) }),
  });
  if (!res.ok) {
    const body = await res.text();
    if (jsonMode && (res.status === 400 || res.status === 422 || /response_format|json/i.test(body))) {
      noJsonMode.add(ep.baseUrl);
      return streamAttempt(ep, messages, onText, false, watch);
    }
    throw new Error(`LLM: HTTP ${res.status} ${body.slice(0, 300)}`);
  }
  if (!res.body || !(res.headers.get("content-type") ?? "").includes("event-stream")) {
    const data = await res.json();
    const raw = String(data?.choices?.[0]?.message?.content ?? "");
    const text = visible(raw).trim();
    onText(text, data?.usage?.completion_tokens ?? Math.round(raw.length / 4));
    return text;
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let text = "";
  // Servers send about a token per piece; reasoning arrives in its own field on some.
  let tokens = 0;
  let thinking = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      const data = line.replace(/^data:\s*/, "").trim();
      if (!line.startsWith("data:") || !data || data === "[DONE]") continue;
      try {
        const d = JSON.parse(data)?.choices?.[0]?.delta;
        const delta = d?.content;
        const thought = d?.reasoning_content ?? d?.reasoning;
        if (typeof thought === "string" && thought) {
          tokens++;
          thinking++;
          onText(visible(text), tokens, thinking);
        }
        if (typeof delta === "string" && delta) {
          text += delta;
          tokens++;
          // Thinking inline (<think>…) counts as thinking too.
          if (/<think>(?![\s\S]*<\/think>)/.test(text)) thinking++;
          onText(visible(text), tokens, thinking);
        }
      } catch {
        // A keep-alive or a partial line; the next read completes it.
      }
    }
  }
  return visible(text).trim();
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
 * `onTokens`, when given, streams the first try and reports the tokens received as they come. So
 * does a call inside a card's job (`metered`), which the card shows.
 */
export async function chatJson<T>(ep: Endpoint, messages: Message[], onTokens?: (tokens: number, soFar: string) => void): Promise<T> {
  let text =
    onTokens || meter.getStore() ? await chatStream(ep, messages, (t, n) => onTokens?.(n, t), true) : await chat(ep, messages, undefined, true);
  // A reply that won't parse gets one more try, told why (a long reply sometimes slips).
  for (let attempt = 0; ; attempt++) {
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    let problem: string;
    if (start < 0 || end <= start) problem = "There was no JSON object in it.";
    else {
      try {
        return parseLenient<T>(text.slice(start, end + 1));
      } catch (err) {
        problem = `It wasn't valid JSON: ${err instanceof Error ? err.message : err}.`;
        console.warn("malformed JSON from the LLM:", problem, "\n", text.slice(start, end + 1));
      }
    }
    if (attempt >= 1) throw new Error(start < 0 || end <= start ? `LLM didn't return JSON: ${text.slice(0, 200)}` : `LLM returned malformed JSON: ${text.slice(start, start + 200)}`);
    text = await chat(ep, [
      ...messages,
      { role: "assistant", content: text },
      { role: "user", content: `That reply couldn't be used: ${problem} Give your answer to my request again, in exactly the JSON shape the instructions ask for, as one JSON object: double quotes, no comments, no trailing commas, plain numbers.` },
    ], undefined, true);
  }
}

/** One System One choice question; returns the chosen option and the model's confidence in it. */
export async function decideChoice(
  ep: Endpoint,
  state: unknown,
  instructions: string,
  criteria: Record<string, string>,
): Promise<{ choice: string; confidence: number }> {
  const res = await send(`${ep.baseUrl}/systemone`, {
    method: "POST",
    headers: headers(ep),
    signal: AbortSignal.timeout(ep.timeoutSeconds * 1000),
    body: JSON.stringify({ model: ep.model, state, questions: { q: { type: "choice", instructions, criteria } } }),
  });
  if (!res.ok) throw new Error(`System One: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
  const a = (await res.json())?.answers?.q;
  if (typeof a?.choice !== "string") throw new Error("System One: no choice in response");
  return { choice: a.choice, confidence: typeof a.confidence === "number" ? a.confidence : 0 };
}

export const systemOneConfigured = (ep: Endpoint) => Boolean(ep.baseUrl && ep.model);

/** One yes/no System One question; returns the probability of yes. */
export async function decideYesNo(ep: Endpoint, state: unknown, instructions: string): Promise<number> {
  const res = await send(`${ep.baseUrl}/systemone`, {
    method: "POST",
    headers: headers(ep),
    signal: AbortSignal.timeout(ep.timeoutSeconds * 1000),
    body: JSON.stringify({ model: ep.model, state, questions: { q: { type: "noul", instructions } } }),
  });
  if (!res.ok) throw new Error(`System One: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
  const p = (await res.json())?.answers?.q?.noul;
  if (typeof p !== "number") throw new Error("System One: no answer in response");
  return p;
}
