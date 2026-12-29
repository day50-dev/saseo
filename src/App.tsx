import { useEffect, useState } from "react";
import { Rate } from "./Rate.tsx";
import { Updated } from "./Updated.tsx";
import { Go } from "./Go.tsx";
import { Canvas } from "./Canvas.tsx";
import { Docs, Home, Pricing } from "./Home.tsx";
import { Papers } from "./Papers.tsx";
import { Join } from "./Join.tsx";
import { linkTo, useRoute } from "./router.ts";
import { fetchMe, type Me, MeContext, startAnonymously } from "./session.ts";
import { Settings } from "./Settings.tsx";
import { Privacy, Terms } from "./Legal.tsx";
import { Profile } from "./Profile.tsx";
import { ResetPassword, SignIn } from "./SignIn.tsx";
import { ZoteroNote, ZoteroPage } from "./Zotero.tsx";

export function App() {
  const route = useRoute();
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    (async () => {
      let me = await fetchMe();
      // Nobody signed in: start anonymously, so they can try it at once. Signing in is for keeping things.
      if (me.accounts && !me.user && location.pathname !== "/signin" && location.pathname !== "/signup") {
        await startAnonymously();
        me = await fetchMe();
      }
      // Arriving from the old address: bring along what you had there, then go where you were going.
      if (location.pathname === "/handoff") {
        const q = new URLSearchParams(location.search);
        const to = q.get("to") ?? "/";
        await fetch("/api/handoff/claim", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ t: q.get("t") }) }).catch(() => {});
        history.replaceState(null, "", to.startsWith("/") && !to.startsWith("//") ? to : "/");
        window.dispatchEvent(new PopStateEvent("popstate"));
      }
      setMe(me);
    })().catch((e) => setError(String(e)));
  }, []);

  // Back from another tab (Zotero's sign-in, say): what's linked to you may have changed there.
  useEffect(() => {
    const back = () => {
      if (document.visibilityState === "visible") fetchMe().then(setMe, () => {});
    };
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, []);

  if (error) return <p className="error">Couldn't reach the server: {error}</p>;
  if (!me) return <Loading />;
  if (route.page === "reset") return <ResetPassword />;
  if (route.page !== "privacy" && route.page !== "terms" && (route.page === "signin" || (me.accounts && !me.user))) return <SignIn providers={me.providers} anonymous={Boolean(me.user?.anonymous)} />;

  let page;
  if (route.page === "settings") page = <Settings />;
  else if (route.page === "go") page = <Go />;
  else if (route.page === "zotero") page = <ZoteroPage />;
  else if (route.page === "pricing") page = <Pricing />;
  else if (route.page === "canvases") page = <Home listOnly />;
  else if (route.page === "docs") page = <Docs />;
  else if (route.page === "papers") page = <Papers />;
  else if (route.page === "privacy") page = <Privacy />;
  else if (route.page === "profile") page = <Profile />;
  else if (route.page === "terms") page = <Terms />;
  else if (route.page === "join") page = <Join token={route.token} />;
  // Keyed by id so switching canvases starts fresh: its own view, its own undo history.
  else if (route.page === "canvas") page = <Canvas key={route.id} canvasId={route.id} />;
  else if (route.page === "missing")
    page = (
      <main className="settings">
        <h1>Not found</h1>
        <p>
          <a {...linkTo("/")}>All canvases</a>
        </p>
      </main>
    );
  else page = <Home />;
  return (
    <MeContext.Provider value={me}>
      <ZoteroNote />
      {page}
      <Rate />
      <Updated />
    </MeContext.Provider>
  );
}

/**
 * While the app comes up. On a canvas (its own address or a share link) it also offers the canvas as plain text, at
 * ?plain=1: if the app never comes up (a slow line, a browser that runs it only part way), there's still a way to it.
 */
function Loading() {
  const canvas = /^\/(c|s)\//.test(location.pathname);
  const plain = new URL(location.href);
  plain.searchParams.set("plain", "1");
  return (
    <p className="muted" style={{ padding: 32 }}>
      Loading…
      {canvas && (
        <>
          {" "}
          <a href={plain.pathname + plain.search}>Read it as plain text</a>
        </>
      )}
    </p>
  );
}
