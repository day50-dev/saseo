// The privacy policy and terms of use: plain words, and true to what Saseo does (no ads, no tracking,
// what goes where). Linked from the foot of every page outside the canvas.
import { type ReactNode, useEffect, useState } from "react";
import { HomeFooter, HomeHeader } from "./Home.tsx";
import { linkTo } from "./router.ts";
import { authClient, useIsAnonymous, useMe } from "./session.ts";

const UPDATED = "December 2, 2026";
const CONTACT = "https://github.com/day50-dev/saseo/issues";

function Page({ title, children }: { title: string; children: ReactNode }) {
  useEffect(() => {
    document.title = `${title} · Saseo`;
  }, [title]);
  return (
    <main className="settings home legal">
      <HomeHeader />
      <article className="legal-body">
        <h2>{title}</h2>
        <p className="muted small">Last updated {UPDATED}</p>
        {children}
      </article>
      <HomeFooter />
    </main>
  );
}

const Contact = () => (
  <a href={CONTACT} target="_blank" rel="noreferrer">
    contact us on GitHub
  </a>
);

export function Privacy() {
  return (
    <Page title="Privacy policy">
      <p>Saseo is a free educational service run by DA`/50. This page says what Saseo keeps, why, and who else sees it.</p>

      <h3>What Saseo keeps</h3>
      <ul>
        <li>
          <strong>Your canvases.</strong> Everything you put on them: what you type, the links you paste, the photos and PDFs you
          add, your notes, and what Saseo writes for you. They're kept on our server so they're there when you come back.
        </li>
        <li>
          <strong>Your account, if you make one.</strong> Your email address, your name and your password, which is stored
          scrambled (hashed), never as written. If you sign in with Google or GitHub, we get your name and email address from them.
        </li>
        <li>
          <strong>If you don't make an account,</strong> a cookie in your browser ties your canvases to you. If you clear it,
          we can't tell they're yours.
        </li>
      </ul>

      <h3>What it's used for</h3>
      <p>Only to run Saseo. There are no ads, we don't sell or share your information, and there are no analytics or tracking scripts.</p>

      <h3>Who else sees it</h3>
      <ul>
        <li>
          <strong>The AI models that power Saseo</strong> read what you send them, such as the part of a page you ask about, so they
          can write an explanation.
        </li>
        <li>
          <strong>Web search services.</strong> To find sources, Saseo searches the web with words drawn from what you're reading.
        </li>
        <li>
          <strong>Calls.</strong> On a call, your voice is turned into text, either by our own server or by your browser's speech
          recognition, which may send the audio to the browser's maker (Chrome sends it to Google). If you turn the camera on,
          the frames go to the AI models.
        </li>
        <li>
          <strong>Things from elsewhere.</strong> YouTube videos on a canvas play through YouTube, under YouTube's own policy. If you
          connect Google Docs or Zotero, Saseo reads and writes there for you, and keeps the access they give it.
        </li>
        <li>
          <strong>People you share with.</strong> Anyone you give a canvas's share link to can see it.
        </li>
      </ul>

      <h3>Cookies</h3>
      <p>Saseo uses a cookie only to keep you signed in.</p>

      <h3>Deleting things</h3>
      <p>
        You can delete any canvas for good from the home page. You can delete your account on your{" "}
        <a {...linkTo("/account")}>account page</a> (click your email address at the top of the home page): every canvas you
        own goes with it, for good. What you added to a canvas someone else shared with you stays on theirs.
      </p>

      <h3>Changes</h3>
      <p>If this policy changes, this page will say so, with a new date at the top.</p>

      <h3>Questions</h3>
      <p>
        For anything about your information, <Contact />.
      </p>
    </Page>
  );
}

export function Terms() {
  return (
    <Page title="Terms of use">
      <p>Saseo is a free educational service run by DA`/50. By using it, you agree to these terms.</p>

      <h3>It's free, and offered as it is</h3>
      <p>
        Saseo is provided "as is", without warranties of any kind. It may change, pause or stop at any time, and it may lose
        things, so keep your own copies of anything that matters.
      </p>

      <h3>Explanations can be wrong</h3>
      <p>
        Saseo's explanations are written by AI models. They can be mistaken or incomplete, so check the sources they cite. Saseo
        is for learning, and isn't professional advice of any kind, including medical, legal or financial advice.
      </p>

      <h3>Your content</h3>
      <p>
        What you put on Saseo stays yours. You let us store it and process it (including sending it to the services described in
        the <a {...linkTo("/privacy")}>privacy policy</a>) so Saseo can work. Only add what you have the right to use.
      </p>

      <h3>Fair use</h3>
      <p>
        Don't use Saseo to break the law, to harm others, or to attack or overload the service. We may remove content or
        accounts that do.
      </p>

      <h3>Limits on liability</h3>
      <p>As far as the law allows, DA`/50 isn't liable for any loss or damage that comes from using Saseo.</p>

      <h3>Changes</h3>
      <p>If these terms change, this page will say so, with a new date at the top.</p>

      <h3>Questions</h3>
      <p>
        For anything about these terms, <Contact />.
      </p>
    </Page>
  );
}

/** Your account: who you're signed in as, and deleting it with everything you own. */
export function Account() {
  const me = useMe();
  const anonymous = useIsAnonymous();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const signedIn = Boolean(me.accounts && me.user && !anonymous);

  const remove = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!window.confirm("Delete your account and every canvas you own, for good? This can't be undone.")) return;
    setBusy(true);
    setError(null);
    const res = await authClient.deleteUser(password ? { password } : {});
    setBusy(false);
    if (res.error) {
      setError(
        /session/i.test(res.error.message ?? "")
          ? "For your safety, sign out and sign in again, then delete your account within a day."
          : (res.error.message ?? "That didn't work."),
      );
      return;
    }
    location.href = "/";
  };

  return (
    <Page title="Your account">
      {!signedIn ? (
        <p>
          You haven't made an account: your canvases are tied to this browser. You can delete any of them for good from the{" "}
          <a {...linkTo("/")}>home page</a>.
        </p>
      ) : (
        <>
          <p>
            Signed in as <strong>{me.user!.email}</strong>.
          </p>
          <h3>Delete your account</h3>
          <p>
            This deletes your account and every canvas you own, for good. It can't be undone. What you added to a canvas someone
            else shared with you stays on theirs.
          </p>
          <form className="account-delete" onSubmit={remove}>
            <label>
              <span>Your password</span>
              <input type="password" value={password} autoComplete="current-password" onChange={(e) => setPassword(e.target.value)} />
              <span className="muted small">Signed in with Google or GitHub? Leave it empty.</span>
            </label>
            {error && <p className="fail small">{error}</p>}
            <button type="submit" className="danger" disabled={busy}>
              {busy ? "Deleting…" : "Delete my account"}
            </button>
          </form>
        </>
      )}
    </Page>
  );
}
