import { useState } from "react";
import { HomeFooter } from "./Home.tsx";
import { authClient } from "./session.ts";
import { afterSignIn } from "./router.ts";

const PROVIDER_LABEL: Record<string, string> = { github: "GitHub", google: "Google" };

/** Signing in keeps your canvases; anything made before signing in comes along. */
/** The page the reset email's link lands on: a new password, or word that the link no longer works. */
export function ResetPassword() {
  const q = new URLSearchParams(location.search);
  const token = q.get("token") ?? "";
  const bad = q.get("error") || !token;
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await authClient.resetPassword({ newPassword: password, token });
    setBusy(false);
    if (res.error) setError(/token/i.test(res.error.message ?? "") ? "That link has expired or was already used. Ask for a new one from Sign in." : (res.error.message ?? "That didn't work."));
    else setDone(true);
  };
  return (
    <main className="settings signin">
      <h1>Saseo</h1>
      <section className="card">
        <h2>Choose a new password</h2>
        {bad ? (
          <p>
            That link has expired or was already used. <a href="/signin">Sign in</a> and choose "Forgot your password?" for a new one.
          </p>
        ) : done ? (
          <p>
            Your password is changed. <a href="/signin">Sign in</a> with it.
          </p>
        ) : (
          <form onSubmit={submit}>
            <label>
              <span>New password</span>
              <input type="password" required minLength={8} value={password} autoComplete="new-password" onChange={(e) => setPassword(e.target.value)} />
            </label>
            {error && <p className="fail small">{error}</p>}
            <div className="actions">
              <button type="submit" disabled={busy}>
                {busy ? "…" : "Change my password"}
              </button>
            </div>
          </form>
        )}
      </section>
      <HomeFooter />
    </main>
  );
}

export function SignIn({ providers, anonymous }: { providers: string[]; anonymous: boolean }) {
  const [mode, setMode] = useState<"in" | "up" | "forgot">(location.pathname === "/signup" ? "up" : "in");
  const [sent, setSent] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  // Back from Google or GitHub with an error: said here in plain words, not on a bare error page.
  const [error, setError] = useState<string | null>(() => {
    const code = new URLSearchParams(location.search).get("error");
    if (!code) return null;
    if (code === "account_not_linked") return "That address already has a Saseo account, and it couldn't be joined to this sign-in. Sign in with your email and password instead.";
    if (code === "email_doesn't_match" || code === "email_does_not_match") return "That account's email address isn't the one on your Saseo account.";
    return `Signing in that way didn't work (${code.replace(/_/g, " ")}). Try again, or sign in with your email.`;
  });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    if (mode === "forgot") {
      // The same answer whether or not there's an account for it: nobody learns who's signed up.
      const res = await authClient.requestPasswordReset({ email, redirectTo: "/reset-password" });
      setBusy(false);
      if (res.error) setError(res.error.message ?? "That didn't work.");
      else setSent(true);
      return;
    }
    const res =
      mode === "up"
        ? await authClient.signUp.email({ email, password, name: name.trim() || email.split("@")[0] })
        : await authClient.signIn.email({ email, password });
    setBusy(false);
    if (res.error) setError(res.error.message ?? "That didn't work.");
    else location.href = afterSignIn();
  };

  const social = providers.filter((p) => p !== "email");

  return (
    <main className="settings signin">
      <h1>Saseo</h1>
      <p className="muted">
        {anonymous && "What you've made so far comes with you. "}
        <a href={afterSignIn()}>Back</a>
      </p>
      <section className="card">
        <h2>{mode === "in" ? "Sign in" : mode === "forgot" ? "Forgot your password?" : "Saseo is free and unlimited."}</h2>
        {mode === "forgot" && (
          <p className="signin-free">
            {sent
              ? "If there's an account for that address, an email with a link to choose a new password is on its way. The link works for an hour."
              : "Give the email address you signed up with, and we'll send you a link to choose a new password."}
          </p>
        )}
        {mode === "up" && <p className="signin-free">Create an account to keep your canvases, so you can come back to them from any device.</p>}
        {social.length > 0 && mode !== "forgot" && (
          <div className="social">
            {social.map((p) => (
              <button
                key={p}
                type="button"
                className="secondary"
                onClick={() => authClient.signIn.social({ provider: p as "github" | "google", callbackURL: afterSignIn(), errorCallbackURL: "/signin" })}
              >
                Continue with {PROVIDER_LABEL[p] ?? p}
              </button>
            ))}
            <p className="muted small or">or with email</p>
          </div>
        )}
        <form onSubmit={submit}>
          {mode === "up" && (
            <label>
              <span>Name</span>
              <input value={name} autoComplete="name" onChange={(e) => setName(e.target.value)} />
            </label>
          )}
          <label>
            <span>Email</span>
            <input type="email" required value={email} autoComplete="email" onChange={(e) => setEmail(e.target.value)} />
          </label>
          {mode !== "forgot" && (
          <label>
            <span>Password</span>
            <input
              type="password"
              required
              minLength={8}
              value={password}
              autoComplete={mode === "up" ? "new-password" : "current-password"}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          )}
          {error && <p className="fail small">{error}</p>}
          <div className="actions">
            {!(mode === "forgot" && sent) && (
              <button type="submit" disabled={busy}>
                {busy ? "…" : mode === "in" ? "Sign in" : mode === "forgot" ? "Send me a link" : "Create account"}
              </button>
            )}
            <button type="button" className="link" onClick={() => (setMode(mode === "in" ? "up" : "in"), setError(null), setSent(false))}>
              {mode === "in" ? "New here? Create an account" : "Have an account? Sign in"}
            </button>
          </div>
          {mode === "in" && (
            <button type="button" className="link small forgot-link" onClick={() => (setMode("forgot"), setError(null))}>
              Forgot your password?
            </button>
          )}
        </form>
      </section>
      <HomeFooter />
    </main>
  );
}
