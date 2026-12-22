// Kalendertermin aus dem iOS-Kurzbefehl übernehmen. Der Kurzbefehl legt einen kurzen Text in die Zwischenablage:
//   abgefahren-termin:1:<Titel base64>.<Ort base64>.<Beginn>.<Ende>      (Zeiten lokal als yyyy-MM-ddTHH:mm)
// Vor Titel und Ort steht ein „~“ (der Kurzbefehl codiert so auch leere Felder). Alles stammt von außen und wird hier geprüft.
import type { Settings, Trip } from "../types";
import { cleanName, makeTrip, MAX_TRIPS } from "./trips";
import { timeStr } from "./settings";

export interface Termin { title: string; place: string; start: Date; end: Date }

const MARK = /(?:abgefahren-termin:1:|#\/termin\/)([A-Za-z0-9+/=._:\-\s]{1,1200})/;
const WHEN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;
const MAX_TITLE = 80, MAX_PLACE = 160;

const clean = (s: string, max: number) => s.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);

function unb64(s: string): string | null {
  try {
    const b = atob(s.replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/"));
    const t = new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(b, c => c.charCodeAt(0)));
    return t.startsWith("~") ? t.slice(1) : t;
  } catch { return null; }
}
function when(s: string): Date | null {
  const m = WHEN.exec(s.trim());
  if (!m) return null;
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  const dt = new Date(y, mo - 1, d, h, mi);
  return dt.getFullYear() === y && dt.getMonth() === mo - 1 && dt.getDate() === d && h < 24 && mi < 60 ? dt : null;
}

export type TerminResult = { ok: true; termin: Termin } | { ok: false; error: string };

/** Text aus der Zwischenablage (oder Adresse mit #/termin/…) prüfen und lesen */
export function parseTermin(text: string, now = new Date()): TerminResult {
  const code = MARK.exec(text.slice(0, 4000))?.[1];
  if (!code) return { ok: false, error: "Das ist kein Termin aus dem Kurzbefehl. Führe zuerst den Kurzbefehl aus." };
  const parts = code.trim().split(".");
  if (parts.length !== 4) return { ok: false, error: "Der Termin ist unvollständig. Führe den Kurzbefehl noch einmal aus." };
  const title = unb64(parts[0]), place = unb64(parts[1]), start = when(parts[2]), end = when(parts[3]);
  if (title === null || place === null || !start || !end) return { ok: false, error: "Der Termin ist nicht lesbar. Führe den Kurzbefehl noch einmal aus." };
  const allDay = start.getHours() === 0 && start.getMinutes() === 0 && +end - +start >= 23 * 3600000;
  if (allDay) return { ok: false, error: "Ganztägige Termine haben keine Uhrzeit. Wähle im Kurzbefehl einen Termin mit Uhrzeit." };
  // Endet der Termin nach Mitternacht, gilt 23:59, weil eine Strecke nur einen Tag umfasst
  const sameDay = end.toDateString() === start.toDateString();
  const fixedEnd = sameDay && +end > +start ? end : new Date(start.getFullYear(), start.getMonth(), start.getDate(), 23, 59);
  if (+fixedEnd <= +now) return { ok: false, error: "Dieser Termin ist schon vorbei." };
  if (+fixedEnd <= +start) return { ok: false, error: "Der Termin hat keine Dauer. Wähle im Kurzbefehl einen anderen Termin." };
  return { ok: true, termin: { title: clean(title, MAX_TITLE), place: clean(place, MAX_PLACE), start, end: fixedEnd } };
}

/** Termin liegt mehr als sechs Tage voraus: Die App rechnet nur mit dem nächsten passenden Wochentag */
export const farAway = (t: Termin, now = new Date()) => +t.start - +now > 6 * 86400000;

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ß/g, "ss").replace(/[^a-z0-9]+/g, " ").trim();

/** Strecken, die zum Termin passen (Name in Titel oder Ort, oder Haltestelle des Ziels im Ort). Genau ein bester Treffer = eindeutig. */
export function matchTrip(t: Termin, trips: Trip[]): string | null {
  const text = ` ${norm(t.title)} ${norm(t.place)} `;
  const score = (x: Trip) => {
    const n = norm(x.name);
    let s = n.length >= 3 && text.includes(` ${n} `) ? 2 : 0;
    if (x.settings.endStops.some(e => [e.name, e.place].some(v => norm(v).length >= 4 && text.includes(` ${norm(v)} `)))) s += 1;
    return s;
  };
  const ranked = trips.map(x => ({ id: x.id, s: score(x) })).filter(x => x.s > 0).sort((a, b) => b.s - a.s);
  return ranked.length && (ranked.length === 1 || ranked[0].s > ranked[1].s) ? ranked[0].id : null;
}

/** Strecke für den Termin: Haltestellen und Verkehrsnetz von `from`, Zeit und Wochentag vom Termin. Mit `replace` bleibt Name und Symbol erhalten. */
export function terminTrip(t: Termin, from: Trip, replace: boolean): Trip {
  const s: Settings = {
    ...from.settings, mode: "termin", schoolStart: timeStr({ h: t.start.getHours(), m: t.start.getMinutes() }),
    schoolEnd: timeStr({ h: t.end.getHours(), m: t.end.getMinutes() }), days: [t.start.getDay()], endLead: 0, skipHolidays: false
  };
  return replace ? { ...from, settings: s } : makeTrip(s, cleanName(t.title) || "Termin", from.icon);
}
export const roomFor = (trips: Trip[]) => trips.length < MAX_TRIPS;

export const SHORTCUT_FILE = "Termin-an-Abgefahren.shortcut";
/** Adresse der signierten Datei auf dieser Seite */
export const shortcutFileUrl = () => `${location.origin}${import.meta.env.BASE_URL}${SHORTCUT_FILE}`;
/** Öffnet die Kurzbefehle-App und lädt die signierte Datei von dieser Seite (der Nutzer bestätigt das Hinzufügen) */
export const shortcutImportUrl = () =>
  `shortcuts://import-shortcut?url=${encodeURIComponent(shortcutFileUrl())}&name=${encodeURIComponent("Termin an Abgefahren")}`;
