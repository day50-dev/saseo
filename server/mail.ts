// Sending an email (a password reset): handed to the machine's own mailer, msmtp, which relays it
// (on saseo.app, through Mailgun). MAIL_FROM is who it's from; MAIL_LOG, when set, writes each
// message to that file instead of sending it (tests).
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { appendFile } from "node:fs/promises";

const FROM = process.env.MAIL_FROM ?? "Saseo <noreply@saseo.app>";
/** The address alone, for the envelope: "Saseo <noreply@saseo.app>" → "noreply@saseo.app". */
const envelope = (from: string) => /<([^>]+)>/.exec(from)?.[1] ?? from;
/** One header line's worth: nothing that could start another header. */
const line = (s: string) => s.replace(/[\r\n]+/g, " ").trim();

/**
 * `from` replaces the usual sender (a reply from the librarian's own address); `inReplyTo` threads it
 * onto the message it answers. `html`, when given, is sent beside the text as its styled form (mail programs show
 * whichever they can); `headers` are extra header lines (List-Unsubscribe).
 */
export async function sendMail(m: { to: string; subject: string; text: string; html?: string; headers?: Record<string, string>; from?: string; inReplyTo?: string }): Promise<void> {
  const to = line(m.to);
  const from = line(m.from ?? FROM);
  if (!/^[^\s@<>]+@[^\s@<>]+$/.test(to)) throw new Error("not an email address");
  const text = m.text.replace(/\r?\n/g, "\r\n");
  const boundary = `saseo-${randomBytes(12).toString("hex")}`;
  const body = m.html
    ? [
        `Content-Type: multipart/alternative; boundary="${boundary}"`,
        "",
        `--${boundary}`,
        "Content-Type: text/plain; charset=utf-8",
        "Content-Transfer-Encoding: 8bit",
        "",
        text,
        `--${boundary}`,
        "Content-Type: text/html; charset=utf-8",
        "Content-Transfer-Encoding: base64",
        "",
        ...(Buffer.from(m.html, "utf8").toString("base64").match(/.{1,76}/g) ?? []),
        `--${boundary}--`,
      ]
    : ["Content-Type: text/plain; charset=utf-8", "Content-Transfer-Encoding: 8bit", "", text];
  const message = [
    `From: ${from}`,
    `To: ${to}`,
    `Subject: ${line(m.subject)}`,
    ...(m.inReplyTo ? [`In-Reply-To: ${line(m.inReplyTo)}`, `References: ${line(m.inReplyTo)}`] : []),
    ...Object.entries(m.headers ?? {}).map(([k, v]) => `${line(k)}: ${line(v)}`),
    "MIME-Version: 1.0",
    ...body,
    "",
  ].join("\r\n");
  if (process.env.MAIL_LOG) return appendFile(process.env.MAIL_LOG, `${message}\n----\n`);
  await new Promise<void>((resolve, reject) => {
    const p = spawn(process.env.MAIL_CMD ?? "msmtp", ["-f", envelope(from), "--", to], { stdio: ["pipe", "ignore", "pipe"] });
    let err = "";
    p.stderr.on("data", (d) => (err += d));
    p.on("error", reject);
    p.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`the mailer failed: ${err.trim().slice(0, 300)}`))));
    p.stdin.end(message);
  });
}
