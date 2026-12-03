// Sending an email (a password reset): handed to the machine's own mailer, msmtp, which relays it
// (on saseo.app, through Mailgun). MAIL_FROM is who it's from; MAIL_LOG, when set, writes each
// message to that file instead of sending it (tests).
import { spawn } from "node:child_process";
import { appendFile } from "node:fs/promises";

const FROM = process.env.MAIL_FROM ?? "Saseo <noreply@9ol.es>";
/** The address alone, for the envelope: "Saseo <noreply@9ol.es>" → "noreply@9ol.es". */
const envelope = (from: string) => /<([^>]+)>/.exec(from)?.[1] ?? from;
/** One header line's worth: nothing that could start another header. */
const line = (s: string) => s.replace(/[\r\n]+/g, " ").trim();

export async function sendMail(m: { to: string; subject: string; text: string }): Promise<void> {
  const to = line(m.to);
  if (!/^[^\s@<>]+@[^\s@<>]+$/.test(to)) throw new Error("not an email address");
  const message = [
    `From: ${line(FROM)}`,
    `To: ${to}`,
    `Subject: ${line(m.subject)}`,
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=utf-8",
    "Content-Transfer-Encoding: 8bit",
    "",
    m.text.replace(/\r?\n/g, "\r\n"),
    "",
  ].join("\r\n");
  if (process.env.MAIL_LOG) return appendFile(process.env.MAIL_LOG, `${message}\n----\n`);
  await new Promise<void>((resolve, reject) => {
    const p = spawn(process.env.MAIL_CMD ?? "msmtp", ["-f", envelope(FROM), "--", to], { stdio: ["pipe", "ignore", "pipe"] });
    let err = "";
    p.stderr.on("data", (d) => (err += d));
    p.on("error", reject);
    p.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`the mailer failed: ${err.trim().slice(0, 300)}`))));
    p.stdin.end(message);
  });
}
