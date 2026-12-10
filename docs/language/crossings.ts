// Counts, for every saved map in a folder of spellings, the pairs of drawn lines that cross and the lines that
// run through a box, as the renderer lays them out. A measure for any layout design: both should be zero.
// Run: npx tsx docs/language/crossings.ts <folder of spelling .json files>
import { readFileSync, readdirSync } from "node:fs";
import { layoutSpelling } from "../../shared/spelling.ts";
const dir = process.argv[2];
type P = { x: number; y: number };
// Sample a path's d (M/L/H/V/Q/C) into polyline points.
function pts(d: string): P[][] {
  const t = d.match(/[MLHVQC]|-?[\d.]+/g)!; const out: P[][] = []; let cur: P[] = []; let x = 0, y = 0, i = 0, cmd = "";
  const n = () => +t[i++];
  while (i < t.length) {
    if (/[A-Z]/.test(t[i])) cmd = t[i++];
    if (cmd === "M") { if (cur.length > 1) out.push(cur); x = n(); y = n(); cur = [{ x, y }]; }
    else if (cmd === "L") { x = n(); y = n(); cur.push({ x, y }); }
    else if (cmd === "H") { x = n(); cur.push({ x, y }); }
    else if (cmd === "V") { y = n(); cur.push({ x, y }); }
    else if (cmd === "Q") { const a = { x: n(), y: n() }, b = { x: n(), y: n() }, s = { x, y }; for (let k = 1; k <= 8; k++) { const u = k / 8; cur.push({ x: (1-u)**2*s.x + 2*(1-u)*u*a.x + u*u*b.x, y: (1-u)**2*s.y + 2*(1-u)*u*a.y + u*u*b.y }); } x = b.x; y = b.y; }
    else if (cmd === "C") { const a = { x: n(), y: n() }, b = { x: n(), y: n() }, c = { x: n(), y: n() }, s = { x, y }; for (let k = 1; k <= 12; k++) { const u = k / 12, v = 1 - u; cur.push({ x: v**3*s.x + 3*v*v*u*a.x + 3*v*u*u*b.x + u**3*c.x, y: v**3*s.y + 3*v*v*u*a.y + 3*v*u*u*b.y + u**3*c.y }); } x = c.x; y = c.y; }
    else i++;
  }
  if (cur.length > 1) out.push(cur);
  return out;
}
const cross = (a: P, b: P, c: P, d: P) => {
  const o = (p: P, q: P, r: P) => Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x));
  return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0;
};
const rows: [string, number, number, number][] = [];
for (const f of readdirSync(dir)) {
  let s: any; try { s = JSON.parse(readFileSync(`${dir}/${f}`, "utf8")); s = s.spelling ?? s; } catch { continue; }
  if (!s?.letters) continue;
  const d = layoutSpelling({ glance: "", carry: [], ...s }, () => 90, () => 20);
  const lines = d.paths.filter((p) => !p.grey).map((p) => pts(p.d));
  let n = 0, thru = 0;
  for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length; j++) {
    let hit = false;
    for (const A of lines[i]) for (const B of lines[j]) for (let a = 1; a < A.length && !hit; a++) for (let b = 1; b < B.length && !hit; b++) if (cross(A[a-1], A[a], B[b-1], B[b])) hit = true;
    if (hit) n++;
  }
  for (const L of lines) for (const A of L) for (const p of A) for (const b of d.nodes) if (p.x > b.x + 4 && p.x < b.x + b.w - 4 && p.y > b.y + 4 && p.y < b.y + b.h - 4) { thru++; break; }
  rows.push([s.nodes.find((x: any) => x)?.name ?? f, n, thru, d.nodes.length]);
}
rows.sort((a, b) => b[1] - a[1]);
const withX = rows.filter((r) => r[1] > 0).length, withT = rows.filter((r) => r[2] > 0).length;
console.log(`maps ${rows.length}; with crossings ${withX}; total crossing pairs ${rows.reduce((s, r) => s + r[1], 0)}; maps with a line through a box ${withT}`);
for (const r of rows.slice(0, 10)) console.log(`${r[1]} crossings, ${r[2]} points inside boxes, ${r[3]} nodes: ${r[0]}`);
