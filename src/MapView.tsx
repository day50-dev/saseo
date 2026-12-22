// A map on an object card: OpenStreetMap tiles, and what maps draw with: points (the places the geocoder found,
// labeled, colored by group, sized by a value, joined in order for a route), lines (currents, flows, routes, with
// arrows when they run one way), and areas (a few outlined, or a set of regions shaded by a number, with its key).
// Loaded on demand: OpenLayers is large.
// Wheel scrolling stays with the canvas; drag pans the map, the buttons zoom.
import { useEffect, useMemo, useRef, useState } from "react";
import OlMap from "ol/Map";
import View from "ol/View";
import TileLayer from "ol/layer/Tile";
import VectorLayer from "ol/layer/Vector";
import OSM from "ol/source/OSM";
import VectorSource from "ol/source/Vector";
import Feature from "ol/Feature";
import Point from "ol/geom/Point";
import LineString from "ol/geom/LineString";
import MultiPolygon from "ol/geom/MultiPolygon";
import Polygon from "ol/geom/Polygon";
import GeoJSON from "ol/format/GeoJSON";
import { fromLonLat, toLonLat } from "ol/proj";
import { defaults as defaultInteractions } from "ol/interaction/defaults";
import { Circle, Fill, RegularShape, Stroke, Style, Text } from "ol/style";
import type { FeatureLike } from "ol/Feature";
import { createEmpty, extend, isEmpty } from "ol/extent";
import "ol/ol.css";
import type { PlaceMap } from "../shared/canvas.ts";

const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || "#2f6fbf";
const hexA = (c: string, a: number) => {
  const m = c.match(/^#([0-9a-f]{6})$/i);
  if (!m) return c;
  const n = parseInt(m[1], 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
};

/** Steps for shading regions: about five, at the values' quantiles, so a few large ones don't wash out the rest. */
function stepsOf(values: number[]): number[] {
  const v = [...values].sort((a, b) => a - b);
  const n = Math.min(5, new Set(v).size);
  if (n <= 1) return [v[0] ?? 0];
  const cuts = Array.from({ length: n - 1 }, (_, i) => v[Math.floor(((i + 1) * v.length) / n)]);
  // A cut at the lowest value would leave the first step empty.
  return [v[0], ...new Set(cuts.filter((c) => c > v[0]))];
}
const fmt = (n: number) => new Intl.NumberFormat("en-US", { maximumSignificantDigits: 3, notation: Math.abs(n) >= 1e5 ? "compact" : "standard" }).format(n);
/** Longitudes made continuous, so a line crossing the date line doesn't jump across the world. */
function unwrap(points: [number, number][]): number[][] {
  let prev: number | null = null;
  return points.map(([lat, lon]) => {
    let x = lon;
    if (prev !== null) while (x - prev > 180) x -= 360;
    if (prev !== null) while (prev - x > 180) x += 360;
    prev = x;
    return fromLonLat([x, lat]);
  });
}

export default function MapView({ map }: { map: PlaceMap }) {
  const el = useRef<HTMLDivElement>(null);
  const olRef = useRef<OlMap | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  // Every refresh of the canvas brings the same map as a new object: it's drawn again only when
  // what it shows changes (a redo), not on each refresh, which made it blink.
  const drawn = useMemo(() => JSON.stringify(map), [map]);
  const groups = [...new Set([...map.places.map((p) => p.group), ...(map.lines ?? []).map((l) => l.group), ...(map.areas ?? []).map((a) => a.group)].filter(Boolean))] as string[];
  const colorOf = (g?: string) => css(`--fig-${((g ? groups.indexOf(g) : 0) % 6) + 1}`);
  const regionValues = Object.values(map.regions?.values ?? {});
  const steps = useMemo(() => stepsOf(regionValues), [drawn]); // eslint-disable-line react-hooks/exhaustive-deps
  // steps[0] is the lowest value; step i holds values from steps[i] up to steps[i + 1].
  const stepOf = (v: number) => Math.max(0, steps.filter((c) => v >= c).length - 1);
  const shade = (i: number) => hexA(css("--fig-1"), 0.14 + (0.72 * i) / Math.max(1, steps.length - 1));
  const sizedValues = map.places.map((p) => p.value).filter((v): v is number => v !== undefined);
  const [vMin, vMax] = [Math.min(...sizedValues), Math.max(...sizedValues)];
  const radiusOf = (v?: number) => (v === undefined || !sizedValues.length || vMax === vMin ? 6 : 4 + 14 * Math.sqrt((v - vMin) / (vMax - vMin)));

  useEffect(() => {
    if (!el.current) return;
    const text = css("--text");
    const halo = css("--card");
    const source = new VectorSource();
    const placeAt: Point[] = [];
    const mainPieces: Polygon[] = [];
    const geo = new GeoJSON();
    for (const a of map.areas ?? []) {
      try {
        const geometry = geo.readGeometry(a.geometry, { dataProjection: "EPSG:4326", featureProjection: "EPSG:3857" });
        const f = new Feature({ geometry: geometry ?? undefined, about: `the outlined area ${a.name}${a.group ? ` (${a.group})` : ""}` });
        const c = colorOf(a.group);
        f.setStyle(
          new Style({
            fill: new Fill({ color: hexA(c, 0.14) }),
            stroke: new Stroke({ color: c, width: 1.6 }),
          }),
        );
        source.addFeature(f);
        // One label, on its largest piece (France, not every overseas island).
        const main =
          geometry instanceof MultiPolygon ? geometry.getPolygons().sort((x, y) => y.getArea() - x.getArea())[0] : geometry instanceof Polygon ? geometry : null;
        if (main) {
          mainPieces.push(main);
          const label = new Feature({ geometry: main.getInteriorPoint() });
          label.setStyle(new Style({ text: new Text({ text: a.name, font: "italic 12px sans-serif", fill: new Fill({ color: c }), stroke: new Stroke({ color: halo, width: 3 }) }) }));
          source.addFeature(label);
        }
      } catch {
        // An outline that won't read is left off.
      }
    }
    // Lines: each in its group's color, named along itself, with arrowheads along its course when it runs one way.
    const lineAt: (LineString | Polygon)[] = [];
    for (const l of map.lines ?? []) {
      // A closed line without arrows is a zone (a garbage patch): shaded, with a thinner edge.
      const closed = !l.arrows && l.points.length > 3 && l.points[0][0] === l.points.at(-1)![0] && l.points[0][1] === l.points.at(-1)![1];
      const path = unwrap(l.points);
      const geometry = closed ? new Polygon([path]) : new LineString(path);
      lineAt.push(geometry);
      const c = colorOf(l.group);
      const f = new Feature({ geometry, about: `the line ${l.name}${l.note ? ` (${l.note})` : ""}` });
      f.setStyle((feature: FeatureLike) => {
        const g = feature.getGeometry() as LineString | Polygon;
        const styles = [
          new Style({
            stroke: new Stroke({ color: c, width: closed ? 1.5 : 3 }),
            ...(closed ? { fill: new Fill({ color: hexA(c, 0.25) }) } : {}),
            text: new Text({ text: l.name, placement: closed ? "point" : "line", font: "12px sans-serif", fill: new Fill({ color: c }), stroke: new Stroke({ color: halo, width: 3 }), overflow: false }),
          }),
        ];
        if (l.arrows && g instanceof LineString) {
          const segments: [number[], number[]][] = [];
          g.forEachSegment((a, b) => void segments.push([a, b]));
          const every = Math.max(1, Math.round(segments.length / 6));
          segments.forEach(([a, b], i) => {
            if (i % every !== Math.floor(every / 2) && i !== segments.length - 1) return;
            const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
            styles.push(
              new Style({
                geometry: new Point(i === segments.length - 1 ? b : [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]),
                image: new RegularShape({ points: 3, radius: 7, rotation: Math.PI / 2 - angle, rotateWithView: true, fill: new Fill({ color: c }), stroke: new Stroke({ color: halo, width: 1 }) }),
              }),
            );
          });
        }
        return styles;
      });
      source.addFeature(f);
    }
    if (map.route && map.places.length > 1) {
      const line = new Feature({ geometry: new LineString(map.places.map((p) => fromLonLat([p.lon, p.lat]))) });
      line.setStyle(new Style({ stroke: new Stroke({ color: css("--muted"), width: 2.5, lineDash: [6, 5] }) }));
      source.addFeature(line);
    }
    map.places.forEach((p, i) => {
      const at = new Point(fromLonLat([p.lon, p.lat]));
      placeAt.push(at);
      const f = new Feature({ geometry: at, about: `place ${i + 1} of ${map.places.length} on the map: ${p.name}${p.value !== undefined && map.sized ? `, ${map.sized.measure} ${fmt(p.value)}${map.sized.unit ? ` ${map.sized.unit}` : ""}` : ""}${p.note ? ` (${p.note})` : ""}` });
      const c = colorOf(p.group);
      f.setStyle(
        new Style({
          image: new Circle({ radius: radiusOf(p.value), fill: new Fill({ color: p.value !== undefined ? hexA(c, 0.75) : c }), stroke: new Stroke({ color: halo, width: 2 }), ...(p.approximate ? { stroke: new Stroke({ color: css("--fail"), width: 2, lineDash: [2, 2] }) } : {}) }),
          text: new Text({
            text: `${map.route ? `${i + 1}. ` : ""}${p.name}${p.approximate ? "?" : ""}`,
            font: "12px sans-serif",
            offsetY: -14,
            fill: new Fill({ color: text }),
            stroke: new Stroke({ color: halo, width: 3 }),
          }),
          zIndex: 10,
        }),
      );
      source.addFeature(f);
    });
    // Regions shaded by their number, under everything else; those without a figure are outlined only.
    const regionSource = new VectorSource();
    const r = map.regions;
    let gone = false;
    if (r)
      void fetch(`/api/boundaries/${r.set}`)
        .then((res) => (res.ok ? res.json() : null))
        .then((fc) => {
          if (!fc || gone) return;
          const fs = geo.readFeatures(fc, { dataProjection: "EPSG:4326", featureProjection: "EPSG:3857" });
          const muted = css("--muted");
          for (const f of fs) {
            const v = r.values[String(f.get("id"))];
            const named = `${f.get("name")}${f.get("parent") ? ` (${f.get("parent")})` : ""}`;
            f.set("about", v === undefined ? `${named}: no figure` : `${named}: ${r.measure} ${fmt(v)}${r.unit ? ` ${r.unit}` : ""}`);
            f.setStyle(
              new Style({
                fill: v === undefined ? undefined : new Fill({ color: shade(stepOf(v)) }),
                stroke: new Stroke({ color: v === undefined ? hexA(muted.startsWith("#") ? muted : "#888888", 0.35) : hexA(css("--fig-1"), 0.5), width: 0.6 }),
              }),
            );
          }
          regionSource.addFeatures(fs);
          // With nothing else to fit, fit the regions that have a figure.
          if (!map.places.length && !lineAt.length) {
            const ext = createEmpty();
            for (const f of fs) if (r.values[String(f.get("id"))] !== undefined) extend(ext, f.getGeometry()!.getExtent());
            if (!isEmpty(ext)) olRef.current?.getView().fit(ext, { padding: [30, 30, 30, 30], maxZoom: 9 });
          }
        })
        .catch(() => {});
    const ol = new OlMap({
      target: el.current,
      layers: [new TileLayer({ source: new OSM(), className: "map-tiles" }), new VectorLayer({ source: regionSource }), new VectorLayer({ source, declutter: true })],
      view: new View({ center: fromLonLat([0, 20]), zoom: 2 }),
      // The wheel belongs to the canvas; zoom with the buttons, a double click, or a pinch.
      interactions: defaultInteractions({ mouseWheelZoom: false }),
    });
    // Fit the places; outlines are context (France's overseas islands mustn't zoom out to the world).
    // With no places, fit the outlines' main pieces.
    const ext = createEmpty();
    for (const g of map.places.length ? [...placeAt, ...lineAt] : lineAt.length ? lineAt : mainPieces) extend(ext, g.getExtent());
    if (!isEmpty(ext)) ol.getView().fit(ext, { padding: [50, 60, 40, 60], maxZoom: 9 });
    olRef.current = ol;
    // Reachable from the page, so scripts (the explainer's recorder) can find a place on screen.
    (el.current as HTMLDivElement & { __ol?: OlMap }).__ol = ol;
    // For a call: the place or area under the pointer, in the map's terms.
    ol.on("pointermove", (e) => {
      const box = el.current;
      if (!box) return;
      let what = "";
      ol.forEachFeatureAtPixel(e.pixel, (f) => {
        what = (f.get("about") as string) ?? "";
        return Boolean(what);
      });
      // Shown too, as the pointer's tooltip: the region's name and number, a line's name.
      box.title = what.replace(/^(place \d+ of \d+ on the map: |the line |the outlined area )/, "");
      if (what) box.dataset.f = what;
      else {
        const [lon, lat] = toLonLat(e.coordinate);
        box.dataset.f = `a spot on the map near ${lat.toFixed(2)}, ${lon.toFixed(2)} (no place there)`;
      }
    });
    return () => {
      gone = true;
      ol.setTarget(undefined);
      olRef.current = null;
    };
    // `drawn` stands for the map's contents.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawn]);

  const go = (i: number) => {
    const p = map.places[i];
    setPicked(i);
    olRef.current?.getView().animate({ center: fromLonLat([p.lon, p.lat]), zoom: Math.max(olRef.current.getView().getZoom() ?? 6, 7), duration: 400 });
  };

  return (
    <div className="figure figure-map" onPointerDown={(e) => e.stopPropagation()}>
      <div ref={el} className="map-box" />
      {groups.length > 1 && (
        <div className="figure-legend small">
          {groups.map((g) => (
            <span key={g}>
              <i style={{ background: colorOf(g) }} />
              {g}
            </span>
          ))}
        </div>
      )}
      {map.regions && (
        <div className="figure-legend map-scale small" title={`${map.regions.title}. Outlines: ${map.regions.source}`}>
          <strong>
            {map.regions.measure}
            {map.regions.unit ? ` (${map.regions.unit})` : ""}
          </strong>
          {steps.map((lo, i) => {
            const hi = steps[i + 1];
            return (
              <span key={i}>
                <i style={{ background: shade(i) }} />
                {hi === undefined ? (i === 0 ? fmt(lo) : `${fmt(lo)} and up`) : `${fmt(lo)} to under ${fmt(hi)}`}
              </span>
            );
          })}
        </div>
      )}
      {map.sized && sizedValues.length > 0 && (
        <p className="small muted">
          Dots are sized by {map.sized.measure.toLowerCase()}
          {map.sized.unit ? ` (${map.sized.unit})` : ""}: {fmt(vMin)} to {fmt(vMax)}.
        </p>
      )}
      {map.caption && <p className="small figure-caption">{map.caption}</p>}
      {map.places.length > 0 && (
      <ol className={`map-places small${map.route ? "" : " unordered"}`}>
        {map.places.map((p, i) => (
          <li key={i} className={picked === i ? "on" : ""} data-f={`place ${i + 1} of ${map.places.length} in the map's list: ${p.name}`}>
            <button type="button" className="link" onClick={() => go(i)} title="Show it on the map">
              {p.name}
            </button>
            {p.approximate && <span className="map-approx" title="The geocoder couldn't find it; placed where the model thought it is"> roughly placed</span>}
            {p.note && <span className="muted">: {p.note}</span>}
          </li>
        ))}
      </ol>
      )}
      {map.lines?.length ? (
        <ul className="map-places small unordered">
          {map.lines.map((l, i) => (
            <li key={i}>
              <strong style={{ color: colorOf(l.group) }}>{l.name}</strong>
              {l.note && <span className="muted">: {l.note}</span>}
            </li>
          ))}
        </ul>
      ) : null}
      {map.sources?.length || map.fromMemory || map.regions ? (
        <p className="small muted map-sources">
          {map.sources?.length ? (
            <>
              From{" "}
              {map.sources.map((s, i) => (
                <span key={s.url}>
                  {i ? ", " : ""}
                  <a href={s.url} target="_blank" rel="noreferrer">
                    {s.title}
                  </a>
                </span>
              ))}
              .{" "}
            </>
          ) : null}
          {map.fromMemory ? "Some figures are from the librarian's memory, not a source: check them. " : ""}
          {map.regions ? `Outlines: ${map.regions.source}.` : ""}
        </p>
      ) : null}
      {map.missing?.length ? <p className="small muted">Couldn't find: {map.missing.join(", ")}.</p> : null}
      {map.areas?.length ? <p className="small muted">Outlines are today's borders.</p> : null}
    </div>
  );
}
