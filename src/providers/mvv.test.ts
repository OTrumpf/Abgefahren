import { describe, expect, it, vi } from "vitest";
import { mvv, normalizeDeparture, normalizeLegs } from "./mvv";
import { getProvider, PROVIDERS, DEFAULT_PROVIDER_ID } from "./index";

const part = (o: any = {}) => ({
  line: { transportType: "SBAHN", label: "S2", destination: "Altomünster" },
  from: { name: "Dachau Bahnhof", plannedDeparture: "2026-12-14T06:10:00Z", departureDelayInMinutes: 3, stationGlobalId: "de:09174:6800:1:1", latitude: 48.26, longitude: 11.43, platform: "2" },
  to: { name: "Altomünster", plannedDeparture: "2026-12-14T06:40:00Z", arrivalDelayInMinutes: 5, stationGlobalId: "de:09174:5000" },
  realTime: true, ...o
});

describe("normalizeLegs", () => {
  it("rechnet Planzeit und Verspätung in Echtzeit um", () => {
    const [l] = normalizeLegs({ parts: [part()] });
    expect(l).toMatchObject({ type: "SBAHN", line: "S2", dest: "Altomünster", from: "Dachau Bahnhof", fromId: "de:09174:6800", toId: "de:09174:5000", depDelay: 3, arrDelay: 5, rt: true, dur: 30, platform: "2" });
    expect(l.depReal).toEqual(new Date("2026-12-14T06:13:00Z"));
    expect(l.arrReal).toEqual(new Date("2026-12-14T06:45:00Z"));
    expect(l.fromLL).toEqual([48.26, 11.43]);
    expect(l.toLL).toBeNull();
  });
  it("ohne Echtzeit keine Verspätung", () => {
    const p = part({ realTime: false });
    delete (p.from as any).departureDelayInMinutes; delete (p.to as any).arrivalDelayInMinutes;
    const [l] = normalizeLegs({ parts: [p] });
    expect(l).toMatchObject({ rt: false, depDelay: null, arrDelay: null });
    expect(l.depReal).toEqual(l.depPlan);
  });
  it("Ankunftsverspätung fehlt bei Echtzeit: Abfahrtsverspätung übernehmen", () => {
    const p = part(); delete (p.to as any).arrivalDelayInMinutes;
    expect(normalizeLegs({ parts: [p] })[0].arrDelay).toBe(3);
  });
  it("sammelt Meldungen ohne Doppelte und erkennt Ausfälle", () => {
    const [l] = normalizeLegs({ parts: [part({ infos: [{ message: "A" }, { message: "A" }], messages: [{ title: "B" }], isCancelled: true })] });
    expect(l.msgs).toEqual(["A", "B"]);
    expect(l.cancelled).toBe(true);
  });
  it("Dauer mindestens eine Minute", () => {
    const p = part(); p.to.plannedDeparture = p.from.plannedDeparture;
    expect(normalizeLegs({ parts: [p] })[0].dur).toBe(1);
  });
});

describe("normalizeDeparture", () => {
  it("übernimmt Zeiten, Verspätung und Meldungen", () => {
    const d = normalizeDeparture({ label: "708", destination: "Weichs", transportType: "BUS", plannedDepartureTime: "2026-12-14T06:00:00Z", realtimeDepartureTime: "2026-12-14T06:04:00Z", realtime: true, delayInMinutes: 4, infos: ["Baustelle"], messages: [{ message: "Baustelle" }, { title: "Umleitung" }] });
    expect(d).toMatchObject({ label: "708", delay: 4, realtime: true, cancelled: false, messages: ["Baustelle", "Umleitung"] });
    expect(d.real).toEqual(new Date("2026-12-14T06:04:00Z"));
  });
  it("ohne Echtzeit: Verspätung null, reale Zeit = Plan", () => {
    const d = normalizeDeparture({ plannedDepartureTime: "2026-12-14T06:00:00Z", realtime: false });
    expect(d.delay).toBeNull();
    expect(d.real).toEqual(d.planned);
  });
});

describe("Anbieter", () => {
  it("prüft Haltestellen-IDs des MVV", () => {
    expect(mvv.isValidStopId("de:09174:6800")).toBe(true);
    expect(mvv.isValidStopId("de:11000:900100001")).toBe(false);
    expect(mvv.isValidStopId("quatsch")).toBe(false);
  });
  it("getProvider fällt auf den ersten Verbund zurück", () => {
    expect(getProvider("gibtsnicht")).toBe(PROVIDERS[0]);
    expect(getProvider(undefined).id).toBe(DEFAULT_PROVIDER_ID);
  });
  it("searchStops filtert, entdoppelt und begrenzt auf 8 Treffer", async () => {
    const mk = (i: number, o: any = {}) => ({ type: "STATION", globalId: `de:09174:${i}`, name: "H" + i, place: "Dachau", transportTypes: ["SBAHN", "BUS"], ...o });
    const items = [mk(1), mk(1), mk(2, { type: "ADDRESS" }), mk(3, { globalId: "de:11000:3" }), ...Array.from({ length: 12 }, (_, i) => mk(10 + i))];
    const f = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify(items)));
    const hits = await mvv.searchStops("Dachau");
    expect(f.mock.calls[0][0]).toContain("query=Dachau");
    expect(hits).toHaveLength(8);
    expect(hits[0]).toEqual({ id: "de:09174:1", name: "H1", place: "Dachau", types: ["S-Bahn", "Bus"] });
    expect(hits.map(h => h.id)).not.toContain("de:11000:3");
  });
  it("searchStops wirft bei HTTP-Fehler", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("", { status: 500 }));
    await expect(mvv.searchStops("x")).rejects.toThrow("HTTP 500");
  });
  it("routes überspringt unbrauchbare Verbindungen", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify([{ parts: [part()] }, { kaputt: true }])));
    const r = await mvv.routes({ from: "de:09174:6800", to: "de:09174:7324", when: new Date("2026-12-14T06:00:00Z"), arrival: false });
    expect(r).toHaveLength(1);
  });
  it("departures baut die Abfrage mit Limit, Versatz und Verkehrsmitteln", async () => {
    const f = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("[]"));
    await mvv.departures("de:09174:6800", { limit: 5, offsetMinutes: 10, types: ["BUS"] });
    const url = String(f.mock.calls[0][0]);
    expect(url).toContain("limit=5");
    expect(url).toContain("offsetInMinutes=10");
    expect(url).toContain("transportTypes=BUS");
  });
});
