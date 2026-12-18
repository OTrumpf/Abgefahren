import { useEffect, useRef, useSyncExternalStore } from "react";
import L from "leaflet";
import type { Conn, Leg, LatLng, Transfer } from "../types";
import { fmt } from "../lib/format";
import { pointAlong } from "../lib/geo";
import { geo, geoSubscribe, geoVersion, startGeo } from "../lib/geoloc";
import { WALK_SVG, WalkIcon } from "./common";

const MAP_TYPES: [string, string, string][] = [["SBAHN", "S-Bahn", "--s2"], ["UBAHN", "U-Bahn", "--ubahn"], ["BUS", "Bus", "--bus"], ["TRAM", "Tram", "--tram"]];
const tok = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || "#888";
function legColor(t: string) {
  return t === "SBAHN" ? tok("--s2") : t === "UBAHN" ? tok("--ubahn") : t === "TRAM" ? tok("--tram") : (t === "BUS" || t === "REGIONAL_BUS") ? tok("--bus") : t === "PEDESTRIAN" ? tok("--walk") : tok("--muted");
}
const legPts = (l: Leg): LatLng[] => (l.poly && l.poly.length > 1) ? l.poly : ([l.fromLL, l.toLL].filter(Boolean) as LatLng[]);

function arrowIcon(color: string, brg: number) {
  return L.divIcon({
    className: "dirarrow", iconSize: [22, 22], iconAnchor: [11, 11],
    html: `<svg viewBox="0 0 22 22" width="22" height="22" style="transform:rotate(${brg.toFixed(0)}deg)"><circle cx="11" cy="11" r="10" fill="${color}" stroke="#fff" stroke-width="2"/><path d="M11 5l5 8h-3.5v4h-3v-4H6z" fill="#fff"/></svg>`
  });
}
const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));

/** Fahrzeuglinie im Umsteigeplan: ganze Strecke und Pfeile in Fahrtrichtung nahe am Umstieg */
function drawVehicleNear(l: Leg, atEnd: boolean, group: L.LayerGroup, bounds: LatLng[]) {
  const pts = legPts(l);
  if (pts.length < 2) return;
  const col = legColor(l.type);
  L.polyline(pts, { color: tok("--surface"), weight: 9, opacity: .9 }).addTo(group);
  L.polyline(pts, { color: col, weight: 6, opacity: 1, lineCap: "round" }).bindTooltip(esc(`${l.line} Richtung ${l.dest}`), { sticky: true }).addTo(group);
  [70, 250, 800, 2500].forEach((m, i) => {
    const p = pointAlong(pts, m, atEnd);
    if (!p) return;
    L.marker(p.pos, { icon: arrowIcon(col, p.brg), keyboard: false, title: `${l.line} Richtung ${l.dest}` }).addTo(group);
    if (i <= 1) bounds.push(p.pos);   // 70 m und 250 m: beide Linien ragen sichtbar aus dem Umstiegsbereich
  });
}

function drawTransfer(c: Conn, t: Transfer, group: L.LayerGroup): LatLng[] {
  const bounds: LatLng[] = [];
  const fg = tok("--fg"), bg = tok("--surface");
  const prev = c.legs[t.afterIdx], next = c.legs[t.toIdx];
  drawVehicleNear(prev, true, group, bounds);
  drawVehicleNear(next, false, group, bounds);
  const between = c.legs.slice(t.afterIdx + 1, t.toIdx);
  between.forEach(l => {
    const pts = legPts(l);
    if (pts.length < 2) return;
    pts.forEach(p => bounds.push(p));
    L.polyline(pts, { color: legColor("PEDESTRIAN"), weight: 4, dashArray: "2 8", lineCap: "round" }).bindTooltip(`${WALK_SVG} ${l.dur} min`, { sticky: true }).addTo(group);
  });
  if (!between.length && prev.toLL && next.fromLL && (prev.toLL[0] !== next.fromLL[0] || prev.toLL[1] !== next.fromLL[1])) {
    L.polyline([prev.toLL, next.fromLL], { color: legColor("PEDESTRIAN"), weight: 4, dashArray: "2 8" }).addTo(group);
  }
  if (prev.toLL) { bounds.push(prev.toLL); L.circleMarker(prev.toLL, { radius: 8, color: bg, weight: 3, fillColor: legColor(prev.type), fillOpacity: 1 }).bindTooltip(esc(`Aussteigen: ${prev.to}`), { direction: "top", offset: [0, -8] }).addTo(group); }
  if (next.fromLL) { bounds.push(next.fromLL); L.circleMarker(next.fromLL, { radius: 8, color: fg, weight: 3, fillColor: bg, fillOpacity: 1 }).bindTooltip(esc(`Einsteigen: ${next.from}`), { direction: "top", offset: [0, 8] }).addTo(group); }
  return bounds;
}

function drawConn(c: Conn, group: L.LayerGroup): LatLng[] {
  const bounds: LatLng[] = [];
  c.legs.forEach(l => {
    const pts = legPts(l);
    if (pts.length < 2) return;
    pts.forEach(p => bounds.push(p));
    const walk = l.type === "PEDESTRIAN";
    if (!walk) L.polyline(pts, { color: tok("--surface"), weight: 9, opacity: .9 }).addTo(group);
    L.polyline(pts, { color: legColor(l.type), weight: walk ? 4 : 6, opacity: 1, dashArray: walk ? "2 8" : undefined, lineCap: "round" })
      .bindTooltip(walk ? `${WALK_SVG} ${l.dur} min` : esc(`${l.line} Richtung ${l.dest}`), { sticky: true }).addTo(group);
  });
  const fg = tok("--fg"), bg = tok("--surface"), acc = tok("--accent");
  const first = c.legs[0], last = c.legs[c.legs.length - 1];
  if (first.fromLL) L.circleMarker(first.fromLL, { radius: 7, color: bg, weight: 3, fillColor: fg, fillOpacity: 1 }).bindTooltip(esc(`Start: ${first.from} ${fmt(first.depPlan)}`)).addTo(group);
  c.vehicles.slice(1).forEach(v => {
    if (!v.fromLL) return;
    const t = c.transfers.find(x => c.legs[x.toIdx] === v);
    L.circleMarker(v.fromLL, { radius: 8, color: fg, weight: 3, fillColor: bg, fillOpacity: 1 })
      .bindTooltip(esc(`Umstieg: ${v.line} ${fmt(v.depPlan)}${t ? ` (${t.total} min)` : ""}`), { direction: "top", offset: [0, -8] }).addTo(group);
  });
  if (last.toLL) L.circleMarker(last.toLL, { radius: 7, color: bg, weight: 3, fillColor: acc, fillOpacity: 1 }).bindTooltip(esc(`Ziel: ${last.to} ${fmt(last.arrPlan)}`)).addTo(group);
  return bounds;
}

interface MapState { map: L.Map; group: L.LayerGroup; geoGroup: L.LayerGroup; fitted: boolean; btn: HTMLButtonElement | null; fitting?: boolean; fit?: () => void; bounds: LatLng[]; maxZoom: number; touched: boolean }

function drawGeo(m: MapState) {
  m.geoGroup.clearLayers();
  if (m.btn) { m.btn.classList.toggle("on", geo.status === "on"); m.btn.classList.toggle("wait", geo.status === "wait"); }
  if (!geo.pos) return;
  const me = tok("--me");
  if (geo.acc > 15) L.circle(geo.pos, { radius: geo.acc, color: me, weight: 1, opacity: .5, fillColor: me, fillOpacity: .12, interactive: false }).addTo(m.geoGroup);
  L.circleMarker(geo.pos, { radius: 7, color: "#fff", weight: 3, fillColor: me, fillOpacity: 1 }).bindTooltip("Mein Standort", { direction: "top", offset: [0, -8] }).addTo(m.geoGroup);
}

/** Karte einer Verbindung (ganze Fahrt) oder eines Umstiegs (transferIdx) */
export function MapView({ conn, transferIdx }: { conn: Conn; transferIdx?: number }) {
  const el = useRef<HTMLDivElement>(null);
  const st = useRef<MapState | null>(null);
  const gv = useSyncExternalStore(geoSubscribe, geoVersion);

  useEffect(() => {
    if (!el.current) return;
    const map = L.map(el.current, { scrollWheelZoom: false, dragging: !L.Browser.mobile, tap: false, zoomControl: true, attributionControl: true, zoomAnimation: false, fadeAnimation: false, markerZoomAnimation: false } as L.MapOptions);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { subdomains: "abc", maxZoom: 18, attribution: "© OpenStreetMap-Mitwirkende" }).addTo(map);
    const s: MapState = { map, group: L.layerGroup().addTo(map), geoGroup: L.layerGroup().addTo(map), fitted: false, btn: null, bounds: [], maxZoom: 15, touched: false };
    // Nach Zoomen/Verschieben durch die Person nicht mehr automatisch einpassen
    map.on("zoomstart movestart", () => { if (!s.fitting) s.touched = true; });
    const fit = () => { if (s.touched || !s.bounds.length) return; s.fitting = true; s.map.invalidateSize(); s.map.fitBounds(L.latLngBounds(s.bounds), { padding: [28, 28], maxZoom: s.maxZoom, animate: false }); s.fitting = false; s.fitted = true; };
    s.fit = fit;
    // Größe ändert sich (Aufklappen, Drehen, Layout): Ausschnitt neu einpassen, damit beide Linien im Bild bleiben
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => fit()) : null;
    ro?.observe(el.current);
    const Ctl = L.Control.extend({
      options: { position: "topright" },
      onAdd(m: L.Map) {
        const b = L.DomUtil.create("button", "locbtn") as HTMLButtonElement;
        b.type = "button"; b.title = "Mein Standort"; b.setAttribute("aria-label", "Mein Standort anzeigen");
        b.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/><circle cx="12" cy="12" r="8"/></svg>';
        L.DomEvent.disableClickPropagation(b);
        L.DomEvent.on(b, "click", () => startGeo(() => { if (geo.pos) m.setView(geo.pos, Math.max(m.getZoom(), 15)); }));
        s.btn = b;
        return b;
      }
    });
    new Ctl().addTo(map);
    st.current = s;
    return () => { ro?.disconnect(); map.remove(); st.current = null; };
  }, []);

  useEffect(() => {
    const s = st.current;
    if (!s) return;
    s.group.clearLayers();
    const t = transferIdx != null ? conn.transfers[transferIdx] : undefined;
    const b = t ? drawTransfer(conn, t, s.group) : drawConn(conn, s.group);
    s.bounds = b; s.maxZoom = t ? 17 : 15;
    const id = window.setTimeout(() => { if (!s.fitted) s.fit?.(); else s.map.invalidateSize(); }, 0);
    return () => clearTimeout(id);
  }, [conn, transferIdx]);

  useEffect(() => { if (st.current) drawGeo(st.current); }, [gv]);

  return <div className="map" ref={el} role="img" aria-label={transferIdx != null ? "Karte des Umstiegs" : "Karte der Verbindung"} />;
}

/** Karte mit Legende und Hinweis zum Standort */
export function MapBox({ conn }: { conn: Conn }) {
  useSyncExternalStore(geoSubscribe, geoVersion);
  const types = new Set(conn.legs.map(l => l.type === "REGIONAL_BUS" ? "BUS" : l.type));
  return (
    <div className="mapbox">
      <MapView conn={conn} />
      <div className="maplegend">
        {MAP_TYPES.filter(([t]) => types.has(t)).map(([t, n, v]) => <span key={t}><i style={{ background: `var(${v})` }} />{n}</span>)}
        {types.has("PEDESTRIAN") && <span><i style={{ background: "repeating-linear-gradient(90deg,var(--walk) 0 4px,transparent 4px 7px)" }} /><WalkIcon /></span>}
        <span><b />Umstieg</span><span><s />Mein Standort</span>
      </div>
      {geo.err && <div className="mapnote geoerr">{geo.err}</div>}
    </div>
  );
}
