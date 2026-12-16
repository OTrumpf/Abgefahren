import { describe, expect, it } from "vitest";
import { decodePolyline, pathMeters, pointAlong, safeDecode } from "./geo";

describe("Polylinien", () => {
  it("decodiert das Standardbeispiel des Google-Formats", () => {
    const pts = decodePolyline("_p~iF~ps|U_ulLnnqC_mqNvxq`@");
    expect(pts).toHaveLength(3);
    expect(pts[0][0]).toBeCloseTo(38.5, 5);
    expect(pts[0][1]).toBeCloseTo(-120.2, 5);
    expect(pts[2][0]).toBeCloseTo(43.252, 5);
    expect(pts[2][1]).toBeCloseTo(-126.453, 5);
  });
  it("safeDecode liefert null bei Müll und zu kurzen Strings", () => {
    expect(safeDecode(undefined)).toBeNull();
    expect(safeDecode("ab")).toBeNull();
    expect(safeDecode(42)).toBeNull();
    expect(safeDecode("_p~iF~ps|U")).toHaveLength(1);
  });
});

describe("Strecken", () => {
  it("pathMeters: ein Breitengrad sind rund 111 km", () => {
    expect(pathMeters([[48, 11], [49, 11]])).toBeGreaterThan(111000);
    expect(pathMeters([[48, 11], [49, 11]])).toBeLessThan(111400);
    expect(pathMeters([[48, 11]])).toBe(0);
  });
  it("pointAlong findet den Punkt nach der gewünschten Strecke samt Richtung", () => {
    const line: [number, number][] = [[48, 11], [48.01, 11]];   // nach Norden, ~1112 m
    const r = pointAlong(line, 556, false)!;
    expect(r.pos[0]).toBeCloseTo(48.005, 3);
    expect(Math.abs(r.brg)).toBeLessThan(1);
  });
  it("pointAlong vom Ende liefert die Richtung der Originallinie (Norden = 0° bzw. 360°)", () => {
    const line: [number, number][] = [[48, 11], [48.01, 11]];
    const r = pointAlong(line, 100, true)!;
    expect(r.pos[0]).toBeCloseTo(48.01 - 100 / 111195, 4);
    expect(Math.round(r.brg) % 360).toBe(0);
  });
  it("pointAlong liefert null, wenn die Linie zu kurz ist", () => {
    expect(pointAlong([[48, 11], [48.0001, 11]], 5000, false)).toBeNull();
    expect(pointAlong([], 10, false)).toBeNull();
  });
});
