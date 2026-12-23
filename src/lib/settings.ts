import type { ModeId, Settings, Stop } from "../types";
import { STATES } from "./holidays";
import { DEFAULT_PROVIDER_ID, getProvider } from "../providers";

export const SETTINGS_KEY = "abgefahren-settings";
// Vorgänger-Seite „MVV-Schulweg“ (gleicher Origin auf github.io): vorhandene Einstellungen werden einmalig übernommen
const LEGACY_KEYS = ["schulweg-settings", "schulweg-settings-dev"];
export const MAX_STOPS = 3;

export const DEFAULTS = { mode: "schule" as ModeId, startLead: 110, endLead: 15, schoolStart: "07:55", schoolEnd: "12:45", days: [1, 2, 3, 4, 5] };

export interface Terms { name: string; hin: string; rueck: string; begin: string; end: string; period: string }
/** Art des Wegs: bestimmt die Begriffe auf Buttons, in Überschriften und in den Einstellungen */
export const MODES: Record<ModeId, Terms> = {
  schule: { name: "Schulweg", hin: "Zur Schule", rueck: "Nach Hause", begin: "Schulbeginn", end: "Schulende", period: "Unterricht" },
  arbeit: { name: "Arbeitsweg", hin: "Zur Arbeit", rueck: "Nach Hause", begin: "Arbeitsbeginn", end: "Arbeitsende", period: "Arbeitszeit" },
  pendeln: { name: "Pendeln", hin: "Hin", rueck: "Zurück", begin: "Beginn", end: "Ende", period: "Zeiten" },
  termin: { name: "Termin", hin: "Hinfahrt", rueck: "Rückfahrt", begin: "Terminbeginn", end: "Terminende", period: "Termin" },
  unregelmaessig: { name: "Unregelmäßig", hin: "Hinfahrt", rueck: "Rückfahrt", begin: "Beginn", end: "Ende", period: "Zeiten" }
};
/** Art des Wegs ohne feste Tage und Zeiten: „Jetzt“ und ein Regler für die Abfahrtszeit */
export const isFlexible = (m: string) => m === "unregelmaessig";
export const MODE_IDS = Object.keys(MODES) as ModeId[];
export const termsOf = (m: string): Terms => (MODES as Record<string, Terms>)[m] || MODES.schule;

export type HM = { h: number; m: number };
export function parseHM(v: unknown): HM | null;
export function parseHM(v: unknown, d: HM): HM;
export function parseHM(v: unknown, d: HM | null = null): HM | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(v || ""));
  return m && +m[1] < 24 && +m[2] < 60 ? { h: +m[1], m: +m[2] } : d;
}
export const timeStr = (t: HM) => `${String(t.h).padStart(2, "0")}:${String(t.m).padStart(2, "0")}`;
export const clampInt = (v: unknown, lo: number, hi: number, d: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
};

function cleanStop(o: any, providerId: string): Stop | null {
  return (o && typeof o.id === "string" && getProvider(providerId).isValidStopId(o.id) && o.name)
    ? { id: o.id, name: String(o.name), place: String(o.place || "") } : null;
}
export function cleanStops(arr: unknown, providerId: string): Stop[] {
  const out: Stop[] = [], seen = new Set<string>();
  (Array.isArray(arr) ? arr : []).forEach(o => {
    const c = cleanStop(o, providerId);
    if (c && !seen.has(c.id) && out.length < MAX_STOPS) { seen.add(c.id); out.push(c); }
  });
  return out;
}

export function cleanDays(v: unknown): number[] {
  const d = [...new Set((Array.isArray(v) ? v : []).filter(x => Number.isInteger(x) && x >= 0 && x <= 6))].sort() as number[];
  return d.length ? d : [...DEFAULTS.days];
}

/** Bereinigt ein gespeichertes Objekt; liefert null, wenn kein gültiger Start und kein gültiges Ziel enthalten sind. */
export function sanitize(o: any): Settings | null {
  if (!o || typeof o !== "object") return null;
  const providerId = getProvider(o.providerId || DEFAULT_PROVIDER_ID).id;
  const startStops = cleanStops(o.startStops || (o.startStop ? [o.startStop] : null), providerId);
  const endStops = cleanStops(o.endStops || (o.endStop ? [o.endStop] : null), providerId);
  if (!startStops.length || !endStops.length) return null;
  return {
    providerId,
    mode: o.mode in MODES ? o.mode : DEFAULTS.mode,
    startLead: clampInt(o.startLead, 20, 240, DEFAULTS.startLead),
    endLead: clampInt(o.endLead, 0, 120, DEFAULTS.endLead),
    schoolStart: timeStr(parseHM(o.schoolStart, parseHM(DEFAULTS.schoolStart)!)),
    schoolEnd: timeStr(parseHM(o.schoolEnd, parseHM(DEFAULTS.schoolEnd)!)),
    days: cleanDays(o.days), walkStart: clampInt(o.walkStart, 0, 60, 0), walkEnd: clampInt(o.walkEnd, 0, 60, 0),
    startStops, endStops,
    startIdx: Math.min(clampInt(o.startIdx, 0, MAX_STOPS - 1, 0), startStops.length - 1),
    endIdx: Math.min(clampInt(o.endIdx, 0, MAX_STOPS - 1, 0), endStops.length - 1),
    skipHolidays: !!o.skipHolidays, holidayState: STATES.some(x => x.code === o.holidayState) ? o.holidayState : "",
    dbOn: !!o.dbOn, dbProxy: String(o.dbProxy || ""), dbId: String(o.dbId || ""), dbKey: String(o.dbKey || "")
  };
}

function readKey(key: string): any {
  try { return JSON.parse(localStorage.getItem(key) || "null"); } catch { return null; }
}

/** Gespeicherte Einstellungen; null = erster Aufruf (dann zeigt die App die Einführung). */
export function loadSettings(): Settings | null {
  const own = sanitize(readKey(SETTINGS_KEY));
  if (own) return own;
  for (const k of LEGACY_KEYS) {
    const legacy = sanitize(readKey(k));
    if (legacy) { saveSettings(legacy); return legacy; }
  }
  return null;
}
export function saveSettings(v: Settings): void {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(v)); } catch { /* Speicher voll oder gesperrt */ }
}

/** Ausgangswerte für Einführung und Einstellungen (noch ohne Haltestellen). */
export function emptyDraft(providerId = DEFAULT_PROVIDER_ID): Omit<Settings, "startStops" | "endStops"> & { startStops: (Stop | null)[]; endStops: (Stop | null)[] } {
  return {
    providerId, mode: DEFAULTS.mode, startLead: DEFAULTS.startLead, endLead: DEFAULTS.endLead,
    schoolStart: DEFAULTS.schoolStart, schoolEnd: DEFAULTS.schoolEnd,
    days: [...DEFAULTS.days], walkStart: 0, walkEnd: 0,
    startStops: [null], endStops: [null], startIdx: 0, endIdx: 0,
    skipHolidays: false, holidayState: "",
    dbOn: false, dbProxy: "", dbId: "", dbKey: ""
  };
}
