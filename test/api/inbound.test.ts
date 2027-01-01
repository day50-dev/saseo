// F-EMAIL-IN: emailing the librarian. A message to Saseo's address with a PDF attached lands on the sender's
// most recent canvas (or the one they name), with a reply when it arrives and another, with a link, when
// it's there. Everyone who writes hears back; the mail server must give the shared token.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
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
  SIGNUP_EMAILS: "reader@example.test,other@example.test",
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
function email(from: string, subject: string, note: string, pdf?: { name: string; bytes: Buffer }, thread?: { id: string; answers: string }) {
  const b = "XXboundaryXX";
  return [
    `From: Reader <${from}>`,
    "To: saseo@saseo.app",
    `Subject: ${subject}`,
    `Message-ID: <${thread?.id ?? "abc123"}@example.test>`,
    ...(thread ? [`In-Reply-To: <${thread.answers}@example.test>`, `References: <${thread.answers}@example.test>`] : []),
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
    assert.equal((await send("GET", "/api/me")).body.mailIn, "saseo@saseo.app");
  });

  test("a PDF with no instructions lands on the canvas worked on last, with both replies", async () => {
    assert.equal((await deliver(email("reader@example.test", "notes", "", pdf))).status, 200);
    const placed = await until(async () => ((await docs(algebra)).length ? docs(algebra) : undefined));
    assert.equal(placed[0].doc.title, "notes.pdf");
    assert.equal((await docs(chemistry)).length, 0);
    const log = await until(() => (/is on "Algebra"/.test(mailLog()) ? mailLog() : undefined));
    assert.match(log, /Got your email\. I'm reading it/);
    assert.match(log, new RegExp(`/c/${algebra}`));
    assert.match(log, /From: Saseo <saseo@saseo\.app>/);
    assert.match(log, /In-Reply-To: <abc123@example\.test>/);
    assert.match(log, /To: reader@example\.test/);
  });

  test("a note that names another canvas puts it there", async () => {
    llm.on(/Read the whole email and say what they want/, JSON.stringify({ canvas: "c2" }), 1);
    await deliver(email("reader@example.test", "for chem", "please put this on my chemistry canvas", { ...pdf, name: "lab.pdf" }));
    const placed = await until(async () => ((await docs(chemistry)).length ? docs(chemistry) : undefined));
    assert.equal(placed[0].doc.title, "lab.pdf");
  });

  test("a stranger naming no canvas is told how to name one, and nothing is added", async () => {
    await deliver(email("stranger@example.test", "hi", "", pdf));
    await until(() => (/To: stranger@example\.test[\s\S]*no Saseo account for stranger@example\.test[\s\S]*By email/.test(mailLog()) ? true : undefined));
  });

  test("anyone can mail to a visitor's canvas by naming it; the model reads the name, and the reply goes to them", async () => {
    // A visitor, never signed up: their canvas is open to anyone with its address anyway.
    const r = await fetch(`${s.url}/api/auth/sign-in/anonymous`, { method: "POST", headers: { origin: s.url, "content-type": "application/json" }, body: "{}" });
    const cookie = r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
    const made = await fetch(`${s.url}/api/canvases`, { method: "POST", headers: { origin: s.url, cookie, "content-type": "application/json" }, body: JSON.stringify({ name: "Visiting" }) });
    const visiting = ((await made.json()) as { id: string }).id;
    llm.on(/Read the whole email and say what they want/, JSON.stringify({ canvas: visiting }), 1);
    await deliver(email("someone@example.test", `Add to canvas ${visiting}`, "", { ...pdf, name: "handout.pdf" }));
    const items = await until(async () => {
      const got = await fetch(`${s.url}/api/canvases/${visiting}`, { headers: { cookie } }).then((x) => x.json() as Promise<{ items: any[] }>);
      return got.items.some((i) => i.kind === "image" && i.doc) ? got.items : undefined;
    });
    assert.equal(items.find((i) => i.kind === "image" && i.doc).doc.title, "handout.pdf");
    await until(() => (/To: someone@example\.test[\s\S]*is on "Visiting"/.test(mailLog()) ? true : undefined));
  });

  test("a stranger naming an account's canvas gets nothing on it, and is told why", async () => {
    llm.on(/Read the whole email and say what they want/, JSON.stringify({ canvas: chemistry }), 1);
    const had = (await docs(chemistry)).length;
    const before = mailLog().length;
    await deliver(email("stranger@example.test", `Add to canvas ${chemistry}`, "", { ...pdf, name: "junk.pdf" }));
    await until(() => (/belongs to another account/.test(mailLog().slice(before)) ? true : undefined));
    assert.equal((await docs(chemistry)).length, had);
  });

  test("someone with an account, naming a canvas that isn't theirs, is told why and nothing is added", async () => {
    // The reader's own canvas, named from a second account of theirs.
    assert.equal((await fetch(`${s.url}/api/auth/sign-up/email`, { method: "POST", headers: { origin: s.url, "content-type": "application/json" }, body: JSON.stringify({ email: "other@example.test", password: "test-password-123", name: "Other" }) })).status, 200);
    llm.on(/Read the whole email and say what they want/, JSON.stringify({ canvas: chemistry }), 1);
    const had = (await docs(chemistry)).length;
    await deliver(email("other@example.test", `Add to canvas ${chemistry}`, "", { ...pdf, name: "elsewhere.pdf" }));
    await until(() => (/To: other@example\.test[\s\S]*belongs to another account/.test(mailLog()) ? true : undefined));
    assert.equal((await docs(chemistry)).length, had);
  });

  test("where it goes and what they said about it are read from the email: left of the notes, their words as a note", async () => {
    const notes = (await docs(algebra))[0];
    llm.on(/Read the whole email and say what they want/, JSON.stringify({ canvas: algebra }), 1);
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

  test("each email is a job: a reply in its thread is read by the model, and a question is answered from the job's status", async () => {
    llm.on(/Read the whole email and say what they want/, JSON.stringify({ canvas: algebra }), 1);
    await deliver(email("reader@example.test", "slides", "", { ...pdf, name: "slides.pdf" }, { id: "job1", answers: "nothing-earlier" }));
    await until(async () => (await docs(algebra)).find((d: any) => d.doc.title === "slides.pdf"));
    await until(() => (/slides\.pdf is on "Algebra"/i.test(mailLog()) ? true : undefined));
    const jobs = JSON.parse(readFileSync(path.join(env.LIBRARIAN_DATA, "mail-jobs.json"), "utf8"));
    const job = jobs.find((j: any) => j.messageId.includes("job1"));
    assert.equal(job.state, "done");
    assert.match(job.url, new RegExp(`/c/${algebra}`));
    // "What's up?" in the same thread: the model is given the job's real status, and decides it's a question.
    let shown = "";
    llm.on(/They've written back in the same thread/, (a) => {
      shown = a.user;
      return JSON.stringify({ add: false, reply: "It's already on Algebra, at the link I sent." });
    }, 1);
    const before = mailLog().length;
    const had = (await docs(algebra)).length;
    await deliver(email("reader@example.test", "Re: slides", "what's up with that? it's been like 30 seconds", undefined, { id: "job1-q", answers: "job1" }));
    await until(() => (/It's already on Algebra, at the link I sent\./.test(mailLog().slice(before)) ? true : undefined));
    assert.match(shown, /Finished .* ago\. slides\.pdf is on "Algebra"/, "answered from where the job really is");
    assert.match(shown, /what's up with that/);
    assert.equal((await docs(algebra)).length, had, "a question adds nothing");
  });

  test("more sent in a job's thread, read by the model as more to add, is a new job", async () => {
    llm.on(/Read the whole email and say what they want/, JSON.stringify({ canvas: algebra }), 1);
    llm.on(/They've written back in the same thread/, JSON.stringify({ add: true, reply: "" }), 1);
    await deliver(email("reader@example.test", "Re: slides", "and this one too", { ...pdf, name: "more.pdf" }, { id: "job2", answers: "job1" }));
    await until(async () => (await docs(algebra)).find((d: any) => d.doc.title === "more.pdf"));
  });

  test("a picture in the body, as a phone's mail app sends it, is added; the model leaves out the logo", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "inline-"));
    const png = (w: number, h: number) => {
      const f = path.join(dir, `${w}x${h}.png`);
      execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-f", "lavfi", "-i", `color=c=teal:s=${w}x${h}`, "-frames:v", "1", f]);
      return readFileSync(f).toString("base64");
    };
    // The model is shown everything in it, with what each is, and says what was meant: the screenshot.
    let shown = "";
    llm.on(/Read the whole email and say what they want/, (a) => {
      shown = a.user;
      return JSON.stringify({ canvas: algebra, take: ["a1"] });
    }, 1);
    const b = "related1";
    const raw = [
      "From: Reader <reader@example.test>",
      "To: saseo@saseo.app",
      `Subject: Add to canvas ${algebra}`,
      "Message-ID: <inline1@example.test>",
      "MIME-Version: 1.0",
      `Content-Type: multipart/related; boundary="${b}"`,
      "",
      `--${b}`,
      "Content-Type: text/html; charset=UTF-8",
      "",
      '<div><img src="cid:shot"><img src="cid:logo"></div>',
      `--${b}`,
      'Content-Type: image/png; name="73083.png"',
      'Content-Disposition: inline; filename="73083.png"',
      "Content-ID: <shot>",
      "Content-Transfer-Encoding: base64",
      "",
      png(400, 800),
      `--${b}`,
      'Content-Type: image/png; name="logo.png"',
      'Content-Disposition: inline; filename="logo.png"',
      "Content-ID: <logo>",
      "Content-Transfer-Encoding: base64",
      "",
      png(32, 32),
      `--${b}--`,
      "",
    ].join("\r\n");
    await deliver(raw);
    const all = await until(async () => {
      const items = (await send("GET", `/api/canvases/${algebra}`)).body.items;
      return items.some((i: any) => i.kind === "image" && i.name === "73083.png") ? items : undefined;
    });
    assert.match(shown, /a1: 73083\.png \(image\/png, \d+ KB, 400×800 pixels, in the body of the email\)/);
    assert.match(shown, /a2: logo\.png \(image\/png, \d+ KB, 32×32 pixels, in the body of the email\)/);
    assert.equal(all.filter((i: any) => i.kind === "image" && i.name === "logo.png").length, 0, "what the model didn't take isn't added");
    await until(() => (/73083\.png is on "Algebra"/.test(mailLog()) ? true : undefined));
  });

  test("something meant that the canvas can't open is said, with what it takes", async () => {
    const before = mailLog().length;
    const b = "mixedX";
    await deliver(
      ["From: Reader <reader@example.test>", "To: saseo@saseo.app", "Subject: notes", "Message-ID: <docx1@example.test>", "MIME-Version: 1.0", `Content-Type: multipart/mixed; boundary="${b}"`, "", `--${b}`, "Content-Type: text/plain", "", "here", `--${b}`, 'Content-Type: application/vnd.openxmlformats-officedocument.wordprocessingml.document; name="notes.docx"', 'Content-Disposition: attachment; filename="notes.docx"', "Content-Transfer-Encoding: base64", "", "UEsDBA==", `--${b}--`, ""].join("\r\n"),
    );
    await until(() => (/I can't open notes\.docx: I take PDFs, pictures/.test(mailLog().slice(before)) ? true : undefined));
  });

  test("a YouTube link in a shared email is taken when the model says it's meant; the signature's link isn't", async () => {
    llm.on(/Read the whole email and say what they want/, (a) => {
      const ref = /(l\d+): https:\/\/youtu\.be\/abc/.exec(a.user)?.[1];
      return JSON.stringify({ canvas: algebra, take: ref ? [ref] : [] });
    }, 1);
    await deliver(email("reader@example.test", "watch this", "for the lecture: https://youtu.be/abc\n\n--\nReader | https://linkedin.example/reader"));
    await until(() => (/Got your email/.test(mailLog()) ? true : undefined));
    await new Promise((r) => setTimeout(r, 1500));
    const shown = llm.asked.findLast((a) => /In the email:/.test(a.user) && /youtu\.be/.test(a.user))?.user ?? "";
    assert.match(shown, /l1: https:\/\/youtu\.be\/abc/);
    assert.match(shown, /l2: https:\/\/linkedin\.example\/reader/, "the model sees everything, the signature's link too");
  });

  test("an email with nothing to put down gets told what it can send", async () => {
    await deliver(email("reader@example.test", "hello", "just saying hi"));
    await until(() => (/nothing in it to put on a canvas: no attachment, picture or link/.test(mailLog()) ? true : undefined));
  });
});

describe("F-ERRAND-MAIL: an errand emailed in", () => {
  test("is planned on a new canvas of theirs, said at once, and what it came to answers their email", async () => {
    llm.on(/Decide what they want/, { kind: "errand", request: "find out whether attention is worth learning and email me" });
    llm.on(/You run errands/, {
      steps: [
        { do: "think", with: { about: "is it worth learning?" }, why: "work out whether it's worth it" },
        { do: "email", with: { about: "tell them" }, why: "tell them" },
      ],
    });
    llm.on(/Work over everything found so far/, "Yes: it's the core of every transformer.");
    llm.on(/write them the email of what it came to/, "Yes, attention is worth learning: it's the core of every transformer.\n\nSaseo");
    await deliver(email("reader@example.test", "Is attention worth learning?", "Find out whether attention is worth learning and email me.", undefined, { id: "errand1", answers: "nothing" }));
    const log = await until(() => (/attention is worth learning: it's the core/.test(mailLog()) ? mailLog() : undefined), 30000);
    assert.match(log, /On it\. I've planned it out on a new canvas/);
    assert.match(log, /Subject: Re: Is attention worth learning\?[\s\S]*attention is worth learning: it's the core of every transformer/, "in the same thread");
    const canvases = (await send("GET", "/api/canvases")).body as { id: string; name: string }[];
    const made = canvases.find((c) => /attention is worth learning/.test(c.name));
    assert.ok(made, "a canvas of its own, named for the errand");
    const items = (await send("GET", `/api/canvases/${made!.id}`)).body.items as { errand?: { state: string; emailed?: boolean } }[];
    assert.equal(items.find((i) => i.errand)?.errand?.emailed, true);
  });
});
