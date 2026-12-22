// Region outlines for maps that color regions by a number (minimum wage by county, population by country).
// The world's countries come from Natural Earth (public domain); a country's states, provinces, counties or
// districts from geoBoundaries (open licenses, each set's own). A set is fetched once, slimmed (coordinates to about
// 100 m, each region named, with the state or province it's in when there's one), and kept on disk; the page draws it
// from /api/boundaries/<key>.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { dataDir } from "./datadir.ts";

const DIR = () => path.join(dataDir(), "boundaries");
const WORLD = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_admin_0_countries.geojson";
const GB = "https://www.geoboundaries.org/api/current/gbOpen";

type Geometry = { type: string; coordinates: unknown };
type Feature = { type: "Feature"; properties: Record<string, unknown>; geometry: Geometry | null };

/** One set of regions, as kept: what it is, where it's from, and each region's id, name and parent. */
export interface BoundarySet {
  key: string;
  /** "Countries of the world", "United States, level 2". */
  title: string;
  country: string;
  /** The level asked for, and the one there is: a country without that level gives its finest. */
  level: number;
  actual: number;
  source: string;
  license: string;
  regions: { id: string; name: string; parent?: string }[];
}

/** A set's key, as kept and served: "world-0", "USA-2". */
export const keyOf = (country: string, level: number) => (country === "world" ? "world-0" : `${country}-${level}`);
const isKey = (k: string) => /^(world-0|[A-Z]{3}-[0-4])$/.test(k);

const round = (c: unknown): unknown => (typeof c === "number" ? Math.round(c * 1000) / 1000 : Array.isArray(c) ? c.map(round) : c);

/** The outer rings of a polygon or multipolygon, as [lon, lat] points. */
function rings(g: Geometry | null): [number, number][][] {
  if (!g) return [];
  if (g.type === "Polygon") return [(g.coordinates as [number, number][][])[0]];
  if (g.type === "MultiPolygon") return (g.coordinates as [number, number][][][]).map((p) => p[0]);
  return [];
}

function inside([x, y]: [number, number], ring: [number, number][]) {
  let yes = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) yes = !yes;
  }
  return yes;
}

/** A point inside the region's largest piece (its middle, or failing that one of its corners). */
function pointIn(g: Geometry | null): [number, number] | null {
  const biggest = rings(g).sort((a, b) => b.length - a.length)[0];
  if (!biggest?.length) return null;
  const mid: [number, number] = [biggest.reduce((s, p) => s + p[0], 0) / biggest.length, biggest.reduce((s, p) => s + p[1], 0) / biggest.length];
  return inside(mid, biggest) ? mid : biggest[0];
}

async function getJson(url: string): Promise<unknown> {
  const r = await fetch(url, { signal: AbortSignal.timeout(120_000), headers: { "User-Agent": "Saseo (study canvas)" } });
  if (!r.ok) throw new Error(`${new URL(url).host} answered ${r.status}`);
  return r.json();
}

/** A geoBoundaries set: its metadata, and its features. */
async function fromGeoBoundaries(country: string, level: number) {
  const meta = (await getJson(`${GB}/${country}/ADM${level}/`)) as Record<string, string>;
  const fc = (await getJson(meta.simplifiedGeometryGeoJSON)) as { features: Feature[] };
  return { meta, features: fc.features };
}

const pending = new Map<string, Promise<{ set: BoundarySet; geojson: string }>>();

/**
 * A set of regions, fetched the first time and kept. `country` is an ISO 3166 alpha-3 code, or "world" for the
 * world's countries; `level` 1 is states or provinces, 2 counties or districts, and so on.
 */
export async function boundarySet(country: string, level: number): Promise<{ set: BoundarySet; geojson: string }> {
  const key = keyOf(country, level);
  if (!isKey(key)) throw new Error(`No boundary set "${country}" at level ${level}: give a country's three-letter code (USA, GBR, FRA) or "world", and a level from 0 to 4.`);
  const file = path.join(DIR(), `${key}.json`);
  const kept = await readFile(file, "utf8").then((t) => JSON.parse(t) as { set: BoundarySet; geojson: unknown }, () => null);
  if (kept) return { set: kept.set, geojson: JSON.stringify(kept.geojson) };
  let job = pending.get(key);
  if (!job) {
    job = build(country, level, key).finally(() => pending.delete(key));
    pending.set(key, job);
  }
  return job;
}

async function build(country: string, level: number, key: string): Promise<{ set: BoundarySet; geojson: string }> {
  let features: Feature[];
  let title: string;
  let source: string;
  let license: string;
  let actual = level;
  if (country === "world") {
    const fc = (await getJson(WORLD)) as { features: Feature[] };
    features = fc.features.map((f) => ({ ...f, properties: { shapeID: String(f.properties.ADM0_A3 ?? f.properties.ISO_A3), shapeName: String(f.properties.NAME ?? f.properties.ADMIN) } }));
    title = "Countries of the world";
    source = "Natural Earth";
    license = "public domain";
  } else {
    const { meta, features: fs } = await fromGeoBoundaries(country, level);
    features = fs;
    actual = Number(String(meta.boundaryType ?? "").replace(/\D/g, "")) || level;
    title = `${meta.boundaryName ?? country}, level ${actual}${actual !== level ? ` (the finest there is; level ${level} was asked for)` : ""}`;
    source = `geoBoundaries (${meta.boundarySource ?? "various"})`;
    license = meta.boundaryLicense ?? "open";
  }
  // Counties named alike in different states ("Lawrence") are told apart by the state each sits in.
  let parents: { name: string; rings: [number, number][][] }[] = [];
  if (country !== "world" && actual >= 2) {
    const up = await fromGeoBoundaries(country, 1).catch(() => null);
    parents = (up?.features ?? []).map((f) => ({ name: String(f.properties.shapeName ?? ""), rings: rings(f.geometry) }));
  }
  const regions: BoundarySet["regions"] = [];
  const out: Feature[] = [];
  features.forEach((f, i) => {
    if (!f.geometry) return;
    const id = String(f.properties.shapeID ?? i);
    const name = String(f.properties.shapeName ?? "").trim();
    if (!name) return;
    const at = parents.length ? pointIn(f.geometry) : null;
    const parent = at ? parents.find((p) => p.rings.some((r) => inside(at, r)))?.name : undefined;
    regions.push({ id, name, ...(parent ? { parent } : {}) });
    out.push({ type: "Feature", properties: { id, name, ...(parent ? { parent } : {}) }, geometry: { type: f.geometry.type, coordinates: round(f.geometry.coordinates) } });
  });
  const set: BoundarySet = { key, title, country, level, actual, source, license, regions };
  const geojson = { type: "FeatureCollection", features: out };
  await mkdir(DIR(), { recursive: true });
  await writeFile(path.join(DIR(), `${key}.json`), JSON.stringify({ set, geojson }));
  return { set, geojson: JSON.stringify(geojson) };
}

/** Only the outlines, for the page: kept sets only, by key. */
export async function boundaryGeojson(key: string): Promise<string | null> {
  if (!isKey(key)) return null;
  return readFile(path.join(DIR(), `${key}.json`), "utf8").then((t) => JSON.stringify((JSON.parse(t) as { geojson: unknown }).geojson), () => null);
}

/** A set's regions, said for the model: how many, and each name (with its parent) as the set names it. */
export function regionsText(set: BoundarySet): string {
  return `${set.title}: ${set.regions.length} regions, from ${set.source}. Name each region exactly as here, with its parent in brackets when it has one:\n${set.regions.map((r) => (r.parent ? `${r.name} (${r.parent})` : r.name)).join("; ")}`;
}

/** A name with the words that don't tell regions apart taken off: "County of Lawrence" and "Lawrence County" alike. */
const plain = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/\b(county|parish|borough|district|city of|city and county of|municipality|province|prefecture|state of|region|department|the)\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/**
 * The model's values matched to the set's regions: by name, and by parent too when names repeat ("Lawrence (Alabama)",
 * "Lawrence, Alabama"). What matches nothing is said, not guessed at.
 */
export function matchValues(set: BoundarySet, values: { name: string; value: number }[]): { byId: Record<string, number>; missing: string[] } {
  const byName = new Map<string, BoundarySet["regions"]>();
  for (const r of set.regions) byName.set(plain(r.name), [...(byName.get(plain(r.name)) ?? []), r]);
  const byId: Record<string, number> = {};
  const missing: string[] = [];
  for (const { name, value } of values) {
    const m = /^(.*?)\s*(?:\(([^)]+)\)|,\s*([^,]+))\s*$/.exec(name);
    const tries = m ? [[m[1], m[2] ?? m[3]], [name, undefined]] : [[name, undefined]];
    let hit: BoundarySet["regions"][number] | undefined;
    for (const [n, parent] of tries) {
      const same = byName.get(plain(n!)) ?? [];
      hit = parent ? same.find((r) => r.parent && plain(r.parent) === plain(parent)) : same.length === 1 ? same[0] : undefined;
      if (hit) break;
    }
    if (hit) byId[hit.id] = value;
    else missing.push(name);
  }
  return { byId, missing };
}
