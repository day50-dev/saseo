// What Saseo assumes about the reader, gathered from what they explore (server/profile.ts): on their
// profile page, each with what it rests on, theirs to say is right or not.
import { useEffect, useState } from "react";
import type { ProfileAssumption } from "../shared/canvas.ts";

export function AboutYou() {
  const [list, setList] = useState<ProfileAssumption[] | null>(null);
  // What they said isn't right: still theirs to see, and to say right after all.
  const [wrong, setWrong] = useState<ProfileAssumption[]>([]);
  const [gathered, setGathered] = useState(0);
  const [error, setError] = useState<string | null>(null);
  // What they say about themselves, as saved, and as being written.
  const [said, setSaid] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void fetch("/api/me/profile")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("Couldn't load what Saseo assumes about you."))))
      .then((p: { said?: string; assumptions: ProfileAssumption[]; wrong?: ProfileAssumption[]; gathered: number }) => {
        setSaid(p.said ?? "");
        setDraft(p.said ?? "");
        setList(p.assumptions);
        setWrong(p.wrong ?? []);
        setGathered(p.gathered);
      })
      .catch((e: Error) => setError(e.message));
  }, []);

  const judge = async (a: ProfileAssumption, right: boolean) => {
    setError(null);
    const r = await fetch(`/api/me/profile/${encodeURIComponent(a.id)}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ right }),
    });
    if (!r.ok) return setError("Couldn't save that. Try again.");
    const d = (await r.json()) as { assumptions: ProfileAssumption[]; wrong?: ProfileAssumption[] };
    setList(d.assumptions);
    setWrong(d.wrong ?? []);
  };

  const saveSaid = async () => {
    setError(null);
    setSaving(true);
    try {
      const r = await fetch("/api/me/profile/said", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: draft }) });
      const d = (await r.json().catch(() => ({}))) as { said?: string; error?: string };
      if (!r.ok) return setError(d.error ?? "Couldn't save that. Try again.");
      setSaid(d.said ?? "");
      setDraft(d.said ?? "");
    } finally {
      setSaving(false);
    }
  };

  const forget = async () => {
    if (!window.confirm("Forget everything Saseo has gathered about you? This can't be undone.")) return;
    const r = await fetch("/api/me/profile", { method: "DELETE" });
    if (!r.ok) return setError("Couldn't forget it. Try again.");
    setList([]);
    setWrong([]);
    setGathered(0);
  };

  return (
    <section className="about-you">
      <form
        className="about-you-said"
        onSubmit={(e) => {
          e.preventDefault();
          void saveSaid();
        }}
      >
        <label htmlFor="about-you-said">In your own words</label>
        <span className="muted small">Who you are. Saseo reads this before explaining anything to you.</span>
        <textarea
          id="about-you-said"
          rows={4}
          maxLength={800}
          value={draft}
          disabled={said === null}
          placeholder="For example: a research topologist at Berkeley. Or: a high school student, good at algebra, new to calculus."
          onChange={(e) => setDraft(e.target.value)}
        />
        {said !== null && draft.trim() !== said && (
          <button type="submit" disabled={saving}>
            {saving ? "Saving…" : "Save"}
          </button>
        )}
      </form>
      <YourGoals />
      <h3>What Saseo assumes about you</h3>
      <p className="muted small">
        What you've told Saseo when it asked before explaining, kept so every canvas explains things your way without asking again.
        Say whether each one is right. Anything you say isn't right is never assumed again, and you can change your answer.
      </p>
      {error && <p className="fail">{error}</p>}
      {list === null ? (
        !error && <p className="muted">Loading…</p>
      ) : list.length === 0 && wrong.length === 0 ? (
        <p className="muted">{gathered ? "Nothing yet. Your answers so far were about one card each." : "Nothing yet. When Saseo asks you something before explaining, your answer is kept here."}</p>
      ) : (
        // Confirmed either way (said right, or said not right), then what they haven't said yet. Each has the same two
        // answers, the one they gave shown as given, and either can be changed.
        <>
          {(
            [
              ["confirmed", "Confirmed", [...list.filter((a) => a.status === "confirmed"), ...wrong]],
              ["unconfirmed", "Unconfirmed", list.filter((a) => a.status !== "confirmed")],
            ] as const
          ).map(
            ([part, heading, these]) =>
              these.length > 0 && (
                <div key={part} className={`about-you-part ${part}`}>
                  <h4>{heading}</h4>
                  <ul className="about-you-list">
                    {these.map((a) => {
                      const said = wrong.includes(a) ? "no" : a.status === "confirmed" ? "yes" : null;
                      return (
                        <li key={a.id}>
                          <div>
                            <span>{a.text}</span>
                            {a.basis && <span className="muted small about-you-basis">{a.basis}</span>}
                          </div>
                          <span className="profile-actions">
                            <button type="button" className={`link${said === "yes" ? " chosen" : ""}`} aria-pressed={said === "yes"} disabled={said === "yes"} onClick={() => void judge(a, true)}>
                              Right
                            </button>
                            <button type="button" className={`link danger${said === "no" ? " chosen" : ""}`} aria-pressed={said === "no"} disabled={said === "no"} onClick={() => void judge(a, false)}>
                              Not right
                            </button>
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ),
          )}
        </>
      )}
      {(gathered > 0 || (list?.length ?? 0) > 0) && (
        <p className="profile-actions">
          <a href="/api/me/profile/download">Download it</a>
          <button type="button" className="link danger" onClick={() => void forget()}>
            Forget all of it
          </button>
        </p>
      )}
    </section>
  );
}

interface GoalsOf {
  general: { id: string; text: string }[];
  canvases: { id: string; name: string; goals: { id: string; text: string }[] }[];
}

/** Why they're here (AXIOMS 41): goals of their own beyond any canvas, and the goals they wrote on each canvas. */
function YourGoals() {
  const [goals, setGoals] = useState<GoalsOf | null>(null);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void fetch("/api/me/goals")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("Couldn't load your goals."))))
      .then((g: GoalsOf) => setGoals(g))
      .catch((e: Error) => setError(e.message));
  }, []);

  const change = async (r: Promise<Response>) => {
    setError(null);
    const res = await r;
    const d = (await res.json().catch(() => ({}))) as { general?: GoalsOf["general"]; error?: string };
    if (!res.ok || !d.general) return setError(d.error ?? "Couldn't save that. Try again."), false;
    setGoals((g) => g && { ...g, general: d.general! });
    return true;
  };

  const add = async () => {
    if (await change(fetch("/api/me/goals", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: draft }) }))) setDraft("");
  };

  return (
    <section className="your-goals">
      <h3>Your goals</h3>
      <p className="muted small">What you're after. Saseo explains things with these in mind.</p>
      {error && <p className="fail">{error}</p>}
      {goals === null ? (
        !error && <p className="muted">Loading…</p>
      ) : (
        <>
          {goals.general.length > 0 && (
            <ul className="your-goals-list">
              {goals.general.map((g) => (
                <li key={g.id}>
                  <span>{g.text}</span>
                  <span className="profile-actions">
                    <button type="button" className="link danger" onClick={() => void change(fetch(`/api/me/goals/${encodeURIComponent(g.id)}`, { method: "DELETE" }))}>
                      Remove
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          )}
          <form
            className="your-goals-add"
            onSubmit={(e) => {
              e.preventDefault();
              if (draft.trim()) void add();
            }}
          >
            <input aria-label="A goal of yours" maxLength={300} value={draft} placeholder="For example: read ML papers for work" onChange={(e) => setDraft(e.target.value)} />
            <button type="submit" disabled={!draft.trim()}>
              Add
            </button>
          </form>
          {goals.canvases.length > 0 && (
            <div className="about-you-part your-goals-canvases">
              <h4>On your canvases</h4>
              <ul className="your-goals-list">
                {goals.canvases.map((c) => (
                  <li key={c.id}>
                    <div>
                      <a href={`/c/${c.id}`}>{c.name}</a>
                      {c.goals.map((g) => (
                        <span key={g.id} className="your-goals-one">{g.text}</span>
                      ))}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </section>
  );
}
