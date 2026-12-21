// What Saseo assumes about the reader, gathered from what they explore (server/profile.ts): on their
// profile page, each with what it rests on, theirs to say is right or not.
import { useEffect, useState } from "react";
import type { ProfileAssumption } from "../shared/canvas.ts";

export function AboutYou() {
  const [list, setList] = useState<ProfileAssumption[] | null>(null);
  const [gathered, setGathered] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void fetch("/api/me/profile")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("Couldn't load what Saseo assumes about you."))))
      .then((p: { assumptions: ProfileAssumption[]; gathered: number }) => {
        setList(p.assumptions);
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
    setList(((await r.json()) as { assumptions: ProfileAssumption[] }).assumptions);
  };

  const forget = async () => {
    if (!window.confirm("Forget everything Saseo has gathered about you? This can't be undone.")) return;
    const r = await fetch("/api/me/profile", { method: "DELETE" });
    if (!r.ok) return setError("Couldn't forget it. Try again.");
    setList([]);
    setGathered(0);
  };

  return (
    <section className="about-you">
      <p className="muted small">
        What you've told Saseo when it asked before explaining, kept so every canvas explains things your way without asking again.
        Say whether each one is right. Anything you say isn't right is never assumed again.
      </p>
      {error && <p className="fail">{error}</p>}
      {list === null ? (
        !error && <p className="muted">Loading…</p>
      ) : list.length === 0 ? (
        <p className="muted">{gathered ? "Nothing yet. Your answers so far were about one card each." : "Nothing yet. When Saseo asks you something before explaining, your answer is kept here."}</p>
      ) : (
        // What they've said is right, then what they haven't said yet: each under its own heading.
        <>
          {(
            [
              ["confirmed", "You said these are right"],
              ["unconfirmed", "Not confirmed yet"],
            ] as const
          ).map(([part, heading]) => {
            const these = list.filter((a) => (a.status === "confirmed") === (part === "confirmed"));
            return (
              these.length > 0 && (
                <div key={part} className={`about-you-part ${part}`}>
                  <h4>{heading}</h4>
                  <ul className="about-you-list">
                    {these.map((a) => (
                      <li key={a.id}>
                        <div>
                          <span>{a.text}</span>
                          {a.basis && <span className="muted small about-you-basis">{a.basis}</span>}
                        </div>
                        <span className="profile-actions">
                          {a.status !== "confirmed" && (
                            <button type="button" className="link" onClick={() => void judge(a, true)}>
                              Right
                            </button>
                          )}
                          <button type="button" className="link danger" onClick={() => void judge(a, false)}>
                            Not right
                          </button>
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )
            );
          })}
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
