// Frühere Verbindungen merken: Beim Öffnen steht sofort etwas da, auch ohne Empfang oder bei langsamer Auskunft.
//  - "last": der letzte geladene Stand (höchstens 4 h alt) mit seinen Echtzeitdaten
//  - "pattern": derselbe Wochentag und dieselbe Tageszeit einer früheren Woche, auf heute verschoben (ohne Echtzeit)
// Beides sind nur Zwischenstände: Die Engine ersetzt sie, sobald die Live-Suche antwortet.
import type { Conn, Leg } from "../types";
import { buildConn } from "./conn";

const KEY = "abgefahren-last", PATTERN_KEY = "abgefahren-pattern";
const MAX_KEYS = 6, MAX_PATTERNS = 60, MAX_AGE = 4 * 3600000, MAX_WEEKS = 5;
const DATES = ["depPlan", "arrPlan", "depReal", "arrReal"] as const;
type Entry = { t: number; day?: string; legs: Leg[][] };
export type CacheKind = "last" | "pattern";
export interface Recalled { at: Date; conns: Conn[]; kind: CacheKind }

function load(key: string): Record<string, Entry> { try { return JSON.parse(localStorage.getItem(key) || "{}") || {}; } catch { return {}; } }
function save(key: string, map: Record<string, Entry>, max: number): void {
  const keep = Object.entries(map).sort((x, y) => y[1].t - x[1].t).slice(0, max);
  try { localStorage.setItem(key, JSON.stringify(Object.fromEntries(keep))); } catch { /* egal */ }
}

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
/** Ganze Kalendertage von a bis b (unabhängig von der Uhrzeit und Zeitumstellung) */
const dayDiff = (a: string, b: string) => Math.round((Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8)) - Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8))) / 86400000);
const isNow = (key: string) => key.endsWith("|now");
const dow = (day: string) => new Date(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8)).getDay();
const patKey = (key: string, day: string, hour: number) => `${key}@${dow(day)}${isNow(key) ? "." + hour : ""}`;

const thaw = (legs: Leg[], shiftDays = 0): Leg[] => legs.map(l => {
  const o: any = { ...l };
  DATES.forEach(d => { const v = new Date(o[d]); if (shiftDays) v.setDate(v.getDate() + shiftDays); o[d] = v; });
  if (shiftDays) Object.assign(o, { depReal: o.depPlan, arrReal: o.arrPlan, depDelay: null, arrDelay: null, rt: false, cancelled: false, msgs: [], platformChanged: false });
  return o as Leg;
});

/** Stand merken: als letzter Stand und als Muster für denselben Wochentag und dieselbe Tageszeit */
export function rememberConns(key: string, conns: Conn[], now = Date.now()): void {
  const day = ymd(new Date(isNow(key) || !conns.length ? now : +conns[0].depPlan));
  const a = load(KEY);
  delete a[key];
  a[key] = { t: now, day, legs: conns.slice(0, 8).map(c => c.legs.map(l => ({ ...l, poly: null }))) };
  save(KEY, a, MAX_KEYS);
  if (!conns.length) return;
  const p = load(PATTERN_KEY);
  p[patKey(key, day, new Date(now).getHours())] = { t: now, day, legs: conns.slice(0, 5).map(c => c.legs.map(l => ({ ...l, poly: null }))) };
  save(PATTERN_KEY, p, MAX_PATTERNS);
}

/** Noch nicht abgefahrene Fahrten; für Abfahrt/Ankunft zum Schulbeginn bzw. -ende nur die des gesuchten Tages */
const usable = (c: Conn, now: number, day?: string) => +c.depReal >= now - 60000 && +c.arrReal > now && !c.cancelled && (!day || ymd(c.depPlan) === day);

/** Zwischenstand für die Suche `key`; null, wenn nichts Brauchbares gespeichert ist */
export function recallConns(key: string, now = Date.now(), targetDay?: Date): Recalled | null {
  const today = ymd(new Date(now)), want = targetDay ? ymd(targetDay) : today, onlyDay = targetDay ? want : undefined;
  try {
    const e = load(KEY)[key];
    if (e && now - e.t <= MAX_AGE) {
      const conns = e.legs.map(l => buildConn(thaw(l))).filter(c => usable(c, now, onlyDay));
      if (conns.length) return { at: new Date(e.t), conns, kind: "last" };
    }
    const p = load(PATTERN_KEY);
    const hour = new Date(now).getHours();
    const slots = isNow(key) ? [hour, (hour + 1) % 24] : [hour];
    const out = new Map<string, Conn>();
    let at = 0;
    slots.forEach(h => {
      const pe = p[patKey(key, want, h)];
      if (!pe || !pe.day) return;
      const shift = dayDiff(pe.day, want);
      if (shift <= 0 || shift % 7 || shift > 7 * MAX_WEEKS) return;
      pe.legs.forEach(legs => { const c = buildConn(thaw(legs, shift)); if (usable(c, now, onlyDay) && !out.has(c.sig)) out.set(c.sig, c); });
      at = Math.max(at, pe.t);
    });
    const conns = [...out.values()].sort((x, y) => +x.depPlan - +y.depPlan);
    return conns.length ? { at: new Date(at), conns, kind: "pattern" } : null;
  } catch { return null; }
}
