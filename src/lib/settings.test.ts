import { describe, expect, it } from "vitest";
import { sanitize, parseHM, clampInt } from "./settings";

const stop = (id: string) => ({ id, name: "X " + id, place: "" });

describe("settings", () => {
  it("lehnt Einstellungen ohne Start oder Ziel ab", () => {
    expect(sanitize({})).toBeNull();
    expect(sanitize({ startStops: [stop("de:09174:1")] })).toBeNull();
  });
  it("bereinigt Werte und übernimmt alte Einzel-Haltestellen", () => {
    const s = sanitize({ startStop: stop("de:09174:6800"), endStop: stop("de:09174:7324"), startLead: 9999, mode: "x", schoolStart: "7:5" })!;
    expect(s.startStops).toHaveLength(1);
    expect(s.startLead).toBe(240);
    expect(s.mode).toBe("schule");
    expect(s.schoolStart).toBe("07:55");
    expect(s.providerId).toBe("mvv");
  });
  it("entfernt doppelte und ungültige Haltestellen, höchstens drei", () => {
    const s = sanitize({
      startStops: [stop("de:09174:1"), stop("de:09174:1"), stop("de:09174:2"), stop("de:09174:3"), stop("de:09174:4"), { id: "xx", name: "Y" }],
      endStops: [stop("de:09174:9")]
    })!;
    expect(s.startStops.map(x => x.id)).toEqual(["de:09174:1", "de:09174:2", "de:09174:3"]);
  });
  it("parseHM und clampInt", () => {
    expect(parseHM("12:45")).toEqual({ h: 12, m: 45 });
    expect(parseHM("25:00")).toBeNull();
    expect(clampInt("abc", 0, 10, 4)).toBe(4);
    expect(clampInt(-5, 0, 10, 4)).toBe(0);
  });
});
