// Gespeicherte Strecken („Schule“, „Arbeit“, „Zahnarzt“) samt App-Einstellungen.
// Die aktive Strecke wird zusätzlich unter dem bisherigen Schlüssel abgelegt, damit eine ältere App-Version weiterläuft.
import { useSyncExternalStore } from "react";
import type { Dir, ModeId, When, Prefs, Settings, Trip, TripIcon } from "../types";
import { isFlexible, loadSettings, parseHM, sanitize, saveSettings } from "./settings";
import { getProvider } from "../providers";
import { isView360 } from "./view360";
import { defaultState, holidayData, holidayOn } from "./holidays";

export const TRIPS_KEY = "abgefahren-trips";
export const MAX_TRIPS = 8;
export const TRIP_ICONS: { id: TripIcon; label: string }[] = [
  { id: "schule", label: "Schule" }, { id: "arbeit", label: "Arbeit" }, { id: "zug", label: "Bahn" }, { id: "arzt", label: "Arzt" },
  { id: "sport", label: "Sport" }, { id: "musik", label: "Musik" }, { id: "einkauf", label: "Einkauf" }, { id: "herz", label: "Familie und Freunde" }
];
const ICON_OF: Record<ModeId, TripIcon> = { schule: "schule", arbeit: "arbeit", pendeln: "zug", termin: "arzt", unregelmaessig: "herz" };
export const defaultIcon = (m: ModeId): TripIcon => ICON_OF[m];
export const defaultName = (m: ModeId): string => ({ schule: "Schule", arbeit: "Arbeit", pendeln: "Pendeln", termin: "Termin", unregelmaessig: "Unregelmäßig" })[m];

export interface Store { active: string; trips: Trip[]; prefs: Prefs; pickedAt: number }
const PREFS: Prefs = { theme: "auto", autoTrip: true, view360: "google" };

let store: Store | null = null;
const subs = new Set<() => void>();
export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

export function makeTrip(settings: Settings, name?: string, icon?: TripIcon, id = newId()): Trip {
  return { id, name: cleanName(name) || defaultName(settings.mode), icon: TRIP_ICONS.some(x => x.id === icon) ? icon! : defaultIcon(settings.mode), settings };
}
export const cleanName = (n: unknown) => String(n ?? "").replace(/\s+/g, " ").trim().slice(0, 24);

function read(): Store {
  let raw: any = null;
  try { raw = JSON.parse(localStorage.getItem(TRIPS_KEY) || "null"); } catch { /* beschädigt: aus den Einzeleinstellungen neu aufbauen */ }
  const seen = new Set<string>();
  const trips: Trip[] = (Array.isArray(raw?.trips) ? raw.trips : []).flatMap((t: any) => {
    const s = sanitize(t?.settings);
    if (!s || typeof t.id !== "string" || seen.has(t.id)) return [];
    seen.add(t.id);
    return [makeTrip(s, t.name, t.icon, t.id)];
  }).slice(0, MAX_TRIPS);
  if (!trips.length) { const s = loadSettings(); if (s) trips.push(makeTrip(s)); }
  const p = raw?.prefs || {};
  return {
    trips, active: trips.some(t => t.id === raw?.active) ? raw.active : trips[0]?.id ?? "",
    prefs: { theme: ["auto", "light", "dark"].includes(p.theme) ? p.theme : PREFS.theme, autoTrip: typeof p.autoTrip === "boolean" ? p.autoTrip : PREFS.autoTrip, view360: isView360(p.view360) ? p.view360 : PREFS.view360 },
    pickedAt: Number(raw?.pickedAt) || 0
  };
}
export function getStore(): Store { return store ??= read(); }
function write(next: Store): void {
  store = next;
  try { localStorage.setItem(TRIPS_KEY, JSON.stringify(next)); } catch { /* Speicher voll oder gesperrt */ }
  const a = activeTrip();
  if (a) saveSettings(a.settings);
  subs.forEach(f => f());
}
/** Nur für Tests: Zwischenspeicher verwerfen */
export function resetStore(): void { store = null; }

export const activeTrip = (): Trip | null => { const s = getStore(); return s.trips.find(t => t.id === s.active) ?? null; };
export function useStore(): Store {
  return useSyncExternalStore(fn => { subs.add(fn); return () => { subs.delete(fn); }; }, getStore);
}

export function selectTrip(id: string, byUser = true): void {
  const s = getStore();
  if (s.trips.some(t => t.id === id)) write({ ...s, active: id, pickedAt: byUser ? Date.now() : s.pickedAt });
}
/** Strecke anlegen oder ändern und zur aktiven Strecke machen. DB-Zugang gilt für alle Strecken. */
export function putTrip(t: Trip): void {
  const s = getStore(), known = s.trips.some(x => x.id === t.id);
  if (!known && s.trips.length >= MAX_TRIPS) return;
  write({ ...s, trips: known ? s.trips.map(x => x.id === t.id ? t : x) : [...s.trips, t], active: t.id, pickedAt: Date.now() });
}
export function removeTrip(id: string): void {
  const s = getStore(), trips = s.trips.filter(t => t.id !== id);
  if (!trips.length) return;
  write({ ...s, trips, active: s.active === id ? trips[0].id : s.active });
}
/** Strecke an eine andere Stelle der Liste setzen; die aktive Strecke bleibt aktiv */
export function moveTrip(from: number, to: number): void {
  const s = getStore();
  if (from === to || from < 0 || to < 0 || from >= s.trips.length || to >= s.trips.length) return;
  const trips = [...s.trips];
  trips.splice(to, 0, trips.splice(from, 1)[0]);
  write({ ...s, trips });
}
/** Mehrere Strecken löschen; mindestens eine bleibt immer übrig (sonst passiert nichts) */
export function removeTrips(ids: string[]): void {
  const s = getStore(), trips = s.trips.filter(t => !ids.includes(t.id));
  if (!trips.length || trips.length === s.trips.length) return;
  write({ ...s, trips, active: trips.some(t => t.id === s.active) ? s.active : trips[0].id });
}
export function saveActiveSettings(v: Settings): void {
  const s = getStore();
  write({ ...s, trips: s.trips.map(t => t.id === s.active ? { ...t, settings: v } : t) });
}
export type DbAccess = Pick<Settings, "dbOn" | "dbProxy" | "dbId" | "dbKey">;
export const dbAccess = (s: Settings): DbAccess => ({ dbOn: s.dbOn, dbProxy: s.dbProxy, dbId: s.dbId, dbKey: s.dbKey });
export function saveDbAccess(db: DbAccess): void {
  const s = getStore();
  write({ ...s, trips: s.trips.map(t => ({ ...t, settings: { ...t.settings, ...db } })) });
}
export function savePrefs(p: Partial<Prefs>): void { const s = getStore(); write({ ...s, prefs: { ...s.prefs, ...p } }); }

export function applyTheme(t: Prefs["theme"]): void {
  if (t === "auto") delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t;
}

// ---------- Richtung und passende Strecke nach Uhrzeit ----------
const mins = (d: Date) => d.getHours() * 60 + d.getMinutes();
const toMin = (v: string, d: number) => { const t = parseHM(v); return t ? t.h * 60 + t.m : d; };

/** Hinweg bis kurz nach Beginn (höchstens zwei Stunden, höchstens bis zur Mitte), danach Rückweg */
export function autoDir(s: Settings, now = new Date()): Dir {
  if (isFlexible(s.mode)) return "hin";
  const begin = toMin(s.schoolStart, 475), end = toMin(s.schoolEnd, 765), m = mins(now);
  const turn = end > begin ? begin + Math.min(120, (end - begin) / 2) : begin + 120;
  if (s.days.includes(now.getDay())) return m < turn ? "hin" : "rueck";
  if (s.mode === "termin") return "hin";
  return m >= 240 && m < turn ? "hin" : "rueck";
}

/** Vorgewählte Ansicht: Hinweg zeigt die Fahrt zu Beginn, Rückweg die Fahrt zu Ende („Jetzt“ bleibt von Hand wählbar) */
export const autoWhen = (d: Dir, s?: Settings): When => s && isFlexible(s.mode) ? "now" : d === "hin" ? "start" : "end";

/** Schulweg und geladene Ferien: Liegt der Tag in den Ferien? Ohne Daten gilt der Tag als Schultag. */
export function inHolidays(s: Settings, day: Date): boolean {
  if (s.mode !== "schule") return false;
  return !!holidayOn(holidayData(s.holidayState || defaultState(s.providerId))?.items, day);
}

/** Strecke, deren Hin- oder Rückfahrt gerade ansteht; null, wenn keine passt */
export function dueTrip(trips: Trip[], now = new Date()): Trip | null {
  const m = mins(now);
  let best: { t: Trip; d: number } | null = null;
  for (const t of trips) {
    const s = t.settings;
    if (isFlexible(s.mode)) continue;   // keine festen Tage und Zeiten
    if (!s.days.includes(now.getDay()) || inHolidays(s, now)) continue;
    const begin = toMin(s.schoolStart, 475), end = toMin(s.schoolEnd, 765);
    const out = begin - m, back = m - end;
    // Hinfahrt: ab 30 min vor der ersten angezeigten Verbindung. Rückfahrt: kurz vor Ende bis zwei Stunden danach. Dazwischen zählt der nähere Zeitpunkt.
    const d = out >= 0 && out <= s.startLead + 30 ? out : back >= -s.endLead && back <= 120 ? Math.abs(back)
      : m > begin && m < end ? Math.min(m - begin, end - m) : Infinity;
    if (d < Infinity && (!best || d < best.d)) best = { t, d };
  }
  return best?.t ?? null;
}
/** Beim Öffnen zur passenden Strecke wechseln, außer man hat in der letzten Stunde selbst gewählt */
export function autoSelect(now = new Date()): void {
  const s = getStore();
  if (!s.prefs.autoTrip || s.trips.length < 2 || +now - s.pickedAt < 3600000) return;
  const t = dueTrip(s.trips, now);
  if (t && t.id !== s.active) selectTrip(t.id, false);
}

// ---------- Strecke als Link weitergeben ----------
const b64 = {
  enc: (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""),
  dec: (s: string) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0)))
};
/** Link mit Haltestellen und Zeiten. DB-Zugangsdaten und Fußwege (Rückschluss auf die Wohnung) sind nicht enthalten. */
export function tripLink(t: Trip, base: string): string {
  const s = t.settings, stop = (x: Settings["startStops"][number]) => [x.id, x.name, x.place];
  return `${base}#/strecke/${b64.enc(JSON.stringify([1, t.name, t.icon, s.providerId, s.mode, s.schoolStart, s.schoolEnd, s.startLead, s.endLead, s.days, s.startStops.map(stop), s.endStops.map(stop)]))}`;
}
export function parseTripLink(link: string): Trip | null {
  const code = /#\/strecke\/([\w-]+)/.exec(link)?.[1];
  if (!code || code.length > 4000) return null;
  try {
    const a = JSON.parse(b64.dec(code));
    if (!Array.isArray(a) || a[0] !== 1) return null;
    const stops = (l: any) => (Array.isArray(l) ? l : []).map((x: any) => ({ id: x?.[0], name: x?.[1], place: x?.[2] }));
    if (getProvider(a[3]).id !== a[3]) return null;
    const s = sanitize({ providerId: a[3], mode: a[4], schoolStart: a[5], schoolEnd: a[6], startLead: a[7], endLead: a[8], days: a[9], startStops: stops(a[10]), endStops: stops(a[11]) });
    return s && makeTrip(s, a[1], a[2]);
  } catch { return null; }
}
