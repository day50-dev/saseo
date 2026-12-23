// A canvas someone can't open: there's none at that address, or it's someone else's (a link to it, say
// from a canvas it was shared from, led them here). Then they can ask its owner to let them in; the
// owner is emailed, and answers from Share. This page opens the canvas once they're let in.
import { useEffect, useState } from "react";
import { linkTo, signLink } from "./router.ts";

interface Access {
  exists: boolean;
  canOpen?: boolean;
  asked?: boolean;
  signedIn?: boolean;
}

export function NoAccess({ canvasId, onIn }: { canvasId: string; onIn: () => void }) {
  const [access, setAccess] = useState<Access | null>(null);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    const look = () =>
      fetch(`/api/access/${encodeURIComponent(canvasId)}`)
        .then((r) => r.json() as Promise<Access>)
        .then((a) => {
          if (!live) return;
          if (a.canOpen) return onIn();
          setAccess(a);
        })
        .catch(() => live && setAccess({ exists: false }));
    void look();
    // Once they've asked, the canvas opens by itself when they're let in.
    const t = setInterval(() => void look(), 15_000);
    return () => {
      live = false;
      clearInterval(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canvasId]);

  const ask = async () => {
    setAsking(true);
    setError(null);
    try {
      const r = await fetch(`/api/access/${encodeURIComponent(canvasId)}`, { method: "POST" });
      if (!r.ok) throw new Error();
      const a = (await r.json()) as { canOpen?: boolean };
      if (a.canOpen) return onIn();
      setAccess((x) => ({ ...(x ?? { exists: true }), asked: true }));
    } catch {
      setError("Couldn't ask. Try again.");
    } finally {
      setAsking(false);
    }
  };

  if (!access) return <main className="settings no-access" />;
  if (!access.exists)
    return (
      <main className="settings no-access">
        <h1>No canvas here</h1>
        <p>
          There's no canvas with the id <code>{canvasId}</code>. <a {...linkTo("/")}>See all canvases</a>
        </p>
      </main>
    );
  return (
    <main className="settings no-access">
      <h1>You need access to this canvas</h1>
      <p>It's someone else's. Ask them to let you in, and they'll get an email.</p>
      {access.asked ? (
        <p className="no-access-asked" role="status">
          <i className="bi bi-check2" aria-hidden /> Asked. Once they say yes, this page opens the canvas.
        </p>
      ) : (
        <p>
          <button type="button" disabled={asking} onClick={() => void ask()}>
            {asking ? "Asking…" : "Ask for access"}
          </button>
        </p>
      )}
      {!access.signedIn && !access.asked && (
        <p className="muted small">
          You're not signed in, so they'll see the request as from someone without an account. <a {...signLink("/signin")}>Sign in</a> first so they know
          it's you.
        </p>
      )}
      {error && <p className="fail">{error}</p>}
      <p>
        <a {...linkTo("/")}>See your canvases</a>
      </p>
    </main>
  );
}
