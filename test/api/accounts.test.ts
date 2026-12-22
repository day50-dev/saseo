// F-HOST: hosting it for other people. Visitors use it without signing in; signing in keeps their
// canvases (and brings along what they made before); each person sees only their own; only admins
// see or change the shared models and searchers (with the administrator password); sign-ups can be limited to a list.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { fakeLlm } from "../helpers/fakeLlm.ts";
import { testEnv } from "../helpers/env.ts";
import { startServer, type TestServer } from "../helpers/server.ts";

const llm = await fakeLlm();
const env = testEnv(llm.url, {
  LIBRARIAN_AUTH: "on",
  BETTER_AUTH_SECRET: "test-secret-test-secret-test-secret-0000",
  ADMIN_PASSWORD: "admin-password-for-tests",
  SIGNUP_EMAILS: "admin@example.test,reader@example.test,visitor@example.test,leaver@example.test",
});
// Emails are written here instead of sent.
const MAIL = path.join(env.LIBRARIAN_DATA, "..", "mail.log");
env.MAIL_LOG = MAIL;
let s: TestServer;
before(async () => (s = await startServer(env)));
after(async () => {
  await s?.stop();
  await llm.close();
});

/** A browser's worth of cookies. */
function person() {
  const jar = new Map<string, string>();
  const send = async (method: string, path: string, json?: unknown) => {
    const r = await fetch(`${s.url}${path}`, {
      method,
      headers: {
        origin: s.url,
        cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; "),
        ...(json !== undefined ? { "content-type": "application/json" } : {}),
      },
      body: json !== undefined ? JSON.stringify(json) : undefined,
    });
    for (const c of r.headers.getSetCookie()) {
      const [kv] = c.split(";");
      const i = kv.indexOf("=");
      jar.set(kv.slice(0, i), kv.slice(i + 1));
    }
    const text = await r.text();
    let body: any = text;
    try {
      body = JSON.parse(text);
    } catch {}
    return { status: r.status, body };
  };
  return { send };
}
const password = "test-password-123";

describe("F-HOST: accounts", () => {
  const admin = person();
  const reader = person();
  let readerCanvas = "";

  test("nobody signed in: the app says accounts are on, and the API asks for a sign-in", async () => {
    const nobody = person();
    const me = (await nobody.send("GET", "/api/me")).body;
    assert.equal(me.accounts, true);
    assert.equal(me.user, null);
    assert.equal((await nobody.send("GET", "/api/canvases")).status, 401);
  });

  test("a visitor can use it straight away, and keeps what they made when they sign up", async () => {
    const visitor = person();
    assert.equal((await visitor.send("POST", "/api/auth/sign-in/anonymous")).status, 200);
    assert.equal((await visitor.send("GET", "/api/me")).body.user.anonymous, true);
    const made = (await visitor.send("POST", "/api/canvases", { name: "Before signing up" })).body;
    const up = await visitor.send("POST", "/api/auth/sign-up/email", { email: "visitor@example.test", password, name: "Visitor" });
    assert.equal(up.status, 200, JSON.stringify(up.body));
    const me = (await visitor.send("GET", "/api/me")).body.user;
    assert.equal(me.anonymous, false);
    const mine = (await visitor.send("GET", "/api/canvases")).body as { id: string }[];
    assert.ok(mine.some((c) => c.id === made.id), "the canvas came along");
  });

  test("each person sees only their own canvases", async () => {
    assert.equal((await admin.send("POST", "/api/auth/sign-up/email", { email: "admin@example.test", password, name: "Admin" })).status, 200);
    assert.equal((await reader.send("POST", "/api/auth/sign-up/email", { email: "reader@example.test", password, name: "Reader" })).status, 200);
    readerCanvas = (await reader.send("POST", "/api/canvases", { name: "Mine" })).body.id;
    assert.equal((await reader.send("GET", `/api/canvases/${readerCanvas}`)).status, 200);
    assert.equal((await admin.send("GET", `/api/canvases/${readerCanvas}`)).status, 404);
    assert.ok(!((await admin.send("GET", "/api/canvases")).body as { id: string }[]).some((c) => c.id === readerCanvas));
    assert.equal((await admin.send("POST", `/api/canvases/${readerCanvas}/hide`, { ids: [] })).status, 404);
    assert.equal((await admin.send("DELETE", `/api/canvases/${readerCanvas}`)).status, 404);
  });

  test("only admins see or change the models and searchers", async () => {
    // Signed in or not, an admin is whoever gave the administrator password.
    assert.equal((await admin.send("GET", "/api/me")).body.user.admin, false);
    assert.equal((await admin.send("POST", "/api/admin/unlock", { password: "wrong" })).status, 403);
    assert.equal((await admin.send("POST", "/api/admin/unlock", { password: "admin-password-for-tests" })).status, 200);
    assert.equal((await admin.send("GET", "/api/me")).body.user.admin, true);
    assert.equal((await admin.send("PUT", "/api/admin/password", { password: "another-one-123" })).status, 400, "ADMIN_PASSWORD can't be changed from Settings");
    assert.equal((await reader.send("GET", "/api/me")).body.user.admin, false);
    assert.equal((await reader.send("GET", "/api/config")).status, 403);
    assert.equal((await reader.send("PUT", "/api/config", { llm: { model: "x" } })).status, 403);
    assert.equal((await reader.send("POST", "/api/test/llm")).status, 403);
    assert.equal((await admin.send("GET", "/api/config")).status, 200);
  });

  test("sign-ups can be limited to a list", async () => {
    const stranger = person();
    const r = await stranger.send("POST", "/api/auth/sign-up/email", { email: "stranger@example.test", password, name: "Stranger" });
    assert.notEqual(r.status, 200);
    assert.match(JSON.stringify(r.body), /closed/);
  });

  test("signing in again finds the same canvases", async () => {
    const again = person();
    assert.equal((await again.send("POST", "/api/auth/sign-in/email", { email: "reader@example.test", password })).status, 200);
    assert.ok(((await again.send("GET", "/api/canvases")).body as { id: string }[]).some((c) => c.id === readerCanvas));
  });

  test("a forgotten password: a link by email, used once, and the old password stops working", async () => {
    const someone = person();
    // An address with no account gets the same answer, and no email.
    assert.equal((await someone.send("POST", "/api/auth/request-password-reset", { email: "nobody@example.test", redirectTo: "/reset-password" })).status, 200);
    assert.equal(existsSync(MAIL), false);
    assert.equal((await someone.send("POST", "/api/auth/request-password-reset", { email: "visitor@example.test", redirectTo: "/reset-password" })).status, 200);
    const mail = readFileSync(MAIL, "utf8");
    assert.match(mail, /^From: Saseo <noreply@saseo\.app>\r\nTo: visitor@example\.test\r\nSubject: Reset your Saseo password/m);
    const link = /(http\S+\/api\/auth\/reset-password\/\S+)/.exec(mail)![1];
    // The link lands on the page for a new password, with the token.
    const landed = await fetch(link, { redirect: "manual" });
    const to = new URL(landed.headers.get("location")!, s.url);
    assert.equal(to.pathname, "/reset-password");
    const token = to.searchParams.get("token")!;
    assert.ok(token);
    assert.equal((await someone.send("POST", "/api/auth/reset-password", { newPassword: "a-new-password-456", token })).status, 200);
    assert.notEqual((await someone.send("POST", "/api/auth/reset-password", { newPassword: "again-and-again-789", token })).status, 200, "once only");
    assert.notEqual((await person().send("POST", "/api/auth/sign-in/email", { email: "visitor@example.test", password })).status, 200, "the old password no longer works");
    assert.equal((await person().send("POST", "/api/auth/sign-in/email", { email: "visitor@example.test", password: "a-new-password-456" })).status, 200);
  });

  test("a password is changed with the current one, and other devices are signed out", async () => {
    const here = person();
    const there = person();
    assert.equal((await here.send("POST", "/api/auth/sign-in/email", { email: "reader@example.test", password })).status, 200);
    assert.equal((await there.send("POST", "/api/auth/sign-in/email", { email: "reader@example.test", password })).status, 200);
    assert.notEqual((await here.send("POST", "/api/auth/change-password", { currentPassword: "not-my-password", newPassword: "changed-pass-123", revokeOtherSessions: true })).status, 200, "the wrong current one changes nothing");
    assert.equal((await here.send("POST", "/api/auth/change-password", { currentPassword: password, newPassword: "changed-pass-123", revokeOtherSessions: true })).status, 200);
    assert.equal((await here.send("GET", "/api/canvases")).status, 200, "still signed in here");
    assert.notEqual((await there.send("GET", "/api/canvases")).status, 200, "signed out on the other device");
    assert.notEqual((await person().send("POST", "/api/auth/sign-in/email", { email: "reader@example.test", password })).status, 200, "the old password no longer works");
    assert.equal((await person().send("POST", "/api/auth/sign-in/email", { email: "reader@example.test", password: "changed-pass-123" })).status, 200);
    // Back as it was, for the tests after.
    assert.equal((await here.send("POST", "/api/auth/change-password", { currentPassword: "changed-pass-123", newPassword: password })).status, 200);
  });

  test("anyone can delete their own account, and the canvases they own go with it", async () => {
    const leaver = person();
    assert.equal((await leaver.send("POST", "/api/auth/sign-up/email", { email: "leaver@example.test", password, name: "Leaver" })).status, 200);
    const theirs = (await leaver.send("POST", "/api/canvases", { name: "Going" })).body.id as string;
    // The wrong password deletes nothing.
    assert.notEqual((await leaver.send("POST", "/api/auth/delete-user", { password: "not-my-password" })).status, 200);
    assert.equal((await leaver.send("GET", `/api/canvases/${theirs}`)).status, 200);
    assert.equal((await leaver.send("POST", "/api/auth/delete-user", { password })).status, 200);
    // Gone: signing in fails, and the same email starts over with nothing.
    const back = person();
    assert.notEqual((await back.send("POST", "/api/auth/sign-in/email", { email: "leaver@example.test", password })).status, 200);
    assert.equal((await back.send("POST", "/api/auth/sign-up/email", { email: "leaver@example.test", password, name: "Leaver" })).status, 200);
    assert.deepEqual(((await back.send("GET", "/api/canvases")).body as { id: string }[]).filter((c) => c.id === theirs), []);
    assert.equal((await back.send("GET", `/api/canvases/${theirs}`)).status, 404);
    // Nobody else's canvases were touched.
    const again = person();
    await again.send("POST", "/api/auth/sign-in/email", { email: "reader@example.test", password });
    assert.equal((await again.send("GET", `/api/canvases/${readerCanvas}`)).status, 200);
  });
});
