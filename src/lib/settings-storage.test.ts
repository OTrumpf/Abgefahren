import { beforeEach, describe, expect, it } from "vitest";
import { DEFAULTS, SETTINGS_KEY, emptyDraft, loadSettings, saveSettings, sanitize, termsOf } from "./settings";

const stop = (id: string) => ({ id, name: "Halt " + id, place: "Ort" });
const valid = () => sanitize({ startStops: [stop("de:09174:6800")], endStops: [stop("de:09174:7324")] })!;

beforeEach(() => localStorage.clear());

describe("loadSettings / saveSettings", () => {
  it("liefert null beim ersten Aufruf (dann zeigt die App die Einführung)", () => {
    expect(loadSettings()).toBeNull();
  });
  it("speichert und lädt unverändert", () => {
    const s = { ...valid(), mode: "arbeit" as const, startLead: 90 };
    saveSettings(s);
    expect(loadSettings()).toEqual(s);
  });
  it("ignoriert kaputtes JSON und ungültige Inhalte", () => {
    localStorage.setItem(SETTINGS_KEY, "{kaputt");
    expect(loadSettings()).toBeNull();
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ startStops: [] }));
    expect(loadSettings()).toBeNull();
  });
  it("übernimmt Einstellungen des Vorgängers einmalig in den neuen Schlüssel", () => {
    localStorage.setItem("schulweg-settings", JSON.stringify({ startStop: stop("de:09174:6800"), endStop: stop("de:09174:7324") }));
    const s = loadSettings()!;
    expect(s.startStops[0].id).toBe("de:09174:6800");
    expect(JSON.parse(localStorage.getItem(SETTINGS_KEY)!).startStops).toHaveLength(1);
  });
  it("die eigenen Einstellungen haben Vorrang vor denen des Vorgängers", () => {
    saveSettings({ ...valid(), startLead: 60 });
    localStorage.setItem("schulweg-settings", JSON.stringify({ startStop: stop("de:09174:1"), endStop: stop("de:09174:2") }));
    expect(loadSettings()!.startLead).toBe(60);
  });
  it("saveSettings wirft nicht, wenn der Speicher gesperrt ist", () => {
    const orig = Storage.prototype.setItem;
    Storage.prototype.setItem = () => { throw new Error("quota"); };
    try { expect(() => saveSettings(valid())).not.toThrow(); } finally { Storage.prototype.setItem = orig; }
  });
});

describe("sanitize: Grenzen", () => {
  const base = { startStops: [stop("de:09174:1")], endStops: [stop("de:09174:2")] };
  it("begrenzt Vorlaufzeiten", () => {
    expect(sanitize({ ...base, startLead: 5 })!.startLead).toBe(20);
    expect(sanitize({ ...base, endLead: 500 })!.endLead).toBe(120);
    expect(sanitize({ ...base, endLead: "x" })!.endLead).toBe(DEFAULTS.endLead);
  });
  it("hält die Auswahl-Indizes im gültigen Bereich", () => {
    const s = sanitize({ ...base, startIdx: 2, endIdx: -1 })!;
    expect(s.startIdx).toBe(0);
    expect(s.endIdx).toBe(0);
  });
  it("fällt bei ungültigem Verbund auf MVV zurück", () => {
    expect(sanitize({ ...base, providerId: "gibtsnicht" })!.providerId).toBe("mvv");
  });
  it("übernimmt gültige Zeiten und DB-Angaben", () => {
    const s = sanitize({ ...base, schoolStart: "8:00", schoolEnd: "13:05", dbOn: 1, dbId: "abc" })!;
    expect([s.schoolStart, s.schoolEnd, s.dbOn, s.dbId]).toEqual(["08:00", "13:05", true, "abc"]);
  });
  it("lehnt Nicht-Objekte ab", () => {
    expect(sanitize(null)).toBeNull();
    expect(sanitize("x")).toBeNull();
  });
});

describe("Vorgaben und Begriffe", () => {
  it("emptyDraft hat Standardwerte und leere Haltestellen", () => {
    const d = emptyDraft();
    expect(d).toMatchObject({ mode: "schule", startLead: 110, endLead: 15, schoolStart: "07:55", schoolEnd: "12:45", startStops: [null], endStops: [null] });
  });
  it("termsOf fällt bei unbekanntem Modus auf Schulweg zurück", () => {
    expect(termsOf("arbeit").hin).toBe("Zur Arbeit");
    expect(termsOf("quatsch").name).toBe("Schulweg");
  });
});
