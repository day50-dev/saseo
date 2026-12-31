// Accounts, for running Librarian as a public site. Off unless LIBRARIAN_AUTH=on, so a local copy
// works exactly as before, single-user with no sign-in.
//
// On a server: visitors start without signing in, as an anonymous account kept by a cookie, so they
// can try it straight away. Signing in (email and password, no email service needed, or GitHub and
// Google when their OAuth keys are set) is for keeping their canvases: what they made anonymously
// moves to the account. Accounts live in data/auth.db (SQLite).
// The models and searchers everyone uses are managed with the administrator password (admin.ts). SIGNUP_EMAILS, when set,
// limits who can create an account, so a private server doesn't spend its models on strangers.
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { betterAuth, type BetterAuthOptions } from "better-auth";
import { APIError } from "better-auth/api";
import { anonymous } from "better-auth/plugins/anonymous";
import { forgetUser, transferCanvases } from "./canvas.ts";
import { forgetProfile, moveProfile } from "./profile.ts";
import { moveLink, unlink } from "./zotero.ts";
import { setUserModel } from "./usermodel.ts";
import { sendMail } from "./mail.ts";
import { isAdmin } from "./admin.ts";
import { getMigrations } from "better-auth/db/migration";
import { dataDir } from "./datadir.ts";

export const AUTH_ON = process.env.LIBRARIAN_AUTH === "on";

const DATA_DIR = dataDir();

const emails = (v: string | undefined) =>
  new Set(
    (v ?? "")
      .split(",")
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean),
  );
/** Empty means anyone can sign up. */
const SIGNUP = emails(process.env.SIGNUP_EMAILS);

export interface User {
  id: string;
  email: string;
  name: string;
  admin: boolean;
  /** Not signed in: their canvases last as long as this browser's cookie, until they sign in. */
  anonymous: boolean;
}

/** Everyone, when accounts are off: the person running it on their own machine. */
export const LOCAL_USER: User = { id: "local", email: "", name: "You", admin: false, anonymous: false };

/** A value signed for one purpose (a link in an email that works without signing in), and checked. */
export const signed = (purpose: string, value: string) => createHmac("sha256", secret()).update(`${purpose}:${value}`).digest("base64url");
export function signedOk(purpose: string, value: string, sig: string): boolean {
  const want = Buffer.from(signed(purpose, value));
  const got = Buffer.from(sig);
  return want.length === got.length && timingSafeEqual(want, got);
}

/** Sessions are signed with this. Set BETTER_AUTH_SECRET in production; otherwise one is made and kept. */
function secret(): string {
  if (process.env.BETTER_AUTH_SECRET) return process.env.BETTER_AUTH_SECRET;
  const file = path.join(DATA_DIR, "auth-secret");
  try {
    return readFileSync(file, "utf8").trim();
  } catch {
    mkdirSync(DATA_DIR, { recursive: true });
    const s = randomBytes(32).toString("hex");
    writeFileSync(file, `${s}\n`, { mode: 0o600 });
    return s;
  }
}

const social: NonNullable<BetterAuthOptions["socialProviders"]> = {};
if (process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET) {
  social.github = { clientId: process.env.GITHUB_CLIENT_ID, clientSecret: process.env.GITHUB_CLIENT_SECRET };
}
if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) {
  social.google = { clientId: process.env.GOOGLE_CLIENT_ID, clientSecret: process.env.GOOGLE_CLIENT_SECRET };
}

/** Sign-in methods the page should offer. */
export const PROVIDERS = ["email", ...Object.keys(social)];

let db: Database.Database | null = null;
/** The accounts database, opened once. */
function authDb(): Database.Database {
  mkdirSync(DATA_DIR, { recursive: true });
  return (db ??= new Database(path.join(DATA_DIR, "auth.db")));
}

/** The account with this email address (not an anonymous one), or null; accounts off, nobody. */
export function userByEmail(email: string): { id: string; name: string; email: string } | null {
  if (!AUTH_ON) return null;
  const row = authDb()
    .prepare(`select id, name, email from "user" where lower(email) = lower(?) and coalesce("isAnonymous", 0) = 0 limit 1`)
    .get(email.trim()) as { id: string; name: string; email: string } | undefined;
  return row ?? null;
}

/** An account's email address, if it has one (an anonymous visitor's doesn't). */
export function emailOf(id: string): string | null {
  if (!AUTH_ON) return null;
  const row = authDb().prepare(`select email from "user" where id = ? and coalesce("isAnonymous", 0) = 0 limit 1`).get(id) as { email: string } | undefined;
  return row?.email || null;
}

/** The name an account goes by, if it gave one. */
export function nameOf(id: string): string | null {
  if (!AUTH_ON) return null;
  const row = authDb().prepare(`select name from "user" where id = ? limit 1`).get(id) as { name: string } | undefined;
  return row?.name?.trim() || null;
}

/** Whether this account is a visitor's, never signed up: their canvases are open to anyone who has the address. */
export function isAnonymousUser(id: string): boolean {
  if (!AUTH_ON) return false;
  const row = authDb().prepare(`select coalesce("isAnonymous", 0) as anon from "user" where id = ? limit 1`).get(id) as { anon: number } | undefined;
  return Boolean(row?.anon);
}

export function options(): BetterAuthOptions {
  mkdirSync(DATA_DIR, { recursive: true });
  const baseURL = process.env.BETTER_AUTH_URL ?? `http://localhost:${process.env.PORT ?? 8787}`;
  return {
    database: authDb(),
    baseURL,
    secret: secret(),
    // The dev server (5173) proxies to the API, so both origins are ours.
    trustedOrigins: [baseURL, "http://localhost:5173", "http://localhost:8787"],
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      // Forgot your password: a link by email, good for an hour, that signs you out everywhere once used.
      resetPasswordTokenExpiresIn: 3600,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, url }) => {
        await sendMail({
          to: user.email,
          subject: "Reset your Saseo password",
          text: [
            `Hi${user.name ? ` ${user.name}` : ""},`,
            "",
            "Someone asked to reset the password for your Saseo account. To choose a new one, open this link within the hour:",
            "",
            url,
            "",
            "If it wasn't you, ignore this email: your password stays as it is.",
            "",
            "Saseo",
          ].join("\n"),
        }).catch((err) => console.error(`reset email to ${user.id} failed: ${(err as Error).message}`));
      },
    },
    // Anyone may delete their own account: its canvases go with it, its Zotero link is undone, and its own model's key is forgotten.
    user: {
      deleteUser: {
        enabled: true,
        beforeDelete: async (user) => {
          await forgetUser(user.id);
          await unlink(user.id).catch(() => {});
          await setUserModel(user.id, null).catch(() => {});
          await forgetProfile(user.id).catch(() => {});
        },
      },
    },
    socialProviders: social,
    // Signing in with Google (or GitHub) as someone who already has an account by email joins the two: the provider has
    // proved the address, and Saseo's email sign-ups never confirm theirs (the user, 2026-12-30: "Join them anyway").
    account: { accountLinking: { enabled: true, trustedProviders: ["google", "github"], requireLocalEmailVerified: false } },
    // Any sign-in error comes back to Saseo's own sign-in page, said there in plain words: better-auth's error page
    // looks like nothing else here, so no one could tell whose it was (the user, 2026-12-30).
    onAPIError: { errorURL: `${baseURL}/signin` },
    plugins: [
      anonymous({
        // Signing in or up keeps what they made before.
        onLinkAccount: async ({ anonymousUser, newUser }) => {
          await transferCanvases(anonymousUser.user.id, newUser.user.id);
          await moveLink(anonymousUser.user.id, newUser.user.id);
          await moveProfile(anonymousUser.user.id, newUser.user.id).catch(() => {});
        },
      }),
    ],
    databaseHooks: {
      user: {
        create: {
          before: async (user) => {
            const anon = (user as { isAnonymous?: boolean }).isAnonymous;
            if (!anon && SIGNUP.size && !SIGNUP.has(user.email.toLowerCase())) {
              throw new APIError("FORBIDDEN", { message: "Sign-up is closed on this server." });
            }
          },
        },
      },
    },
  };
}

const config = AUTH_ON ? options() : null;
export const auth = config ? betterAuth(config) : null;

/** Creates or updates the account tables. Safe to run on every start. */
export async function initAuth(): Promise<void> {
  if (!config) return;
  const { runMigrations } = await getMigrations(config);
  await runMigrations();
}

/** Who is making this request: the signed-in user, nobody, or (accounts off) the local user. */
export async function currentUser(req: Request): Promise<User | null> {
  if (!auth) return { ...LOCAL_USER, admin: isAdmin(req) };
  const session = await auth.api.getSession({ headers: req.headers });
  if (!session) return null;
  const { id, email, name } = session.user;
  const anon = Boolean((session.user as { isAnonymous?: boolean | null }).isAnonymous);
  return { id, email: anon ? "" : email, name, admin: isAdmin(req), anonymous: anon };
}
