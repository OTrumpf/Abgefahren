import { describe, expect, it } from "vitest";
import { draftToSettings, validateDraft, type Draft } from "./Fields";
import { emptyDraft } from "../lib/settings";

const stop = (id: string) => ({ id, name: "Halt " + id, place: "" });
const draft = (o: Partial<Draft> = {}): Draft => ({ ...emptyDraft(), startStops: [stop("de:09174:1")], endStops: [stop("de:09174:2")], ...o });

describe("validateDraft", () => {
  it("gültiger Entwurf", () => {
    expect(validateDraft(draft(), "route")).toBeNull();
    expect(validateDraft(draft(), "times")).toBeNull();
  });
  it("ungültige Uhrzeit führt zum Tab „times“", () => {
    expect(validateDraft(draft({ schoolStart: "25:00" }), "times")).toMatchObject({ tab: "times", error: expect.stringContaining("Schulbeginn") });
  });
  it("leeres Suchfeld", () => {
    expect(validateDraft(draft({ startStops: [null] }), "route")).toMatchObject({ tab: "route", error: expect.stringContaining("leer") });
  });
  it("Start gleich Ziel", () => {
    expect(validateDraft(draft({ endStops: [stop("de:09174:1")] }), "route")?.error).toContain("gleichzeitig Start und Ziel");
  });
  it("Begriffe richten sich nach der Art des Wegs", () => {
    expect(validateDraft(draft({ mode: "arbeit", schoolEnd: "" }), "times")?.error).toContain("Arbeitsende");
  });
});

describe("draftToSettings", () => {
  it("entfernt leere und doppelte Haltestellen", () => {
    const s = draftToSettings(draft({ startStops: [stop("de:09174:1"), null, stop("de:09174:1"), stop("de:09174:3")] }));
    expect(s.startStops.map(x => x.id)).toEqual(["de:09174:1", "de:09174:3"]);
  });
  it("merkt sich die zuletzt gewählte Haltestelle", () => {
    const s = draftToSettings(draft({ startStops: [stop("de:09174:1"), stop("de:09174:3")] }), stop("de:09174:3"));
    expect(s.startIdx).toBe(1);
    expect(s.endIdx).toBe(0);
  });
  it("fällt auf Index 0 zurück, wenn die gemerkte Haltestelle entfernt wurde", () => {
    expect(draftToSettings(draft(), stop("de:09174:99")).startIdx).toBe(0);
  });
  it("begrenzt Vorlaufzeiten und trimmt DB-Felder", () => {
    const s = draftToSettings(draft({ startLead: 5, endLead: 999, dbProxy: " https://p ", dbId: " a ", dbKey: " b " }));
    expect([s.startLead, s.endLead, s.dbProxy, s.dbId, s.dbKey]).toEqual([20, 120, "https://p", "a", "b"]);
    expect(draftToSettings(draft({ startLead: NaN })).startLead).toBe(110);
  });
});
