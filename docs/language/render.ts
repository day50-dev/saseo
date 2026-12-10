// Draws each case in docs/language/cases/ as the map renderer draws it today, into docs/language/figures/.
// These figures are evidence for open issues, not reference diagrams: they show the renderer as it is.
// Run: npx tsx docs/language/render.ts
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { layoutSpelling, type Spelling } from "../../shared/spelling.ts";

const here = path.dirname(new URL(import.meta.url).pathname);
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
for (const f of readdirSync(path.join(here, "cases")).filter((f) => f.endsWith(".json"))) {
  const sp = { glance: "", carry: [], ...JSON.parse(readFileSync(path.join(here, "cases", f), "utf8")) } as Spelling;
  const d = layoutSpelling(sp, () => 90, () => 20);
  const nm = new Map(sp.nodes.map((n) => [n.id, n.name]));
  const xs = [...d.nodes.map((n) => n.x), ...d.nodes.map((n) => n.x + n.w)];
  const x0 = Math.min(...xs, 0) - 20;
  const w = Math.max(...xs, d.width) - x0 + 20;
  const h = d.height + 30 * d.notDrawn.length + 50;
  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x0} -20 ${w} ${h}" width="${w}" height="${h}" font-family="sans-serif">`;
  s += `<rect x="${x0}" y="-20" width="${w}" height="${h}" fill="#fff"/>`;
  for (const p of d.paths) s += `<path d="${p.d}" fill="none" stroke="${p.grey ? "#999" : "#3b5b99"}" stroke-width="${p.w}"${p.dot ? ' stroke-dasharray="2 5"' : ""}/>`;
  for (const r of d.rings) s += `<circle cx="${r.x}" cy="${r.y}" r="4.5" fill="#fff" stroke="#3b5b99"/>`;
  for (const p of d.shapes) s += `<polygon points="${p.points}" fill="${p.story ? "#4a7bd0" : "#3b5b99"}"/>`;
  for (const m of d.marks) s += `<text x="${m.x}" y="${m.y}" font-size="${m.size}" font-weight="${m.plain ? "normal" : "bold"}" fill="#3b5b99">${esc(m.text)}</text>`;
  for (const n of d.nodes) s += `<rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="4" fill="#f4f5f7" stroke="#888"/><text x="${n.x + 10}" y="${n.y + 24}" font-size="13" font-weight="bold" fill="#222">${esc(String(nm.get(n.id)))}</text>`;
  d.notDrawn.forEach((t, i) => (s += `<text x="${x0 + 20}" y="${d.height + 30 + 30 * i}" font-size="14" fill="#555">${esc(t)}</text>`));
  writeFileSync(path.join(here, "figures", f.replace(/\.json$/, ".svg")), s + "</svg>\n");
  console.log(f, "→", d.nodes.length, "nodes,", d.notDrawn.length, "said under");
}
