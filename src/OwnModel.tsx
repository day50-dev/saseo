// Your own model, on the profile page: an OpenAI- or Anthropic-compatible server, a model and a key,
// used in place of Saseo's default for what you ask for. The key is never shown again once saved,
// only its last four characters.
import { useEffect, useState } from "react";
import type { Protocol } from "../shared/providers.ts";

interface Own {
  protocol: Protocol;
  baseUrl: string;
  model: string;
  keySet: boolean;
  keyEnd?: string;
}

const EXAMPLE: Record<Protocol, string> = { openai: "https://openrouter.ai/api/v1", anthropic: "https://api.anthropic.com/v1" };

async function call(method: string, url: string, body?: unknown) {
  const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error ?? `HTTP ${r.status}`);
  return data;
}

export function OwnModel() {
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
    setProtocol(o?.protocol ?? "openai");
    setBaseUrl(o?.baseUrl ?? "");
    setModel(o?.model ?? "");
    setApiKey("");
  };
  useEffect(() => {
    call("GET", "/api/me/model").then(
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

  if (!allowed) return <p className="muted small">Sign in to use your own API key.</p>;
  return (
    <div className="own-model">
      <p className="muted small">
        Use your own API key with the model of your choice: any provider that speaks OpenAI's or Anthropic's API, such as OpenRouter, or a
        server of your own. It writes everything you ask for, on any canvas. Your key stays on Saseo's server and is never shown again; a
        server that needs no key works without one.
      </p>
      <p className="own-model-now">{own ? <>Using your model: <strong>{own.model}</strong></> : "Using Saseo's default model."}</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run("save", async () => {
            const d = await call("PUT", "/api/me/model", fields());
            show(d.own);
            setSaid({ ok: true, text: "Saved. What you ask for from now on uses it." });
          });
        }}
      >
        <label>
          <span>Speaks</span>
          <select value={protocol} onChange={(e) => setProtocol(e.target.value as Protocol)}>
            <option value="openai">OpenAI's API (OpenRouter, Groq, Together, OpenAI…)</option>
            <option value="anthropic">Anthropic's API</option>
          </select>
        </label>
        <label>
          <span>Base URL</span>
          <input value={baseUrl} placeholder={EXAMPLE[protocol]} spellCheck={false} autoComplete="off" onChange={(e) => setBaseUrl(e.target.value)} />
        </label>
        <label>
          <span>API key (optional)</span>
          <input
            type="password"
            value={apiKey}
            placeholder={own?.keySet ? `Saved, ending in ${own.keyEnd}. Leave empty to keep it` : "If the server needs one"}
            autoComplete="off"
            onChange={(e) => setApiKey(e.target.value)}
          />
        </label>
        {/^http:/i.test(baseUrl.trim()) && (apiKey || own?.keySet) && <p className="muted small">This address isn't https, so the key travels unencrypted.</p>}
        <label>
          <span>Model</span>
          <span className="own-model-row">
            <input
              value={model}
              list="own-model-list"
              placeholder="Any name the server knows"
              spellCheck={false}
              autoComplete="off"
              onChange={(e) => setModel(e.target.value)}
            />
            <button
              type="button"
              className="secondary"
              disabled={!!busy || !baseUrl}
              onClick={() =>
                void run("list", async () => {
                  const r = await call("POST", "/api/me/model/models", fields());
                  setListed(r.models ?? []);
                  setListing(r.error ? `Couldn't list its models: ${r.error}. Type the name instead.` : r.models?.length ? `${r.models.length} models listed: pick one or type any name.` : "It listed no models. Type the name instead.");
                })
              }
            >
              {busy === "list" ? "Listing…" : "List its models"}
            </button>
          </span>
          <datalist id="own-model-list">
            {listed.map((m) => (
              <option key={m} value={m} />
            ))}
          </datalist>
          {listing && <span className="muted small">{listing}</span>}
        </label>
        <div className="own-model-actions">
          <button type="button" className="secondary" disabled={!!busy || !baseUrl || !model} onClick={() => void run("test", async () => {
            const r = await call("POST", "/api/me/model/test", fields());
            setSaid({ ok: r.ok, text: r.ok ? `It works. ${r.message}` : `${r.message}${r.detail ? `: ${JSON.stringify(r.detail).slice(0, 200)}` : ""}` });
          })}>
            {busy === "test" ? "Trying…" : "Try it"}
          </button>
          <button type="submit" disabled={!!busy || !baseUrl || !model}>
            {busy === "save" ? "Saving…" : "Save"}
          </button>
          {own && (
            <button type="button" className="link" disabled={!!busy} onClick={() => void run("reset", async () => {
              await call("DELETE", "/api/me/model");
              show(null);
              setSaid({ ok: true, text: "Back to Saseo's default. Your key is forgotten." });
            })}>
              Use Saseo's default
            </button>
          )}
        </div>
      </form>
      {said && <p className={said.ok ? "profile-note" : "fail"}>{said.text}</p>}
    </div>
  );
}
