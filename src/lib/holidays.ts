// Schulferien je Bundesland. Quelle: OpenHolidays API (openholidaysapi.org), im Browser abrufbar (CORS offen).
// Die Daten liegen im localStorage; ohne geladene Daten gilt jeder Tag als Schultag.
import { useSyncExternalStore } from "react";

export const HOLIDAYS_KEY = "abgefahren-holidays";
export const HOLIDAY_SOURCE = { name: "OpenHolidays API", url: "https://www.openholidaysapi.org/" };
const API = "https://openholidaysapi.org/SchoolHolidays";

export interface Holiday { start: string; end: string; name: string } // ISO-Datum, Ende einschließlich
export interface HolidayData { fetchedAt: number; items: Holiday[] }
type Cache = Record<string, HolidayData>;

export const STATES: { code: string; name: string }[] = [
  ["BW", "Baden-Württemberg"], ["BY", "Bayern"], ["BE", "Berlin"], ["BB", "Brandenburg"], ["HB", "Bremen"], ["HH", "Hamburg"], ["HE", "Hessen"], ["MV", "Mecklenburg-Vorpommern"],
  ["NI", "Niedersachsen"], ["NW", "Nordrhein-Westfalen"], ["RP", "Rheinland-Pfalz"], ["SL", "Saarland"], ["SN", "Sachsen"], ["ST", "Sachsen-Anhalt"], ["SH", "Schleswig-Holstein"], ["TH", "Thüringen"]
].map(([code, name]) => ({ code, name }));

/** Bundesland, in dem ein Verkehrsverbund liegt; "" bei Verbünden über mehrere Länder (dann wählt man selbst) */
const STATE_OF: Record<string, string> = {
  bayern: "BY", mvv: "BY", vvs: "BW", kvv: "BW", rmv: "HE", vrs: "NW", vrr: "NW", gvh: "NI", hvv: "HH", vbb: "BE", vvo: "SN"
};
export const defaultState = (providerId: string): string => STATE_OF[providerId] ?? "";
export const stateName = (code: string) => STATES.find(s => s.code === code)?.name ?? code;

let cache: Cache | null = null;
const subs = new Set<() => void>();
const readAll = (): Cache => {
  if (cache) return cache;
  try { const o = JSON.parse(localStorage.getItem(HOLIDAYS_KEY) || "null"); cache = o && typeof o === "object" ? o : {}; } catch { cache = {}; }
  return cache!;
};
export const holidayData = (state: string): HolidayData | null => {
  const d = readAll()[state];
  return d && Array.isArray(d.items) ? d : null;
};
export function resetHolidays(): void { cache = null; }
function store(state: string, d: HolidayData): void {
  cache = { ...readAll(), [state]: d };
  try { localStorage.setItem(HOLIDAYS_KEY, JSON.stringify(cache)); } catch { /* Speicher voll oder gesperrt */ }
  subs.forEach(f => f());
}
export function useHolidayData(state: string): HolidayData | null {
  return useSyncExternalStore(fn => { subs.add(fn); return () => { subs.delete(fn); }; }, () => holidayData(state));
}

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
/** Ferien, in die der Tag fällt (null = Schultag oder keine Daten) */
export function holidayOn(items: Holiday[] | undefined, day: Date): Holiday | null {
  const k = iso(day);
  return items?.find(h => h.start <= k && k <= h.end) ?? null;
}
/** Nächste Ferien ab dem Tag (laufende zählen mit) */
export function nextHoliday(items: Holiday[] | undefined, day: Date): Holiday | null {
  const k = iso(day);
  return (items ?? []).filter(h => h.end >= k).sort((a, b) => a.start.localeCompare(b.start))[0] ?? null;
}

/** Ferien im Bundesland für das laufende und das nächste Jahr laden und speichern */
export async function fetchHolidays(state: string, now = new Date(), signal?: AbortSignal): Promise<HolidayData> {
  const q = new URLSearchParams({ countryIsoCode: "DE", subdivisionCode: `DE-${state}`, languageIsoCode: "DE", validFrom: `${now.getFullYear()}-01-01`, validTo: `${now.getFullYear() + 1}-12-31` });
  const r = await fetch(`${API}?${q}`, { signal, headers: { accept: "application/json" } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const raw = await r.json();
  if (!Array.isArray(raw)) throw new Error("unerwartete Antwort");
  const items: Holiday[] = raw.flatMap((h: any) => {
    const name = (h?.name?.find?.((n: any) => n.language === "DE") ?? h?.name?.[0])?.text;
    return /^\d{4}-\d{2}-\d{2}$/.test(h?.startDate) && /^\d{4}-\d{2}-\d{2}$/.test(h?.endDate) ? [{ start: h.startDate, end: h.endDate, name: String(name || "Ferien") }] : [];
  }).sort((a: Holiday, b: Holiday) => a.start.localeCompare(b.start));
  if (!items.length) throw new Error("keine Ferien gefunden");
  const d = { fetchedAt: Date.now(), items };
  store(state, d);
  return d;
}

/** Daten nachladen, wenn sie fehlen oder älter als 30 Tage sind; Fehler bleiben still (dann gelten alle Tage als Schultage) */
export async function ensureHolidays(state: string, now = new Date()): Promise<void> {
  const d = holidayData(state);
  if (state && (!d || +now - d.fetchedAt > 30 * 86400000)) { try { await fetchHolidays(state, now); } catch { /* offline o. Ä. */ } }
}
