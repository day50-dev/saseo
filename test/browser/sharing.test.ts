// F-SHARE in the page: the owner makes a link from Share; a visitor opens it, gives a name and
// joins; what they change is theirs; the owner comes back to "since you were here", goes through
// the changes (each outlined on the canvas) and undoes one.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import QRCode from "qrcode";
import { chromium, type Browser, type BrowserContext } from "playwright-core";
import { fakeLlm } from "../helpers/fakeLlm.ts";
import { testEnv, until } from "../helpers/env.ts";
import { startServer, type TestServer } from "../helpers/server.ts";

const CHROME = process.env.CHROME ?? "/usr/bin/google-chrome";
const SHOTS = process.env.SHARING_SHOTS; // a folder, to look at the steps
const llm = await fakeLlm();
const env = testEnv(llm.url, { LIBRARIAN_AUTH: "on", BETTER_AUTH_SECRET: "test-secret-test-secret-test-secret-0000", SIGNUP_EMAILS: "owner@example.test" });
env.MAIL_LOG = `${env.LIBRARIAN_DATA}-mail.log`;
let s: TestServer;
let browser: Browser;
before(async () => {
  s = await startServer(env);
  browser = await chromium.launch({ executablePath: CHROME });
});
after(async () => {
  await browser?.close();
  await s?.stop();
  await llm.close();
});

const shot = async (ctx: BrowserContext, name: string) => {
  if (SHOTS) await ctx.pages()[0].screenshot({ path: `${SHOTS}/${name}.png` });
};

describe("F-SHARE: sharing in the page", () => {
  test("share, join under a name, and come back to what they changed", async () => {
    // The owner, signed up, with a canvas holding one note.
    const owner = await browser.newContext({ viewport: { width: 1400, height: 900 } });
    const op = await owner.newPage();
    await op.goto(s.url);
    const req = (method: "post" | "get", path: string, data?: unknown) => op.request[method](`${s.url}${path}`, { data, headers: { origin: s.url } });
    assert.equal((await req("post", "/api/auth/sign-up/email", { email: "owner@example.test", password: "test-password-123", name: "Olive" })).status(), 200);
    const cid = (await (await req("post", "/api/canvases", { name: "Yugoslavia" })).json()).id;
    const mine = (await (await req("post", `/api/canvases/${cid}/notes`, { text: "Start with the 1974 constitution", x: 100, y: 100 })).json()).note.id;
    await op.goto(`${s.url}/c/${cid}`);
    await op.locator(".note-item").waitFor();

    // F-PROFILE-BTN: the profile is a click away from a canvas, the person icon at the toolbar's end.
    const pp = await owner.newPage();
    await pp.goto(`${s.url}/c/${cid}`);
    const prof = pp.getByRole("button", { name: "Your profile" });
    // The toolbar draws once the canvas has loaded: wait for it rather than count too soon.
    await prof.locator("i.bi-person-circle").waitFor({ timeout: 10000 });
    assert.equal(await prof.locator("i.bi-person-circle").count(), 1);
    await prof.click();
    await pp.waitForURL(/\/profile$/);
    await pp.close();

    // On a phone, after the call button: Share, the zoom, Arrange, Goals, the canvas's name, then the rest.
    const phone = await owner.newPage();
    await phone.setViewportSize({ width: 390, height: 844 });
    await phone.goto(`${s.url}/c/${cid}`);
    await phone.locator(".share-btn").waitFor({ timeout: 10000 });
    const xs = await phone.evaluate(() =>
      [".call-btn", ".share-btn", ".zoom-drop", ".arrange-menu", ".goals-btn", ".canvas-name", ".switcher-toggle", ".help-menu", ".profile-btn"].map((q) => document.querySelector(q)?.getBoundingClientRect().x ?? -1),
    );
    assert.deepEqual([...xs].sort((a, b) => a - b), xs, `in order: ${JSON.stringify(xs)}`);
    // One gap between every button, Share's included (it comes out of its group to sit here).
    const gaps = await phone.evaluate(() => {
      // Each button on the bar, in order on screen, from the first after the logo to Goals.
      const end = document.querySelector(".goals-btn")!.getBoundingClientRect().right;
      const all = [...document.querySelectorAll<HTMLElement>(".toolbar button, .toolbar .zoom-drop")].filter((e) => !e.parentElement!.closest(".toolbar button, .toolbar .zoom-drop") && e.offsetWidth > 0);
      const els = all.map((e) => e.getBoundingClientRect()).filter((r) => r.right <= end + 1).sort((a, b) => a.left - b.left);
      return els.slice(1).map((r, i) => Math.round(r.left - els[i].right));
    });
    assert.ok(Math.max(...gaps) - Math.min(...gaps) <= 1, `even gaps: ${JSON.stringify(gaps)}`);
    if (process.env.SHOT_TB) { await phone.locator(".toolbar").evaluate((e) => (e.scrollLeft = 120)); await phone.locator(".toolbar").screenshot({ path: process.env.SHOT_TB }); }
    await phone.close();

    // Share opens straight on a QR code, of a link made on the spot that lets them edit.
    // Share is its icon, not the word.
    const share = op.getByRole("button", { name: /^Share/ });
    assert.equal(await share.locator("i.bi-share").count(), 1);
    assert.equal((await share.innerText()).trim(), "");
    await share.click();
    const qr = op.getByRole("img", { name: "QR code of the link" });
    await qr.locator("svg").waitFor();
    // Its close is every panel's, on the title's first line at the right.
    const head = op.locator(".share-head");
    const [h, x] = [(await head.locator("h2").boundingBox())!, (await head.getByRole("button", { name: "Close" }).boundingBox())!];
    assert.equal(await head.locator(".close-btn i.bi-x-lg").count(), 1, "the one close");
    assert.ok(Math.abs(x.y - h.y) <= 2, `on the first line: ${x.y} vs ${h.y}`);
    if (process.env.SHOT_SHARE) await op.locator(".share-dialog").screenshot({ path: process.env.SHOT_SHARE });
    assert.equal(await op.getByLabel("Anyone with the link can").inputValue(), "editor", "adding and changing things, unless you pick otherwise");
    const url = await op.getByLabel("Share link", { exact: true }).inputValue();
    assert.match(url, /\/s\/[\w-]+\/yugoslavia$/, "the canvas's name after the token");
    const modules = (svg: string) => /stroke="#000000" d="([^"]+)"/.exec(svg)?.[1];
    assert.equal(modules(await qr.innerHTML()), modules(await QRCode.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M" })), "the QR code says the link");
    await shot(owner, "1-share");
    // On a phone, the link keeps its width.
    await op.setViewportSize({ width: 390, height: 844 });
    assert.ok((await op.getByLabel("Share link", { exact: true }).boundingBox())!.width > 200, "the link is readable on a phone");
    await shot(owner, "1-share-phone");
    // On the phone too, "Anyone with the link can" and its choice share one line, all of it inside the window.
    const pick = op.locator(".share-role-pick");
    await pick.waitFor();
    const [words, choice] = await pick.evaluate((l) => {
      const r = document.createRange();
      r.selectNodeContents(l.firstChild!);
      const w = r.getBoundingClientRect();
      const c = l.querySelector("select")!.getBoundingClientRect();
      return [{ top: w.top, bottom: w.bottom }, { top: c.top, bottom: c.bottom, right: c.right }];
    });
    assert.ok(choice.top < words.bottom && choice.bottom > words.top, `one line: ${JSON.stringify([words, choice])}`);
    assert.ok(choice.right <= 390, `inside the window: ${choice.right}`);
    assert.equal(await pick.locator("select option:checked").innerText(), "edit");
    // Picking only looking shows a view-only link's code; going back shows the first one, not a third.
    await op.getByLabel("Anyone with the link can").selectOption("viewer");
    await op.waitForFunction((u) => (document.querySelector("[aria-label='Share link']") as HTMLInputElement | null)?.value !== u && !!(document.querySelector("[aria-label='Share link']") as HTMLInputElement | null)?.value, url);
    await op.getByLabel("Anyone with the link can").selectOption("editor");
    assert.equal(await op.getByLabel("Share link", { exact: true }).inputValue(), url);
    assert.equal(await op.getByLabel("Other share link").count(), 1, "the view-only link is listed below");
    await op.setViewportSize({ width: 1400, height: 900 });
    await op.keyboard.press("Escape");
    await op.locator(".panel-backdrop").click({ position: { x: 5, y: 5 } });

    // A visitor opens it: who shared what, then their name, then the canvas.
    const visitor = await browser.newContext({ viewport: { width: 1400, height: 900 } });
    const vp = await visitor.newPage();
    await vp.goto(url);
    await vp.getByText("Olive shared this canvas with you").waitFor();
    await shot(visitor, "2-join");
    await vp.getByLabel("Your name, as others will see it").fill("Ana");
    await vp.getByRole("button", { name: "Join and open it" }).click();
    await vp.waitForURL(`**/c/${cid}`);
    await vp.locator(".role-chip").getByText("Shared with you").waitFor();
    assert.match((await vp.locator(".role-chip").getAttribute("title")) ?? "", /^Shared with you by Olive:/, "hovering says who shared it");
    assert.equal(await vp.getByRole("button", { name: /^Share/ }).count(), 0, "only the owner shares");
    // They add a note and move the owner's.
    const vreq = (path: string, data: unknown) => vp.request.post(`${s.url}${path}`, { data, headers: { origin: s.url } });
    assert.equal((await vreq(`/api/canvases/${cid}/notes`, { text: "And the 1981 Kosovo protests", x: 600, y: 100 })).status(), 200);
    assert.equal((await vreq(`/api/canvases/${cid}/move`, { moves: [{ id: mine, x: 100, y: 500 }] })).status(), 200);
    await vp.reload();
    await vp.locator(".note-item").nth(1).waitFor();
    assert.equal(await vp.locator(".note-item .note-who").getByText("Olive", { exact: true }).count() + (await vp.locator(".note-item .note-who").getByText("You", { exact: true }).count()), 2, "notes say who left them");

    // The owner comes back.
    await op.reload();
    await op.locator(".changes-banner").getByText("Ana made 2 changes since you were last here").waitFor();
    assert.match(await op.locator(".note-item").filter({ hasText: "Kosovo" }).locator(".note-who").innerText(), /Ana/, "Ana's note says it's hers");
    await op.getByRole("button", { name: "Go through them" }).click();
    const rows = op.locator(".changes-panel li");
    assert.equal(await rows.count(), 2);
    assert.equal(await op.locator(".change-mark").count(), 2, "each change outlined on the canvas");
    await shot(owner, "3-review");
    // Undo the move: the note goes back where it was.
    await rows.filter({ hasText: "moved" }).getByRole("button", { name: "Undo" }).click();
    await until(async () => {
      const st = await (await req("get", `/api/canvases/${cid}`)).json();
      return st.items.find((i: { id: string; y: number }) => i.id === mine)?.y === 100;
    }, 5000, "the note back where it was");
    // Keep the other; then it's all been gone through.
    await rows.filter({ hasText: "added" }).getByRole("button", { name: "Keep" }).click();
    await op.getByText("You've been through everything.").waitFor();
    await op.getByRole("button", { name: "Done" }).click();
    await op.reload();
    await op.locator(".note-item").first().waitFor();
    await op.waitForTimeout(500);
    assert.equal(await op.locator(".changes-banner").count(), 0, "nothing new the next time");
    await owner.close();
    await visitor.close();
  });

  test("stopping a link that was there when Share opened doesn't make a new one", async () => {
    const owner = await browser.newContext({ viewport: { width: 1400, height: 900 } });
    const op = await owner.newPage();
    await op.goto(s.url);
    const req = (path: string, data?: unknown) => op.request.post(`${s.url}${path}`, { data, headers: { origin: s.url } });
    await req("/api/auth/sign-in/email", { email: "owner@example.test", password: "test-password-123" });
    const cid = (await (await req("/api/canvases", { name: "Stop it" })).json()).id;
    await req(`/api/canvases/${cid}/links`, { role: "editor" });
    await op.goto(`${s.url}/c/${cid}`);
    await op.locator(".share-btn").click();
    await op.getByLabel("Share link").waitFor();
    await op.getByRole("button", { name: "Stop this link working" }).click();
    await op.getByRole("button", { name: "Make a link" }).waitFor();
    await op.waitForTimeout(800);
    assert.equal(await op.getByLabel("Share link").count(), 0, "no new link");
    await owner.close();
  });

  test("someone it's shared with to view sees no way to change it", async () => {
    const owner = await browser.newContext();
    const op = await owner.newPage();
    await op.goto(s.url);
    const req = (path: string, data?: unknown) => op.request.post(`${s.url}${path}`, { data, headers: { origin: s.url } });
    await req("/api/auth/sign-in/email", { email: "owner@example.test", password: "test-password-123" });
    const cid = (await (await req("/api/canvases", { name: "Look only" })).json()).id;
    await req(`/api/canvases/${cid}/notes`, { text: "A note", x: 0, y: 0 });
    const token = (await (await req(`/api/canvases/${cid}/links`, { role: "viewer" })).json()).token;
    const viewer = await browser.newContext();
    const vp = await viewer.newPage();
    await vp.goto(`${s.url}/s/${token}`);
    await vp.getByLabel("Your name, as others will see it").fill("Vic");
    await vp.getByRole("button", { name: "Join and open it" }).click();
    await vp.locator(".role-chip").getByText("View only").waitFor();
    assert.equal(await vp.getByRole("button", { name: "Add", exact: true }).count(), 0);
    assert.equal(await vp.getByRole("button", { name: "Undo" }).count(), 0);
    await owner.close();
    await viewer.close();
  });

  test("F-POINTERS: each sees where the other's pointer is, with their name, like Figma; it goes when they leave", async () => {
    const owner = await browser.newContext({ viewport: { width: 1400, height: 900 } });
    const op = await owner.newPage();
    await op.goto(s.url);
    const req = (path: string, data?: unknown) => op.request.post(`${s.url}${path}`, { data, headers: { origin: s.url } });
    await req("/api/auth/sign-in/email", { email: "owner@example.test", password: "test-password-123" });
    const cid = (await (await req("/api/canvases", { name: "Pointing" })).json()).id;
    await req(`/api/canvases/${cid}/notes`, { text: "Here", x: 100, y: 100 });
    const token = (await (await req(`/api/canvases/${cid}/links`, { role: "editor" })).json()).token;
    await op.goto(`${s.url}/c/${cid}`);
    await op.locator(".note-item").waitFor();
    const visitor = await browser.newContext({ viewport: { width: 1400, height: 900 } });
    const vp = await visitor.newPage();
    await vp.goto(`${s.url}/s/${token}`);
    await vp.getByLabel("Your name, as others will see it").fill("Mei");
    await vp.getByRole("button", { name: "Join and open it" }).click();
    await vp.waitForURL(`**/c/${cid}`);
    await vp.locator(".note-item").waitFor();
    // Both open: her pointer moving over the canvas shows on his, named; his own isn't drawn for him.
    const stage = (await vp.locator(".stage").boundingBox())!;
    const peer = op.locator(".peer-pointer");
    await until(async () => {
      await vp.mouse.move(stage.x + 400 + Math.random() * 20, stage.y + 300);
      return (await peer.count()) === 1;
    }, 10000, "her pointer on his canvas");
    assert.equal(await peer.locator(".peer-name").innerText(), "Mei");
    assert.equal(await vp.locator(".peer-pointer").count(), 0, "nobody else is pointing on hers");
    // Where she points is the same place on the canvas, wherever each has scrolled.
    const nOwner = (await op.locator(".note-item").boundingBox())!;
    const nHers = (await vp.locator(".note-item").boundingBox())!;
    await vp.mouse.move(nHers.x + 10, nHers.y + 10);
    await until(async () => {
      const b = await peer.boundingBox();
      return Boolean(b && Math.abs(b.x - (nOwner.x + 10)) < 6 && Math.abs(b.y - (nOwner.y + 10)) < 6);
    }, 5000, "on the note on his screen too");
    // On a phone, a tap shows where it touched, and stays after the finger lifts.
    const phone = await browser.newContext({ viewport: { width: 400, height: 800 }, hasTouch: true, isMobile: true });
    const pp = await phone.newPage();
    await pp.goto(`${s.url}/s/${token}`);
    await pp.getByLabel("Your name, as others will see it").fill("Pat");
    await pp.getByRole("button", { name: "Join and open it" }).click();
    await pp.waitForURL(`**/c/${cid}`);
    await pp.locator(".note-item").waitFor();
    const ps = (await pp.locator(".stage").boundingBox())!;
    await until(async () => {
      await pp.touchscreen.tap(ps.x + 200, ps.y + 500);
      return (await op.locator(".peer-pointer").filter({ hasText: "Pat" }).count()) === 1;
    }, 10000, "the tap on his canvas");
    await op.waitForTimeout(1000);
    assert.equal(await op.locator(".peer-pointer").filter({ hasText: "Pat" }).count(), 1, "still there after the finger lifts");
    await phone.close();
    // She leaves: her pointer goes.
    await visitor.close();
    await until(async () => (await peer.count()) === 0, 5000, "her pointer gone");
    await owner.close();
  });

  test("a visitor can go in without giving a name", async () => {
    const owner = await browser.newContext();
    const op = await owner.newPage();
    await op.goto(s.url);
    const req = (path: string, data?: unknown) => op.request.post(`${s.url}${path}`, { data, headers: { origin: s.url } });
    await req("/api/auth/sign-in/email", { email: "owner@example.test", password: "test-password-123" });
    const cid = (await (await req("/api/canvases", { name: "No names" })).json()).id;
    const token = (await (await req(`/api/canvases/${cid}/links`, { role: "editor" })).json()).token;
    const visitor = await browser.newContext();
    const vp = await visitor.newPage();
    await vp.goto(`${s.url}/s/${token}`);
    await vp.getByRole("button", { name: "View anonymously" }).click();
    await vp.waitForURL(`**/c/${cid}`);
    await vp.locator(".role-chip").getByText("Shared with you").waitFor();
    // Signing up or in sits at the toolbar's end, where the profile goes once signed in.
    // Just Sign in: its page has Create an account for anyone new (the user, 2026-12-30: "Just sign in is fine").
    assert.equal((await vp.locator('.tb-group[aria-label="Goals"] .save-link').textContent())?.trim(), "Sign in");
    if (process.env.ANON_SHOT) { await vp.setViewportSize({ width: 412, height: 800 }); await vp.screenshot({ path: process.env.ANON_SHOT }); }
    await owner.close();
    await visitor.close();
  });
  test("F-SIGNIN-ERROR: back from Google with an error, the sign-in page says it in plain words", async () => {
    const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
    const vp = await ctx.newPage();
    await vp.goto(`${s.url}/signin?error=account_not_linked`);
    await vp.getByText("That address already has a Saseo account").waitFor({ timeout: 8000 });
    await vp.goto(`${s.url}/signin?error=some_new_thing`);
    await vp.getByText("Signing in that way didn't work (some new thing)").waitFor({ timeout: 8000 });
    await ctx.close();
  });
  test("F-SIGNIN-BACK: signing in from a canvas made without an account goes back to it, now yours", async () => {
    const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
    const vp = await ctx.newPage();
    await vp.goto(s.url);
    await vp.locator(".save-link").first().waitFor();
    const cid = (await (await vp.request.post(`${s.url}/api/canvases`, { data: { name: "Made before signing in" }, headers: { origin: s.url } })).json()).id;
    await vp.goto(`${s.url}/c/${cid}`);
    await vp.locator(".save-link").getByText("Sign in").click();
    await vp.waitForURL(`**/signin?next=*`);
    await vp.locator('input[type="email"]').fill("owner@example.test");
    await vp.locator('input[type="password"]').fill("test-password-123");
    await vp.locator('form button[type="submit"]').click();
    await vp.waitForURL(`**/c/${cid}`);
    await vp.locator(".profile-btn").waitFor();
    const mine = await (await vp.request.get(`${s.url}/api/canvases`)).json();
    assert.ok(JSON.stringify(mine).includes(cid), "the canvas came with them");
    await ctx.close();
  });
  test("F-ACCESS-ASK: someone it isn't shared with asks to be let in; the owner hears and answers", async () => {
    const owner = await browser.newContext({ viewport: { width: 1400, height: 900 } });
    const op = await owner.newPage();
    await op.goto(s.url);
    const req = (path: string, data?: unknown) => op.request.post(`${s.url}${path}`, { data, headers: { origin: s.url } });
    await req("/api/auth/sign-in/email", { email: "owner@example.test", password: "test-password-123" });
    const cid = (await (await req("/api/canvases", { name: "Private thoughts" })).json()).id;
    await req(`/api/canvases/${cid}/notes`, { text: "Not for everyone", x: 0, y: 0 });
    // A stranger follows a link to it: not what's on it, nor its name, but a way to ask.
    const stranger = await browser.newContext({ viewport: { width: 1400, height: 900 } });
    const sp = await stranger.newPage();
    await sp.goto(`${s.url}/c/${cid}`);
    await sp.getByRole("heading", { name: "You need access to this canvas" }).waitFor();
    assert.equal(await sp.getByText("Private thoughts").count(), 0, "its name stays private");
    assert.equal(await sp.getByText("Not for everyone").count(), 0);
    await sp.getByRole("button", { name: "Ask for access" }).click();
    await sp.getByText("Asked. Once they say yes, this page opens the canvas.").waitFor();
    await shot(stranger, "4-ask");
    // The owner is emailed, and sees who's asking on Share.
    const { readFileSync } = await import("node:fs");
    await until(() => /asked to join “Private thoughts”/.test((() => { try { return readFileSync(env.MAIL_LOG, "utf8"); } catch { return ""; } })()), 5000, "the owner emailed");
    await op.goto(`${s.url}/c/${cid}`);
    const share = op.getByRole("button", { name: /asking to join/ });
    await share.waitFor();
    await share.click();
    const asking = op.locator(".share-requests li");
    await asking.first().waitFor();
    assert.match(await asking.first().innerText(), /Someone without an account/);
    await shot(owner, "4-answer");
    await asking.first().getByRole("button", { name: "Let them look" }).click();
    await until(async () => (await asking.count()) === 0, 5000, "answered");
    // The stranger's in, to look.
    await sp.reload();
    await sp.locator(".role-chip").getByText("View only").waitFor();
    await sp.getByText("Not for everyone").waitFor();
    await owner.close();
    await stranger.close();
  });
});
