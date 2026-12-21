// Zuletzt geladene Verbindungen merken: Beim Öffnen steht sofort etwas da, auch ohne Empfang.
import type { Conn, Leg } from "../types";
import { buildConn } from "./conn";

const KEY = "abgefahren-last";
const MAX_KEYS = 6, MAX_AGE = 4 * 3600000;
const DATES = ["depPlan", "arrPlan", "depReal", "arrReal"] as const;
type Entry = { t: number; legs: Leg[][] };

function all(): Record<string, Entry> { try { return JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch { return {}; } }

export function rememberConns(key: string, conns: Conn[], now = Date.now()): void {
  const a = all();
  delete a[key];
  a[key] = { t: now, legs: conns.slice(0, 8).map(c => c.legs.map(l => ({ ...l, poly: null }))) };
  const keep = Object.entries(a).sort((x, y) => y[1].t - x[1].t).slice(0, MAX_KEYS);
  try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(keep))); } catch { /* egal */ }
}
/** Noch nicht beendete Fahrten vom letzten Stand; null, wenn nichts Brauchbares gespeichert ist */
export function recallConns(key: string, now = Date.now()): { at: Date; conns: Conn[] } | null {
  const e = all()[key];
  if (!e || now - e.t > MAX_AGE) return null;
  try {
    const conns = e.legs.map(legs => buildConn(legs.map(l => { const o: any = { ...l }; DATES.forEach(d => { o[d] = new Date(o[d]); }); return o as Leg; })))
      .filter(c => +c.arrReal > now);
    return conns.length ? { at: new Date(e.t), conns } : null;
  } catch { return null; }
}
