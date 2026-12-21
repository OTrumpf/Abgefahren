import { useSyncExternalStore } from "react";
import type { Conn, Leg } from "../types";
import { dbDiffText, dbFor, legDone } from "../lib/db";
import { diffMin, fmt, fmtShortDay, sameDay } from "../lib/format";
import { wxAt } from "../lib/weather";
import type { LatLng } from "../types";

// Fußgänger-Symbol (Material Icons, Apache 2.0)
const WALK_PATH = "M13.5 5.5c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zM9.8 8.9L7 23h2.1l1.8-8 2.1 2v6h2v-7.5l-2.1-2 .6-3C14.8 12 16.8 13 19 13v-2c-1.9 0-3.5-1-4.3-2.4l-1-1.6c-.4-.6-1-1-1.7-1-.3 0-.5.1-.8.1L6 8.3V13h2V9.6l1.8-.7";
export const WalkIcon = ({ walking }: { walking?: boolean }) => <svg className={walking ? "wi walking" : "wi"} viewBox="0 0 24 24" role="img" aria-label="Fußweg"><title>Fußweg</title><path d={WALK_PATH} /></svg>;
/** Als Text für Leaflet-Tooltips */
export const WALK_SVG = `<svg class="wi" viewBox="0 0 24 24" role="img" aria-label="Fußweg"><title>Fußweg</title><path d="${WALK_PATH}"/></svg>`;

const COLORS: Record<string, string> = { SBAHN: "--s2", UBAHN: "--ubahn", TRAM: "--tram", BUS: "--bus", REGIONAL_BUS: "--bus", RUFTAXI: "--bus", BAHN: "--bahn", SCHIFF: "--ship", SEILBAHN: "--bahn", PEDESTRIAN: "--walk" };
/** Name der CSS-Variable mit der Farbe des Verkehrsmittels */
export const colorName = (t: string) => COLORS[t] || "--muted";
export const colorVar = (t: string) => `var(${colorName(t)})`;
/** Legende: ein Eintrag je Farbe */
export const VEHICLE_TYPES: [string, string][] = [["SBAHN", "S-Bahn"], ["UBAHN", "U-Bahn"], ["TRAM", "Tram"], ["BUS", "Bus"], ["BAHN", "Regionalzug"], ["SCHIFF", "Fähre"], ["SEILBAHN", "Seilbahn"]];
export const legendType = (t: string) => t === "REGIONAL_BUS" || t === "RUFTAXI" ? "BUS" : t;

export function Chip({ type, line, dur, walking }: { type: string; line: string; dur?: number; walking?: boolean }) {
  if (type === "PEDESTRIAN") return <span className="chip PEDESTRIAN"><WalkIcon walking={walking} />{dur} min</span>;
  return <span className="chip" style={{ background: colorVar(type) }}>{line}</span>;
}

export function Delay({ delay, rt, cancelled }: { delay: number | null; rt: boolean; cancelled?: boolean }) {
  if (cancelled) return <span className="delay bad">fällt aus</span>;
  if (!rt || delay == null) return <span className="delay none">Fahrplan</span>;
  if (delay <= 0) return <span className="delay ok">pünktlich</span>;
  return null;
}

/** Bei Verspätung: effektive Zeit in Rot, ursprüngliche Zeit in normaler Farbe daneben; sonst nur die Planzeit */
export function TimeView({ planned, real, delay, rt }: { planned: Date; real: Date; delay: number | null; rt: boolean }) {
  const late = rt && real && diffMin(real, planned) > 0 && (delay == null || delay > 0);
  if (!late) return <>{fmt(planned)}</>;
  return <>
    <span className="rt-late" title={`voraussichtlich, ${diffMin(real, planned)} min später`}>{fmt(real)}</span>
    <span className="t-plan" title="planmäßig">{fmt(planned)}</span>
  </>;
}

/** DB-Zeit nur zeigen, wenn sie von der Angabe des Verbunds abweicht */
export function DbTag({ leg, kind }: { leg: Leg; kind: "dp" | "ar" }) {
  if (leg.type !== "SBAHN") return null;
  const e = dbFor(leg, kind);
  const t = dbDiffText(e, kind === "dp" ? leg.depReal : leg.arrReal, leg.cancelled, fmt);
  return t ? <span className="dbt" title="Abweichende Angabe der Deutschen Bahn">{t}</span> : null;
}

export function Done({ leg, kind }: { leg: Leg; kind: "dp" | "ar" }) {
  useTick();
  const d = legDone(leg, kind);
  if (!d) return null;
  const title = d.db ? "Von der DB gemeldet" : leg.rt ? "Nach Echtzeitdaten" : "Nach Fahrplan";
  return <span className="delay done" title={title}>{kind === "dp" ? "abgefahren" : "angekommen"} {fmt(d.t)}</span>;
}

/** Abfahrtsdatum nur zeigen, wenn die Fahrt nicht heute ist */
export const DateTag = ({ d }: { d: Date }) => sameDay(d, new Date()) ? null : <div className="ddate">{fmtShortDay(d)}</div>;

export function Wx({ p, time }: { p: LatLng | null; time: Date }) {
  const w = wxAt(p, time, fmt);
  if (!w) return null;
  return <> <span className="wx" title={w.tip} aria-label={w.tip}>{w.icon} {w.temp}°{w.prob != null && w.prob >= 20 ? ` · ${w.prob} %` : ""}</span></>;
}

// Gemeinsamer Zeitgeber für den Fortschrittspunkt auf dem Linienbalken (alle 5 s)
let tickN = 0;
const tickSubs = new Set<() => void>();
let tickTimer: number | undefined;
const tickSubscribe = (fn: () => void) => {
  tickSubs.add(fn);
  if (tickTimer == null) tickTimer = window.setInterval(() => { if (!document.hidden) { tickN++; tickSubs.forEach(f => f()); } }, 5000);
  return () => { tickSubs.delete(fn); if (!tickSubs.size && tickTimer != null) { clearInterval(tickTimer); tickTimer = undefined; } };
};
export const useTick = () => useSyncExternalStore(tickSubscribe, () => tickN);

export const hasConn = (c: Conn | null | undefined): c is Conn => !!c;
