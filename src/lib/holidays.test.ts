import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultState, ensureHolidays, fetchHolidays, holidayData, holidayOn, nextHoliday, resetHolidays } from "./holidays";
import { inHolidays, makeTrip, dueTrip, resetStore } from "./trips";
import { sanitize } from "./settings";

const stop = (id: string) => ({ id, name: "Halt " + id, place: "Ort" });
const api = [
  { startDate: "2026-12-24", endDate: "2027-01-08", name: [{ language: "DE", text: "Weihnachtsferien" }] },
  { startDate: "2026-10-31", endDate: "2026-11-06", name: [{ language: "DE", text: "Herbstferien" }] },
  { startDate: "kaputt", endDate: "2027-01-08", name: [] }
];
beforeEach(() => { localStorage.clear(); resetHolidays(); resetStore(); });
afterEach(() => vi.unstubAllGlobals());

describe("Ferien", () => {
  it("leitet das Bundesland aus dem Verbund ab", () => {
    expect(defaultState("mvv")).toBe("BY");
    expect(defaultState("vvs")).toBe("BW");
    expect(defaultState("de")).toBe("");
    expect(defaultState("vrn")).toBe("");
  });
  it("lädt, sortiert, ignoriert Ungültiges und speichert", async () => {
    const f = vi.fn().mockResolvedValue({ ok: true, json: async () => api });
    vi.stubGlobal("fetch", f);
    const d = await fetchHolidays("BY", new Date(2026, 11, 22));
    expect(f.mock.calls[0][0]).toContain("subdivisionCode=DE-BY");
    expect(d.items.map(h => h.name)).toEqual(["Herbstferien", "Weihnachtsferien"]);
    resetHolidays();
    expect(holidayData("BY")?.items).toHaveLength(2);
  });
  it("wirft bei Fehlern und leerer Antwort", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 503 }));
    await expect(fetchHolidays("BY")).rejects.toThrow("503");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => [] }));
    await expect(fetchHolidays("BY")).rejects.toThrow();
    expect(holidayData("BY")).toBeNull();
  });
  it("lädt nur nach, wenn Daten fehlen oder alt sind, und schweigt bei Fehlern", async () => {
    const f = vi.fn().mockResolvedValue({ ok: true, json: async () => api });
    vi.stubGlobal("fetch", f);
    const now = new Date(2026, 11, 22);
    await ensureHolidays("BY", now); await ensureHolidays("BY", now);
    expect(f).toHaveBeenCalledTimes(1);
    await ensureHolidays("BY", new Date(+now + 40 * 86400000));
    expect(f).toHaveBeenCalledTimes(2);
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    await expect(ensureHolidays("NW", now)).resolves.toBeUndefined();
  });
  it("erkennt Ferientage einschließlich Anfang und Ende", () => {
    const items = [{ start: "2026-12-24", end: "2027-01-08", name: "Weihnachtsferien" }];
    expect(holidayOn(items, new Date(2026, 11, 23))).toBeNull();
    expect(holidayOn(items, new Date(2026, 11, 24))?.name).toBe("Weihnachtsferien");
    expect(holidayOn(items, new Date(2027, 0, 8))).not.toBeNull();
    expect(holidayOn(items, new Date(2027, 0, 9))).toBeNull();
    expect(holidayOn(undefined, new Date())).toBeNull();
    expect(nextHoliday(items, new Date(2026, 11, 1))?.start).toBe("2026-12-24");
    expect(nextHoliday(items, new Date(2027, 0, 9))).toBeNull();
  });
});

describe("Auswahl in den Ferien", () => {
  const school = makeTrip(sanitize({ mode: "schule", startStops: [stop("de:09174:6800")], endStops: [stop("de:09174:7324")], schoolStart: "08:00", schoolEnd: "13:00", startLead: 90 })!, "Schule");
  const work = makeTrip(sanitize({ mode: "arbeit", startStops: [stop("de:09162:6")], endStops: [stop("de:09174:6800")], schoolStart: "08:30", schoolEnd: "17:00", startLead: 90 })!, "Arbeit");
  const mon = new Date(2026, 11, 28, 7, 30); // Montag in den Weihnachtsferien
  it("wählt den Schulweg ohne Ferien-Daten wie bisher", () => {
    expect(inHolidays(school.settings, mon)).toBe(false);
    expect(dueTrip([school, work], mon)?.name).toBe("Schule");
  });
  it("überspringt den Schulweg in den Ferien, andere Strecken nicht", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => api }));
    await fetchHolidays("BY", mon);
    expect(inHolidays(school.settings, mon)).toBe(true);
    expect(inHolidays(work.settings, mon)).toBe(false);
    expect(dueTrip([school, work], mon)?.name).toBe("Arbeit");
    expect(dueTrip([school], mon)).toBeNull();
    expect(inHolidays(school.settings, new Date(2027, 0, 11))).toBe(false);
  });
});
