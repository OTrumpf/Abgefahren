import { describe, expect, it, vi } from "vitest";
import { getProvider, PROVIDERS } from "./index";
import { normalizeItinerary, normalizeStopTime, stableId } from "./transitous";
import { buildConn } from "../lib/conn";
import { dhidOf } from "../lib/dhid";

const vvs = getProvider("vvs");
const P = (id: string, name: string, o: any = {}) => ({ name, stopId: `de-DELFI_${id}:1:1`, parentId: `de-DELFI_${id}`, lat: 49.4, lon: 11, ...o });
const ride = (o: any = {}) => ({
  mode: "SUBWAY", displayName: "U1", headsign: "Fürth Hardhöhe", realTime: true,
  scheduledStartTime: "2026-12-14T06:10:00Z", startTime: "2026-12-14T06:12:00Z", scheduledEndTime: "2026-12-14T06:20:00Z", endTime: "2026-12-14T06:23:00Z",
  from: P("de:09564:510", "Nürnberg Hbf", { track: "2", scheduledTrack: "1" }), to: P("de:09563:1", "Fürth Hbf"), legGeometry: { points: "", precision: 6, length: 0 }, ...o
});
const walk = (from: any, to: any, a = "2026-12-14T06:23:00Z", b = "2026-12-14T06:26:00Z") => ({ mode: "WALK", realTime: false, from, to, startTime: a, endTime: b, scheduledStartTime: a, scheduledEndTime: b, legGeometry: { points: "", precision: 6, length: 0 } });

describe("normalizeItinerary", () => {
  it("rechnet Zeiten, Verspätung, Gleis und Verkehrsmittel um", () => {
    const [l] = normalizeItinerary({ legs: [ride()] });
    expect(l).toMatchObject({ type: "UBAHN", line: "U1", dest: "Fürth Hardhöhe", depDelay: 2, arrDelay: 3, rt: true, platform: "2", platformChanged: true, fromId: "de-DELFI_de:09564:510", cancelled: false });
    expect(dhidOf(l.fromId)).toBe("de:09564:510");
  });
  it("lässt Zugnummern weg und erkennt S-Bahnen, die als Regionalzug geführt werden", () => {
    const f = (mode: string, displayName: string) => { const [l] = normalizeItinerary({ legs: [ride({ mode, displayName })] }); return [l.type, l.line]; };
    expect(f("REGIONAL_RAIL", "RE28 (4958)")).toEqual(["BAHN", "RE28"]);
    expect(f("REGIONAL_RAIL", "S32")).toEqual(["SBAHN", "S32"]);
  });
  it("nutzt dauerhafte Haltestellen-Kennungen", () => {
    expect(stableId("at-Railway-Current-Reference-Data-2026_de:08111:6115:1:1")).toBe("de-DELFI_de:08111:6115");
    expect(stableId("de-KVV_Pde:08212:802")).toBe("de-KVV_Pde:08212:802");
  });
  it("ohne Echtzeit gilt der Plan", () => {
    const [l] = normalizeItinerary({ legs: [ride({ realTime: false })] });
    expect(l).toMatchObject({ rt: false, depDelay: null });
    expect(l.depReal).toEqual(l.depPlan);
  });
  it("lässt Fußwege innerhalb der Start- und Zielstation weg, behält den Umstieg", () => {
    const a = P("de:09564:510", "Nürnberg Hbf"), b = P("de:09563:1", "Fürth Hbf"), c = P("de:09563:2", "Fürth Rathaus");
    const bus = ride({ mode: "BUS", displayName: "173", from: c, to: P("de:09563:9", "Ziel"), scheduledStartTime: "2026-12-14T06:30:00Z", startTime: "2026-12-14T06:30:00Z", scheduledEndTime: "2026-12-14T06:40:00Z", endTime: "2026-12-14T06:40:00Z" });
    const legs = normalizeItinerary({ legs: [walk(a, a), ride(), walk(b, c), bus, walk(P("de:09563:9", "Ziel"), P("de:09563:9", "Ziel"))] });
    expect(legs.map(l => l.type)).toEqual(["UBAHN", "PEDESTRIAN", "BUS"]);
    expect(buildConn(legs).transfers[0]).toMatchObject({ walk: 3, total: 7, real: 4, status: "ok" });
  });
  it("reine Fußwege sind keine Verbindung", () => {
    expect(() => normalizeItinerary({ legs: [walk(P("x:1:1", "A"), P("x:1:1", "A"))] })).toThrow();
  });
});

describe("normalizeStopTime", () => {
  it("meldet Verspätung und Ausfall", () => {
    const d = normalizeStopTime({ mode: "SUBURBAN", displayName: "S1", headsign: "Bamberg", realTime: true, cancelled: false, tripCancelled: true, place: { scheduledDeparture: "2026-12-14T06:00:00Z", departure: "2026-12-14T06:04:00Z" } });
    expect(d).toMatchObject({ type: "SBAHN", label: "S1", delay: 4, cancelled: true, realtime: true });
  });
});

describe("Verbünde über Transitous", () => {
  it("haben eindeutige Kennungen, gültige Adressen und nennen die Quelle", () => {
    expect(new Set(PROVIDERS.map(p => p.id)).size).toBe(PROVIDERS.length);
    PROVIDERS.filter(p => p.gentle).forEach(p => { expect(p.officialUrl).toMatch(/^https:/); expect(p.attribution?.url).toContain("transitous.org/sources"); });
  });
  it("trennt die Haltestellen-IDs vom MVV", () => {
    expect(vvs.isValidStopId("de-DELFI_de:09564:510")).toBe(true);
    expect(vvs.isValidStopId("de:09174:6800")).toBe(false);
    expect(getProvider("mvv").isValidStopId("de-DELFI_de:09564:510")).toBe(false);
  });
  it("sucht Haltestellen in der Nähe des Verbunds und nur in Deutschland", async () => {
    const m = (id: string, o: any = {}) => ({ type: "STOP", id, name: id, lat: 1, lon: 1, tokens: [], score: 1, areas: [{ name: "Bayern", adminLevel: 4 }, { name: "Nürnberg", adminLevel: 6, default: true }], modes: ["SUBWAY", "BUS", "COACH"], country: "DE", ...o });
    const f = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify([m("a_1"), m("a_1"), m("b_2", { country: "AT" }), m("c_3", { type: "PLACE" })])));
    expect(await vvs.searchStops("Plärrer")).toEqual([{ id: "a_1", name: "a_1", place: "Nürnberg", types: ["U-Bahn", "Bus"] }]);
    expect(String(f.mock.calls[0][0])).toContain("place=48.7838,9.1816");
  });
  it("stellt eine breite Suche mit erkennbarer Herkunft", async () => {
    const f = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ itineraries: [{ legs: [ride()] }, { legs: null }] })));
    const r = await vvs.routes({ from: "a_1", to: "b_2", when: new Date("2026-12-14T06:00:00Z"), arrival: false, windowMin: 80 });
    expect(r).toHaveLength(1);
    expect(String(f.mock.calls[0][0])).toContain("searchWindow=4800");
    expect(f.mock.calls[0][1]).toMatchObject({ referrerPolicy: "no-referrer-when-downgrade" });
  });
});
