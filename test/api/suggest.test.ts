// F-SUGGEST: something to look into next, by email. The model orders the ways in; each is tried for real (here the
// stand-in OpenAlex: what the canvas's paper cites, what cites it), a busy source tried again later; what comes back
// is judged, the first good one sent; when none is good, the best is sent with a caveat. Only to people who turned it
// on, with an email address; never the same thing twice.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { fakeLlm } from "../helpers/fakeLlm.ts";
import { testEnv, until } from "../helpers/env.ts";
import { startServer, type TestServer } from "../helpers/server.ts";

const llm = await fakeLlm();
const env = testEnv(llm.url, {
  LIBRARIAN_AUTH: "on",
  BETTER_AUTH_SECRET: "test-secret-test-secret-test-secret-0000",
  SIGNUP_EMAILS: "reader@example.test",
  LIBRARIAN_SUGGEST_LATER_MS: "200,200,200",
});
const MAIL = path.join(env.LIBRARIAN_DATA, "..", "mail.log");
env.MAIL_LOG = MAIL;
let s: TestServer;
before(async () => (s = await startServer(env)));
after(async () => {
  await s?.stop();
  await llm.close();
});

const jar = new Map<string, string>();
async function send(method: string, p: string, json?: unknown) {
  const r = await fetch(`${s.url}${p}`, {
    method,
    headers: { origin: s.url, cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; "), ...(json !== undefined ? { "content-type": "application/json" } : {}) },
    body: json !== undefined ? JSON.stringify(json) : undefined,
  });
  for (const c of r.headers.getSetCookie()) {
    const [kv] = c.split(";");
    jar.set(kv.slice(0, kv.indexOf("=")), kv.slice(kv.indexOf("=") + 1));
  }
  return { status: r.status, body: await r.json().catch(() => null) };
}
const mail = () => (existsSync(MAIL) ? readFileSync(MAIL, "utf8") : "");

const W = (id: string) => `https://openalex.org/${id}`;

describe("F-SUGGEST", () => {
  let canvas = "";
  test("set up: an account, suggestions turned on, a canvas on the attention paper", async () => {
    assert.equal((await send("POST", "/api/auth/sign-up/email", { email: "reader@example.test", password: "test-password-123", name: "Reader" })).status, 200);
    const off = (await send("GET", "/api/me/suggest")).body;
    assert.equal(off.on, false, "off until they turn it on");
    assert.equal(off.canEmail, true);
    assert.equal((await send("PUT", "/api/me/suggest", { on: true })).status, 200);
    assert.equal((await send("GET", "/api/me/suggest")).body.on, true);
    canvas = (await send("POST", "/api/canvases", { name: "Attention" })).body.id;
    await send("POST", `/api/canvases/${canvas}/notes`, { text: "Reading Attention Is All You Need", x: 0, y: 0 });
    await send("POST", `/api/canvases/${canvas}/goals`, { text: "Understand how transformers came about" });
  });

  test("the ways in in the model's order; a busy source tried again; the first good one emailed, saying how it was found", async () => {
    llm.openalexWorks([
      { id: W("W1"), display_name: "Attention Is All You Need", publication_year: 2017, cited_by_count: 100000, referenced_works: [W("W2"), W("W3")] },
      { id: W("W2"), display_name: "Neural Machine Translation by Jointly Learning to Align and Translate", publication_year: 2014, cited_by_count: 30000, doi: "https://doi.org/10.1/bahdanau" },
      { id: W("W3"), display_name: "Adam: A Method for Stochastic Optimization", publication_year: 2014, cited_by_count: 90000 },
      { id: W("W4"), display_name: "BERT", publication_year: 2019, cited_by_count: 80000, referenced_works: [W("W1")] },
    ]);
    llm.openalexRefuse(1);
    llm.on(/find them one thing they'd like to look into/, { paper: "Attention Is All You Need", topic: "transformers", order: ["references", "cited-by"], why: "It's a paper" });
    llm.on(/One way of looking turned up these candidates/, (a) => {
      const n = a.user.split("Candidates:\n")[1].split("\n").findIndex((l) => /Jointly Learning/.test(l));
      return n >= 0 ? { pick: n + 1, good: true, why: "Where attention began, which they're after." } : { pick: 1, good: false, why: "Close", caveat: "Not quite it" };
    });
    llm.on(/you're looking for what they might look into next/, { found: [] });
    const r = await send("POST", `/api/canvases/${canvas}/suggest`);
    assert.equal(r.status, 202);
    await until(async () => /Subject: Something to look into next: Neural Machine Translation/.test(mail()), 15000, "the email");
    const m = mail();
    assert.match(m, /To: reader@example\.test/);
    assert.match(m, /How it was found: Attention Is All You Need cites it; it has 30,000 citations\./);
    assert.match(m, /Where attention began/);
    assert.match(m, /Read it on a new canvas: https:\/\/saseo\.app\/go\?start=https%3A%2F%2Fdoi\.org%2F10\.1%2Fbahdanau/);
    assert.match(m, /The publisher's page: https:\/\/doi\.org\/10\.1\/bahdanau/, "the other link says where it goes");
    assert.doesNotMatch(m, /A caveat/);
    const plan = llm.askedFor(/find them one thing they'd like to look into/)[0];
    assert.match(plan.user, /Understand how transformers came about/, "their goal is weighed");
    assert.match(plan.user, /Reading Attention Is All You Need/, "the canvas is read");
    assert.match(plan.user, /references:/, "the ways in are offered");
    const sent = (await send("GET", "/api/me/suggest")).body.sent;
    assert.equal(sent[0].title, "Neural Machine Translation by Jointly Learning to Align and Translate");
  });

  test("when nothing is good, the best found is sent with a caveat; nothing already sent is sent again", async () => {
    const before = mail().length;
    const r = await send("POST", `/api/canvases/${canvas}/suggest`);
    assert.equal(r.status, 202);
    await until(async () => mail().length > before, 15000, "a second email");
    const m = mail().slice(before);
    assert.doesNotMatch(m, /Subject: Something to look into next: Neural Machine/, "not the same one again");
    assert.match(m, /A caveat: Not quite it/);
    const judged = llm.askedFor(/One way of looking turned up these candidates/).at(-1)!;
    assert.match(judged.user, /Already suggested to them:\n- Neural Machine Translation/);
  });

  test("not interested: one suggestion set aside, with why, and the next ones steer away; the emails stay on", async () => {
    const m = mail();
    const link = /Not interested: (\S+)/.exec(m)![1].replace("https://saseo.app", s.url);
    const title = new URL(link).searchParams.get("s")!;
    // Opening it asks; it sets nothing aside by itself.
    const page = await fetch(link);
    assert.match(await page.text(), /Not interested\?/);
    const forged = await fetch(link.replace(/t=[^&]+/, "t=forged"), { method: "POST" });
    assert.equal(forged.status, 400);
    const done = await fetch(link, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: "why=Too+much+math+for+now" });
    assert.equal(done.status, 200);
    assert.match(await done.text(), /won't be suggested again/);
    assert.equal((await send("GET", "/api/me/suggest")).body.on, true, "still on: this isn't unsubscribing");
    const before = mail().length;
    await send("POST", `/api/canvases/${canvas}/suggest`);
    await until(async () => llm.askedFor(/find them one thing they'd like to look into/).some((a) => /weren't interested/.test(a.user)), 15000, "the next look");
    const plan = llm.askedFor(/find them one thing they'd like to look into/).at(-1)!;
    assert.match(plan.user, new RegExp(`they said they weren't interested:\\n- ${title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}: "Too much math for now"`));
    await until(async () => mail().length > before, 15000, "a third email");
  });

  test("not interested from the profile too, and interested again: only one sent to them", async () => {
    const sent = (await send("GET", "/api/me/suggest")).body.sent as { title: string; passed?: boolean }[];
    const one = sent.find((x) => !x.passed)!;
    assert.equal((await send("POST", "/api/me/suggest/pass", { title: "Something never sent" })).status, 404);
    assert.equal((await send("POST", "/api/me/suggest/pass", { title: one.title })).status, 200);
    const now = (await send("GET", "/api/me/suggest")).body.sent as { title: string; passed?: boolean }[];
    assert.equal(now.find((x) => x.title === one.title)!.passed, true);
    // A two-way street: interested again.
    assert.equal((await send("POST", "/api/me/suggest/pass", { title: one.title, again: true })).status, 200);
    const back = (await send("GET", "/api/me/suggest")).body.sent as { title: string; passed?: boolean }[];
    assert.equal(back.find((x) => x.title === one.title)!.passed, false);
    assert.equal((await send("GET", "/api/me/suggest")).body.on, true, "still on");
  });

  test("styled, with a plain copy; unsubscribing is one link, or one click from the mail program", async () => {
    const m = mail();
    assert.match(m, /Content-Type: multipart\/alternative/);
    assert.match(m, /Content-Type: text\/html; charset=utf-8/);
    assert.match(m, /List-Unsubscribe-Post: List-Unsubscribe=One-Click/);
    const html = Buffer.from(m.split("Content-Transfer-Encoding: base64")[1].split("--saseo-")[0].replace(/\s+/g, ""), "base64").toString("utf8");
    assert.match(html, />Read it on a new canvas</);
    assert.match(html, />Unsubscribe</);
    const link = /List-Unsubscribe: <([^>]+)>/.exec(m)![1];
    assert.match(m, new RegExp(`Unsubscribe: ${link.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`), "in the plain copy too");
    const local = link.replace("https://saseo.app", s.url);
    // Opening it asks; it doesn't unsubscribe by itself (a scanner opening links mustn't).
    const page = await fetch(local);
    assert.equal(page.status, 200);
    assert.match(await page.text(), /<button type="submit">Unsubscribe<\/button>/);
    assert.equal((await send("GET", "/api/me/suggest")).body.on, true, "still on after only opening it");
    // A forged link does nothing.
    const forged = await fetch(local.replace(/t=[^&]+/, "t=forged"), { method: "POST" });
    assert.equal(forged.status, 400);
    assert.equal((await send("GET", "/api/me/suggest")).body.on, true);
    // One click, as a mail program sends it: no cookie, no page.
    const done = await fetch(local, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: "List-Unsubscribe=One-Click" });
    assert.equal(done.status, 200);
    assert.match(await done.text(), /unsubscribed/);
    assert.equal((await send("GET", "/api/me/suggest")).body.on, false, "off now");
  });

  test("only for the owner, and only with an email address", async () => {
    jar.clear();
    const anon = await send("PUT", "/api/me/suggest", { on: true });
    assert.notEqual(anon.status, 200);
  });
});
