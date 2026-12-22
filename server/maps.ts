// Maps a reader asks for, drawn with what maps have: points, lines and areas. The model picks what the request
// needs (places that matter in themselves, lines for currents, routes and flows, regions colored by a number) and
// looks up the numbers, round after round, as a card's grow does. OpenStreetMap's geocoder places the places and
// outlines a few named areas; a set of region outlines (server/boundaries.ts) carries the numbers. Where the
// geocoder's answer is far from what the model expected (Paris, Texas for Paris), the model's fuller name is
// tried, then its own guess, flagged.
import type { PlaceMap } from "../shared/canvas.ts";
import { boundarySet, matchValues, regionsText } from "./boundaries.ts";
import { loadConfig } from "./config.ts";
import { chatJson, type Message } from "./llm.ts";

const UA = "Librarian/1.0 (study canvas)";
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && Number.isFinite(Number(v)) && v.trim() ? Number(v) : undefined);

const MAP = `You make a map for a reader studying a topic: what they asked for, drawn on the earth, in the context of the card.
A map draws with three things. Use what the request needs, and nothing just because a place is named:
- "regions": areas colored by a number (minimum wage by county, population by country). Pick a boundary set: "country",
  a three-letter ISO code ("USA", "GBR"), or "world" for the world's countries; and "level": 0 the country, 1 its states or
  provinces, 2 its counties or districts. {"boundaries": {"country": "USA", "level": 2}} lists its regions' names; name
  regions exactly as it does. Give a "value" for each region you have a figure for, and say the "measure" and "unit".
- "lines": currents, flows, migrations, routes, borders, fronts, each a list of points in order, written with their
  hemispheres ("32S 120W", "15N 140E"), enough of them to follow its course over the sea or land it belongs to (a current
  along a coast follows the coast), with "arrows": true when it runs one way. A loop closes on its start. A zone with no
  name a geocoder knows (a garbage patch, a dead zone, a fishing ground) is a closed line without arrows: it's drawn shaded.
- "places": points that matter in themselves, with a one-sentence note each. A "value" sizes them (a quake's magnitude, a
  city's population), said in "sized". For each give "name" (its label), "query" (a name a geocoder finds TODAY: "Vukovar,
  Croatia"; for a historical place, its modern equivalent), and your best "lat" and "lon". "route": true joins them in order
  (a journey, a campaign). Use "group" when things fall into kinds.
"areas": a few countries or regions to outline by name (as named today), when outlines help and colors don't.
Numbers must come from what you look up: cite the sources' numbers in "sources". If you fill any from what you reliably
know instead, set "fromMemory": true.
At most 200 places (only the first 30 are checked with the geocoder), 30 lines and 12 areas.
When you're ready, return the map as JSON:
{"title": "...", "caption": "one or two sentences on how to read it", "route": false,
 "places": [{"name": "...", "query": "...", "lat": 0, "lon": 0, "note": "...", "group": "...", "value": 0}], "sized": {"measure": "...", "unit": "..."},
 "lines": [{"name": "...", "note": "...", "group": "...", "arrows": true, "points": ["32S 120W", "30S 100W"]}],
 "areas": [{"name": "...", "group": "..."}],
 "regions": {"country": "USA", "level": 2, "measure": "...", "unit": "...", "values": [{"name": "...", "value": 0}]},
 "sources": [1], "fromMemory": false}
Leave out what the map doesn't use.`;

/** Look-ups the map can make, from the card it's made on: their keys, said for the model, and how each is done. */
export interface MapLooks {
  keys: string[];
  tools: string;
  look: (key: string, v: unknown) => Promise<string>;
  /** The sources found so far, numbered as the model cites them. */
  sources: () => Promise<{ n: number; title: string; url: string }[]>;
}

let last = 0;
/** One request a second, as the public geocoder asks. */
async function nominatim(params: Record<string, string>): Promise<Record<string, unknown>[]> {
  const wait = last + 1100 - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  last = Date.now();
  const q = new URLSearchParams({ format: "jsonv2", limit: "1", ...params });
  const r = await fetch(`https://nominatim.openstreetmap.org/search?${q}`, { headers: { "User-Agent": UA, "Accept-Language": "en" }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`geocoder answered ${r.status}`);
  return (await r.json()) as Record<string, unknown>[];
}

/** Kilometers between two points. */
function km(a: [number, number], b: [number, number]) {
  const rad = Math.PI / 180;
  const h = Math.sin(((b[0] - a[0]) * rad) / 2) ** 2 + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(((b[1] - a[1]) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

const ROUNDS = 12;

/** A point on a line: "32S 120W" (or "32°S, 120.5°W"), or [lat, lon]. */
export function pointOf(pt: unknown): (number | undefined)[] {
  if (Array.isArray(pt)) return [num(pt[0]), num(pt[1])];
  const m = /(\d+(?:\.\d+)?)\s*°?\s*([NS])[\s,;/]*(\d+(?:\.\d+)?)\s*°?\s*([EW])/i.exec(String(pt ?? ""));
  if (!m) return [];
  return [Number(m[1]) * (/s/i.test(m[2]) ? -1 : 1), Number(m[3]) * (/w/i.test(m[4]) ? -1 : 1)];
}

export async function makeMap(request: string, about: string, previous?: PlaceMap, onStage?: (s: "searching") => void, looks?: MapLooks): Promise<PlaceMap> {
  const keys = [...(looks?.keys ?? []), "boundaries"];
  const tools = [looks?.tools, `- {"boundaries": {"country": "USA", "level": 2}}: a boundary set's regions, named as the map names them.`].filter(Boolean).join("\n");
  const talk: Message[] = [
    { role: "system", content: MAP },
    {
      role: "user",
      content: [
        `They asked for: ${request}`,
        `The card it's about: ${about.slice(0, 2000)}`,
        previous &&
          `The map they had, to change as they ask:\n${JSON.stringify({
            title: previous.title,
            route: previous.route,
            places: previous.places.map((p) => ({ name: p.name, note: p.note, group: p.group, value: p.value })),
            lines: previous.lines?.map((l) => ({ name: l.name, arrows: l.arrows, points: l.points })),
            areas: previous.areas?.map((a) => a.name),
            regions: previous.regions && { set: previous.regions.set, measure: previous.regions.measure, unit: previous.regions.unit, count: Object.keys(previous.regions.values).length },
          })}`,
        tools,
      ]
        .filter(Boolean)
        .join("\n\n"),
    },
  ];
  let r: Record<string, unknown> = {};
  let looked = false;
  let pressed = false;
  for (let round = 0; ; round++) {
    r = await chatJson<Record<string, unknown>>((await loadConfig()).llm, talk);
    const want = r.title === undefined ? keys.filter((k) => r[k] !== undefined && r[k] !== false && r[k] !== "") : [];
    // Numbers on a map rest on sources (references over recall): a map with figures and nothing looked up goes
    // back once, to look them up. If it comes back from memory again, it says so.
    const figures = Array.isArray((r.regions as { values?: unknown } | undefined)?.values) || (Array.isArray(r.places) && r.places.some((p) => num((p as { value?: unknown }).value) !== undefined));
    if (!want.length && figures && looks && !looked && !pressed && round < ROUNDS) {
      pressed = true;
      talk.push({ role: "assistant", content: JSON.stringify(r) }, { role: "user", content: "Those figures aren't from anything you looked up. Look them up first (search, then read the pages that hold them), then return the map, citing them." });
      continue;
    }
    if (!want.length || round >= ROUNDS) break;
    if (want.some((k) => k !== "boundaries")) looked = true;
    if (round === 0) onStage?.("searching");
    const got = await Promise.all(
      want.map(async (k) => {
        if (k !== "boundaries") return looks!.look(k, r[k]).catch((e) => `Couldn't: ${(e as Error).message}`);
        const b = (r[k] ?? {}) as Record<string, unknown>;
        return boundarySet(str(b.country) || "world", num(b.level) ?? 0).then(({ set }) => regionsText(set), (e) => `Couldn't get those boundaries: ${(e as Error).message}`);
      }),
    );
    const last = round + 1 >= ROUNDS;
    talk.push({ role: "assistant", content: JSON.stringify(r) }, { role: "user", content: `${got.filter(Boolean).join("\n\n")}\n\n${last ? "Now return the map. No more looking things up." : "Look up more if you need to, or return the map."}` });
  }
  if (!looks) onStage?.("searching");
  const places: PlaceMap["places"] = [];
  const missing: string[] = [];
  const all = (Array.isArray(r.places) ? r.places : []).slice(0, 200);
  for (const [i, item] of all.entries()) {
    const p = item as Record<string, unknown>;
    const name = str(p.name).slice(0, 80);
    if (!name) continue;
    const guess = num(p.lat) !== undefined && num(p.lon) !== undefined ? ([num(p.lat)!, num(p.lon)!] as [number, number]) : null;
    let at: [number, number] | null = null;
    // Past the first 30, the coordinates given are kept as they are (a quake list carries its own).
    for (const q of i < 30 ? [...new Set([str(p.query), name].filter(Boolean))] : []) {
      try {
        const hit = (await nominatim({ q }))[0];
        const found: [number, number] | null = hit ? [Number(hit.lat), Number(hit.lon)] : null;
        // Trust the geocoder unless it went somewhere else entirely.
        if (found && (!guess || km(found, guess) < 600)) {
          at = found;
          break;
        }
      } catch {
        // Try the next name, then fall back to the guess.
      }
    }
    const value = num(p.value);
    const base = { name, ...(str(p.note) ? { note: str(p.note).slice(0, 300) } : {}), ...(str(p.group) ? { group: str(p.group).slice(0, 40) } : {}), ...(value !== undefined ? { value } : {}) };
    if (at) places.push({ ...base, lat: at[0], lon: at[1] });
    else if (guess && i >= 30) places.push({ ...base, lat: guess[0], lon: guess[1] });
    else if (guess) places.push({ ...base, lat: guess[0], lon: guess[1], approximate: true });
    else missing.push(name);
  }
  const lines: NonNullable<PlaceMap["lines"]> = [];
  for (const item of (Array.isArray(r.lines) ? r.lines : []).slice(0, 30)) {
    const l = item as Record<string, unknown>;
    const points = (Array.isArray(l.points) ? l.points : [])
      .map(pointOf)
      .filter((pt): pt is [number, number] => pt.length === 2 && pt[0] !== undefined && pt[1] !== undefined && Math.abs(pt[0]) <= 90)
      .slice(0, 400);
    const name = str(l.name).slice(0, 80);
    if (points.length < 2 || !name) continue;
    lines.push({ name, points, ...(str(l.note) ? { note: str(l.note).slice(0, 300) } : {}), ...(str(l.group) ? { group: str(l.group).slice(0, 40) } : {}), ...(l.arrows === true ? { arrows: true } : {}) });
  }
  const areas: NonNullable<PlaceMap["areas"]> = [];
  for (const item of (Array.isArray(r.areas) ? r.areas : []).slice(0, 12)) {
    const a = (typeof item === "string" ? { name: item } : item) as Record<string, unknown>;
    const name = str(a.name);
    if (!name) continue;
    try {
      const hit = (await nominatim({ q: name, polygon_geojson: "1", polygon_threshold: "0.01" }))[0];
      const geometry = hit?.geojson as { type?: string } | undefined;
      if (geometry && /Polygon/.test(geometry.type ?? "")) areas.push({ name: name.slice(0, 80), ...(str(a.group) ? { group: str(a.group).slice(0, 40) } : {}), geometry });
      else missing.push(name);
    } catch {
      missing.push(name);
    }
  }
  let regions: PlaceMap["regions"];
  const rg = r.regions as Record<string, unknown> | undefined;
  const given = (Array.isArray(rg?.values) ? rg!.values : [])
    .map((v) => v as Record<string, unknown>)
    .map((v) => ({ name: str(v.name), value: num(v.value) }))
    .filter((v): v is { name: string; value: number } => Boolean(v.name) && v.value !== undefined);
  if (rg && given.length) {
    try {
      const { set } = await boundarySet(str(rg.country) || "world", num(rg.level) ?? 0);
      const { byId, missing: unmatched } = matchValues(set, given);
      if (Object.keys(byId).length)
        regions = { set: set.key, title: set.title, source: `${set.source}, ${set.license}`, measure: str(rg.measure).slice(0, 80) || "Value", ...(str(rg.unit) ? { unit: str(rg.unit).slice(0, 40) } : {}), values: byId };
      missing.push(...unmatched.slice(0, 40));
    } catch (e) {
      missing.push(`the regions (${(e as Error).message})`);
    }
  }
  if (!places.length && !areas.length && !lines.length && !regions) throw new Error("Couldn't place anything on a map for that. Try asking differently.");
  const found = looks ? await looks.sources() : [];
  const cited = (Array.isArray(r.sources) ? r.sources : []).map(Number);
  const sources = found.filter((f) => cited.includes(f.n)).map((f) => ({ title: f.title, url: f.url }));
  const sized = r.sized as Record<string, unknown> | undefined;
  return {
    title: str(r.title).slice(0, 120) || request,
    caption: str(r.caption).slice(0, 800) || undefined,
    places,
    ...(places.some((p) => p.value !== undefined) && str(sized?.measure) ? { sized: { measure: str(sized!.measure).slice(0, 80), ...(str(sized!.unit) ? { unit: str(sized!.unit).slice(0, 40) } : {}) } } : {}),
    ...(r.route === true && places.length > 1 ? { route: true } : {}),
    ...(lines.length ? { lines } : {}),
    ...(areas.length ? { areas } : {}),
    ...(regions ? { regions } : {}),
    ...(sources.length ? { sources } : {}),
    // Figures with no source cited are from memory, whatever the reply says.
    ...(r.fromMemory === true || ((regions || places.some((p) => p.value !== undefined)) && !sources.length) ? { fromMemory: true } : {}),
    ...(missing.length ? { missing } : {}),
  };
}
