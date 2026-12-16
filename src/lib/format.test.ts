import { describe, expect, it } from "vitest";
import { addMin, atTime, diffMin, hm, isoLocal, isWeekday, minusTime, nextSchoolDay, p2, sameDay, shortName, stopTitle } from "./format";

describe("Zeit-Helfer", () => {
  it("addMin und diffMin sind zueinander invers", () => {
    const d = new Date("2026-12-14T06:00:00Z");
    expect(diffMin(addMin(d, 7), d)).toBe(7);
    expect(diffMin(addMin(d, -3), d)).toBe(-3);
  });
  it("diffMin rundet auf ganze Minuten", () => {
    expect(diffMin(30000, 0)).toBe(1);
    expect(diffMin(29000, 0)).toBe(0);
  });
  it("p2, hm und minusTime", () => {
    expect(p2(5)).toBe("05");
    expect(hm(7, 5)).toBe("7:05");
    expect(minusTime(7, 55, 110)).toBe("6:05");
    expect(minusTime(0, 10, 20)).toBe("23:50");
  });
  it("isWeekday und sameDay", () => {
    expect(isWeekday(new Date(2026, 11, 14))).toBe(true);   // Montag
    expect(isWeekday(new Date(2026, 11, 19))).toBe(false);  // Samstag
    expect(sameDay(new Date(2026, 11, 14, 1), new Date(2026, 11, 14, 23))).toBe(true);
    expect(sameDay(new Date(2026, 11, 14), new Date(2026, 11, 15))).toBe(false);
  });
  it("atTime setzt die Uhrzeit und lässt das Original unverändert", () => {
    const day = new Date(2026, 11, 14, 17, 33, 12);
    const t = atTime(day, 7, 55);
    expect([t.getHours(), t.getMinutes(), t.getSeconds()]).toEqual([7, 55, 0]);
    expect(day.getHours()).toBe(17);
  });
  it("isoLocal schreibt Ortszeit mit Versatz (Winter und Sommer)", () => {
    expect(isoLocal(new Date(2026, 11, 14, 8, 5))).toBe("2026-12-14T08:05:00+01:00");
    expect(isoLocal(new Date(2026, 6, 14, 8, 5))).toBe("2026-07-14T08:05:00+02:00");
  });
});

describe("nextSchoolDay", () => {
  it("nimmt heute, solange der Schulbeginn samt Toleranz nicht vorbei ist", () => {
    const d = nextSchoolDay(new Date(2026, 11, 14, 7, 0), 7, 55, 60);   // Montag früh
    expect(d.getDate()).toBe(14);
  });
  it("springt nach Schulbeginn plus Toleranz auf den nächsten Werktag", () => {
    const d = nextSchoolDay(new Date(2026, 11, 14, 9, 30), 7, 55, 60);
    expect(d.getDate()).toBe(15);
  });
  it("überspringt das Wochenende", () => {
    const d = nextSchoolDay(new Date(2026, 11, 18, 20, 0), 7, 55, 0);   // Freitagabend
    expect(d.getDay()).toBe(1);
    expect(d.getDate()).toBe(21);
  });
});

describe("Haltestellennamen", () => {
  it("stopTitle kürzt Bahnhof und dreht „Ort, Haltestelle“ um", () => {
    expect(stopTitle("Dachau Bahnhof")).toBe("Dachau Bf");
    expect(stopTitle("Weichs, Realschule")).toBe("Realschule Weichs");
    expect(stopTitle("München Hauptbahnhof")).toBe("München Hbf");
    expect(stopTitle("")).toBe("");
  });
  it("shortName", () => {
    expect(shortName("Weichs, Realschule")).toBe("Weichs Realschule");
    expect(shortName("Dachau Bf. Ost")).toBe("Dachau Ost");
    expect(shortName("Dachau (S) Bf")).toBe("Dachau Bf");
  });
});
