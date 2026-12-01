// The locked box a playground's picture is drawn in (docs/PLAYGROUND.md).
//
// A view's script is written by the model, so it runs where it can do nothing but draw:
// - a sandboxed frame with scripts only: no same-origin (so no cookies, storage or page), no forms,
//   no pop-ups, no navigation of the page;
// - a content policy inside it that allows no network at all (no fetch, images, fonts or imports);
// - and inside that, a worker, so a script that loops forever is stopped without freezing Saseo.
// The page sends it the knobs' values and colors; it sends back only readout lines, a request to
// change a knob, or an error.

/** What the box's script gets, besides its own canvas: written for the model, in the prompt. */
export const HELPERS_DOC = `Your script is the body of a function draw(k, g), run again whenever a knob changes.
k holds the knobs' values by id (numbers; a switch is true/false; a choice is its option text).
g is the drawing kit, on a canvas g.w wide and g.h high (CSS pixels, y downward). Colors: g.color.text, .muted,
.grid, .bg, .accent, .good, .bad, and g.color.series[0..5] for curves. Every option object is optional.
- g.clear()
- g.text(s, x, y, {color, size, align: "left"|"center"|"right", baseline: "top"|"middle"|"bottom", bold})
- g.line(x1, y1, x2, y2, {color, width, dash: [4, 4]}); g.arrow(x1, y1, x2, y2, {color, width, head})
- g.circle(x, y, r, {fill, stroke, width}); g.rect(x, y, w, h, {fill, stroke, width})
- g.path([[x, y], ...], {color, width, fill, close, dash})
- const P = g.axes({x: [min, max], y: [min, max], xLabel, yLabel, equal: false, grid: true}) draws axes and returns a
  plot in data coordinates: P.X(x) and P.Y(y) give pixels; P.fn(f, {color, width, from, to}) draws y = f(x);
  P.path(points, opts), P.line(x1, y1, x2, y2, opts), P.arrow(...), P.dot(x, y, {color, r, label}),
  P.points(points, {color, r}), P.text(s, x, y, opts), P.vline(x, opts), P.hline(y, opts), P.toData(px, py).
- g.say(label, value, unit) adds a line under the picture ("Odd land masses", 4); numbers are rounded for you.
- g.set(id, value) turns a knob (for a picture you click: a bridge clicked on switches it).
- g.onPointer((x, y, kind) => ...) for kind "down", "move" (only while pressed) and "up", in canvas pixels.
- g.loop((t, dt) => ...) runs every frame for motion (t and dt in seconds); call g.clear() and redraw inside it.
- g.fmt(n, digits) formats a number; g.range(a, b, n) gives n evenly spaced numbers from a to b.
Plain JavaScript and Math only: no fetch, no DOM, no imports, no timers (use g.loop). Keep each frame quick:
the box stops a script that takes more than a second. Label what you draw, and draw only what is true.`;

/** The helpers, run inside the worker. Kept as source text: it never runs on the page itself. */
const KIT = String.raw`
let canvas, ctx, W = 0, H = 0, DPR = 1, color = {}, said = [], pointerFn = null, loopFn = null, raf = 0, last = 0, start = 0;
const fmt = (n, d = 3) => {
  if (typeof n !== "number") return String(n);
  if (!Number.isFinite(n)) return n > 0 ? "∞" : n < 0 ? "−∞" : "undefined";
  if (n !== 0 && (Math.abs(n) >= 1e6 || Math.abs(n) < 1e-3)) return n.toExponential(Math.max(0, d - 1)).replace("-", "−");
  return String(Number(n.toFixed(d))).replace("-", "−");
};
const st = (o = {}) => {
  ctx.strokeStyle = o.color || o.stroke || color.text;
  ctx.fillStyle = o.fill || o.color || color.text;
  ctx.lineWidth = o.width || 1.5;
  ctx.setLineDash(o.dash || []);
};
const g = {
  get w() { return W; }, get h() { return H; }, get ctx() { return ctx; }, get color() { return color; },
  fmt, range: (a, b, n) => Array.from({ length: n }, (_, i) => a + ((b - a) * i) / Math.max(1, n - 1)),
  clear() { ctx.setTransform(DPR, 0, 0, DPR, 0, 0); ctx.clearRect(0, 0, W, H); },
  text(s, x, y, o = {}) {
    ctx.fillStyle = o.color || color.text;
    ctx.font = (o.bold ? "600 " : "") + (o.size || 13) + "px system-ui, sans-serif";
    ctx.textAlign = o.align || "left"; ctx.textBaseline = o.baseline || "alphabetic";
    ctx.fillText(String(s), x, y);
  },
  line(x1, y1, x2, y2, o = {}) { st(o); ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); },
  arrow(x1, y1, x2, y2, o = {}) {
    g.line(x1, y1, x2, y2, o);
    const a = Math.atan2(y2 - y1, x2 - x1), h = o.head || 9;
    st({ ...o, dash: [] }); ctx.beginPath(); ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - h * Math.cos(a - 0.4), y2 - h * Math.sin(a - 0.4)); ctx.lineTo(x2 - h * Math.cos(a + 0.4), y2 - h * Math.sin(a + 0.4));
    ctx.closePath(); ctx.fillStyle = o.color || color.text; ctx.fill();
  },
  circle(x, y, r, o = {}) {
    ctx.beginPath(); ctx.arc(x, y, Math.max(0, r), 0, Math.PI * 2);
    if (o.fill) { ctx.fillStyle = o.fill; ctx.fill(); }
    if (o.stroke || !o.fill) { st({ color: o.stroke || color.text, width: o.width }); ctx.stroke(); }
  },
  rect(x, y, w, h, o = {}) {
    if (o.fill) { ctx.fillStyle = o.fill; ctx.fillRect(x, y, w, h); }
    if (o.stroke || !o.fill) { st({ color: o.stroke || color.text, width: o.width }); ctx.strokeRect(x, y, w, h); }
  },
  path(pts, o = {}) {
    st(o); ctx.beginPath(); let pen = false;
    for (const p of pts) {
      if (!p || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) { pen = false; continue; }
      if (pen) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]);
      pen = true;
    }
    if (o.close) ctx.closePath();
    if (o.fill) { ctx.fillStyle = o.fill; ctx.fill(); }
    if (o.color || !o.fill) ctx.stroke();
  },
  axes(o = {}) {
    const pad = { l: 44, r: 12, t: 12, b: 34 };
    const [x0, x1] = o.x || [-10, 10], [y0, y1] = o.y || [-10, 10];
    let pw = W - pad.l - pad.r, ph = H - pad.t - pad.b;
    if (o.equal) {
      // Same scale both ways: the plot keeps its ranges and shrinks to fit, centered.
      const s = Math.min(pw / (x1 - x0), ph / (y1 - y0));
      pad.l += (pw - (x1 - x0) * s) / 2; pw = (x1 - x0) * s;
      pad.t += (ph - (y1 - y0) * s) / 2; ph = (y1 - y0) * s;
    }
    const X = (x) => pad.l + ((x - x0) / (x1 - x0)) * pw, Y = (y) => pad.t + (1 - (y - y0) / (y1 - y0)) * ph;
    const ticks = (a, b) => {
      const step = Math.pow(10, Math.floor(Math.log10((b - a) / 5))), m = (b - a) / step > 25 ? 5 : (b - a) / step > 10 ? 2 : 1;
      const s = step * m, out = [];
      for (let v = Math.ceil(a / s) * s; v <= b + 1e-9; v += s) out.push(Math.abs(v) < s / 1e6 ? 0 : v);
      return out;
    };
    for (const v of ticks(x0, x1)) {
      if (o.grid !== false) g.line(X(v), pad.t, X(v), pad.t + ph, { color: color.grid, width: 1 });
      g.text(fmt(v, 2), X(v), pad.t + ph + 14, { color: color.muted, size: 11, align: "center" });
    }
    for (const v of ticks(y0, y1)) {
      if (o.grid !== false) g.line(pad.l, Y(v), pad.l + pw, Y(v), { color: color.grid, width: 1 });
      g.text(fmt(v, 2), pad.l - 6, Y(v), { color: color.muted, size: 11, align: "right", baseline: "middle" });
    }
    if (x0 <= 0 && x1 >= 0) g.line(X(0), pad.t, X(0), pad.t + ph, { color: color.muted, width: 1 });
    if (y0 <= 0 && y1 >= 0) g.line(pad.l, Y(0), pad.l + pw, Y(0), { color: color.muted, width: 1 });
    if (o.xLabel) g.text(o.xLabel, pad.l + pw, pad.t + ph + 28, { color: color.muted, size: 12, align: "right" });
    if (o.yLabel) g.text(o.yLabel, pad.l + 4, pad.t + 12, { color: color.muted, size: 12 });
    const clip = (f) => { ctx.save(); ctx.beginPath(); ctx.rect(pad.l, pad.t, pw, ph); ctx.clip(); f(); ctx.restore(); };
    const P = {
      X, Y, toData: (px, py) => [x0 + ((px - pad.l) / pw) * (x1 - x0), y0 + (1 - (py - pad.t) / ph) * (y1 - y0)],
      fn(f, op = {}) {
        const a = op.from ?? x0, b = op.to ?? x1, n = Math.max(200, Math.round(pw * 1.5)), pts = [];
        for (let i = 0; i <= n; i++) {
          const x = a + ((b - a) * i) / n; let y; try { y = f(x); } catch { y = NaN; }
          // A jump off the chart (an asymptote) breaks the line rather than joining across it.
          pts.push(Number.isFinite(y) && Math.abs(Y(y)) < 1e5 ? [X(x), Y(y)] : null);
        }
        clip(() => g.path(pts, { color: color.series[0], width: 2, ...op }));
      },
      path(pts, op = {}) { clip(() => g.path(pts.map((p) => (p ? [X(p[0]), Y(p[1])] : null)), op)); },
      line(a, b, c, d, op = {}) { clip(() => g.line(X(a), Y(b), X(c), Y(d), op)); },
      arrow(a, b, c, d, op = {}) { g.arrow(X(a), Y(b), X(c), Y(d), op); },
      dot(x, y, op = {}) {
        g.circle(X(x), Y(y), op.r || 4, { fill: op.color || color.accent });
        if (op.label) g.text(op.label, X(x) + 7, Y(y) - 7, { color: op.color || color.text, size: 12 });
      },
      points(pts, op = {}) { clip(() => { ctx.fillStyle = op.color || color.series[0]; const r = op.r || 1.5; for (const p of pts) ctx.fillRect(X(p[0]) - r / 2, Y(p[1]) - r / 2, r, r); }); },
      text(s, x, y, op = {}) { g.text(s, X(x), Y(y), op); },
      vline(x, op = {}) { g.line(X(x), pad.t, X(x), pad.t + ph, { color: color.accent, dash: [4, 4], ...op }); },
      hline(y, op = {}) { g.line(pad.l, Y(y), pad.l + pw, Y(y), { color: color.accent, dash: [4, 4], ...op }); },
    };
    return P;
  },
  say(label, value, unit) { said.push({ label: String(label), value: typeof value === "number" ? fmt(value) : String(value), unit: unit ? String(unit) : undefined }); },
  set(id, value) { postMessage({ type: "set", id: String(id), value }); },
  onPointer(fn) { pointerFn = fn; },
  loop(fn) { loopFn = fn; start = performance.now(); last = start; cancelAnimationFrame(raf); raf = requestAnimationFrame(frame); },
};
function frame(now) {
  if (!loopFn) return;
  postMessage({ type: "busy" });
  try { loopFn((now - start) / 1000, (now - last) / 1000); } catch (err) { loopFn = null; postMessage({ type: "error", message: String(err && err.message || err) }); return; }
  last = now; postMessage({ type: "tick" });
  raf = requestAnimationFrame(frame);
}
function run(k) {
  said = []; pointerFn = null; loopFn = null; cancelAnimationFrame(raf);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0); ctx.clearRect(0, 0, W, H);
  try { __draw(k, g); postMessage({ type: "done", said }); }
  catch (err) { postMessage({ type: "error", message: String(err && err.message || err) }); }
}
let knobs = {};
onmessage = (e) => {
  const m = e.data;
  if (m.type === "init") { canvas = m.canvas; ctx = canvas.getContext("2d"); knobs = m.knobs || {}; }
  if (m.type === "init" || m.type === "size") { W = m.w; H = m.h; DPR = m.dpr; canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR); color = m.color || color; }
  if (m.type === "knobs") knobs = m.knobs;
  if (m.type === "pointer") { if (pointerFn) try { pointerFn(m.x, m.y, m.kind); } catch (err) { postMessage({ type: "error", message: String(err && err.message || err) }); } return; }
  if (canvas && W) run(knobs);
};
`;

/** The frame's own page: it starts the worker, passes messages through, and stops a stuck script. */
const FRAME = String.raw`<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' blob:; worker-src blob:; style-src 'unsafe-inline'">
<style>html,body{margin:0;padding:0;background:transparent;overflow:hidden}canvas{display:block;width:100%;touch-action:none}</style>
</head><body><canvas id="c"></canvas><script>
const up = (m) => parent.postMessage(m, "*");
const cv = document.getElementById("c");
let worker = null, busy = 0, dead = false, size = null;
const watch = setInterval(() => {
  if (!dead && busy && Date.now() - busy > 1200) { dead = true; worker && worker.terminate(); up({ type: "error", message: "The picture took too long to draw, so it was stopped.", stopped: true }); }
}, 250);
function start(src, knobs) {
  try { worker = new Worker(URL.createObjectURL(new Blob([src], { type: "text/javascript" }))); }
  catch (err) { up({ type: "error", message: "This browser can't open the drawing box.", stopped: true }); dead = true; return; }
  // Only time spent drawing counts: a frame that starts and doesn't finish within the limit is stuck.
  worker.onmessage = (e) => { const m = e.data; if (m.type === "busy") { busy = Date.now(); return; } if (m.type === "tick") { busy = 0; return; } if (m.type === "done" || m.type === "error") busy = 0; up(m); };
  worker.onerror = (e) => { busy = 0; e.preventDefault(); up({ type: "error", message: e.message || "The picture's script failed." }); };
  const off = cv.transferControlToOffscreen();
  worker.postMessage({ type: "init", canvas: off, knobs, ...size }, [off]);
}
const pos = (e) => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
let pressed = false;
cv.addEventListener("pointerdown", (e) => { pressed = true; cv.setPointerCapture(e.pointerId); worker && !dead && worker.postMessage({ type: "pointer", kind: "down", ...pos(e) }); });
cv.addEventListener("pointermove", (e) => { if (pressed && worker && !dead) worker.postMessage({ type: "pointer", kind: "move", ...pos(e) }); });
cv.addEventListener("pointerup", (e) => { pressed = false; worker && !dead && worker.postMessage({ type: "pointer", kind: "up", ...pos(e) }); });
addEventListener("message", (e) => {
  if (e.source !== parent) return;
  const m = e.data;
  if (m.type === "start") { size = { w: m.w, h: m.h, dpr: m.dpr, color: m.color }; cv.style.height = m.h + "px"; start(m.src, m.knobs); busy = Date.now(); return; }
  if (dead || !worker) return;
  if (m.type === "size") { cv.style.height = m.h + "px"; worker.postMessage({ type: "size", w: m.w, h: m.h, dpr: m.dpr, color: m.color }); busy = Date.now(); }
  if (m.type === "knobs") { worker.postMessage({ type: "knobs", knobs: m.knobs }); busy = Date.now(); }
});
up({ type: "ready" });
</script></body></html>`;

export const boxPage = FRAME;

/** The worker's whole source: the kit, then the model's script as the body of draw(k, g). */
export const workerSource = (script: string) => `${KIT}\nfunction __draw(k, g) {\n${script}\n}\n`;
