import type { Departure, Leg, LatLng, StopHit } from "../types";
import type { DepartureQuery, RouteQuery, TransitProvider } from "./types";
import { getJSON } from "../lib/http";
import { decodePolyline } from "../lib/geo";
import { addMin, diffMin } from "../lib/format";

/**
 * Transitous (https://transitous.org): freie Auskunft auf Basis von MOTIS, erlaubt Browser-Anfragen (CORS).
 * Eine Schnittstelle für die Verkehrsverbünde außerhalb Bayerns. Die Nutzungsregeln verlangen quelloffene, nicht kommerzielle
 * Apps, sparsame Abfragen, eine erkennbare Herkunft (Referer) und einen Link auf die Datenquellen.
 */
const API = "https://api.transitous.org/api";
const INIT: RequestInit = { referrerPolicy: "no-referrer-when-downgrade" };
/** Nur Nah- und Regionalverkehr: Fernzüge, Fernbusse und Flüge helfen auf dem täglichen Weg nicht */
const LOCAL_MODES = "TRAM,SUBWAY,FERRY,BUS,REGIONAL_RAIL,SUBURBAN,FUNICULAR,AERIAL_LIFT,ODM";

const TYPES: Record<string, string> = {
  SUBURBAN: "SBAHN", METRO: "SBAHN", SUBWAY: "UBAHN", TRAM: "TRAM", BUS: "BUS", COACH: "BUS",
  REGIONAL_RAIL: "BAHN", REGIONAL_FAST_RAIL: "BAHN", RAIL: "BAHN", LONG_DISTANCE: "BAHN", HIGHSPEED_RAIL: "BAHN", NIGHT_RAIL: "BAHN",
  FERRY: "SCHIFF", FUNICULAR: "SEILBAHN", AERIAL_LIFT: "SEILBAHN", AREAL_LIFT: "SEILBAHN", CABLE_CAR: "SEILBAHN", ODM: "RUFTAXI", FLEX: "RUFTAXI"
};
const TYPE_NAMES: Record<string, string> = { SBAHN: "S-Bahn", UBAHN: "U-Bahn", TRAM: "Tram", BUS: "Bus", BAHN: "Bahn", SCHIFF: "Fähre", SEILBAHN: "Seilbahn", RUFTAXI: "Rufbus" };
/** Linie ohne Zugnummer: „RE28 (4958)“ → „RE28“ */
const lineOf = (o: any, type: string) => String(o.displayName || o.routeShortName || o.tripShortName || TYPE_NAMES[type] || "?").replace(/\s*\(\d+\)$/, "");
function typeOf(o: any): string {
  if (o.mode === "WALK") return "PEDESTRIAN";
  const t = TYPES[o.mode] || "BAHN";
  return t === "BAHN" && /^S\s?\d/.test(o.displayName || "") ? "SBAHN" : t;   // manche Quellen führen S-Bahnen als Regionalzug
}
/** Der Europa-Datensatz der Bahnhöfe trägt die Jahreszahl in der Kennung. Die Kennung aus dem deutschen Datensatz bleibt gültig. */
export const stableId = (id: string): string => { const m = /^at-Railway-.*_(de:\d+:\d+)/.exec(id); return m ? `de-DELFI_${m[1]}` : id; };

const stationId = (p: any): string | null => p?.parentId || p?.stopId || null;
const ll = (p: any): LatLng | null => p && isFinite(p.lat) && isFinite(p.lon) ? [p.lat, p.lon] : null;
const texts = (alerts: any): string[] => (Array.isArray(alerts) ? alerts : []).map(a => a?.headerText || a?.descriptionText).filter(Boolean).map(String);
const delayMin = (real: Date, plan: Date) => Math.floor(+real / 60000) - Math.floor(+plan / 60000);

function polyOf(g: any): LatLng[] | null {
  if (!g?.points || !(g.length > 1)) return null;
  try { return decodePolyline(g.points, g.precision ?? 6); } catch { return null; }
}

/** Eine MOTIS-Verbindung in Abschnitte umwandeln. Fußwege innerhalb derselben Station am Anfang und Ende entfallen. */
export function normalizeItinerary(it: any): Leg[] {
  const raw: any[] = it.legs;
  const legs = raw.map((l): Leg => {
    const type = typeOf(l), walk = type === "PEDESTRIAN";
    const depPlan = new Date(l.scheduledStartTime || l.startTime), arrPlan = new Date(l.scheduledEndTime || l.endTime);
    const rt = !walk && !!l.realTime;
    const depReal = new Date(l.startTime), arrReal = new Date(l.endTime);
    return {
      type, line: walk ? "Fußweg" : lineOf(l, type),
      dest: walk ? "" : l.headsign || l.tripTo?.name || "", from: l.from.name, to: l.to.name,
      fromId: stationId(l.from), toId: stationId(l.to),
      platform: l.from.track || l.from.scheduledTrack || undefined, toPlatform: l.to.track || l.to.scheduledTrack || undefined,
      platformChanged: !!(l.from.track && l.from.scheduledTrack && l.from.track !== l.from.scheduledTrack),
      depPlan, arrPlan, rt, depDelay: rt ? delayMin(depReal, depPlan) : null, arrDelay: rt ? delayMin(arrReal, arrPlan) : null,
      cancelled: !!l.cancelled || !!l.from.cancelled || !!l.to.cancelled,
      depReal: walk || rt ? depReal : depPlan, arrReal: walk || rt ? arrReal : arrPlan,
      dur: Math.max(1, diffMin(arrPlan, depPlan)), msgs: [...new Set(texts(l.alerts))],
      fromLL: ll(l.from), toLL: ll(l.to), poly: polyOf(l.legGeometry)
    };
  });
  const idle = (l: Leg | undefined) => !!l && l.type === "PEDESTRIAN" && (l.fromId === l.toId || +l.arrPlan <= +l.depPlan || !l.fromId || !l.toId);
  while (idle(legs[0])) legs.shift();
  while (idle(legs[legs.length - 1])) legs.pop();
  if (!legs.some(l => l.type !== "PEDESTRIAN")) throw new Error("keine Fahrt");
  return legs;
}

export function normalizeStopTime(s: any): Departure {
  const planned = new Date(s.place.scheduledDeparture || s.place.departure);
  const real = s.realTime && s.place.departure ? new Date(s.place.departure) : planned;
  const type = typeOf(s);
  return {
    label: lineOf(s, type), destination: s.headsign || s.tripTo?.name || "", type,
    planned, real, realtime: !!s.realTime, delay: s.realTime ? delayMin(real, planned) : null,
    platform: s.place.track || s.place.scheduledTrack || undefined,
    platformChanged: !!(s.place.track && s.place.scheduledTrack && s.place.track !== s.place.scheduledTrack),
    cancelled: !!(s.cancelled || s.tripCancelled), messages: [...new Set(texts(s.place.alerts))]
  };
}

/** Ortsname eines Treffers (Stadt oder Gemeinde) */
function placeOf(m: any): string {
  const areas: any[] = Array.isArray(m.areas) ? m.areas : [];
  return (areas.find(a => a.default) || areas.find(a => a.adminLevel === 8) || areas.find(a => a.adminLevel === 6))?.name || "";
}

async function searchStops(center: LatLng | null, query: string, signal?: AbortSignal): Promise<StopHit[]> {
  const bias = center ? `&place=${center.join(",")}&placeBias=3` : "";
  const r = await fetch(`${API}/v1/geocode?text=${encodeURIComponent(query)}&type=STOP&language=de${bias}`, { ...INIT, signal, headers: { Accept: "application/json" } });
  if (!r.ok) throw new Error("HTTP " + r.status);
  const seen = new Set<string>(), out: StopHit[] = [];
  for (const m of (await r.json()) as any[]) {
    if (m.type !== "STOP" || !m.id || (m.country && m.country !== "DE")) continue;
    const id = stableId(m.id), types = [...new Set<string>((m.modes || []).map((x: string) => TYPE_NAMES[TYPES[x]] || "").filter(Boolean))];
    if (seen.has(id) || !types.length) continue;   // ohne Verkehrsmittel: z. B. Treffpunkte für Mitfahrten
    seen.add(id);
    out.push({ id, name: m.name, place: placeOf(m), types });
    if (out.length >= 8) break;
  }
  return out;
}

async function routes(q: RouteQuery): Promise<Leg[][]> {
  const p = new URLSearchParams({
    fromPlace: q.from, toPlace: q.to, time: q.when.toISOString(), arriveBy: String(q.arrival),
    transitModes: LOCAL_MODES, searchWindow: String((q.windowMin ?? 60) * 60), numItineraries: "5", maxItineraries: "14", language: "de"
  });
  const res = await getJSON<any>(`${API}/v6/plan?${p}`, 20000, INIT).catch(e => {
    if ((e as { status?: number }).status === 404) throw new Error("Eine Haltestelle ist in der Auskunft nicht mehr bekannt. Bitte in der Strecke neu auswählen.");
    throw e;
  });
  const out: Leg[][] = [];
  (res?.itineraries || []).forEach((it: any) => { try { out.push(normalizeItinerary(it)); } catch { /* unbrauchbare Verbindung überspringen */ } });
  return out;
}

async function departures(stopId: string, q: DepartureQuery): Promise<Departure[]> {
  const p = new URLSearchParams({ stopId, n: String(q.limit), time: addMin(new Date(), q.offsetMinutes || 0).toISOString(), language: "de" });
  const res = await getJSON<any>(`${API}/v6/stoptimes?${p}`, 15000, INIT);
  const all: Departure[] = (res?.stopTimes || []).map(normalizeStopTime);
  return q.types?.length ? all.filter(d => q.types!.includes(d.type)) : all;
}

interface Region { id: string; name: string; longName: string; region: string; center: LatLng | null; url: string }

/** Verbund auf Basis von Transitous: gleiche Schnittstelle, die Haltestellensuche bevorzugt das jeweilige Gebiet */
export function transitousProvider(r: Region): TransitProvider {
  return {
    id: r.id, name: r.name, longName: r.longName, region: r.region,
    sourceNote: `Transitous (transitous.org), freie Fahrplanauskunft aus den offenen Daten der Verkehrsunternehmen. Echtzeit gibt es, soweit sie für den ${r.name} veröffentlicht wird`,
    officialUrl: r.url, officialLabel: new URL(r.url).hostname.replace(/^www\./, ""),
    attribution: { label: "Transitous", url: "https://transitous.org/sources/" },
    gentle: true,
    isValidStopId: id => /^[A-Za-z][\w-]*_.+/.test(id),
    stationKey: id => id || null,
    searchStops: (q, signal) => searchStops(r.center, q, signal),
    routes, departures
  };
}
