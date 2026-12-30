// Your own models, on the profile page, each used in place of Saseo's for what you ask for: the
// language model (an OpenAI- or Anthropic-compatible server), the embeddings (an Ollama-style server)
// and the decisions (a System One server). Each has its own server, model and key. A key is never
// shown again once saved, only its last four characters.
import { useEffect, useState } from "react";
import { ProblemText } from "./ProblemText.tsx";
import type { Protocol } from "../shared/providers.ts";

interface Own {
  protocol: Protocol;
  baseUrl: string;
  model: string;
  keySet: boolean;
  keyEnd?: string;
}

const EXAMPLE: Record<Protocol, string> = { openai: "https://openrouter.ai/api/v1", anthropic: "https://api.anthropic.com/v1" };

export type Kind = "llm" | "embed" | "decision";

const ABOUT: Record<Kind, { title: string; what: string; example: string; list: boolean; noun: string }> = {
  llm: {
    title: "Language model",
    what: "Writes everything you ask for, on any canvas: explanations, maps, answers. Any provider that speaks OpenAI's or Anthropic's API, such as OpenRouter, or a server of your own.",
    example: "",
    list: true,
    noun: "model",
  },
  embed: {
    title: "Embeddings",
    what: "Finds the passages of a long paper that answer a question, by meaning. A server that speaks Ollama's embeddings API (POST /api/embeddings), such as Ollama itself.",
    example: "http://your-server:11434",
    list: true,
    noun: "embeddings model",
  },
  decision: {
    title: "Decisions",
    what: "Makes the quick calls along the way, such as what a message asks for, or whether an explanation is pitched right. A System One server (POST /systemone).",
    example: "https://your-server/v1",
    list: false,
    noun: "decision model",
  },
};

async function call(method: string, url: string, body?: unknown) {
  const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error ?? `HTTP ${r.status}`);
  return data;
}

type Thinking = "off" | "low" | "medium" | "high";

/** How hard the language model thinks for what you ask, Saseo's or your own: off is fastest. */
export function ThinkingPicker() {
  const [thinking, setThinking] = useState<Thinking | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    call("GET", "/api/me/thinking").then((d) => setThinking(d.thinking), (e) => setError(String(e.message ?? e)));
  }, []);
  const pick = (t: Thinking) => {
    const was = thinking;
    setThinking(t);
    setError("");
    call("PUT", "/api/me/thinking", { thinking: t }).catch((e) => {
      setThinking(was);
      setError(`Couldn't change it: ${e.message ?? e}`);
    });
  };
  const options: { t: Thinking; label: string }[] = [
    { t: "off", label: "Off" },
    { t: "low", label: "Low" },
    { t: "medium", label: "Medium" },
    { t: "high", label: "High" },
  ];
  return (
    <>
      <div className="theme-picker thinking-picker" role="radiogroup" aria-label="How hard it thinks">
        {options.map((o) => (
          <button key={o.t} type="button" role="radio" aria-checked={thinking === o.t} className={thinking === o.t ? "on" : "secondary"} disabled={!thinking} onClick={() => pick(o.t)}>
            {o.label}
          </button>
        ))}
      </div>
      {error && <p className="fail small">{error}</p>}
    </>
  );
}

export function OwnModel({ kind = "llm", onSet }: { kind?: Kind; onSet?: (own: Own | null) => void }) {
  const about = ABOUT[kind];
  const q = `?for=${kind}`;
  const [allowed, setAllowed] = useState(false);
  const [own, setOwn] = useState<Own | null>(null);
  const [protocol, setProtocol] = useState<Protocol>("openai");
  const [baseUrl, setBaseUrl] = useState("");
  const [model, setModel] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [busy, setBusy] = useState<"" | "save" | "test" | "reset" | "list">("");
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  const [listed, setListed] = useState<string[]>([]);
  const [listing, setListing] = useState<string | null>(null);

  const show = (o: Own | null) => {
    setOwn(o);
    onSet?.(o);
    setProtocol(o?.protocol ?? "openai");
    setBaseUrl(o?.baseUrl ?? "");
    setModel(o?.model ?? "");
    setApiKey("");
  };
  useEffect(() => {
    call("GET", `/api/me/model${q}`).then(
      (d) => {
        setAllowed(d.allowed);
        show(d.own);
      },
      () => {},
    );
  }, []);

  // The key: what was typed, or (left empty) the one saved.
  const fields = () => ({ protocol, baseUrl, model, ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}) });
  const run = async (what: "save" | "test" | "reset" | "list", job: () => Promise<void>) => {
    setBusy(what);
    setSaid(null);
    try {
      await job();
    } catch (e) {
      setSaid({ ok: false, text: (e as Error).message });
    } finally {
      setBusy("");
    }
  };

  if (!allowed) return <p className="muted small">Sign in to use your own models.</p>;
  const list = `own-model-list-${kind}`;
  return (
    <div className="own-model" data-kind={kind}>
      <p className="muted small">{about.what}</p>
      <p className="own-model-now">{own ? <>Using yours: <strong>{own.model}</strong></> : `Using Saseo's default ${about.noun}.`}</p>
      {/* Not a sign-in: password managers are told so, and the key isn't a password field, so none fills these in. */}
      <form
        autoComplete="off"
        data-form-type="other"
        onSubmit={(e) => {
          e.preventDefault();
          void run("save", async () => {
            const d = await call("PUT", `/api/me/model${q}`, fields());
            show(d.own);
            setSaid({ ok: true, text: "Saved. What you ask for from now on uses it." });
          });
        }}
      >
        {kind === "llm" && <label>
          <span>Protocol</span>
          <select value={protocol} onChange={(e) => setProtocol(e.target.value as Protocol)}>
            <option value="openai">OpenAI's API (OpenRouter, Groq, Together, OpenAI…)</option>
            <option value="anthropic">Anthropic's API</option>
          </select>
        </label>}
        <label>
          <span>Base URL</span>
          <input value={baseUrl} placeholder={about.example || EXAMPLE[protocol]} inputMode="url" spellCheck={false} autoComplete="off" data-1p-ignore="" data-lpignore="true" data-bwignore="" data-form-type="other" onChange={(e) => setBaseUrl(e.target.value)} />
        </label>
        <label>
          <span>API key (optional)</span>
          <input
            className="secret"
            value={apiKey}
            placeholder={own?.keySet ? `Saved, ending in ${own.keyEnd}. Leave empty to keep it` : "If the server needs one"}
            autoComplete="off"
            spellCheck={false}
            data-1p-ignore="" data-lpignore="true" data-bwignore="" data-form-type="other"
            onChange={(e) => setApiKey(e.target.value)}
          />
        </label>
        {/^http:/i.test(baseUrl.trim()) && (apiKey || own?.keySet) && <p className="muted small">This address isn't https, so the key travels unencrypted.</p>}
        <label>
          <span>Model</span>
          <span className="own-model-row">
            <input
              value={model}
              list={list}
              placeholder="Any name the server knows"
              spellCheck={false}
              autoComplete="off"
              data-1p-ignore="" data-lpignore="true" data-bwignore="" data-form-type="other"
              onChange={(e) => setModel(e.target.value)}
            />
            {about.list && <button
              type="button"
              className="secondary"
              disabled={!!busy || !baseUrl}
              onClick={() =>
                void run("list", async () => {
                  const r = await call("POST", `/api/me/model/models${q}`, fields());
                  setListed(r.models ?? []);
                  setListing(r.error ? `Couldn't list its models: ${r.error}. Type the name instead.` : r.models?.length ? `${r.models.length} models listed: pick one or type any name.` : "It listed no models. Type the name instead.");
                })
              }
            >
              {busy === "list" ? "Listing…" : "List its models"}
            </button>}
          </span>
          <datalist id={list}>
            {listed.map((m) => (
              <option key={m} value={m} />
            ))}
          </datalist>
          {listing && <span className="muted small">{listing}</span>}
        </label>
        <div className="own-model-actions">
          <button type="button" className="secondary" disabled={!!busy || !baseUrl || !model} onClick={() => void run("test", async () => {
            const r = await call("POST", `/api/me/model/test${q}`, fields());
            setSaid({ ok: r.ok, text: r.ok ? `It works. ${r.message}` : r.detail ? `${r.message}: ${JSON.stringify(r.detail).slice(0, 200)}` : r.message });
          })}>
            {busy === "test" ? "Trying…" : "Try it"}
          </button>
          <button type="submit" disabled={!!busy || !baseUrl || !model}>
            {busy === "save" ? "Saving…" : "Save"}
          </button>
          {own && (
            <button type="button" className="link" disabled={!!busy} onClick={() => void run("reset", async () => {
              await call("DELETE", `/api/me/model${q}`);
              show(null);
              setSaid({ ok: true, text: `Back to Saseo's default ${about.noun}. Your key is forgotten.` });
            })}>
              Use Saseo's default
            </button>
          )}
        </div>
      </form>
      {said && <div className={said.ok ? "profile-note" : "fail"}><ProblemText text={said.text} /></div>}
    </div>
  );
}

/** The three, as tabs: one form at a time, each tab marked when yours is in use. */
export function OwnModels() {
  const [tab, setTab] = useState<Kind>("llm");
  const [yours, setYours] = useState<Partial<Record<Kind, boolean>>>({});
  const kinds: Kind[] = ["llm", "embed", "decision"];
  useEffect(() => {
    for (const k of kinds.filter((k) => k !== "llm"))
      call("GET", `/api/me/model?for=${k}`).then(
        (d) => setYours((y) => ({ ...y, [k]: Boolean(d.own) })),
        () => {},
      );
  }, []);
  return (
    <div className="own-models">
      <div className="own-model-tabs" role="tablist" aria-label="Your own models">
        {kinds.map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            id={`own-tab-${k}`}
            aria-selected={tab === k}
            aria-controls="own-model-panel"
            className={tab === k ? "on" : "secondary"}
            onClick={() => setTab(k)}
          >
            {ABOUT[k].title}
            {yours[k] && <span className="own-model-yours" title="Yours is in use"> ●</span>}
          </button>
        ))}
      </div>
      <div role="tabpanel" id="own-model-panel" aria-labelledby={`own-tab-${tab}`}>
        <OwnModel key={tab} kind={tab} onSet={(o) => setYours((y) => ({ ...y, [tab]: Boolean(o) }))} />
      </div>
    </div>
  );
}
