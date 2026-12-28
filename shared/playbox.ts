// The locked box a playground's picture is drawn in (docs/PLAYGROUND.md).
//
// A view's script is written by the model, so it runs where it can do nothing but draw: a sandboxed
// frame with scripts only (no same-origin, so no cookies, storage or page), whose content policy
// allows no network except the two drawing libraries, served by Saseo itself. The script draws
// with libraries the model already knows: JSXGraph for math, D3 for graphs and trees, or a canvas.
// The frame reports in every half second; one that goes quiet is stuck, and the page removes it
// (in Chrome the frame runs in its own process, so that ends the script without freezing Saseo).

export const VENDOR = { jsxgraph: "/vendor/jsxgraphcore-1.14.3.js", jsxgraphCss: "/vendor/jsxgraph-1.14.3.css", d3: "/vendor/d3-7.9.2.min.js" };

/** What the box's script gets: written for the model, in the prompt. */
export const HELPERS_DOC = `Your script is the body of a function called with (k, kit). k holds the knobs' values by id, and always the
current ones (numbers; a switch is true/false; a choice is its option text). Draw into the box, kit.w wide and kit.h high,
with whichever fits best:
- JSXGraph (kit.JXG), for math. const board = kit.board({boundingbox: [xmin, ymax, xmax, ymin], axis: true, grid: false})
  gives a JSXGraph board filling the box. Then board.create("functiongraph", [x => k.amp * Math.sin(k.freq * x)]), "point", "line", "segment",
  "arrow", "circle", "polygon", "curve", "text", "glider", "slopefield", "vectorfield" and the rest, as usual. Coordinates and
  attributes may be functions, so elements follow the knobs: board.create("point", [() => k.x0, 0], {name: "P"}).
  board.create(type, parents, attributes): parents is always a list, with the attributes after it as their own argument;
  an entry in the list may be a function (giving a number, or words for a "text"), never the whole list one function.
  A "functiongraph" takes the formula itself: [x => ...].
  A "line", "segment" or "arrow" joins two points, each a point or an [x, y] pair: [[x1, y1], [x2, y2]], never four numbers;
  a "circle" is a center (a point or an [x, y] pair) and a radius: [[x, y], r], never three numbers.
- D3 (kit.d3), for graphs, trees, networks and data. const svg = kit.svg() gives an <svg> filling the box, as a d3 selection.
  d3.forceSimulation, d3.tree, d3.hierarchy, scales and axes work as usual.
- Or a plain canvas: const ctx = kit.canvas() gives a 2D context filling the box.
Colors that suit the page (light or dark): kit.color.text, .muted, .grid, .accent, .good, .bad, and kit.color.series[0] to [5].
To follow the knobs smoothly, return a function: it's called each time a knob changes instead of running the whole script
again (for a JSXGraph board whose elements read k inside functions: return () => board.update()). If you return nothing,
the whole script runs again on every change.
- kit.say(label, value, unit) shows a number or a short line under the picture. Call it in the script, or in the returned
  function so it follows the knobs. Numbers are rounded for you.
- kit.set(id, value) turns a knob: when dragging or clicking in the picture should change it.
- kit.loop((t, dt) => ...) runs every frame, for motion (t and dt in seconds).
- kit.fmt(n, digits) formats a number; kit.range(a, b, n) gives n evenly spaced numbers from a to b.
Nothing outside the box: no network, no storage, no other page. Label what you draw, and draw only what is true.`;

/** The frame's page. `origin` is Saseo's own, the one place the libraries may come from. */
export function boxPage(origin: string): string {
  const src = (p: string) => `${origin}${p}`;
  return String.raw`<!doctype html><html><head><meta charset="utf-8">
<meta name="color-scheme" content="light dark">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' ${src("/vendor/")}; style-src 'unsafe-inline' ${src("/vendor/")}; img-src data: blob:; font-src data:">
<link rel="stylesheet" href="${src(VENDOR.jsxgraphCss)}">
<style>:root{color-scheme:light dark}html,body{margin:0;padding:0;background:transparent;overflow:hidden;font:13px system-ui,sans-serif}#pic{position:relative}#pic>*{display:block}.jxgbox{border:0!important;border-radius:0;background:transparent!important}.JXGtext,.JXGinfobox{font-family:system-ui,sans-serif!important}</style>
<script src="${src(VENDOR.jsxgraph)}"></script>
<script src="${src(VENDOR.d3)}"></script>
</head><body><div id="pic"></div><script>` + FRAME_SCRIPT + `</script></body></html>`;
}

const FRAME_SCRIPT = String.raw`
const up = (m) => parent.postMessage(m, "*");
const pic = document.getElementById("pic");
let W = 0, H = 0, color = {}, fn = null, update = null, said = [], boards = [], raf = 0, loopFn = null, n = 0;
const k = {};
const fmt = (x, d = 3) => {
  if (typeof x !== "number") return String(x);
  if (!Number.isFinite(x)) return x > 0 ? "∞" : x < 0 ? "−∞" : "undefined";
  if (x !== 0 && (Math.abs(x) >= 1e6 || Math.abs(x) < 1e-3)) return x.toExponential(Math.max(0, d - 1)).replace("-", "−");
  return String(Number(x.toFixed(d))).replace("-", "−");
};
const fill = (el) => { el.style.width = W + "px"; el.style.height = H + "px"; pic.appendChild(el); return el; };
const kit = {
  get w() { return W; }, get h() { return H; }, get color() { return color; }, get el() { return pic; },
  JXG: window.JXG, d3: window.d3, fmt,
  range: (a, b, m) => Array.from({ length: m }, (_, i) => a + ((b - a) * i) / Math.max(1, m - 1)),
  board(o = {}) {
    const div = fill(document.createElement("div"));
    div.id = "board" + ++n; div.className = "jxgbox";
    const b = JXG.JSXGraph.initBoard(div.id, { boundingbox: [-10, 10, 10, -10], axis: true, showCopyright: false, showNavigation: false,
      pan: { enabled: false }, zoom: { enabled: false, wheel: false }, ...o });
    // A settings object written as the last of an element's parents (create("segment", [p, q, {dash: 2}]))
    // belongs after them: moved there, rather than failing the whole picture over it.
    const create = b.create.bind(b);
    const plain = (x) => x !== null && typeof x === "object" && !Array.isArray(x) && Object.getPrototypeOf(x) === Object.prototype;
    b.create = (type, parents, attrs) => {
      // The whole list of parents given as one function (create("text", () => [x, y, words])): one
      // function per parent instead, each reading its place in the list.
      if (typeof parents === "function") {
        const all = parents;
        const first = all();
        if (Array.isArray(first)) parents = first.map((_, i) => () => all()[i]);
      }
      // A graph's formula wrapped in one function too many ([() => f] for [f]): unwrapped.
      if ((type === "functiongraph" || type === "curve") && Array.isArray(parents) && typeof parents[0] === "function" && parents[0].length === 0) {
        let inner;
        try { inner = parents[0](); } catch {}
        if (typeof inner === "function") { const outer = parents[0]; parents = [(x) => outer()(x), ...parents.slice(1)]; }
      }
      if (Array.isArray(parents) && parents.length > 1 && plain(parents[parents.length - 1])) {
        const extra = parents[parents.length - 1];
        parents = parents.slice(0, -1);
        attrs = { ...extra, ...(attrs || {}) };
      }
      return create(type, parents, attrs);
    };
    boards.push(b);
    return b;
  },
  svg() { return d3.select(pic).append("svg").attr("width", W).attr("height", H).attr("viewBox", "0 0 " + W + " " + H).style("font", "13px system-ui, sans-serif"); },
  canvas() {
    const c = fill(document.createElement("canvas")), dpr = devicePixelRatio || 1;
    c.width = Math.round(W * dpr); c.height = Math.round(H * dpr);
    const ctx = c.getContext("2d"); ctx.scale(dpr, dpr); return ctx;
  },
  say(label, value, unit) { said.push({ label: String(label), value: typeof value === "number" ? fmt(value) : String(value), unit: unit ? String(unit) : undefined }); },
  set(id, value) { up({ type: "set", id: String(id), value }); },
  loop(f) { loopFn = f; const start = performance.now(); let last = start; cancelAnimationFrame(raf);
    const step = (now) => { if (loopFn !== f) return; try { f((now - start) / 1000, (now - last) / 1000); } catch (err) { fail(err); return; } last = now; raf = requestAnimationFrame(step); };
    raf = requestAnimationFrame(step); },
};
const fail = (err) => up({ type: "error", message: String((err && err.message) || err).slice(0, 300) });
function theme() {
  if (!window.JXG) return;
  const O = JXG.Options;
  O.text.strokeColor = color.text; O.label.strokeColor = color.text;
  O.axis.strokeColor = color.muted; O.axis.highlightStrokeColor = color.muted;
  O.ticks.strokeColor = color.grid; O.ticks.label = { ...(O.ticks.label || {}), strokeColor: color.muted };
  O.grid.strokeColor = color.grid;
  O.functiongraph.strokeColor = color.series[0]; O.curve.strokeColor = color.series[0];
  O.point.fillColor = color.accent; O.point.strokeColor = color.accent;
}
// A drawing that runs past the box (a model's script often lays out more than it measured): its whole shown, scaled
// down to fit, rather than cut off at the edge. Only an <svg> can say how far it reaches.
function fit() {
  for (const svg of pic.querySelectorAll(":scope > svg")) {
    let b;
    try { b = svg.getBBox(); } catch { continue; }
    if (!b || !b.width || !b.height) continue;
    if (!svg.dataset.box) svg.dataset.box = svg.getAttribute("viewBox") || ("0 0 " + W + " " + H);
    const [vx, vy, vw, vh] = svg.dataset.box.split(/[\s,]+/).map(Number);
    const pad = 6;
    const x0 = Math.min(vx, b.x - pad), y0 = Math.min(vy, b.y - pad);
    const x1 = Math.max(vx + vw, b.x + b.width + pad), y1 = Math.max(vy + vh, b.y + b.height + pad);
    const out = x0 < vx || y0 < vy || x1 > vx + vw || y1 > vy + vh;
    svg.setAttribute("viewBox", out ? [x0, y0, x1 - x0, y1 - y0].join(" ") : svg.dataset.box);
  }
}
function full() {
  cancelAnimationFrame(raf); loopFn = null;
  for (const b of boards) try { JXG.JSXGraph.freeBoard(b); } catch {}
  boards = []; pic.innerHTML = ""; said = []; update = null;
  try { const r = fn(k, kit); if (typeof r === "function") update = r; fit(); up({ type: "done", said }); } catch (err) { fail(err); }
}
function follow() {
  if (!update) return full();
  said = [];
  try { update(k); fit(); up({ type: "done", said }); } catch (err) { fail(err); }
}
setInterval(() => up({ type: "alive" }), 500);
addEventListener("message", (e) => {
  if (e.source !== parent) return;
  const m = e.data;
  if (m.knobs) Object.assign(k, m.knobs);
  if (m.type === "start") {
    W = m.w; H = m.h; color = m.color || {}; theme();
    try { fn = new Function("k", "kit", m.script); } catch (err) { fail(err); return; }
    full();
  } else if (m.type === "size" && fn) { W = m.w; H = m.h; full(); }
  else if (m.type === "knobs" && fn) follow();
});
// A scroll over the picture that the picture doesn't use itself is the canvas's: passed up, so ctrl+scroll zooms the
// canvas and a plain one pans it, as anywhere else (not the browser zooming the page).
addEventListener("wheel", (e) => {
  if (e.defaultPrevented) return;
  e.preventDefault();
  up({ type: "wheel", deltaX: e.deltaX, deltaY: e.deltaY, ctrlKey: e.ctrlKey, metaKey: e.metaKey, shiftKey: e.shiftKey, x: e.clientX, y: e.clientY });
}, { passive: false });
up({ type: "ready", libraries: Boolean(window.JXG && window.d3) });
`;
