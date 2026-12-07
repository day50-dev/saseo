// The trace's last step: draw what survived the checks as the map, in the same shapes as paper-map.html.
// Only relations the check confirmed are drawn; a group nothing confirmed ties in sits apart, not hidden.
// Run: node --import tsx docs/mockups/paper-trace/map.mts <outdir> <title>
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [dir, TITLE = "Paper"] = process.argv.slice(2);
const read = (f: string) => JSON.parse(readFileSync(join(dir, f), "utf8"));
const units: { id: string; page: number }[] = read("1-units.json");
const { groups } = read("5-merged.json") as { groups: { id: string; name: string; says: string; members: string[]; around?: boolean }[] };
const rel = read("6-relations.json") as { what: string; why: string[]; lands: string; relations: { from: string; to: string; type: string; ways: string[] }[] };
const checked = read("7-checked.json") as { relations: { ok: boolean }[] };

const page = new Map(units.map((u) => [u.id, u.page]));
const G = new Map(groups.map((g) => [g.id, g]));
const ok = rel.relations.filter((_, i) => checked.relations[i]?.ok);
const fork = ok.find((r) => r.type === "two ways" && r.ways.length >= 2);
const next = new Map<string, string[]>(); // confirmed "leads to" / "built from", drawn as a story arrow from → to
// A contrast is two things side by side with "vs" between them, the app's own mark for it: no arrow, neither comes first.
const vs = new Map<string, string[]>();
for (const r of ok)
  if (r.type === "contrasts") for (const [a, b] of [[r.from, r.to], [r.to, r.from]]) vs.set(a, [...(vs.get(a) ?? []), b]);
  else if (r.type !== "two ways") next.set(r.from, [...(next.get(r.from) ?? []), r.to]);

const LINE = "#1f3b63", WHY = "#4a7fc1", WHAT = "#5d4a8a", PARTS = "#2f7d78", HERE = "#5a6b85";
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
let s = "";
const T = (x: number, y: number, t: string, o: { size?: number; w?: number; c?: string; a?: string } = {}) =>
  `<text x="${x}" y="${y}" style="font-size:${o.size ?? 14}px;font-weight:${o.w ?? 400};fill:${o.c ?? "#1d1d1b"}" ${o.a ? `text-anchor="${o.a}"` : ""}>${esc(t)}</text>`;
const tag = (x: number, y: number, t: string, c: string) => {
  s += `<rect x="${x}" y="${y}" width="${t.length * 8 + 20}" height="26" fill="${c}"/>` + T(x + 10, y + 18, t, { c: "#fff", w: 700, size: 13.5 });
};
const wrap = (t: string, n: number) => t.split(" ").reduce<string[]>((ls, w) => {
  if (ls.length && (ls[ls.length - 1] + " " + w).length <= n) ls[ls.length - 1] += " " + w;
  else ls.push(w);
  return ls;
}, []);
const pages = (g: { members: string[] }) => {
  const ps = g.members.map((m) => page.get(m)!).filter((p) => p);
  if (!ps.length) return ""; // a web page has no pages
  const a = Math.min(...ps), b = Math.max(...ps);
  return a === b ? `p. ${a}` : `pp. ${a}–${b}`;
};
const H = (id: string, w: number) => 50 + wrap(G.get(id)!.says, Math.floor(w / 7.2)).length * 17;
const box = (id: string, x: number, y: number, w: number, h = H(id, w)) => {
  const g = G.get(id)!;
  s += `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="#fff" stroke="#bdb9ad" stroke-width="1.3"/>`;
  s += T(x + 12, y + 22, g.name, { w: 700 });
  wrap(g.says, Math.floor(w / 7.2)).forEach((l, i) => (s += T(x + 12, y + 41 + i * 17, l, { size: 12.5, c: "#55544e" })));
  s += T(x + 12, y + h - 10, [pages(g), `${g.members.length} passages`].filter(Boolean).join(" · "), { size: 11.5, c: "#2f5fb3", w: 600 });
  return h;
};
const thick = (d: string) => (s += `<path d="${d}" fill="none" stroke="${LINE}" stroke-width="2.6"/>`);
const thin = (d: string) => (s += `<path d="${d}" fill="none" stroke="${LINE}" stroke-width="1.4"/>`);
const head = (x: number, y: number) => (s += `<path d="M-6 -9 L6 -9 L0 0 Z" transform="translate(${x} ${y})" fill="${LINE}"/>`);
const arrow = (pts: number[][], f: (a: number, b: number) => string) =>
  (s += `<polygon points="${pts.map(([a, b]) => f(a, b)).join(" ")}" fill="${WHY}" stroke="${LINE}" stroke-width="1"/>`);
const SHAPE = [[0, 7], [26, 7], [26, 0], [40, 12], [26, 24], [26, 17], [0, 17]];
const storyR = (x0: number, y: number, x1: number) => arrow(SHAPE, (a, b) => `${x0 + (a * (x1 - x0)) / 40},${y - 12 + b}`);
const storyD = (x: number, y0: number, y1: number) => arrow(SHAPE, (a, b) => `${x - 12 + b},${y0 + (a * (y1 - y0)) / 40}`);

const drawn = new Set<string>();
let right = 0;
// A group and what the check confirmed comes of it, down a column; returns the bottom.
const column = (id: string, x: number, y: number, w: number): number => {
  drawn.add(id);
  right = Math.max(right, x + w);
  if (id === rel.lands) (tag(x, y, "Where it lands", HERE), (y += 30));
  const h = box(id, x, y, w);
  let bottom = y + h;
  let bx = x + w;
  for (const n of vs.get(id) ?? []) {
    if (drawn.has(n)) continue;
    s += `<circle cx="${bx + 35}" cy="${y + h / 2}" r="17" fill="#fff" stroke="${LINE}" stroke-width="1.4"/>` + T(bx + 35, y + h / 2 + 5, "vs", { w: 700, a: "middle", c: LINE });
    bottom = Math.max(bottom, column(n, bx + 70, y, w));
    bx = right;
  }
  for (const n of next.get(id) ?? []) {
    if (n === rel.what && fork?.ways.includes(id)) continue; // the fork already says this way reaches it
    storyD(x + w / 2, bottom + 6, bottom + 40);
    if (!drawn.has(n)) {
      bottom = column(n, x, bottom + 46, w);
      continue;
    }
    // Into a part drawn elsewhere on the map: a dashed stand-in for it, its name only.
    s += `<rect x="${x}" y="${bottom + 46}" width="${w}" height="34" rx="3" fill="#fff" stroke="#8a877d" stroke-width="1.3" stroke-dasharray="5 4"/>` + T(x + 12, bottom + 68, G.get(n)!.name, { w: 700, size: 13, c: "#55544e" });
    bottom += 80;
  }
  return bottom;
};

const X = 400;
let what = rel.what;
// Two or more parts the argument says lead to what it is: they add up to it, so they sit side by side over a Y into it.
const parts = fork ? [] : ok.filter((r) => r.to === what && (r.type === "leads to" || r.type === "built from") && !G.get(r.from)?.around).map((r) => r.from);
const sum = parts.length >= 2;
const why = rel.why.find((id) => G.has(id) && !parts.includes(id));
let h0 = H(what, 420);
let top = 56;
if (sum) {
  const W = 280, GAP = 40, n = parts.length;
  tag(X, 20, "What it shows", PARTS);
  const hp = Math.max(...parts.map((id) => H(id, W)));
  parts.forEach((id, i) => {
    box(id, X + i * (W + GAP), 56, W, hp);
    drawn.add(id);
  });
  const width = n * W + (n - 1) * GAP, jy = 56 + hp + 50;
  parts.forEach((_, i) => thin(`M${X + i * (W + GAP) + W / 2} ${56 + hp} L${X + width / 2} ${jy}`));
  thin(`M${X + width / 2} ${jy} V${jy + 30}`);
  head(X + width / 2, jy + 38);
  top = jy + 44;
  right = Math.max(right, X + width);
}
const wxSum = sum ? X + (parts.length * 320 - 40) / 2 - 210 : 0;
if (why) {
  const wyx = sum ? wxSum - 390 : X;
  tag(wyx, top - 36, "Why it exists", WHY);
  h0 = Math.max(h0, H(why, 320));
  box(why, wyx, top, 320, h0);
  storyR(wyx + 326, top + h0 / 2, wyx + 384);
  drawn.add(why);
}
const wx = sum ? wxSum : why ? X + 390 : X;
tag(wx, top - (sum ? 0 : 36), "What it is", WHAT);
if (sum) top += 30;
box(what, wx, top, 420, h0);
right = Math.max(right, wx + 420);
drawn.add(what);
let bottom = top + h0;
if (fork) {
  const W = 300, GAP = 60, n = fork.ways.length;
  const cx = wx + 210, left = cx - (n * W + (n - 1) * GAP) / 2, wy = bottom + 90;
  tag(cx - 140, bottom + 4, "What it shows", PARTS);
  thick(`M${cx} ${bottom} V${bottom + 18}`);
  fork.ways.forEach((id, i) => {
    const mx = left + i * (W + GAP) + W / 2;
    thin(`M${cx} ${bottom + 18} C${cx} ${bottom + 40}, ${mx} ${bottom + 30}, ${mx} ${wy - 10}`);
    head(mx, wy - 2);
  });
  bottom = Math.max(...fork.ways.map((id, i) => column(id, left + i * (W + GAP), wy, W)));
}
const tied = (id: string) => ok.some((r) => r.from === id || r.to === id || r.ways?.includes(id));
// No fork: what it shows is the argument's own chains, side by side under what it is, each from where it starts.
if (!fork) {
  const more = groups.filter((g) => !g.around && !drawn.has(g.id) && tied(g.id));
  const starts = more.filter((g) => !ok.some((r) => (r.type === "leads to" || r.type === "built from") && r.to === g.id && more.some((a) => a.id === r.from)));
  if (starts.length) {
    tag(wx, bottom + 14, "What it shows", PARTS);
    let cx = wx, low = bottom;
    for (const g of starts) {
      if (drawn.has(g.id)) continue;
      low = Math.max(low, column(g.id, cx, bottom + 50, 300));
      cx = right + 60;
    }
    bottom = low;
  }
}
// What the argument has that no confirmed relation ties in: apart, each with what's confirmed of it.
const apart = groups.filter((g) => !g.around && !drawn.has(g.id));
let ay = 20;
const AX = Math.max(right, wx + 420) + 70;
for (const [label, gs] of [["More of the argument", apart.filter((g) => tied(g.id))], ["Not tied in by the check", apart.filter((g) => !tied(g.id))]] as const) {
  const top = gs.filter((g) => !ok.some((r) => r.type !== "two ways" && r.to === g.id && gs.some((a) => a.id === r.from)));
  if (!gs.length) continue;
  tag(AX, ay, label, HERE);
  ay += 36;
  for (const g of [...top, ...gs]) if (!drawn.has(g.id)) ay = column(g.id, AX, ay, 280) + 24;
}
// Around it: as facts down the left.
const around = groups.filter((g) => g.around && !drawn.has(g.id));
let fy = 20;
if (around.length) {
  tag(20, fy, "Around it", HERE);
  fy += 40;
  const top = fy;
  for (const g of around) {
    const h = H(g.id, 294);
    thin(`M30 ${fy + 20} H40`);
    s += `<path d="M0 -6 L9 0 L0 6 Z" transform="translate(42 ${fy + 20})" fill="${LINE}"/>`;
    box(g.id, 56, fy, 294, h);
    fy += h + 16;
  }
  thin(`M30 ${top - 14} V${fy - 16 - 30}`);
}
const VW = Math.max(AX + 300, right + 30), VH = Math.max(bottom, ay, fy) + 30;
writeFileSync(join(dir, "map.html"), `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(TITLE)}: the map from the trace</title>
<style>body{margin:0;background:#f6f4ef;font:15px/1.5 system-ui,sans-serif;color:#1d1d1b}main{max-width:${VW + 40}px;margin:0 auto;padding:16px}
svg{width:100%;height:auto;display:block}svg text{font-family:system-ui,-apple-system,"Segoe UI",sans-serif}</style></head><body><main>
<svg viewBox="0 0 ${VW} ${VH}" role="img" aria-label="The paper's map, drawn from the trace">
<defs><pattern id="dots" width="24" height="24" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="1" fill="#d6d3ca"/></pattern></defs>
<rect width="${VW}" height="${VH}" fill="url(#dots)"/>${s}</svg></main></body></html>`);
console.log("wrote", join(dir, "map.html"), VW, VH);
