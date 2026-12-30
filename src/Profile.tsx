// Your profile: who you are on Saseo (name, email, picture), what you've connected it to, and the
// places to delete things: a connection, all your canvases, or your account.
import { setTheme, type Theme, useTheme } from "./theme.ts";
import { useEffect, useState } from "react";
import { canvasesApi } from "./canvasApi.ts";
import { HomeFooter, HomeHeader } from "./Home.tsx";
import { linkTo, signLink } from "./router.ts";
import { authClient, fetchMe, type Me, signOut, useIsAnonymous, useMe } from "./session.ts";
import { connectZotero } from "./Zotero.tsx";
import { OwnModels, ThinkingPicker } from "./OwnModel.tsx";
import { AboutYou } from "./AboutYou.tsx";
import { SuggestByEmail } from "./SuggestByEmail.tsx";

const PROVIDER: Record<string, string> = { credential: "email and password", google: "Google", github: "GitHub" };

/** The Gravatar for an email address (a picture people set at gravatar.com), or a plain silhouette. */
async function gravatar(email: string): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(email.trim().toLowerCase())));
  const hash = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `https://gravatar.com/avatar/${hash}?s=160&d=mp`;
}

/** The page in parts, one at a time; the part is kept in the address (#about), so a link can open it. */
const TABS = [
  { id: "account", title: "Account" },
  { id: "about", title: "About you" },
  { id: "connections", title: "Connections" },
  { id: "preferences", title: "Preferences" },
  { id: "models", title: "Models" },
  { id: "delete", title: "Delete" },
] as const;
type Tab = (typeof TABS)[number]["id"];
const tabFromHash = (): Tab => (TABS.find((t) => `#${t.id}` === location.hash)?.id ?? "account");

export function Profile() {
  const me = useMe();
  const anonymous = useIsAnonymous();
  const signedIn = Boolean(me.accounts && me.user && !anonymous);
  // Zotero changes here (disconnecting): the header and this page follow what the server says now.
  const [zotero, setZotero] = useState<Me["zotero"]>(me.zotero);
  const [picture, setPicture] = useState("");
  const [name, setName] = useState(me.user?.name ?? "");
  const [savedName, setSavedName] = useState(me.user?.name ?? "");
  const [via, setVia] = useState<string[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [changing, setChanging] = useState(false);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");

  useEffect(() => {
    document.title = "Your profile · Saseo";
    if (signedIn && me.user?.email) void gravatar(me.user.email).then(setPicture, () => {});
    if (signedIn)
      void authClient.listAccounts().then((r) => setVia((r.data ?? []).map((a: { providerId: string }) => PROVIDER[a.providerId] ?? a.providerId)), () => {});
  }, [signedIn, me.user?.email]);

  const run = async (what: string, fn: () => Promise<void>) => {
    setBusy(what);
    setError(null);
    setNote(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const saveName = () =>
    run("name", async () => {
      const res = await authClient.updateUser({ name: name.trim() });
      if (res.error) throw new Error(res.error.message ?? "Couldn't change your name.");
      setSavedName(name.trim());
      setNote("Your name is changed.");
    });

  const changePassword = (e: React.FormEvent) => {
    e.preventDefault();
    void run("password", async () => {
      if (next.length < 8) throw new Error("The new password needs 8 characters or more.");
      const res = await authClient.changePassword({ currentPassword: current, newPassword: next, revokeOtherSessions: true });
      if (res.error) throw new Error(/invalid password/i.test(res.error.message ?? "") ? "That isn't your current password." : (res.error.message ?? "Couldn't change your password."));
      setChanging(false);
      setCurrent("");
      setNext("");
      setNote("Your password is changed. You're signed out everywhere else.");
    });
  };

  const disconnectZotero = () =>
    run("zotero", async () => {
      if (!window.confirm("Disconnect your Zotero library? Saseo will no longer be able to read it or add to it.")) return;
      const r = await fetch("/api/zotero", { method: "DELETE" });
      if (!r.ok) throw new Error("Couldn't disconnect Zotero.");
      setZotero((await fetchMe()).zotero);
      setNote("Zotero is disconnected.");
    });

  const deleteCanvases = () =>
    run("canvases", async () => {
      const mine = (await canvasesApi.list()).filter((c) => c.role === "owner");
      if (!mine.length) return void setNote("You don't have any canvases.");
      if (!window.confirm(`Delete all ${mine.length} of your canvases, and everything on them, for good? This can't be undone.`)) return;
      for (const c of mine) await canvasesApi.remove(c.id);
      setNote(`Deleted ${mine.length} ${mine.length === 1 ? "canvas" : "canvases"}.`);
    });

  const deleteAccount = (e: React.FormEvent) => {
    e.preventDefault();
    void run("account", async () => {
      if (!window.confirm("Delete your account and every canvas you own, for good? This can't be undone.")) return;
      const res = await authClient.deleteUser(password ? { password } : {});
      if (res.error)
        throw new Error(
          /session/i.test(res.error.message ?? "")
            ? "For your safety, sign out and sign in again, then delete your account within a day."
            : (res.error.message ?? "That didn't work."),
        );
      location.href = "/";
    });
  };

  const [tab, setTabState] = useState<Tab>(tabFromHash);
  useEffect(() => {
    const on = () => setTabState(tabFromHash());
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  const setTab = (t: Tab) => {
    setTabState(t);
    history.replaceState(null, "", `${location.pathname}${location.search}#${t}`);
  };

  return (
    <main className="settings home legal profile">
      <HomeHeader />
      <article className="legal-body">
        <h2>Your profile</h2>
        <div className="own-model-tabs profile-tabs" role="tablist" aria-label="Your profile">
          {TABS.map((t) => (
            <button key={t.id} type="button" role="tab" id={`profile-tab-${t.id}`} aria-selected={tab === t.id} aria-controls="profile-panel" className={tab === t.id ? "on" : "secondary"} onClick={() => setTab(t.id)}>
              {t.title}
            </button>
          ))}
        </div>
        {note && <p className="profile-note">{note}</p>}
        {error && <p className="fail">{error}</p>}
        <div role="tabpanel" id="profile-panel" aria-labelledby={`profile-tab-${tab}`}>
        {tab === "account" && (
          <>

        {signedIn ? (
          <section className="profile-who">
            {picture && <img className="profile-picture" src={picture} alt="" width={80} height={80} />}
            <div>
              <form
                className="profile-name"
                onSubmit={(e) => {
                  e.preventDefault();
                  void saveName();
                }}
              >
                <label>
                  <span>Name</span>
                  <span className="muted small">People you share a canvas with see this name.</span>
                  <input value={name} autoComplete="name" maxLength={80} onChange={(e) => setName(e.target.value)} />
                </label>
                {name.trim() && name.trim() !== savedName && (
                  <button type="submit" disabled={busy === "name"}>
                    Save
                  </button>
                )}
              </form>
              {via.length > 0 && <p className="muted small">You sign in with {via.join(" or ")}.</p>}
              <p>
                <span className="muted">Email</span> {me.user!.email}
              </p>
              {via.includes(PROVIDER.credential) &&
                (changing ? (
                  <form className="profile-password" onSubmit={changePassword}>
                    <label>
                      <span className="small">Current password</span>
                      <input type="password" value={current} autoComplete="current-password" required onChange={(e) => setCurrent(e.target.value)} />
                    </label>
                    <label>
                      <span className="small">New password</span>
                      <input type="password" value={next} autoComplete="new-password" minLength={8} required placeholder="8 characters or more" onChange={(e) => setNext(e.target.value)} />
                    </label>
                    <p className="muted small">Forgot your current one? Sign out, then press "Forgot your password?" on the sign-in page.</p>
                    <p>
                      <button type="submit" disabled={busy === "password"}>
                        {busy === "password" ? "Changing…" : "Change password"}
                      </button>{" "}
                      <button type="button" className="secondary" onClick={() => (setChanging(false), setCurrent(""), setNext(""))}>
                        Cancel
                      </button>
                    </p>
                  </form>
                ) : null)}
              {/* Plain links, not buttons: neither is pressed by accident. */}
              <p className="profile-actions">
                {via.includes(PROVIDER.credential) && !changing && (
                  <>
                    <button type="button" className="link" onClick={() => setChanging(true)}>
                      Change password
                    </button>
                    <span className="muted" aria-hidden="true">·</span>
                  </>
                )}
                <button type="button" className="link" onClick={() => void signOut()}>
                  Sign out
                </button>
              </p>
              <p className="small">
                <a href="/api/me/export" download>
                  Download everything
                </a>
                <span className="muted">: your account, every canvas you own, and the pictures and PDFs on them, as a zip.</span>
              </p>
              <p className="muted small">
                Your picture comes from{" "}
                <a href="https://gravatar.com" target="_blank" rel="noreferrer">
                  Gravatar
                </a>
                , by your email address; change it there.
              </p>
            </div>
          </section>
        ) : (
          <p>
            You haven't made an account, so your canvases are tied to this browser. <a {...signLink("/signup")}>Sign up</a> to keep them
            on any device; it's free.{" "}
            <a href="/api/me/export" download>
              Download everything
            </a>{" "}
            on them as a zip.
          </p>
        )}

          </>
        )}

        {tab === "about" && (
          <>
            <h3>What Saseo assumes about you</h3>
            <AboutYou />
          </>
        )}

        {tab === "connections" && (
          <>
        <h3>Connections</h3>
        <ul className="profile-connections">
          <li>
            <strong>Zotero</strong>
            {zotero?.linked ? (
              <>
                <span className="muted">
                  Connected as {zotero.linked}
                  {zotero.readOnly ? " (it can only read)" : ""}
                </span>
                <span className="profile-actions">
                  <a {...linkTo("/zotero")}>Open your library</a>
                  <button type="button" className="link danger" disabled={busy === "zotero"} onClick={() => void disconnectZotero()}>
                    Disconnect
                  </button>
                </span>
              </>
            ) : (
              <>
                <span className="muted">Not connected</span>
                <span className="profile-actions">
                  {zotero?.signIn ? (
                    <button type="button" className="link" onClick={() => connectZotero("/profile")}>
                      Connect
                    </button>
                  ) : (
                    <a {...linkTo("/zotero")}>Connect</a>
                  )}
                </span>
              </>
            )}
          </li>
          <li>
            <strong>Google Docs</strong>
            <span className="muted">Coming later</span>
          </li>
        </ul>

          </>
        )}

        {tab === "preferences" && (
          <>
            <h3>Something to look into next</h3>
            <SuggestByEmail />
            <h3>Appearance</h3>
            <ThemePicker />
          </>
        )}

        {tab === "models" && (
          <>
        <h3>How hard it thinks</h3>
        <p className="muted small">
          Off is fastest. More thinking can do better on hard questions, but takes longer. Checking your canvases thinks at minimum Medium.
        </p>
        <ThinkingPicker />
        <h3>Your own models</h3>
        <p className="muted small">
          Use your own servers and keys in place of Saseo's, each on its own. Keys stay on Saseo's server and are never shown again; a server
          that needs no key works without one.
        </p>
        <OwnModels />
          </>
        )}

        {tab === "delete" && (
          <>
        <ul className="profile-deleting">
          <li>
            <div>
              <strong>All your canvases</strong>
              <p className="muted small">
                Every canvas you own, and everything on them, for good. You can also delete them one at a time from the{" "}
                <a {...linkTo("/")}>home page</a>.
              </p>
            </div>
            <button type="button" className="secondary danger" disabled={busy === "canvases"} onClick={() => void deleteCanvases()}>
              Delete all my canvases
            </button>
          </li>
          {signedIn && (
            <li>
              <div>
                <strong>Your account</strong>
                <p className="muted small">
                  Your account and every canvas you own, for good. What you added to a canvas someone else shared with you stays on
                  theirs.
                </p>
              </div>
              <form className="account-delete" onSubmit={deleteAccount}>
                <label>
                  <span className="small">Your password</span>
                  <input type="password" value={password} autoComplete="current-password" onChange={(e) => setPassword(e.target.value)} />
                  <span className="muted small">Signed in with Google or GitHub? Leave it empty.</span>
                </label>
                <button type="submit" className="danger" disabled={busy === "account"}>
                  {busy === "account" ? "Deleting…" : "Delete my account"}
                </button>
              </form>
            </li>
          )}
        </ul>
          </>
        )}
        </div>
      </article>
      <HomeFooter />
    </main>
  );
}

/** Light, dark, or as the system has it: kept in this browser. */
function ThemePicker() {
  const theme = useTheme();
  const options: { t: Theme; label: string; icon: string }[] = [
    { t: "system", label: "System", icon: "bi-circle-half" },
    { t: "light", label: "Light", icon: "bi-sun" },
    { t: "dark", label: "Dark", icon: "bi-moon" },
  ];
  return (
    <div className="theme-picker" role="radiogroup" aria-label="Theme">
      {options.map((o) => (
        <button key={o.t} type="button" role="radio" aria-checked={theme === o.t} className={theme === o.t ? "on" : "secondary"} onClick={() => setTheme(o.t)}>
          <i className={`bi ${o.icon}`} aria-hidden /> {o.label}
        </button>
      ))}
    </div>
  );
}
