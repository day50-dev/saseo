// The profile's switch for suggestions by email (server/suggest.ts): something to look into next, found from a canvas
// they spent time on, at most once a day; and the last few sent.
import { useEffect, useState } from "react";

type Sent = { at: string; canvas: string; title: string; url?: string; passed?: boolean };

export function SuggestByEmail() {
  const [state, setState] = useState<{ on: boolean; canEmail: boolean; sent: Sent[] } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void fetch("/api/me/suggest")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("Couldn't load this setting."))))
      .then(setState)
      .catch((e: Error) => setError(e.message));
  }, []);

  const turn = async (on: boolean) => {
    setError(null);
    const r = await fetch("/api/me/suggest", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ on }) });
    if (!r.ok) return setError(((await r.json().catch(() => ({}))) as { error?: string }).error ?? "Couldn't save that. Try again.");
    setState((s) => s && { ...s, on });
  };
  // Not interested, as the email's link says it: never suggested again, and the next ones steer away from it.
  // Or interested again: it no longer steers the next ones away.
  const notFor = async (title: string, again = false) => {
    setError(null);
    const r = await fetch("/api/me/suggest/pass", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ title, again }) });
    if (!r.ok) return setError("Couldn't save that. Try again.");
    setState((s) => s && { ...s, sent: s.sent.map((x) => (x.title === title ? { ...x, passed: !again } : x)) });
  };

  if (error && !state) return <p className="fail">{error}</p>;
  if (!state) return <p className="muted">Loading…</p>;
  return (
    <section className="suggest-email">
      <label className="suggest-switch">
        <input type="checkbox" checked={state.on} disabled={!state.canEmail} onChange={(e) => void turn(e.target.checked)} />
        Email me something to look into next
      </label>
      <p className="muted small">
        {state.canEmail
          ? "When you've spent time on a canvas, Saseo looks for what to read or watch next: what its paper builds on, what built on it, what a course teaches after it. At most one email a day, and it says how it found each one."
          : "This comes by email, so it needs an account. Sign up to turn it on."}
      </p>
      {error && <p className="fail">{error}</p>}
      {state.sent.length > 0 && (
        <ul className="suggest-sent">
          {state.sent.map((s) => (
            <li key={s.at}>
              {s.url ? (
                <a href={s.url} target="_blank" rel="noreferrer">
                  {s.title}
                </a>
              ) : (
                s.title
              )}{" "}
              <span className="muted small">{new Date(s.at).toLocaleDateString()}</span>{" "}
              {s.passed ? (
                <>
                  <span className="muted small">Not interested</span>{" "}
                  <button type="button" className="link small" onClick={() => void notFor(s.title, true)}>
                    Interested again
                  </button>
                </>
              ) : (
                <button type="button" className="link small" onClick={() => void notFor(s.title)}>
                  Not interested
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
