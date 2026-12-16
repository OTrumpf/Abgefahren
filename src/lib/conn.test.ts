import { describe, expect, it } from "vitest";
import type { Leg } from "../types";
import { buildConn, pickBest, railFix, railP } from "./conn";
import { decodePolyline, pathMeters } from "./geo";

const T0 = new Date("2026-12-14T06:00:00Z");
const min = (m: number) => new Date(+T0 + m * 60000);
function leg(line: string, type: string, dep: number, arr: number, o: Partial<Leg> = {}): Leg {
  return {
    type, line, dest: "Ziel", from: "A", to: "B", fromId: "de:09174:1", toId: "de:09174:2", platformChanged: false,
    depPlan: min(dep), arrPlan: min(arr), depDelay: 0, arrDelay: 0, rt: true, cancelled: false,
    depReal: min(dep + (o.depDelay || 0)), arrReal: min(arr + (o.arrDelay || 0)), dur: arr - dep, msgs: [], fromLL: null, toLL: null, poly: null, ...o
  };
}

describe("buildConn", () => {
  it("bewertet Umstiege nach Puffer", () => {
    const ok = buildConn([leg("S2", "SBAHN", 0, 10), leg("708", "BUS", 15, 30)]);
    expect(ok.transfers[0]).toMatchObject({ real: 5, status: "ok" });
    const tight = buildConn([leg("S2", "SBAHN", 0, 10), leg("708", "BUS", 11, 30)]);
    expect(tight.tight).toBe(true);
    const bad = buildConn([leg("S2", "SBAHN", 0, 10, { arrDelay: 8, arrReal: min(18) }), leg("708", "BUS", 15, 30)]);
    expect(bad.risky).toBe(true);
  });
  it("rechnet Fußwege in den Umstieg ein", () => {
    const c = buildConn([leg("S2", "SBAHN", 0, 10), leg("Fuß", "PEDESTRIAN", 10, 13), leg("708", "BUS", 16, 30)]);
    expect(c.transfers[0]).toMatchObject({ total: 6, walk: 3, real: 3 });
  });
  it("fasst aufeinanderfolgende Fußwege zusammen", () => {
    const c = buildConn([leg("728", "BUS", 0, 10), leg("Fuß", "PEDESTRIAN", 10, 13, { to: "West", toId: "w" }), leg("Fuß", "PEDESTRIAN", 13, 17, { from: "West", to: "Bf", toId: "bf" }), leg("RB16", "BAHN", 24, 40)]);
    const walks = c.legs.filter(l => l.type === "PEDESTRIAN");
    expect(walks).toHaveLength(1);
    expect(walks[0]).toMatchObject({ dur: 7, to: "Bf", toId: "bf" });
    expect(c.transfers[0]).toMatchObject({ total: 14, walk: 7, real: 7 });
  });
  it("wählt die früheste Ankunft als beste Verbindung", () => {
    const a = buildConn([leg("S2", "SBAHN", 0, 40)]);
    const b = buildConn([leg("S2", "SBAHN", 10, 35)]);
    expect(pickBest([a, b], { mode: "now", now: T0 })).toBe(b);
  });
  it("lässt gefährdete Verbindungen aus, wenn es Alternativen gibt", () => {
    const risky = buildConn([leg("S2", "SBAHN", 0, 10, { arrDelay: 9, arrReal: min(19) }), leg("708", "BUS", 15, 25)]);
    const slow = buildConn([leg("S2", "SBAHN", 5, 50)]);
    expect(pickBest([risky, slow], { mode: "now", now: T0 })).toBe(slow);
  });
});

describe("Hilfsfunktionen", () => {
  it("Fortschritt", () => {
    expect(railP(0, 100, 50)).toBe(.5);
    expect(railFix(0, true, false)).toBe(.02);
    expect(railFix(.5, false, true)).toBe(1);
  });
  it("Polyline-Dekodierung (Beispiel aus der Google-Dokumentation)", () => {
    const pts = decodePolyline("_p~iF~ps|U_ulLnnqC_mqNvxq`@");
    expect(pts[0][0]).toBeCloseTo(38.5, 4);
    expect(pts[0][1]).toBeCloseTo(-120.2, 4);
    expect(pts).toHaveLength(3);
    expect(pathMeters([[48, 11], [48, 11.001]])).toBeGreaterThan(70);
  });
});
