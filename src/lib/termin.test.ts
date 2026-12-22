import { describe, expect, it } from "vitest";
import { farAway, matchTrip, parseTermin, terminTrip } from "./termin";
import { makeTrip } from "./trips";
import { sanitize } from "./settings";

const b64 = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode("~" + s)));
const code = (title: string, place: string, a = "2026-12-23T14:00", b = "2026-12-23T15:00") => `abgefahren-termin:1:${b64(title)}.${b64(place)}.${a}.${b}`;
const now = new Date(2026, 11, 22, 12, 0);
const stop = (id: string, name: string, place: string) => ({ id, name, place });
const trip = (name: string, endName: string, mode = "termin") =>
  makeTrip(sanitize({ mode, startStops: [stop("de:09174:6800", "Dachau Bahnhof", "Dachau")], endStops: [stop("de:09174:7324", endName, "Ort")] })!, name);

describe("parseTermin", () => {
  it("liest Titel mit Umlauten, Ort und lokale Zeiten", () => {
    const r = parseTermin(code("Zahnarzt Müller", "Hauptstraße 1, Dachau"), now);
    expect(r.ok && r.termin).toMatchObject({ title: "Zahnarzt Müller", place: "Hauptstraße 1, Dachau" });
    expect(r.ok && r.termin.start).toEqual(new Date(2026, 11, 23, 14, 0));
    expect(r.ok && r.termin.end).toEqual(new Date(2026, 11, 23, 15, 0));
  });
  it("erlaubt leeren Ort und liest auch eine Adresse mit #/termin/", () => {
    const r = parseTermin(`https://x.de/Abgefahren/#/termin/${code("A", "").split(":1:")[1]}`, now);
    expect(r.ok && r.termin.place).toBe("");
  });
  it("entfernt Steuerzeichen und kürzt lange Texte", () => {
    const r = parseTermin(code("A\u0000\u202eB\n" + "x".repeat(200), "o"), now);
    expect(r.ok && r.termin.title).toMatch(/^A B x+$/);
    expect(r.ok && r.termin.title.length).toBe(80);
  });
  it.each([
    ["Fremdtext", "hallo"],
    ["zu wenige Teile", "abgefahren-termin:1:QQ==.QQ==.2026-12-23T14:00"],
    ["kaputtes Base64", "abgefahren-termin:1:%%%.QQ==.2026-12-23T14:00.2026-12-23T15:00"],
    ["ungültige UTF-8-Bytes", `abgefahren-termin:1:${btoa("\xff\xfe")}.QQ==.2026-12-23T14:00.2026-12-23T15:00`],
    ["unmögliches Datum", code("A", "B", "2026-02-31T14:00", "2026-02-31T15:00")],
    ["falsches Zeitformat", code("A", "B", "23.12.2026 14:00", "15:00")]
  ])("lehnt ab: %s", (_n, text) => { expect(parseTermin(text, now).ok).toBe(false); });
  it("lehnt vergangene, ganztägige und dauerlose Termine ab", () => {
    expect(parseTermin(code("A", "B", "2026-12-22T08:00", "2026-12-22T09:00"), now).ok).toBe(false);
    expect(parseTermin(code("A", "B", "2026-12-23T00:00", "2026-12-24T00:00"), now)).toMatchObject({ ok: false, error: expect.stringContaining("Ganztägig") });
    expect(parseTermin(code("A", "B", "2026-12-23T14:00", "2026-12-23T14:00"), now)).toMatchObject({ ok: true });   // Ende = Beginn wird bis 23:59 verlängert
  });
  it("kürzt einen Termin über Mitternacht auf 23:59", () => {
    const r = parseTermin(code("A", "B", "2026-12-23T22:00", "2026-12-24T01:00"), now);
    expect(r.ok && r.termin.end).toEqual(new Date(2026, 11, 23, 23, 59));
  });
  it("erkennt Termine mehr als sechs Tage voraus", () => {
    const r = parseTermin(code("A", "B", "2026-12-30T10:00", "2026-12-30T11:00"), now);
    expect(r.ok && farAway(r.termin, now)).toBe(true);
  });
});

describe("matchTrip", () => {
  const t = (title: string, place = "") => { const r = parseTermin(code(title, place), now); if (!r.ok) throw new Error(r.error); return r.termin; };
  const arzt = trip("Zahnarzt", "Dachau Markt"), musik = trip("Musikschule", "Karlsfeld");
  it("nimmt die Strecke, deren Name im Titel steht", () => { expect(matchTrip(t("Zahnarzt Dr. Müller"), [arzt, musik])).toBe(arzt.id); });
  it("nimmt die Strecke, deren Zielhaltestelle im Ort steht", () => { expect(matchTrip(t("Kontrolle", "Praxis, Karlsfeld"), [arzt, musik])).toBe(musik.id); });
  it("liefert nichts bei keinem oder mehrdeutigem Treffer", () => {
    expect(matchTrip(t("Kino"), [arzt, musik])).toBeNull();
    expect(matchTrip(t("Zahnarzt Musikschule"), [arzt, musik])).toBeNull();
  });
  it("findet keine Teilwörter", () => { expect(matchTrip(t("Zahnarztpraxis"), [arzt])).toBeNull(); });
});

describe("terminTrip", () => {
  const termin = (() => { const r = parseTermin(code("Zahnarzt Müller", "x"), now); if (!r.ok) throw new Error(r.error); return r.termin; })();
  it("legt eine neue Strecke mit Zeit und Wochentag des Termins an, ohne die Vorlage zu ändern", () => {
    const from = trip("Musik", "Karlsfeld", "schule");
    const t = terminTrip(termin, from, false);
    expect(t.id).not.toBe(from.id);
    expect(t).toMatchObject({ name: "Zahnarzt Müller", settings: { mode: "termin", schoolStart: "14:00", schoolEnd: "15:00", days: [3], endLead: 0 } });
    expect(t.settings.endStops).toEqual(from.settings.endStops);
    expect(from.settings).toMatchObject({ mode: "schule", days: [1, 2, 3, 4, 5] });
  });
  it("ersetzt beim Ändern nur Zeit und Tag; Name, Symbol und Kennung bleiben", () => {
    const from = trip("Zahnarzt", "Karlsfeld");
    const t = terminTrip(termin, from, true);
    expect(t).toMatchObject({ id: from.id, name: "Zahnarzt", icon: from.icon, settings: { schoolStart: "14:00", days: [3] } });
  });
});
