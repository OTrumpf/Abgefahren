import { beforeEach, describe, expect, it } from "vitest";
import { activeTrip, autoDir, autoSelect, dueTrip, getStore, makeTrip, MAX_TRIPS, parseTripLink, putTrip, removeTrip, resetStore, saveActiveSettings, saveDbAccess, savePrefs, selectTrip, tripLink, TRIPS_KEY } from "./trips";
import { sanitize, SETTINGS_KEY } from "./settings";
import type { Settings } from "../types";

const stop = (id: string) => ({ id, name: "Halt " + id, place: "Ort" });
const mk = (o: Partial<Settings> = {}) => sanitize({ startStops: [stop("de:09174:6800")], endStops: [stop("de:09174:7324")], schoolStart: "08:00", schoolEnd: "13:00", startLead: 90, ...o })!;
const reload = () => { resetStore(); return getStore(); };
const at = (day: number, h: number, m = 0) => new Date(2026, 11, day, h, m);   // 14.12.2026 ist ein Montag

beforeEach(() => { localStorage.clear(); resetStore(); });

describe("Speicher", () => {
  it("übernimmt die bisherige Einzelstrecke mit allen Angaben", () => {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ mode: "schule", startLead: 110, schoolStart: "07:55", dbOn: true, dbId: "x", startStops: [stop("de:09174:6800")], endStops: [stop("de:09174:7324")] }));
    const s = reload();
    expect(s.trips).toHaveLength(1);
    expect(s.trips[0]).toMatchObject({ name: "Schule", icon: "schule", settings: { startLead: 110, schoolStart: "07:55", dbOn: true, dbId: "x", days: [1, 2, 3, 4, 5], walkStart: 0 } });
    expect(activeTrip()).toBe(s.trips[0]);
  });
  it("legt Strecken an, wechselt und behält alles nach dem Neuladen", () => {
    const a = makeTrip(mk(), "Schule"), b = makeTrip(mk({ mode: "termin", days: [4] }), "Zahnarzt");
    putTrip(a); putTrip(b); selectTrip(a.id);
    const s = reload();
    expect(s.trips.map(t => t.name)).toEqual(["Schule", "Zahnarzt"]);
    expect(s.active).toBe(a.id);
    expect(s.trips[1]).toEqual(b);
  });
  it("hält den alten Schlüssel auf dem Stand der aktiven Strecke", () => {
    putTrip(makeTrip(mk({ startLead: 45 })));
    expect(JSON.parse(localStorage.getItem(SETTINGS_KEY)!).startLead).toBe(45);
    saveActiveSettings(mk({ startLead: 60 }));
    expect(JSON.parse(localStorage.getItem(SETTINGS_KEY)!).startLead).toBe(60);
  });
  it("löscht nie die letzte Strecke und wählt nach dem Löschen eine andere", () => {
    const a = makeTrip(mk()), b = makeTrip(mk());
    putTrip(a); putTrip(b); removeTrip(b.id);
    expect(getStore().active).toBe(a.id);
    removeTrip(a.id);
    expect(getStore().trips).toHaveLength(1);
  });
  it("begrenzt die Anzahl und übersteht beschädigte Daten", () => {
    for (let i = 0; i < MAX_TRIPS + 3; i++) putTrip(makeTrip(mk()));
    expect(getStore().trips).toHaveLength(MAX_TRIPS);
    localStorage.clear(); localStorage.setItem(TRIPS_KEY, '{"trips":[{"id":1},null,{"id":"x","settings":{}}]}');
    expect(reload().trips).toEqual([]);
    expect(activeTrip()).toBeNull();
  });
  it("DB-Zugang gilt für alle Strecken", () => {
    putTrip(makeTrip(mk())); putTrip(makeTrip(mk()));
    saveDbAccess({ dbOn: true, dbId: "id", dbKey: "k", dbProxy: "" });
    expect(getStore().trips.every(t => t.settings.dbOn && t.settings.dbId === "id")).toBe(true);
  });
});

describe("autoDir", () => {
  it("Schule: morgens hin, zwei Stunden nach Beginn zurück", () => {
    expect(autoDir(mk(), at(14, 7))).toBe("hin");
    expect(autoDir(mk(), at(14, 9, 59))).toBe("hin");
    expect(autoDir(mk(), at(14, 10))).toBe("rueck");
  });
  it("Termin am Nachmittag: bis zur Mitte des Termins hin", () => {
    const s = mk({ mode: "termin", days: [1], schoolStart: "14:30", schoolEnd: "15:30" });
    expect(autoDir(s, at(14, 13))).toBe("hin");
    expect(autoDir(s, at(14, 15, 5))).toBe("rueck");
    expect(autoDir(s, at(15, 20))).toBe("hin");   // kein Termintag
  });
});

describe("passende Strecke", () => {
  const school = makeTrip(mk(), "Schule"), doc = makeTrip(mk({ mode: "termin", days: [4], schoolStart: "14:30", schoolEnd: "15:30" }), "Arzt");
  it("richtet sich nach Tag und Uhrzeit", () => {
    expect(dueTrip([school, doc], at(17, 7))).toBe(school);    // Donnerstag früh
    expect(dueTrip([school, doc], at(17, 14))).toBe(doc);
    expect(dueTrip([school, doc], at(16, 14, 30))).toBe(school);   // Mittwoch, Rückweg
    expect(dueTrip([school, doc], at(19, 7))).toBeNull();      // Samstag
  });
  it("wechselt beim Öffnen, aber nicht gegen eine frische eigene Wahl", () => {
    putTrip(school); putTrip(doc);
    localStorage.setItem(TRIPS_KEY, JSON.stringify({ ...getStore(), active: school.id, pickedAt: +at(17, 13, 30) }));
    reload(); autoSelect(at(17, 14));
    expect(getStore().active).toBe(school.id);
    autoSelect(at(17, 14, 31));
    expect(getStore().active).toBe(doc.id);
  });
  it("lässt sich abschalten", () => {
    putTrip(doc); putTrip(school); savePrefs({ autoTrip: false });
    localStorage.setItem(TRIPS_KEY, JSON.stringify({ ...getStore(), pickedAt: 0 }));
    reload(); autoSelect(at(17, 14));
    expect(getStore().active).toBe(school.id);
  });
});

describe("Strecken-Link", () => {
  it("überträgt die Strecke mit Umlauten, aber ohne DB-Zugang und Fußwege", () => {
    const t = makeTrip(mk({ dbOn: true, dbId: "geheim", dbKey: "geheim2", walkStart: 7, days: [2, 4] }), "Zahnärztin", "arzt");
    const link = tripLink(t, "https://example.org/Abgefahren/"), r = parseTripLink(link)!;
    expect(r).toMatchObject({ name: "Zahnärztin", icon: "arzt", settings: { days: [2, 4], schoolStart: "08:00", walkStart: 0, dbOn: false, dbId: "", dbKey: "" } });
    expect(r.settings.startStops).toEqual(t.settings.startStops);
    expect(r.id).not.toBe(t.id);
  });
  it("lehnt Unsinn ab", () => {
    for (const x of ["", "https://example.org/", "#/strecke/abc", "#/strecke/" + btoa("[1]"), "#/strecke/" + btoa('[1,"x","arzt","unbekannt"]')]) expect(parseTripLink(x)).toBeNull();
  });
});

describe("Vorgewählte Ansicht", () => {
  it("zeigt morgens die Fahrt zu Beginn, danach die Fahrt zu Ende", async () => {
    const { autoWhen } = await import("./trips");
    expect(autoWhen(autoDir(mk(), at(14, 6)))).toBe("start");
    expect(autoWhen(autoDir(mk(), at(14, 14)))).toBe("end");
  });
});

describe("Strecke „Unregelmäßig“", () => {
  const flex = () => mk({ mode: "unregelmaessig" });
  it("bleibt gespeichert und startet mit „Jetzt“ (Hinfahrt), egal zu welcher Uhrzeit", async () => {
    const { autoWhen } = await import("./trips");
    putTrip(makeTrip(flex()));
    expect(reload().trips[0]).toMatchObject({ name: "Unregelmäßig", icon: "herz", settings: { mode: "unregelmaessig" } });
    for (const t of [at(14, 6), at(14, 14), at(15, 22)]) {
      expect(autoDir(flex(), t)).toBe("hin");
      expect(autoWhen(autoDir(flex(), t), flex())).toBe("now");
    }
  });
  it("wird nie automatisch nach Uhrzeit gewählt", () => {
    const a = makeTrip(flex()), b = makeTrip(mk());
    expect(dueTrip([a], at(14, 7, 30))).toBeNull();
    expect(dueTrip([a, b], at(14, 7, 30))).toBe(b);
  });
});
