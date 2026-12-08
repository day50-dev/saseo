// F-EMAIL-IN: emailing the librarian. A message to Saseo's address with a PDF attached lands on the sender's
// most recent canvas (or the one they name), with a reply when it arrives and another, with a link, when
// it's there. Only accounts get anything; the mail server must give the shared token.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { fakeLlm } from "../helpers/fakeLlm.ts";
import { testEnv } from "../helpers/env.ts";
import { makePdf } from "../helpers/pdf.ts";
import { startServer, type TestServer } from "../helpers/server.ts";

const llm = await fakeLlm();
const TOKEN = "inbound-token-for-tests";
const env = testEnv(llm.url, {
  LIBRARIAN_AUTH: "on",
  BETTER_AUTH_SECRET: "test-secret-test-secret-test-secret-0000",
  SIGNUP_EMAILS: "reader@example.test",
  INBOUND_TOKEN: TOKEN,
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

/** One email as a mail server delivers it: a note and, optionally, a PDF attached. */
function email(from: string, subject: string, note: string, pdf?: { name: string; bytes: Buffer }) {
  const b = "XXboundaryXX";
  return [
    `From: Reader <${from}>`,
    "To: saseo@9ol.es",
    `Subject: ${subject}`,
    "Message-ID: <abc123@example.test>",
    "MIME-Version: 1.0",
    `Content-Type: multipart/mixed; boundary="${b}"`,
    "",
    `--${b}`,
    "Content-Type: text/plain; charset=utf-8",
    "",
    note,
    ...(pdf ? [`--${b}`, `Content-Type: application/pdf; name="${pdf.name}"`, `Content-Disposition: attachment; filename="${pdf.name}"`, "Content-Transfer-Encoding: base64", "", pdf.bytes.toString("base64")] : []),
    `--${b}--`,
    "",
  ].join("\r\n");
}

const deliver = (raw: string, token = TOKEN) => fetch(`${s.url}/api/mail/inbound`, { method: "POST", headers: { "x-inbound-token": token }, body: raw });
const mailLog = () => (existsSync(MAIL) ? readFileSync(MAIL, "utf8") : "");
async function until<T>(f: () => Promise<T | undefined> | T | undefined, ms = 20000): Promise<T> {
  const end = Date.now() + ms;
  for (;;) {
    const v = await f();
    if (v) return v;
    if (Date.now() > end) throw new Error("timed out");
    await new Promise((r) => setTimeout(r, 150));
  }
}
const docs = async (id: string) => ((await send("GET", `/api/canvases/${id}`)).body?.items ?? []).filter((i: any) => i.kind === "image" && i.doc);

describe("F-EMAIL-IN: emailing the librarian", () => {
  let chemistry = "";
  let algebra = "";
  const pdf = { name: "notes.pdf", bytes: makePdf(["Lecture notes", "Second page"]) };

  test("set up: an account with two canvases, the last worked on first", async () => {
    assert.equal((await send("POST", "/api/auth/sign-up/email", { email: "reader@example.test", password: "test-password-123", name: "Reader" })).status, 200);
    chemistry = (await send("POST", "/api/canvases", { name: "Chemistry" })).body.id;
    algebra = (await send("POST", "/api/canvases", { name: "Algebra" })).body.id;
    assert.ok(chemistry && algebra);
  });

  test("without the mail server's token nothing gets in", async () => {
    assert.equal((await deliver(email("reader@example.test", "hi", "notes", pdf), "wrong")).status, 403);
  });

  test("the app is told the address mail is read at, for + Add's By email", async () => {
    assert.equal((await send("GET", "/api/me")).body.mailIn, "saseo@9ol.es");
  });

  test("a PDF with no instructions lands on the canvas worked on last, with both replies", async () => {
    assert.equal((await deliver(email("reader@example.test", "notes", "", pdf))).status, 200);
    const placed = await until(async () => ((await docs(algebra)).length ? docs(algebra) : undefined));
    assert.equal(placed[0].doc.title, "notes.pdf");
    assert.equal((await docs(chemistry)).length, 0);
    const log = await until(() => (/is on "Algebra"/.test(mailLog()) ? mailLog() : undefined));
    assert.match(log, /Got it: notes\.pdf\. I'm putting it on "Algebra" now/);
    assert.match(log, new RegExp(`/c/${algebra}`));
    assert.match(log, /From: Saseo <saseo@9ol\.es>/);
    assert.match(log, /In-Reply-To: <abc123@example\.test>/);
    assert.match(log, /To: reader@example\.test/);
  });

  test("a note that names another canvas puts it there", async () => {
    llm.on(/say which canvas they mean/, JSON.stringify({ canvas: "c2" }), 1);
    await deliver(email("reader@example.test", "for chem", "please put this on my chemistry canvas", { ...pdf, name: "lab.pdf" }));
    const placed = await until(async () => ((await docs(chemistry)).length ? docs(chemistry) : undefined));
    assert.equal(placed[0].doc.title, "lab.pdf");
  });

  test("a stranger gets nothing, not even a reply", async () => {
    const before = mailLog();
    assert.equal((await deliver(email("stranger@example.test", "hi", "", pdf))).status, 200);
    await new Promise((r) => setTimeout(r, 800));
    assert.equal(mailLog(), before);
  });

  test("anyone can mail to a visitor's canvas by naming it; the model reads the name, and the reply goes to them", async () => {
    // A visitor, never signed up: their canvas is open to anyone with its address anyway.
    const r = await fetch(`${s.url}/api/auth/sign-in/anonymous`, { method: "POST", headers: { origin: s.url, "content-type": "application/json" }, body: "{}" });
    const cookie = r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
    const made = await fetch(`${s.url}/api/canvases`, { method: "POST", headers: { origin: s.url, cookie, "content-type": "application/json" }, body: JSON.stringify({ name: "Visiting" }) });
    const visiting = ((await made.json()) as { id: string }).id;
    llm.on(/say which canvas they mean/, JSON.stringify({ canvas: visiting }), 1);
    await deliver(email("someone@example.test", `Add to canvas ${visiting}`, "", { ...pdf, name: "handout.pdf" }));
    const items = await until(async () => {
      const got = await fetch(`${s.url}/api/canvases/${visiting}`, { headers: { cookie } }).then((x) => x.json() as Promise<{ items: any[] }>);
      return got.items.some((i) => i.kind === "image" && i.doc) ? got.items : undefined;
    });
    assert.equal(items.find((i) => i.kind === "image" && i.doc).doc.title, "handout.pdf");
    await until(() => (/To: someone@example\.test[\s\S]*is on "Visiting"/.test(mailLog()) ? true : undefined));
  });

  test("a stranger naming an account's canvas gets nothing on it, and no reply", async () => {
    const before = mailLog();
    llm.on(/say which canvas they mean/, JSON.stringify({ canvas: chemistry }), 1);
    const had = (await docs(chemistry)).length;
    await deliver(email("stranger@example.test", `Add to canvas ${chemistry}`, "", { ...pdf, name: "junk.pdf" }));
    await new Promise((r) => setTimeout(r, 1000));
    assert.equal((await docs(chemistry)).length, had);
    assert.equal(mailLog(), before);
  });

  test("where it goes and what they said about it are read from the email: left of the notes, their words as a note", async () => {
    const notes = (await docs(algebra))[0];
    llm.on(/say which canvas they mean/, JSON.stringify({ canvas: algebra }), 1);
    llm.on(/say where they want them/, (asked) => {
      const ref = /(t\d+): PDF: notes\.pdf/.exec(asked.user)?.[1] ?? "";
      return JSON.stringify({ near: ref, side: "left", note: "Page 2 is the part I don't get." });
    }, 1);
    await deliver(email("reader@example.test", "worked problems", "Put these to the left of my notes. Page 2 is the part I don't get.", { ...pdf, name: "problems.pdf" }));
    const placed = await until(async () => (await docs(algebra)).find((d: any) => d.doc.title === "problems.pdf"));
    assert.ok(placed.x + placed.w <= notes.x, "to the left of the notes");
    const all = (await send("GET", `/api/canvases/${algebra}`)).body.items;
    const note = all.find((i: any) => i.kind === "note" && /Page 2 is the part/.test(i.text));
    assert.ok(note, "their words kept beside it");
    assert.equal(note.context.via, "email");
  });

  test("an email with nothing to put down gets told what it can send", async () => {
    await deliver(email("reader@example.test", "hello", "just saying hi"));
    await until(() => (/nothing in it I could put on a canvas/.test(mailLog()) ? true : undefined));
  });
});
