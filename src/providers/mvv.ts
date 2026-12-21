import type { Departure, Leg, LatLng, StopHit } from "../types";
import type { DepartureQuery, RouteQuery, TransitProvider } from "./types";
import { getJSON } from "../lib/http";
import { dhidOf } from "../lib/dhid";
import { safeDecode } from "../lib/geo";
import { addMin, diffMin } from "../lib/format";

// Inoffizielle MVG-Schnittstelle. Deckt neben dem MVV ganz Bayern ab, teils mit Echtzeit (geprüft am 21.12.2026 u. a. für
// Nürnberg, Augsburg, Ingolstadt, Regensburg, Landshut, Würzburg). Außerhalb Bayerns kennt sie keine Haltestellen. Erlaubt Browser-Anfragen (CORS).
// Die MVV-EFA-Schnittstelle erlaubt keine Browser-Anfragen und wird deshalb nicht verwendet.
const API = "https://www.mvg.de/api/bgw-pt/v3";
const ALL_TYPES = "SBAHN,REGIONAL_BUS,BUS,BAHN,UBAHN,TRAM,RUFTAXI";
const TYPE_NAMES: Record<string, string> = { SBAHN: "S-Bahn", UBAHN: "U-Bahn", TRAM: "Tram", BUS: "Bus", REGIONAL_BUS: "Regionalbus", BAHN: "Bahn" };

const isBavarian = (id: string) => /^de:09\d+:\d+/.test(id);

const ll = (o: any): LatLng | null => (o && isFinite(o.latitude) && isFinite(o.longitude)) ? [o.latitude, o.longitude] : null;

export function normalizeLegs(c: any): Leg[] {
  return c.parts.map((p: any): Leg => {
    const depPlan = new Date(p.from.plannedDeparture);
    const arrPlan = new Date(p.to.plannedDeparture);
    const rt = !!p.realTime;
    const dDel: number | null = p.from.departureDelayInMinutes ?? (rt ? 0 : null);
    const aDel: number | null = p.to.arrivalDelayInMinutes ?? (rt ? (dDel ?? 0) : null);
    const msgs: string[] = [];
    (p.infos || []).forEach((i: any) => i && i.message && msgs.push(i.message));
    (p.messages || []).forEach((m: any) => { const t = m && (m.title || m.text || m.message); if (t) msgs.push(String(t)); });
    return {
      type: p.line.transportType, line: p.line.label, dest: p.line.destination,
      from: p.from.name, to: p.to.name,
      fromId: dhidOf(p.from.stationGlobalId || p.from.globalId), toId: dhidOf(p.to.stationGlobalId || p.to.globalId),
      toPlatform: p.to.platform, platform: p.from.platform, platformChanged: !!p.from.platformChanged,
      depPlan, arrPlan, depDelay: dDel, arrDelay: aDel, rt, cancelled: !!p.isCancelled,
      depReal: addMin(depPlan, dDel || 0), arrReal: addMin(arrPlan, aDel || 0),
      dur: Math.max(1, diffMin(arrPlan, depPlan)), msgs: [...new Set(msgs)],
      fromLL: ll(p.from), toLL: ll(p.to), poly: safeDecode(p.pathPolyline)
    };
  });
}

export function normalizeDeparture(d: any): Departure {
  const planned = new Date(d.plannedDepartureTime);
  const msgs = [...(d.infos || []), ...(d.messages || [])]
    .map((x: any) => typeof x === "string" ? x : x && (x.message || x.title || x.text)).filter(Boolean);
  return {
    label: d.label, destination: d.destination, type: d.transportType, planned,
    real: new Date(d.realtimeDepartureTime || d.plannedDepartureTime),
    realtime: !!d.realtime, delay: d.realtime ? (d.delayInMinutes ?? 0) : null,
    platform: d.platform, platformChanged: !!d.platformChanged, cancelled: !!d.cancelled, messages: [...new Set<string>(msgs)]
  };
}

interface MvgRegion { id: string; name: string; longName: string; region: string; officialUrl: string }

/** Verbund auf Basis der MVG-Schnittstelle (nur Bayern) */
export function mvgProvider(r: MvgRegion): TransitProvider {
  return {
  ...r,
  sourceNote: `Fahrplanauskunft der MVG (www.mvg.de, inoffizielle Schnittstelle, nur für private Nutzung)${r.id === "mvv" ? "" : `. Sie liefert auch Fahrten im Gebiet ${r.region}`}`,
  officialLabel: new URL(r.officialUrl).hostname.replace(/^www\./, ""),
  stationKey: dhidOf,
  isValidStopId: isBavarian,

  async searchStops(query, signal): Promise<StopHit[]> {
    const r = await fetch(`${API}/locations?query=${encodeURIComponent(query)}`, { signal, headers: { Accept: "application/json" } });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const j = await r.json();
    const arr: any[] = Array.isArray(j) ? j : (j && (j.locations || j.results)) || [];
    const seen = new Set<string>(), out: StopHit[] = [];
    for (const it of arr) {
      const id = it.globalId || it.stationGlobalId;
      if (!id || seen.has(id) || (it.type && it.type !== "STATION") || !isBavarian(id)) continue;
      seen.add(id);
      out.push({ id, name: it.name || it.place || id, place: it.place || "", types: (it.transportTypes || []).map((t: string) => TYPE_NAMES[t] || "").filter(Boolean) });
      if (out.length >= 8) break;
    }
    return out;
  },

  async routes(q: RouteQuery): Promise<Leg[][]> {
    const url = `${API}/routes?originStationGlobalId=${encodeURIComponent(q.from)}&destinationStationGlobalId=${encodeURIComponent(q.to)}` +
      `&routingDateTime=${encodeURIComponent(q.when.toISOString())}&routingDateTimeIsArrival=${q.arrival}&transportTypes=${ALL_TYPES}`;
    const res = await getJSON<any[]>(url);
    const out: Leg[][] = [];
    (res || []).forEach(c => { try { out.push(normalizeLegs(c)); } catch { /* unbrauchbare Verbindung überspringen */ } });
    return out;
  },

  async departures(stopId, q: DepartureQuery): Promise<Departure[]> {
    const types = q.types && q.types.length ? q.types.join(",") : ALL_TYPES;
    const off = q.offsetMinutes != null ? `&offsetInMinutes=${q.offsetMinutes}` : "";
    const res = await getJSON<any[]>(`${API}/departures?globalId=${encodeURIComponent(stopId)}&limit=${q.limit}${off}&transportTypes=${types}`);
    return (res || []).map(normalizeDeparture);
  }
  };
}

export const mvv = mvgProvider({ id: "mvv", name: "MVV", longName: "Münchner Verkehrs- und Tarifverbund", region: "München und Umland", officialUrl: "https://www.mvv-muenchen.de/" });
/** Weitere Netze in Bayern über dieselbe Schnittstelle */
export const BAVARIA = [
  mvgProvider({ id: "vgn", name: "VGN", longName: "Verkehrsverbund Großraum Nürnberg", region: "Nürnberg, Fürth, Erlangen", officialUrl: "https://www.vgn.de/" }),
  mvgProvider({ id: "avv-augsburg", name: "AVV", longName: "Augsburger Verkehrs- und Tarifverbund", region: "Augsburg", officialUrl: "https://www.avv-augsburg.de/" }),
  mvgProvider({ id: "bayern", name: "Bayern", longName: "Bus und Bahn in ganz Bayern", region: "Bayern, alle Orte", officialUrl: "https://www.bayern-fahrplan.de/" })
];
