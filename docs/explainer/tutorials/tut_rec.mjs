// Tutorial takes: each scene done for real on saseo.app as the demo visitor, on camera, with
// marks on the page's own clock (the strip under the picture) so the waits can be cut afterwards.
// Run from the working folder (state.json, retime.py, cam.y4m, pw/):
//   PLAYWRIGHT_BROWSERS_PATH=$PWD/pw CID=<canvas> node p5_rec.mjs <scene>
// NEW=<name> makes a new canvas for the scene instead; COPY=1 works on a copy of CID.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { chromium, request } from "/home/chris/code/librarian/node_modules/playwright-core/index.mjs";

const DIR = `${process.cwd()}/`;
const SITE = "https://saseo.app";
let CID = process.env.CID ?? "";
const W = 1920, H = 1080, STRIP = 30;
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync(`${DIR}takes`, { recursive: true });
const api = await request.newContext({ baseURL: SITE, storageState: `${DIR}state.json`, extraHTTPHeaders: { origin: SITE } });
export async function call(method, path, data) {
  const r = await api[method](path, { data, timeout: 180000 });
  const t = await r.text();
  if (!r.ok()) throw new Error(`${method} ${path}: ${r.status()} ${t.slice(0, 300)}`);
  return JSON.parse(t);
}
const items = async (cid = CID) => (await call("get", `/api/canvases/${cid}`)).items;

const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--autoplay-policy=no-user-gesture-required", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", `--use-file-for-fake-audio-capture=${DIR}silence.wav`, `--use-file-for-fake-video-capture=${DIR}${process.env.CAM ?? "cam.y4m"}`] });
async function newCtx() {
  const ctx = await browser.newContext({
    ...({ storageState: `${DIR}state.json` }),
    viewport: { width: W, height: H + STRIP },
    recordVideo: { dir: `${DIR}raw-tut`, size: { width: W, height: H + STRIP } },
  });
  await ctx.addInitScript(() => {
    const put = () => {
      if (!document.body || document.getElementById("tc")) return;
      const st = document.createElement("style");
      st.textContent = `#tc{position:fixed;left:0;top:1080px;height:30px;width:1920px;background:#000;display:flex;z-index:2147483647}
        #tc i{width:24px;height:30px;background:#000}#tc i.on{background:#fff}
        .canvas-page,.nb-panel,.goals-panel,.panel-backdrop{bottom:30px!important}
        html,body{max-height:1080px}
        .start-open, .save-link, .toolbar .hint { visibility: hidden !important; }`;
      document.head.appendChild(st);
      const tc = document.createElement("div");
      tc.id = "tc";
      tc.innerHTML = "<i></i>".repeat(17);
      document.body.appendChild(tc);
      const cells = [...tc.children];
      const tick = () => {
        const g = Number(sessionStorage.getItem("tcgo") || 0);
        if (g) {
          const v = Math.floor((Date.now() - g) / 10);
          cells[0].classList.add("on");
          for (let i = 0; i < 16; i++) cells[i + 1].classList.toggle("on", Boolean((v >> (15 - i)) & 1));
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    };
    document.addEventListener("DOMContentLoaded", put);
    window.__tcgo = () => sessionStorage.setItem("tcgo", String(Date.now()));
    // Headless Chrome has no speech service: the scene speaks for the reader through this.
    const w = window;
    w.webkitSpeechRecognition = w.SpeechRecognition = class {
      constructor() { w.__rec = this; }
      // Says it started, as a real one does: the call shows Listening only then.
      start() { setTimeout(() => this.onstart?.(new Event("start")), 30); }
      stop() {}
      abort() {}
    };
    speechSynthesis.speak = (u) => void setTimeout(() => u.onend?.(new Event("end")), 2500);
  });
  return ctx;
}

const zoomPct = (page) => page.evaluate(() => Number([...document.querySelectorAll("button")].find((b) => /^\d+%$/.test(b.textContent.trim()))?.textContent.trim().replace("%", "")));

export async function glide(page, from, to, ms) {
  await page.evaluate(
    ([dx, dy, ms]) =>
      new Promise((done) => {
        const stage = document.querySelector(".stage");
        const t0 = performance.now();
        let sent = 0;
        const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
        const step = () => {
          const t = Math.min(1, (performance.now() - t0) / ms);
          const d = ease(t) - sent;
          sent += d;
          stage.dispatchEvent(new WheelEvent("wheel", { deltaX: dx * d, deltaY: dy * d, bubbles: true, cancelable: true, clientX: 960, clientY: 540 }));
          if (t < 1) requestAnimationFrame(step);
          else done();
        };
        requestAnimationFrame(step);
      }),
    [from.x - to.x, from.y - to.y, Math.max(1, ms)],
  );
}
export async function zoomTo(page, at, pct, ms = 900) {
  await page.evaluate(
    ([x, y, pct, ms]) =>
      new Promise((done) => {
        const stage = document.querySelector(".stage");
        const btn = [...document.querySelectorAll("button")].find((b) => /^\d+%$/.test(b.textContent.trim()));
        const from = Number(btn.textContent.trim().replace("%", ""));
        const total = -Math.log(pct / from) / 0.0025;
        const t0 = performance.now();
        let sent = 0;
        const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
        const step = () => {
          const t = Math.min(1, (performance.now() - t0) / ms);
          const d = ease(t) - sent;
          sent += d;
          stage.dispatchEvent(new WheelEvent("wheel", { deltaY: total * d, ctrlKey: true, bubbles: true, cancelable: true, clientX: x, clientY: y }));
          if (t < 1) requestAnimationFrame(step);
          else done();
        };
        requestAnimationFrame(step);
      }),
    [at.x, at.y, pct, Math.max(1, ms)],
  );
}
export const box = (page, sel) => page.locator(sel).first().boundingBox();
/** Glides so a point of an element (fractions of its box) lands on a screen point. */
export async function bring(page, sel, tx, ty, ms = 900, fx = 0.5, fy = 0) {
  const b = await box(page, sel);
  if (!b) throw new Error(`not found: ${sel}`);
  await glide(page, { x: b.x + b.width * fx, y: b.y + b.height * fy }, { x: tx, y: ty }, ms);
}
export async function addCursor(page) {
  await page.evaluate(() => {
    if (document.getElementById("fx-cursor")) return;
    const st = document.createElement("style");
    st.textContent = `#fx-cursor{position:fixed;left:0;top:0;width:26px;height:26px;z-index:2147483646;pointer-events:none;transition:transform var(--t,0ms) cubic-bezier(.45,.05,.35,1)}`;
    document.head.appendChild(st);
    const c = document.createElement("div");
    c.id = "fx-cursor";
    c.innerHTML = '<svg viewBox="0 0 24 24" width="26" height="26"><path d="M3 2 L3 20 L8 15.5 L11.5 23 L14.5 21.6 L11 14.3 L18 14.3 Z" fill="#111" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    document.body.appendChild(c);
  });
}
let cur = { x: 1500, y: 700 };
export async function cursor(page, x, y, ms = 600) {
  await page.evaluate(([x, y, ms]) => {
    const c = document.getElementById("fx-cursor");
    c.style.setProperty("--t", `${ms}ms`);
    c.style.transform = `translate(${x}px, ${y}px)`;
  }, [x, y, ms]);
  await sleep(ms);
  await page.mouse.move(x, y);
  cur = { x, y };
}
/** Presses, drags along with the drawn cursor, and lets go. */
export async function drag(page, to, ms = 1200) {
  await page.mouse.down();
  const n = Math.max(8, Math.round(ms / 40));
  const from = { ...cur };
  for (let i = 1; i <= n; i++) {
    const t = i / n, e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
    const x = from.x + (to.x - from.x) * e, y = from.y + (to.y - from.y) * e;
    await page.evaluate(([x, y]) => {
      const c = document.getElementById("fx-cursor");
      c.style.setProperty("--t", "0ms");
      c.style.transform = `translate(${x}px, ${y}px)`;
    }, [x, y]);
    await page.mouse.move(x, y);
    await sleep(ms / n);
  }
  await page.mouse.up();
  cur = { ...to };
}
/** Types like a person. */
export async function typeIn(page, text, cps = 18) {
  for (const ch of text) {
    await page.keyboard.type(ch);
    await sleep(1000 / cps * (0.6 + Math.random() * 0.8));
  }
}

/** Opens the canvas at a zoom, the clock not started yet. */
async function open(page, pct = 100, path = `/c/${CID}`) {
  await page.goto(`${SITE}${path}`);
  if (path.startsWith("/c/")) {
    await page.waitForSelector(".stage");
    if (!process.env.EMPTY) await page.waitForFunction(() => [...document.querySelectorAll(".card-item, .image-item, .source-image, .video-item")].some((e) => e.getBoundingClientRect().width > 0), null, { timeout: 90000 });
    await sleep(2500);
    if (pct !== 100) await zoomTo(page, { x: W / 2, y: H / 2 }, pct, 10);
    await sleep(300);
  } else await sleep(1500);
  // Results already made, kept out of a retake that makes them again.
  const hide = (process.env.HIDE ?? "").split(",").filter(Boolean);
  if (hide.length)
    await page.addStyleTag({ content: hide.map((id) => `[data-card-id="${id}"], [data-image-id="${id}"], [data-note-id="${id}"], [data-region-id="${id}"], path[data-card="${id}"]`).join(", ") + " { display: none !important; }" });
  await addCursor(page);
  await cursor(page, cur.x, cur.y, 0);
}



const scenes = {};
/** Clicks an element where the drawn cursor is taken to it. */
async function clickOn(page, sel, ms = 900, fx = 0.5, fy = 0.5) {
  const b = await box(page, sel);
  if (!b) throw new Error(`not found: ${sel}`);
  await cursor(page, b.x + b.width * fx, b.y + b.height * fy, ms);
  await sleep(200);
  await page.mouse.click(b.x + b.width * fx, b.y + b.height * fy);
}
/** Moves the drawn cursor onto an element (fractions of its box). */
async function over(page, sel, ms = 700, fx = 0.5, fy = 0.5) {
  const b = await box(page, sel);
  if (!b) throw new Error(`not found: ${sel}`);
  await cursor(page, b.x + b.width * fx, b.y + b.height * fy, ms);
  return b;
}
const waitFor = async (check, ms = 600000, every = 3000) => {
  const end = Date.now() + ms;
  for (;;) {
    const v = await check();
    if (v) return v;
    if (Date.now() > end) throw new Error("timed out");
    await sleep(every);
  }
};
const card = (id) => `.card-item[data-card-id="${id}"]`;
/** Explain, in the menu selected words get. */
const EXPLAIN = '.descend-wrap button:has-text("Explain")';
/** A card that stopped to ask the reader something: answered on screen with its first choice, as a person would. */
async function answerAsks(page) {
  const a = (await items()).find((i) => i.kind === "card" && !i.hidden && i.stage === "asking" && i.clarify);
  if (!a) return false;
  const sel = `${card(a.id)} .ask-options button >> nth=0`;
  await page.locator(sel).waitFor({ timeout: 30000 });
  await bring(page, card(a.id), 700, 200, 1200, 0, 0);
  await sleep(1500);
  await clickOn(page, sel, 900);
  log("answered", a.clarify.question, "->", a.clarify.options[0]);
  await sleep(800);
  await cursor(page, 1800, 1000, 600);
  return true;
}


/** Where some words sit on screen, inside an element: the start and end of their first line, and the whole box. */
async function wordsAt(page, sel, words) {
  return page.evaluate(
    ([sel, words]) => {
      const root = document.querySelector(sel);
      if (!root) return null;
      const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let flat = "";
      const at = [];
      for (let n = walk.nextNode(); n; n = walk.nextNode()) for (let i = 0; i < n.data.length; i++) (flat += n.data[i], at.push([n, i]));
      const i = flat.indexOf(words);
      if (i < 0) return null;
      const r = document.createRange();
      r.setStart(at[i][0], at[i][1]);
      r.setEnd(at[i + words.length - 1][0], at[i + words.length - 1][1] + 1);
      const rects = [...r.getClientRects()].filter((x) => x.width > 1);
      const a = rects[0], b = rects[rects.length - 1], all = r.getBoundingClientRect();
      return { x0: a.left + 1, y0: a.top + a.height / 2, x1: b.right - 1, y1: b.top + b.height / 2, box: { x: all.left, y: all.top, w: all.width, h: all.height } };
    },
    [sel, words],
  );
}

// ---- Tutorials ----

/** Selects words inside an element by dragging across them, as a person would. */
async function selectWords(page, sel, words) {
  const w = await wordsAt(page, sel, words);
  if (!w) throw new Error(`words not found: ${words}`);
  await cursor(page, w.x0, w.y0, 900);
  await sleep(300);
  await drag(page, { x: w.x1, y: w.y1 }, 900);
  return w;
}
/** Waits for a card on these words to be written, answering any question it asks on screen. */
async function written(page, words) {
  return waitFor(async () => {
    await answerAsks(page);
    const c = (await items()).find((i) => i.kind === "card" && !i.hidden && (i.selection ?? "").toLowerCase() === words.toLowerCase());
    return c?.stage === "done" ? c : null;
  }, 400000);
}

// 1. Selecting a term: words in a card get a card of their own, and inside that, again.
scenes["t01-term"] = async (page, mark) => {
  await open(page, 100);
  const first = (await items()).find((i) => i.kind === "card" && i.sem && !i.hidden);
  await bring(page, card(first.id), 120, 90, 10, 0, 0);
  await sleep(1500);
  // The first of these words the card says, as shown (its short answer).
  let words1 = null;
  const body1 = (await page.locator(`${card(first.id)} .brief-body`).count()) ? `${card(first.id)} .brief-body` : card(first.id);
  for (const w of (process.env.WORDS ?? "linear transformation|matrix").split("|")) if (await wordsAt(page, body1, w)) { words1 = w; break; }
  log("words", words1);
  mark("start");
  await sleep(2500);
  await selectWords(page, body1, words1);
  mark("selected");
  await sleep(900);
  await clickOn(page, `${card(first.id)} ${EXPLAIN}`, 700);
  mark("explain");
  await cursor(page, 1800, 1000, 700);
  const second = await written(page, words1);
  mark("written");
  await sleep(1500);
  await bring(page, card(second.id), 820, 90, 1600, 0, 0);
  await sleep(1500);
  mark("shown");
  await sleep(3000);
  // A term inside the new card: the first of these it uses.
  let words = null;
  const body2 = (await page.locator(`${card(second.id)} .brief-body`).count()) ? `${card(second.id)} .brief-body` : card(second.id);
  for (const w of ["vector space", "scalar", "vector", "function", "vector addition", "grid", "rule"]) if (w !== words1 && await wordsAt(page, body2, w)) { words = w; break; }
  log("second words", words);
  await selectWords(page, body2, words);
  mark("selected2");
  await sleep(900);
  await clickOn(page, `${card(second.id)} ${EXPLAIN}`, 700);
  mark("explain2");
  await cursor(page, 1800, 1000, 700);
  const third = await written(page, words);
  mark("written2");
  await sleep(1500);
  await zoomTo(page, { x: 960, y: 300 }, 60, 1500);
  await sleep(800);
  await bring(page, card(first.id), 80, 90, 1600, 0, 0);
  await sleep(4000);
  mark("end");
};


/** The + beside the piece of a card that says these words: its button, found and shown. */
async function plusBy(page, cardSel, words) {
  const i = await page.evaluate(([cardSel, words]) => {
    // The + whose nearest enclosing piece holds the words: the line's own, not its section's.
    const btns = [...document.querySelectorAll(`${cardSel} .grow-btn`)];
    let best = -1, bestK = 99;
    btns.forEach((b, i) => {
      let el = b.parentElement;
      for (let k = 0; k < 4 && el; k++, el = el.parentElement) if ((el.textContent ?? "").includes(words)) { if (k < bestK) (best = i), (bestK = k); break; }
    });
    return best;
  }, [cardSel, words]);
  if (i < 0) throw new Error(`no + by: ${words}`);
  return `${cardSel} .grow-btn >> nth=${i}`;
}
/** Waits for the newest grown piece on a card to be written. */
async function grown(cardId, before) {
  return waitFor(async () => {
    const c = (await items()).find((i) => i.id === cardId);
    const e = (c?.ext ?? []).filter((x) => !before.includes(x.id)).at(-1);
    return e && (e.status === "done" || e.status === "failed") ? e : null;
  }, 400000);
}

// 2. Asking questions about an idea: the + on a line, a question in your own words, and "Why?".
scenes["t02-plus"] = async (page, mark) => {
  await open(page, 100);
  const first = (await items()).find((i) => i.kind === "card" && i.sem && !i.hidden && !i.parentId) ?? (await items()).find((i) => i.kind === "card" && i.sem && !i.hidden);
  const sel = card(first.id);
  await bring(page, sel, 120, 90, 10, 0, 0);
  await sleep(1500);
  mark("start");
  await sleep(2000);
  // The whole idea, in shapes: Complete.
  const tab = `${sel} button[role=tab]:has-text("Complete")`;
  if (await page.locator(tab).count()) {
    await clickOn(page, tab, 800);
    mark("complete");
    await sleep(2500);
  }
  // The pluses: one per piece. A line of "what it is", then another.
  const pluses = page.locator(`${sel} .grow-btn`);
  const n = await pluses.count();
  log("pluses", n);
  const onLine = async (i) => {
    if (typeof i === "string") i = Number((await plusBy(page, sel, i)).split("nth=")[1]);
    const b = await pluses.nth(i).boundingBox();
    if (b.y > 900 || b.y < 120) {
      await glide(page, { x: b.x, y: b.y }, { x: b.x, y: 420 }, 1200);
      await sleep(600);
    }
    const b2 = await pluses.nth(i).boundingBox();
    await cursor(page, b2.x - 260, b2.y + b2.height / 2, 900);
    await sleep(700);
    return `${sel} .grow-btn >> nth=${i}`;
  };
  const i1 = process.env.LINE1 ?? 4, i2 = process.env.LINE2 ?? 6;
  const b1 = await onLine(i1);
  mark("hover");
  const before1 = ((await items()).find((i) => i.id === first.id).ext ?? []).map((e) => e.id);
  await clickOn(page, b1, 700);
  mark("menu");
  await sleep(1800);
  await clickOn(page, '.grow-menu [placeholder="Your own question"]', 600);
  await typeIn(page, process.env.ASK ?? "why would it ever point the opposite way?", 16);
  await sleep(500);
  await page.keyboard.press("Enter");
  mark("asked");
  await cursor(page, 1800, 1000, 700);
  await grown(first.id, before1);
  mark("written");
  await sleep(4000);
  mark("read");
  // "Why?" on another line.
  const b2 = await onLine(typeof i2 === "string" ? i2 : i2 + (await pluses.count()) - n);
  const before2 = ((await items()).find((i) => i.id === first.id).ext ?? []).map((e) => e.id);
  await clickOn(page, b2, 700);
  mark("menu2");
  await sleep(1500);
  await clickOn(page, '.grow-menu button:has-text("Why?")', 800);
  mark("why");
  await cursor(page, 1800, 1000, 700);
  await grown(first.id, before2);
  mark("written2");
  await sleep(5000);
  mark("end");
};


// 3. Guiding the exploration: Goals, a goal of your own, something it needs, walking its cards, done.
scenes["t03-goals"] = async (page, mark) => {
  await open(page, 85);
  const first = (await items()).find((i) => i.kind === "card" && i.sem && !i.hidden);
  await bring(page, card(first.id), 520, 90, 10, 0, 0);
  await sleep(1500);
  mark("start");
  await sleep(2500);
  await clickOn(page, ".goals-btn", 900);
  mark("open");
  await page.locator(".goals-panel").waitFor();
  await sleep(2500);
  await clickOn(page, ".goals-panel .goal-new", 800);
  await sleep(400);
  const GOAL = process.env.GOAL ?? "understand what eigenvectors are good for";
  await typeIn(page, GOAL, 16);
  await sleep(400);
  await page.keyboard.press("Enter");
  mark("added");
  await sleep(2000);
  // Looking through it: what's written next is written for it.
  const row = `.goals-panel li:has(.goal-words:text-is("${GOAL}"))`;
  await clickOn(page, `${row} >> .goal-text >> nth=0`, 900);
  mark("lens");
  await sleep(2500);
  await clickOn(page, ".goals-btn", 700);
  await sleep(1200);
  const body = (await page.locator(`${card(first.id)} .brief-body`).count()) ? `${card(first.id)} .brief-body` : card(first.id);
  let words = null;
  for (const w of (process.env.WORDS ?? "eigenvalue|matrix").split("|")) if (await wordsAt(page, body, w)) { words = w; break; }
  await selectWords(page, body, words);
  mark("selected");
  await sleep(900);
  await clickOn(page, `${card(first.id)} ${EXPLAIN}`, 700);
  mark("explain");
  await cursor(page, 1800, 1000, 700);
  const second = await written(page, words);
  mark("written");
  await sleep(1500);
  await bring(page, card(second.id), 820, 90, 1600, 0, 0);
  await sleep(7000);
  mark("end");
};


/** Says words into the call, a few letters at a time as a recognizer hears them. */
async function speak(page, words) {
  for (let k = 1; k <= words.length; k += 3) {
    await page.evaluate((t) => {
      const rec = window.__rec;
      if (t.length <= 3) rec.onspeechstart?.({});
      rec.onresult({ resultIndex: 0, results: [Object.assign({ 0: { transcript: t } }, { isFinal: false })] });
    }, words.slice(0, k));
    await sleep(110);
  }
  await page.evaluate((t) => window.__rec.onresult({ resultIndex: 0, results: [Object.assign({ 0: { transcript: t } }, { isFinal: true })] }), words);
}
const turns = (page) => page.locator(".call-turn.librarian").count();

// 4. Focusing hands free: a call; pointing at a piece and asking; asking for a video.
scenes["t04-call"] = async (page, mark) => {
  await open(page, 85);
  const first = (await items()).find((i) => i.kind === "card" && i.sem && !i.hidden && (i.subject ?? "").toLowerCase().includes(process.env.SUBJECT ?? "eigenvector"));
  const sel = card(first.id);
  const POINT = process.env.POINT;
  const w = await wordsAt(page, sel, POINT);
  await glide(page, { x: w.x0, y: w.y0 }, { x: 500, y: 300 }, 10);
  await sleep(1500);
  mark("start");
  await sleep(2000);
  await clickOn(page, ".call-btn", 900);
  await page.waitForFunction(() => Boolean(window.__rec));
  await page.locator(".call-status:has-text('Listening')").waitFor({ timeout: 30000 });
  mark("listening");
  await sleep(1500);
  // Pointing at a piece, then asking about it.
  const w2 = await wordsAt(page, sel, POINT);
  await cursor(page, w2.x0 + 80, w2.y0, 900);
  mark("point");
  await sleep(1200);
  const n0 = await turns(page);
  await speak(page, "what does this mean?");
  mark("asked");
  await waitFor(async () => (await turns(page)) > n0, 300000, 500);
  mark("answer");
  await sleep(8000);
  // Asking for a video while talking.
  const before = (await items()).length;
  const n1 = await turns(page);
  // Still pointing at the eigenvector card's line.
  const w3 = await wordsAt(page, sel, POINT);
  await cursor(page, w3.x0 + 140, w3.y0, 500);
  await speak(page, "can you find a short video on this?");
  mark("asked2");
  await waitFor(async () => (await turns(page)) > n1, 300000, 500);
  mark("answer2");
  await waitFor(async () => ((await items()).length > before ? true : null), 300000, 2000);
  mark("made");
  // Until the videos are found.
  await waitFor(async () => ((await items()).filter((i) => !i.hidden).at(-1)?.stage === "done" ? true : null), 300000, 2000);
  mark("found");
  await sleep(2500);
  const made = (await items()).filter((i) => !i.hidden).at(-1);
  log("made", made.kind, made.id, made.subject ?? made.name);
  await bring(page, made.kind === "card" ? card(made.id) : `[data-image-id="${made.id}"]`, 900, 120, 1800, 0, 0);
  await sleep(6000);
  mark("end");
};


/** Drags a slider's thumb from where it is to a fraction of its track, slowly, as a person would. */
async function slide(page, sel, to, ms = 2500) {
  const b = await box(page, sel);
  const v = await page.locator(sel).first().evaluate((el) => (Number(el.value) - Number(el.min)) / (Number(el.max) - Number(el.min)));
  const pad = 8, x = (f) => b.x + pad + (b.width - 2 * pad) * f, y = b.y + b.height / 2;
  await cursor(page, x(v), y, 800);
  await sleep(300);
  await drag(page, { x: x(to), y }, ms);
}

// 5. Interactive demonstrations: a playground asked for in plain words, then a knob pushed.
scenes["t05-play"] = async (page, mark) => {
  await open(page, 100);
  await sleep(1000);
  mark("start");
  await sleep(1500);
  await clickOn(page, ".start-box textarea, .start-box input", 900, 0.3);
  await typeIn(page, "let me play with the quadratic formula", 16);
  await sleep(500);
  await page.keyboard.press("Enter");
  mark("asked");
  await cursor(page, 1800, 1000, 700);
  const made = await waitFor(async () => {
    await answerAsks(page);
    const pg = (await items()).find((i) => i.kind === "card" && !i.hidden && i.object?.type === "playground");
    return pg && pg.stage === "done" ? pg : null;
  }, 600000);
  mark("made");
  await sleep(1500);
  await bring(page, card(made.id), 300, 70, 1600, 0, 0);
  await page.locator(`${card(made.id)} .play-view iframe`).first().waitFor();
  await sleep(4000);
  mark("shown");
  await sleep(2500);
  const knobs = `${card(made.id)} input[type=range]`;
  const n = await page.locator(knobs).count();
  log("knobs", n, made.object.title);
  // The first knob there, pushed one way then the other.
  const k1 = `${knobs} >> nth=0`;
  await page.locator(k1).scrollIntoViewIfNeeded().catch(() => {});
  const kb = await box(page, k1);
  if (kb.y > 900) await glide(page, { x: 960, y: kb.y }, { x: 960, y: 760 }, 1200);
  await sleep(800);
  mark("knob");
  await slide(page, k1, 0.95, 3000);
  await sleep(1200);
  await slide(page, k1, 0.1, 3500);
  mark("pushed");
  await sleep(1500);
  if (n > 1) {
    await slide(page, `${knobs} >> nth=1`, 0.8, 2500);
    await sleep(1500);
  }
  mark("end");
};


// 5b. The same playground once fixed: no error, the knobs pushed.
scenes["t05-fixed"] = async (page, mark) => {
  await open(page, 100);
  const made = (await items()).find((i) => i.kind === "card" && !i.hidden && i.object?.type === "playground");
  await bring(page, card(made.id), 300, 70, 10, 0, 0);
  await page.locator(`${card(made.id)} .play-view iframe`).first().waitFor();
  await sleep(4000);
  log("errors on screen", await page.locator(`${card(made.id)} .play-view .fail, ${card(made.id)} .play-fixing`).count());
  mark("start");
  await sleep(2500);
  const knobs = `${card(made.id)} input[type=range]`;
  const k1 = `${knobs} >> nth=0`;
  const kb = await box(page, k1);
  // Picture and knob both in view: the knob near the bottom of the screen.
  if (kb.y > 980) await glide(page, { x: 960, y: kb.y }, { x: 960, y: 960 }, 1200);
  await sleep(800);
  mark("knob");
  await slide(page, k1, 0.9, 3000);
  await sleep(1000);
  await slide(page, k1, 0.2, 3000);
  await sleep(1000);
  mark("b");
  await slide(page, `${knobs} >> nth=2`, 0.85, 3000);
  await sleep(1500);
  mark("end");
};


// 7. Rearranging your space: Shift-drag a box round cards, move them together, Delete, Undo.
scenes["t07-arrange"] = async (page, mark) => {
  await open(page, 62);
  const its = (await items()).filter((i) => i.kind === "card" && !i.hidden);
  // The cards to the right of the first one: the descents.
  const boxes = [];
  for (const c of its) { const b = await box(page, card(c.id)); if (b) boxes.push({ id: c.id, ...b }); }
  boxes.sort((a, b) => a.x - b.x);
  const first = boxes[0];
  await glide(page, { x: first.x, y: first.y }, { x: 80, y: 120 }, 10);
  await sleep(1500);
  const now = [];
  for (const c of its) { const b = await box(page, card(c.id)); if (b) now.push({ id: c.id, ...b }); }
  now.sort((a, b) => a.x - b.x);
  // The right-hand columns only: the explanation card has everything hanging from it.
  const rest = now.slice(1).filter((b) => b.x + b.width < 1900 && b.y < 900);
  const x0 = Math.min(...rest.map((b) => b.x)) - 40, y0 = Math.min(...rest.map((b) => b.y)) - 40;
  const x1 = Math.max(...rest.map((b) => b.x + b.width)) + 40, y1 = Math.min(1040, Math.max(...rest.map((b) => b.y + 300)));
  log("box", x0, y0, x1, y1, rest.map((r) => r.id));
  mark("start");
  await sleep(2500);
  // From the empty corner below and right of them (a box starts on empty canvas), up and over them.
  const ex = Math.min(1880, x1 + 80), ey = 1040;
  await cursor(page, ex, ey, 900);
  await page.keyboard.down("Shift");
  mark("shift");
  await sleep(300);
  await drag(page, { x: x0, y: y0 }, 1600);
  await page.keyboard.up("Shift");
  mark("picked");
  await sleep(1800);
  // Drag one of them: they all go.
  const grab = await box(page, `${card(rest[0].id)} .card-head`);
  const gx = grab.x + grab.width * 0.5, gy = grab.y + 6;
  await cursor(page, gx, gy, 800);
  await sleep(300);
  mark("move");
  await drag(page, { x: gx + 40, y: gy + 220 }, 1600);
  await sleep(1500);
  mark("moved");
  await page.keyboard.press("Delete");
  mark("deleted");
  await sleep(2500);
  await page.keyboard.press("Control+z");
  mark("undone");
  await sleep(3000);
  mark("end");
};


// 8. Comparing two ideas: drag from one card's circle to another, ask how they differ.
scenes["t08-relate"] = async (page, mark) => {
  await open(page, 55);
  const its = (await items()).filter((i) => i.kind === "card" && !i.hidden && i.sem);
  const lt = its.find((i) => /linear transformation/i.test(i.subject ?? i.selection ?? ""));
  const vs = its.find((i) => /vector space/i.test(i.subject ?? i.selection ?? ""));
  log("from", lt.id, "to", vs.id);
  await bring(page, card(lt.id), 360, 110, 10, 0, 0);
  await sleep(1500);
  mark("start");
  await sleep(2500);
  const port = await box(page, `${card(lt.id)} .port-right`);
  await cursor(page, port.x + port.width / 2, port.y + port.height / 2, 900);
  await sleep(400);
  mark("drag");
  const to = await box(page, card(vs.id));
  await drag(page, { x: to.x + to.width * 0.5, y: to.y + 120 }, 1800);
  mark("dropped");
  await page.locator(".relation-menu").waitFor();
  await sleep(2200);
  await clickOn(page, '.relation-menu button:has-text("How are they different?")', 800);
  mark("asked");
  await cursor(page, 1800, 1000, 700);
  const rel = await waitFor(async () => {
    const c = (await items()).find((i) => i.kind === "card" && !i.hidden && i.relates);
    return c && c.stage === "done" ? c : null;
  }, 400000);
  mark("written");
  await sleep(1500);
  await bring(page, card(rel.id), 700, 140, 1800, 0, 0);
  await sleep(6000);
  mark("end");
};


// 10. Understanding a moment in a lecture: play, Stop here and ask, the frame and what was said, a box on it.
scenes["t10-lecture"] = async (page, mark) => {
  await open(page, 75);
  const vid = (await items()).find((i) => i.kind === "image" && i.video && !i.hidden);
  const vsel = `[data-video-id="${vid.id}"]`;
  await bring(page, vsel, 120, 120, 10, 0, 0);
  await sleep(1500);
  // A moment before the slide on Pass@k.
  await page.evaluate(() => { const v = document.querySelector("video"); v.muted = true; v.currentTime = 1498; });
  await sleep(1500);
  mark("start");
  await sleep(1500);
  await clickOn(page, `${vsel} video`, 900, 0.5, 0.45);
  await page.evaluate(() => document.querySelector("video").play());
  mark("play");
  await sleep(5500);
  const before = (await items()).map((i) => i.id);
  await clickOn(page, `${vsel} .video-stop`, 800);
  mark("stop");
  await cursor(page, 1800, 1000, 700);
  const mom = await waitFor(async () => {
    const m = (await items()).find((i) => i.kind === "image" && i.moment && !before.includes(i.id));
    return m ?? null;
  }, 120000, 1000);
  mark("moment");
  await sleep(2500);
  const msel = `[data-image-id="${mom.id}"]`;
  await bring(page, msel, 240, 110, 1600, 0, 0);
  await sleep(3000);
  mark("shown");
  // A box round the special case, Pass@1 = c/n.
  const img = await box(page, `img${msel}`);
  await cursor(page, img.x + img.width * 0.25, img.y + img.height * 0.6, 1000);
  mark("box");
  await drag(page, { x: img.x + img.width * 0.53, y: img.y + img.height * 0.86 }, 1400);
  mark("boxed");
  await sleep(900);
  const explain = page.locator('button:has-text("Explain this")');
  if (await explain.count()) await clickOn(page, 'button:has-text("Explain this")', 700);
  mark("explain");
  await cursor(page, 1800, 1000, 700);
  const c = await waitFor(async () => {
    await answerAsks(page);
    const its = await items();
    const regs = its.filter((r) => r.kind === "region" && r.imageId === mom.id).map((r) => r.id);
    const cc = its.find((i) => i.kind === "card" && !i.hidden && regs.includes(i.parentId));
    return cc && cc.stage === "done" ? cc : null;
  }, 400000);
  mark("written");
  await sleep(1500);
  await bring(page, card(c.id), 900, 110, 1800, 0, 0);
  await sleep(6000);
  mark("end");
};


// 11. Finding your way around a paper: the PDF, its map icon, the paper drawn in shapes, a box's words explained.
// CID: a canvas with just the PDF and its reading (its old map hidden: the map is made again on camera, from the cache).
scenes["t11-paper"] = async (page, mark) => {
  const its0 = await items();
  const oldMaps = its0.filter((i) => i.kind === "outline" && !i.hidden).map((i) => i.id);
  if (oldMaps.length) await call("post", `/api/canvases/${CID}/hide`, { ids: oldMaps });
  await open(page, 70);
  const its = await items();
  const pdf = its.find((i) => i.kind === "image" && i.doc && !i.hidden);
  const doc = `[data-image-id="${pdf.id}"]`;
  await bring(page, doc, 140, 100, 10, 0, 0);
  await sleep(2500);
  mark("start");
  // The wall of headings: paging the PDF.
  await sleep(1500);
  await clickOn(page, `${doc} .doc-turn >> nth=1`, 1000);
  await sleep(1300);
  await page.mouse.click(cur.x, cur.y);
  await sleep(1300);
  await clickOn(page, `${doc} .doc-turn >> nth=0`, 700);
  await sleep(500);
  await page.mouse.click(cur.x, cur.y);
  await sleep(800);
  mark("paged");
  // The map icon under it.
  await over(page, `${doc} .doc-map`, 900);
  await sleep(900);
  await page.mouse.click(cur.x, cur.y);
  mark("map");
  await page.locator(".outline-item .sp-node").first().waitFor({ timeout: 300000 });
  await sleep(600);
  await cursor(page, 1800, 1000, 600);
  await bring(page, ".outline-item.spelled-map", 120, 90, 1800, 0, 0);
  await sleep(1200);
  mark("drawn");
  // Its shape: an arrow, the two set against each other, a box.
  const nodes = page.locator(".outline-item.spelled-map .sp-node");
  const n0 = await nodes.nth(0).boundingBox();
  await cursor(page, n0.x + n0.width / 2, n0.y + n0.height + 30, 1100);
  await sleep(1800);
  const vs = page.locator(".outline-item.spelled-map .sp-mark", { hasText: "vs" }).first();
  if (await vs.count()) { const v = await vs.boundingBox(); await cursor(page, v.x + v.width / 2, v.y + v.height + 14, 1100); await sleep(1800); }
  mark("shape");
  // A box's words, explained.
  const target = await page.evaluate(() => {
    const el = [...document.querySelectorAll(".outline-item.spelled-map .sp-node .sp-says")].find((e) => /\w{6,}/.test(e.textContent ?? ""));
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let t;
    while ((t = walk.nextNode())) {
      const m = /[A-Za-z][A-Za-z-]{5,} [a-z]{3,}/.exec(t.textContent);
      if (m) {
        const r = document.createRange();
        r.setStart(t, m.index); r.setEnd(t, m.index + 1);
        const a = r.getBoundingClientRect();
        r.setStart(t, m.index + m[0].length - 1); r.setEnd(t, m.index + m[0].length);
        const b = r.getBoundingClientRect();
        return { x0: a.left + 1, y: a.top + a.height / 2, x1: b.right - 1, words: m[0] };
      }
    }
  });
  log("selecting", target.words);
  await cursor(page, target.x0, target.y, 1000);
  await sleep(300);
  await drag(page, { x: target.x1, y: target.y }, 800);
  await sleep(700);
  mark("selected");
  await clickOn(page, ".sp-explain", 900);
  mark("explain");
  await cursor(page, 1800, 1000, 700);
  await sleep(2500);
  // A box's plus.
  const n2 = nodes.nth(2);
  const b2 = await n2.boundingBox();
  await cursor(page, b2.x + b2.width / 2, b2.y + b2.height / 2, 900);
  await sleep(600);
  const plus = await n2.locator(".grow-btn").boundingBox();
  await cursor(page, plus.x + plus.width / 2, plus.y + plus.height / 2, 700);
  await sleep(300);
  await page.mouse.click(plus.x + plus.width / 2, plus.y + plus.height / 2);
  mark("plus");
  await sleep(3500);
  await page.keyboard.press("Escape");
  await sleep(1500);
  mark("end");
};


// 6. Working things through over video: Share's QR code, the camera on the canvas, a box on the work, read.
scenes["t06-camera"] = async (page, mark) => {
  await open(page, 100);
  await sleep(1000);
  mark("start");
  await sleep(1500);
  await clickOn(page, ".share-btn", 900);
  await page.locator(".share-qr-code svg, .share-qr-code").first().waitFor({ timeout: 30000 });
  mark("qr");
  await sleep(5000);
  await clickOn(page, ".share-btn", 700);
  await sleep(800);
  await clickOn(page, ".add-menu .tb-menu-toggle", 800);
  await sleep(500);
  await clickOn(page, ".camera-btn", 700);
  mark("camera");
  await page.waitForFunction(() => document.querySelector(".camera-item video")?.videoWidth > 0, null, { timeout: 30000 });
  await cursor(page, 1800, 1000, 600);
  await sleep(3500);
  mark("live");
  const before = (await items()).map((i) => i.id);
  await clickOn(page, ".camera-item .video-stop", 900);
  mark("snap");
  const photo = await waitFor(async () => (await items()).find((i) => i.kind === "image" && !i.camera && !before.includes(i.id)) ?? null, 60000, 1000);
  await sleep(2500);
  const psel = `img[data-image-id="${photo.id}"]`;
  await bring(page, psel, 160, 100, 1600, 0, 0);
  await sleep(1500);
  mark("photo");
  const p = await box(page, psel);
  await cursor(page, p.x + p.width * 0.12, p.y + p.height * 0.38, 1000);
  mark("box");
  await drag(page, { x: p.x + p.width * 0.66, y: p.y + p.height * 0.9 }, 1500);
  mark("boxed");
  await sleep(900);
  await clickOn(page, 'button:has-text("Look at my work")', 800);
  mark("look");
  await cursor(page, 1800, 1000, 700);
  const c = await waitFor(async () => {
    await answerAsks(page);
    const its = await items();
    const regs = its.filter((r) => r.kind === "region" && r.imageId === photo.id).map((r) => r.id);
    const cc = its.find((i) => i.kind === "card" && !i.hidden && regs.includes(i.parentId));
    return cc && cc.stage === "done" ? cc : null;
  }, 400000);
  mark("written");
  await sleep(1500);
  await bring(page, card(c.id), 820, 100, 1800, 0, 0);
  await sleep(7000);
  mark("end");
};


// 12. Retracing your steps: the clock, the steps in order, pointing at one, clicking one.
scenes["t12-timeline"] = async (page, mark) => {
  await open(page, 45);
  const first = (await items()).find((i) => i.kind === "card" && !i.hidden);
  await bring(page, card(first.id), 520, 110, 10, 0, 0);
  await sleep(1500);
  mark("start");
  await sleep(3000);
  await clickOn(page, ".edit-menu .tb-menu-toggle, .edit-menu", 900);
  await sleep(600);
  mark("edit");
  await clickOn(page, ".tl-toggle-list", 800);
  await page.locator(".tl-step").first().waitFor();
  mark("open");
  await sleep(2500);
  const rows = page.locator(".tl-step");
  const n = await rows.count();
  log("steps", n);
  // Down the list, pointing at a few, slowly.
  for (const k of [0, 1, Math.min(3, n - 1), Math.min(5, n - 1)]) {
    await over(page, `.tl-step >> nth=${k}`, 900, 0.4, 0.5);
    mark(`point${k}`);
    await sleep(1800);
  }
  // Click the second: the canvas goes there.
  await clickOn(page, ".tl-step >> nth=1", 800, 0.4, 0.5);
  mark("click");
  await sleep(4000);
  mark("end");
};


// 3. Guiding the exploration: a goal said first, then a question, answered through it (GOAL, QUESTION).
scenes["t03-lens"] = async (page, mark) => {
  await open(page, 100);
  await sleep(1000);
  mark("start");
  await sleep(1500);
  await clickOn(page, ".goals-btn", 900);
  await page.locator(".goals-panel").waitFor();
  await sleep(1200);
  await clickOn(page, ".goals-panel .goal-new", 800);
  mark("goal");
  await typeIn(page, process.env.GOAL, 18);
  await sleep(400);
  await page.keyboard.press("Enter");
  mark("goaled");
  await sleep(1800);
  await clickOn(page, ".start-box textarea, .start-box input", 900, 0.3);
  mark("ask");
  await typeIn(page, process.env.QUESTION, 18);
  await sleep(400);
  await page.keyboard.press("Enter");
  mark("asked");
  await cursor(page, 1800, 1000, 700);
  const c = await waitFor(async () => {
    const its = await items();
    for (const i of its) if (i.kind === "card" && i.stage === "asking") await call("post", `/api/canvases/${CID}/cards/${i.id}/answer`, { answer: "" });
    const a = its.find((i) => i.kind === "card" && !i.hidden && i.parentId && i.sem);
    return a && a.stage === "done" ? a : null;
  }, 400000);
  mark("written");
  await sleep(1500);
  await bring(page, card(c.id), 480, 90, 1600, 0, 0);
  await sleep(6000);
  mark("end");
};

// 13. Simple, then complete: the short answer first, the whole card written behind it.
scenes["t13-brief"] = async (page, mark) => {
  await open(page, 100);
  await sleep(1000);
  mark("start");
  await sleep(1500);
  await clickOn(page, ".start-box textarea, .start-box input", 900, 0.3);
  mark("ask");
  await typeIn(page, process.env.QUESTION ?? "Why does ice float?", 18);
  await sleep(400);
  await page.keyboard.press("Enter");
  mark("asked");
  await cursor(page, 1800, 1000, 700);
  const a = await waitFor(async () => {
    const its = await items();
    for (const i of its) if (i.kind === "card" && i.stage === "asking" && i.clarify && !i.clarify.answer) await call("post", `/api/canvases/${CID}/cards/${i.id}/answer`, { answer: "" });
    const c = its.find((i) => i.kind === "card" && !i.hidden && i.parentId && i.sem);
    return c && c.stage === "done" ? c : null;
  }, 400000, 1000);
  await sleep(800);
  await bring(page, card(a.id), 480, 90, 1400, 0, 0);
  mark("brief");
  // Read while the rest is written.
  await waitFor(async () => !(await items()).find((i) => i.id === a.id).expanding, 600000, 1000);
  mark("expanded");
  await sleep(1500);
  await clickOn(page, `${card(a.id)} button[role=tab]:has-text("Complete")`, 900);
  mark("complete");
  await sleep(2500);
  const b = await box(page, card(a.id));
  await glide(page, { x: 960, y: 700 }, { x: 960, y: 700 - Math.min(500, Math.max(0, b.height - 900)) }, 2500);
  await sleep(3000);
  mark("shapes");
  await bring(page, card(a.id), 480, 90, 1400, 0, 0);
  await sleep(600);
  await clickOn(page, `${card(a.id)} button[role=tab]:has-text("Simple")`, 900);
  mark("simple");
  await sleep(4000);
  mark("end");
};

// 14. Your glossary: Define on a word, its underline elsewhere, the Glossary across canvases.
scenes["t14-glossary"] = async (page, mark) => {
  await open(page, 100);
  const its = await items();
  const first = its.find((i) => i.kind === "card" && i.sem && !i.hidden && !i.parentId) ?? its.find((i) => i.kind === "card" && i.sem && !i.hidden);
  await bring(page, card(first.id), 120, 90, 10, 0, 0);
  await sleep(1500);
  const body = (await page.locator(`${card(first.id)} .brief-body`).count()) ? `${card(first.id)} .brief-body` : card(first.id);
  let word = null;
  for (const w of (process.env.WORDS ?? "eigenvalue|scalar").split("|")) if (await wordsAt(page, body, w)) { word = w; break; }
  log("word", word);
  mark("start");
  await sleep(2500);
  await selectWords(page, body, word);
  mark("selected");
  await sleep(900);
  await clickOn(page, `${card(first.id)} .descend-wrap button:has-text("Define")`, 700);
  mark("define");
  await cursor(page, 1800, 1000, 700);
  await page.locator(`${card(first.id)} .gloss-pop`).waitFor({ timeout: 30000 });
  await waitFor(async () => !(await page.locator(`${card(first.id)} .gloss-pop .spinner`).count()) && (await page.locator(`${card(first.id)} .gloss-pop`).innerText()).length > word.length + 20, 120000, 500);
  mark("defined");
  await sleep(5000);
  await page.keyboard.press("Escape");
  await sleep(800);
  // Underlined where it comes up: another card that says it.
  const other = (await items()).find((i) => i.kind === "card" && !i.hidden && i.id !== first.id && i.sem);
  if (other) {
    await bring(page, card(other.id), 820, 90, 1500, 0, 0);
    await sleep(1500);
    const g = page.locator(`${card(other.id)} .glossed[data-gloss="${word.toLowerCase()}"]`).first();
    if (await g.count()) {
      const gb = await g.boundingBox();
      await cursor(page, gb.x + gb.width / 2, gb.y + gb.height / 2, 900);
      mark("underlined");
      await sleep(3000);
    }
  }
  await clickOn(page, 'button:has-text("Glossary ·")', 900);
  mark("glossary");
  await page.locator(".glossary-panel").waitFor();
  await sleep(2500);
  const row = page.locator(".glossary-panel .glossary-row").nth(3);
  if (await row.count()) {
    const rb = await row.boundingBox();
    await cursor(page, rb.x + 80, rb.y + rb.height / 2, 1000);
    await sleep(1500);
    await glide(page, { x: rb.x, y: rb.y }, { x: rb.x, y: rb.y }, 10);
  }
  mark("others");
  await sleep(4000);
  mark("end");
};

// ---- the runner ----
const which = process.argv[2];
const name = process.env.NAME ?? which;
if (process.env.NEW) {
  CID = (await call("post", "/api/canvases", { name: process.env.NEW })).id;
  log("new", CID);
} else if (process.env.COPY === "1") {
  CID = (await call("post", `/api/canvases/${CID}/duplicate`)).id;
  log("copy", CID);
}
writeFileSync(`${DIR}takes/${name}.cid`, CID);
const ctx = await newCtx();
const page = await ctx.newPage();
const marks = {};
let t0 = 0;
const mark = async (m) => {
  if (!t0) {
    await page.evaluate(() => window.__tcgo());
    t0 = Date.now();
  }
  marks[m] = (Date.now() - t0) / 1000;
  log("mark", m, marks[m]);
};
try {
  await scenes[which](page, mark);
} catch (e) {
  console.error("scene failed:", e);
  throw e;
} finally {
  const v = page.video();
  await ctx.close();
  await browser.close();
  const raw = await v.path();
  renameSync(raw, `${DIR}takes/${name}.raw.webm`);
  writeFileSync(`${DIR}takes/${name}.marks.json`, JSON.stringify(marks, null, 1));
  const len = Math.max(...Object.values(marks)) + 0.5;
  execFileSync("python3", [`${DIR}retime.py`, `${DIR}takes/${name}.raw.webm`, `${DIR}takes/${name}.webm`, String(len)], { stdio: "inherit" });
}
