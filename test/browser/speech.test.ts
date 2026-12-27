// F-CALL-EARS: on a call, what you say reaches the librarian even where the browser has a speech
// recognizer that can't work (Chromium without Google's speech service, embedded browsers): it
// fails with a "network" error, and the server's recognizer takes over from the microphone.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { chromium, type Browser } from "playwright-core";
import { fakeLlm } from "../helpers/fakeLlm.ts";
import { testEnv, until } from "../helpers/env.ts";
import { explained, seed } from "../helpers/seed.ts";
import { startServer, type TestServer } from "../helpers/server.ts";

const CHROME = process.env.CHROME ?? "/usr/bin/google-chrome";
const llm = await fakeLlm();
// The fake also stands in for the speech servers.
const env = testEnv(llm.url, { LIBRARIAN_STT_URL: llm.url, LIBRARIAN_TTS_URL: llm.url });
let s: TestServer;
let browser: Browser;
before(async () => {
  seed(env.LIBRARIAN_DATA, [{ id: "ears0001", name: "Ears", items: [explained("e1", "Eigenvectors", 0, 0)] }]);
  s = await startServer(env);
  // A fake microphone playing a second and a half of sound and then quiet, like someone saying a
  // sentence and pausing (it loops). (Measuring it needs an audio clock, which headless Chrome here lacks.)
  const wav = path.join(env.LIBRARIAN_DATA, "..", "said.wav");
  writeFileSync(wav, utterance());
  browser = await chromium.launch({
    executablePath: CHROME,
    args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", `--use-file-for-fake-audio-capture=${wav}`],
  });
});
after(async () => {
  await browser?.close();
  await s?.stop();
  await llm.close();
});

/** 16-bit mono WAV: 1.5 s of a voice-like warble, then 2.5 s of silence. */
function utterance(): Buffer {
  const rate = 16000;
  const n = rate * 4;
  const data = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    const v = t < 1.5 ? Math.sin(2 * Math.PI * 220 * t) * (0.5 + 0.3 * Math.sin(2 * Math.PI * 4 * t)) : 0;
    data.writeInt16LE(Math.round(v * 20000), i * 2);
  }
  const h = Buffer.alloc(44);
  h.write("RIFF", 0);
  h.writeUInt32LE(36 + data.length, 4);
  h.write("WAVEfmt ", 8);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 2, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write("data", 36);
  h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}

describe("F-CALL-EARS: when the browser's recognizer can't work", () => {
  // Headless Chrome here has no audio output, so its audio clock never runs and the microphone's
  // sound is never measured: what's checked is the hand-over itself, which is what failed.
  test("the server's recognizer takes over: the microphone is opened for it, and nothing says it's broken", async () => {
    llm.reset();
    llm.on(/./, "{}");
    const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
    await ctx.grantPermissions(["microphone"], { origin: s.url });
    await ctx.addInitScript(() => {
      const w = window as unknown as Record<string, unknown>;
      // A recognizer that exists but fails as soon as it starts, as in Chromium without Google's service.
      w.__starts = 0;
      w.webkitSpeechRecognition = w.SpeechRecognition = class {
        onerror: ((e: { error: string }) => void) | null = null;
        onend: (() => void) | null = null;
        start() {
          (w.__starts as number)++;
          setTimeout(() => {
            this.onerror?.({ error: "network" });
            this.onend?.();
          }, 50);
        }
        stop() {}
        abort() {}
      };
      // Count asks for the microphone: the server's recognizer listens through it.
      w.__mics = 0;
      const md = navigator.mediaDevices;
      const real = md.getUserMedia.bind(md);
      md.getUserMedia = (c) => {
        (w.__mics as number)++;
        return real(c);
      };
    });
    const p = await ctx.newPage();
    await p.goto(`${s.url}/c/ears0001`);
    await p.locator(".card-item").first().waitFor();
    await p.locator(".call-btn").click();
    await until(() => p.evaluate(() => (window as unknown as { __mics: number }).__mics > 0), 5000, "the microphone opened for the server");
    await p.waitForTimeout(1000);
    const starts = await p.evaluate(() => (window as unknown as { __starts: number }).__starts);
    // A phone's recognizer drops its connection now and then, so a "network" error is tried again twice before it's given up.
    assert.equal(starts, 3, "the broken recognizer isn't restarted over and over");
    assert.equal(await p.locator(".call-bar").getByText(/didn't allow|can't recognise/).count(), 0);
    await ctx.close();
  });
});

describe("F-CALL-PHONE: the browser's recognizer on a phone", () => {
  test("it has the microphone to itself, is started again after every pause, and 'Listening' is said only while it is", async () => {
    llm.reset();
    llm.on(/./, "{}");
    const ctx = await browser.newContext({
      viewport: { width: 412, height: 900 },
      userAgent: "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36",
    });
    await ctx.grantPermissions(["microphone"], { origin: s.url });
    await ctx.addInitScript(() => {
      const w = window as unknown as Record<string, unknown>;
      w.__starts = 0;
      w.__mics = 0;
      // Like a phone's: it starts a moment after it's asked, stops by itself after a pause, and
      // throws if it's asked to start while it's still running.
      w.webkitSpeechRecognition = w.SpeechRecognition = class {
        onstart: (() => void) | null = null;
        onend: (() => void) | null = null;
        onerror: ((e: { error: string }) => void) | null = null;
        running = false;
        start() {
          if (this.running) throw new DOMException("already started", "InvalidStateError");
          this.running = true;
          (w.__starts as number)++;
          setTimeout(() => this.onstart?.(), 150);
          setTimeout(() => {
            this.onerror?.({ error: "no-speech" });
            this.running = false;
            this.onend?.();
          }, 700);
        }
        stop() {}
        abort() {}
      };
      const md = navigator.mediaDevices;
      const real = md.getUserMedia.bind(md);
      md.getUserMedia = (c) => {
        (w.__mics as number)++;
        return real(c);
      };
    });
    const p = await ctx.newPage();
    await p.goto(`${s.url}/c/ears0001`);
    await p.locator(".card-item").first().waitFor();
    await p.locator(".call-btn").click();
    await until(() => p.evaluate(() => (window as unknown as { __starts: number }).__starts >= 4), 8000, "started again after each pause");
    assert.equal(await p.evaluate(() => (window as unknown as { __mics: number }).__mics), 0, "the microphone isn't opened a second time");
    assert.equal(await p.locator(".call-bar").getByText(/didn't allow|can't recognise|isn't answering/).count(), 0);
    if (process.env.CALL_SHOT) await p.locator(".call-bar").screenshot({ path: process.env.CALL_SHOT });
    await ctx.close();
  });
});

describe("F-CALL-HONEST: 'Listening' only while the microphone is on", () => {
  test("a recognizer that never starts isn't called listening, and a button starts it from a tap", async () => {
    llm.reset();
    llm.on(/./, "{}");
    const ctx = await browser.newContext({
      viewport: { width: 412, height: 900 },
      userAgent: "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36",
    });
    await ctx.grantPermissions(["microphone"], { origin: s.url });
    await ctx.addInitScript(() => {
      const w = window as unknown as Record<string, unknown>;
      w.__tapped = false;
      w.__allow = false;
      // Starts only when asked from a tap, as a phone's may.
      w.webkitSpeechRecognition = w.SpeechRecognition = class {
        onstart: (() => void) | null = null;
        onend: (() => void) | null = null;
        onerror: ((e: { error: string }) => void) | null = null;
        start() {
          // Refused until the test lets it, as a phone's may refuse.
          if (w.__allow) {
            w.__tapped = true;
            setTimeout(() => this.onstart?.(), 50);
          }
        }
        stop() {}
        abort() {}
      };
    });
    const p = await ctx.newPage();
    await p.goto(`${s.url}/c/ears0001`);
    await p.locator(".card-item").first().waitFor();
    await p.locator(".call-btn").click();
    const status = p.locator(".call-status");
    await p.waitForTimeout(1500);
    assert.doesNotMatch(await status.innerText(), /Listening/);
    const start = p.getByRole("button", { name: "Start the microphone" });
    await start.waitFor({ timeout: 6000 });
    await p.evaluate(() => ((window as unknown as { __allow: boolean }).__allow = true));
    await start.click();
    await until(async () => /Listening/.test(await status.innerText()), 5000, "listening once it started");
    assert.equal(await p.evaluate(() => (window as unknown as { __tapped: boolean }).__tapped), true);
    await ctx.close();
  });
});

describe("F-CALL-AWAY: away in another app, then back", () => {
  test("refused while away isn't a refusal: back on the page, it listens again", async () => {
    llm.reset();
    llm.on(/./, "{}");
    const ctx = await browser.newContext({
      viewport: { width: 412, height: 900 },
      userAgent: "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36",
    });
    await ctx.grantPermissions(["microphone"], { origin: s.url });
    // As a string: written as code here, the test runner's helpers would be missing in the page.
    await ctx.addInitScript('Object.defineProperty(Document.prototype, "hidden", { configurable: true, get: function () { return window.__hidden; } });');
    await ctx.addInitScript(() => {
      const w = window as unknown as Record<string, unknown>;
      w.__hidden = false;
      w.__starts = 0;
      // Like a phone's: hidden, it's refused; it stops by itself after a pause.
      w.webkitSpeechRecognition = w.SpeechRecognition = class {
        onstart: (() => void) | null = null;
        onend: (() => void) | null = null;
        onerror: ((e: { error: string }) => void) | null = null;
        start() {
          (w.__starts as number)++;
          setTimeout(() => {
            if (w.__hidden) this.onerror?.({ error: "not-allowed" });
            else this.onstart?.();
          }, 50);
          setTimeout(() => this.onend?.(), 600);
        }
        stop() {}
        abort() {}
      };
    });
    const p = await ctx.newPage();
    await p.goto(`${s.url}/c/ears0001`);
    await p.locator(".card-item").first().waitFor();
    await p.locator(".call-btn").click();
    await until(() => p.evaluate(() => (window as unknown as { __starts: number }).__starts >= 1), 5000, "listening");
    // Away: the recognizer's stretch ends, and the next start is refused.
    await p.evaluate(() => {
      (window as unknown as { __hidden: boolean }).__hidden = true;
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await p.waitForTimeout(1500);
    const before = await p.evaluate(() => (window as unknown as { __starts: number }).__starts);
    await p.evaluate(() => {
      (window as unknown as { __hidden: boolean }).__hidden = false;
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await until(() => p.evaluate((n) => (window as unknown as { __starts: number }).__starts > n, before), 5000, "started again on the way back");
    await p.locator(".call-bar").getByText("Listening").waitFor({ timeout: 5000 });
    assert.equal(await p.locator(".call-bar").getByText(/didn't allow/).count(), 0);
    await ctx.close();
  });
});
