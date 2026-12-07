// The app's drawing vocabulary, for hand-drawn mockups: boxes holding the idea itself, category tags,
// story arrows (one thing leads to the next), a fork, a Y (parts into one), vs (set against each other),
// fact arrows (beside it). No word sits on a line: the shape says what the connection is.
const LINE = '#1f3b63', STORY = '#4a7fc1', ACC = '#2f5fb3';
const C = { why: '#4a7fc1', what: '#5d4a8a', parts: '#2f7d78', here: '#5a6b85', myth: '#b5452f', fact: '#2f7d78', keep: '#b07a1f' };
let S = '';
const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const T = (x, y, t, o = {}) => `<text x="${x}" y="${y}" style="font-size:${o.size || 14}px;font-weight:${o.w || 400};fill:${o.c || '#1d1d1b'};${o.i ? 'font-style:italic;' : ''}" ${o.a ? `text-anchor="${o.a}"` : ''}>${esc(t)}</text>`;
function wrap(t, n) {
  return String(t).split(' ').reduce((ls, w) => {
    if (ls.length && (ls[ls.length - 1] + ' ' + w).length <= n) ls[ls.length - 1] += ' ' + w;
    else ls.push(w);
    return ls;
  }, []);
}
function tag(x, y, t, c) {
  const w = t.length * 8 + 20;
  S += `<rect x="${x}" y="${y}" width="${w}" height="26" fill="${c}"/>` + T(x + 10, y + 18, t, { c: '#fff', w: 700, size: 13.5 });
  return w;
}
/** A box: its name, then what it says, wrapped to its width. o.edge colors its left edge; o.h fixes its height. */
function box(x, y, w, name, says = '', o = {}) {
  const per = Math.floor((w - 24) / 6.9);
  const lines = says ? wrap(says, per) : [];
  const nameLines = wrap(name, Math.floor((w - 24) / 7.9));
  const h = o.h || 18 + nameLines.length * 18 + lines.length * 16.5 + (o.when ? 18 : 0) + 6;
  S += `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="${o.fill || '#fff'}" stroke="${o.stroke || '#bdb9ad'}" stroke-width="${o.sw || 1.3}" ${o.dash ? 'stroke-dasharray="6 4"' : ''}/>`;
  if (o.edge) S += `<rect x="${x}" y="${y}" width="5" height="${h}" fill="${o.edge}"/>`;
  let ty = y + 20;
  if (o.when) (S += T(x + 12, ty, o.when, { size: 11.5, w: 700, c: o.edge || '#6b6a64' })), (ty += 18);
  nameLines.forEach((l) => ((S += T(x + 12, ty, l, { w: 700, size: o.nameSize || 14 })), (ty += 18)));
  lines.forEach((l) => ((S += T(x + 12, ty - 1, l, { size: 12.5, c: '#55544e' })), (ty += 16.5)));
  return h;
}
const thick = (d, c = LINE, w = 2.6) => (S += `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round"/>`);
const thin = (d, c = LINE) => (S += `<path d="${d}" fill="none" stroke="${c}" stroke-width="1.4"/>`);
const head = (x, y, c = LINE, rot = 0) => (S += `<path d="M-6 -9 L6 -9 L0 0 Z" transform="translate(${x} ${y}) rotate(${rot})" fill="${c}"/>`);
const SHAPE = [[0, 7], [26, 7], [26, 0], [40, 12], [26, 24], [26, 17], [0, 17]];
const poly = (f, c = STORY) => (S += `<polygon points="${SHAPE.map(([a, b]) => f(a, b)).join(' ')}" fill="${c}" stroke="${LINE}" stroke-width="1"/>`);
/** One thing leads to the next: a story arrow, right or down. */
const storyR = (x0, y, x1, c) => poly((a, b) => `${x0 + (a * (x1 - x0)) / 40},${y - 12 + b}`, c);
const storyD = (x, y0, y1, c) => poly((a, b) => `${x - 12 + b},${y0 + (a * (y1 - y0)) / 40}`, c);
const storyU = (x, y0, y1, c) => poly((a, b) => `${x - 12 + b},${y0 - (a * (y0 - y1)) / 40}`, c);
/** Set against each other: vs, in a ring between two things. */
function vs(x, y) {
  S += `<circle cx="${x}" cy="${y}" r="17" fill="#fff" stroke="${LINE}" stroke-width="1.4"/>` + T(x, y + 5, 'vs', { w: 700, a: 'middle', c: LINE });
}
/** A connection that isn't there: a line broken in the middle, its two ends capped. */
function broken(x0, y, x1) {
  const m = (x0 + x1) / 2;
  thick(`M${x0} ${y} H${m - 14}`, '#8a877d', 2.2);
  thick(`M${m + 14} ${y} H${x1}`, '#8a877d', 2.2);
  thick(`M${m - 14} ${y - 9} V${y + 9}`, '#8a877d', 2.2);
  thick(`M${m + 14} ${y - 9} V${y + 9}`, '#8a877d', 2.2);
}
/** Parts into one thing: a Y from each part's bottom center to the joint, then down. */
function Y(xs, y0, jx, jy, y1) {
  xs.forEach((x) => thin(`M${x} ${y0} L${jx} ${jy}`));
  thin(`M${jx} ${jy} V${y1 - 8}`);
  head(jx, y1);
}
/** Two ways from one thing: a fork from (x, y) bending into each way's top. */
function fork(x, y, ways, wy) {
  thick(`M${x} ${y} V${y + 16}`);
  ways.forEach((mx) => {
    thin(`M${x} ${y + 16} C${x} ${y + 40}, ${mx} ${y + 28}, ${mx} ${wy - 9}`);
    head(mx, wy);
  });
}
/** Beside it: a fact arrow into a box. */
function factArrow(x, y) {
  thin(`M${x} ${y} H${x + 10}`);
  S += `<path d="M0 -6 L9 0 L0 6 Z" transform="translate(${x + 12} ${y})" fill="${LINE}"/>`;
}
function draw(id, w, h) {
  document.getElementById(id).setAttribute('viewBox', `0 0 ${w} ${h}`);
  document.getElementById(id).innerHTML = `<defs><pattern id="dots" width="24" height="24" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="1" fill="#d6d3ca"/></pattern></defs><rect width="${w}" height="${h}" fill="url(#dots)"/>` + S;
}
