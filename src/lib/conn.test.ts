import { describe, expect, it } from "vitest";
import type { Leg } from "../types";
import { buildConn, dropDetours, pickBest, railFix, railP, RtMemory, walkingAt, walkingNow } from "./conn";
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

import { connStatus, mergeWalks } from "./conn";
import type { Ctx } from "../types";
import { leg as mkLeg, min as m, T0 as t0 } from "../test/leg";

describe("buildConn: Zeiten und Flags", () => {
  it("leitet Abfahrt und Ankunft aus erstem und letztem Fahrzeug ab (Fußwege davor/danach eingerechnet)", () => {
    const c = buildConn([mkLeg("Fuß", "PEDESTRIAN", 0, 4), mkLeg("S2", "SBAHN", 4, 20, { depDelay: 3, arrDelay: 3 }), mkLeg("Fuß", "PEDESTRIAN", 20, 25)]);
    expect(c.depPlan).toEqual(m(0));
    expect(c.depReal).toEqual(m(3));
    expect(c.arrPlan).toEqual(m(25));
    expect(c.arrReal).toEqual(m(28));
    expect(c.transfers).toHaveLength(0);
    expect(c.via).toBe("B");
  });
  it("Umstiegsstatus: bad unter 0, warn unter 2, sonst ok", () => {
    const st = (gap: number) => buildConn([mkLeg("S2", "SBAHN", 0, 10), mkLeg("708", "BUS", 10 + gap, 30)]).transfers[0].status;
    expect(st(-1)).toBe("bad");
    expect(st(0)).toBe("warn");
    expect(st(1)).toBe("warn");
    expect(st(2)).toBe("ok");
  });
  it("trennt geplanten und echten Puffer bei Verspätung", () => {
    const c = buildConn([mkLeg("S2", "SBAHN", 0, 10, { arrDelay: 3 }), mkLeg("708", "BUS", 15, 30)]);
    expect(c.transfers[0]).toMatchObject({ planned: 5, real: 2, status: "ok" });
  });
  it("Signatur und Ausfall", () => {
    const c = buildConn([mkLeg("S2", "SBAHN", 0, 10), mkLeg("708", "BUS", 15, 30, { cancelled: true })]);
    expect(c.sig).toBe(`S2@${+m(0)}|708@${+m(15)}`);
    expect(c.cancelled).toBe(true);
    expect(buildConn([mkLeg("S2", "SBAHN", 0, 10)]).cancelled).toBe(false);
  });
  it("anyRt ist nur wahr, wenn ein Fahrzeug Echtzeit hat", () => {
    expect(buildConn([mkLeg("S2", "SBAHN", 0, 10, { rt: false })]).anyRt).toBe(false);
    expect(buildConn([mkLeg("S2", "SBAHN", 0, 10, { rt: false }), mkLeg("708", "BUS", 15, 30)]).anyRt).toBe(true);
  });
});

describe("mergeWalks", () => {
  it("lässt einzelne Fußwege und Fahrzeuge unverändert", () => {
    const legs = [mkLeg("Fuß", "PEDESTRIAN", 0, 3), mkLeg("S2", "SBAHN", 3, 20)];
    expect(mergeWalks(legs)).toEqual(legs);
  });
  it("führt Meldungen zusammen ohne Doppelte", () => {
    const r = mergeWalks([mkLeg("Fuß", "PEDESTRIAN", 0, 3, { msgs: ["a", "b"] }), mkLeg("Fuß", "PEDESTRIAN", 3, 5, { msgs: ["b", "c"] })]);
    expect(r[0].msgs).toEqual(["a", "b", "c"]);
  });
  it("verbindet Linien, wenn beide vorhanden sind", () => {
    const r = mergeWalks([mkLeg("Fuß", "PEDESTRIAN", 0, 3, { poly: [[1, 1]] }), mkLeg("Fuß", "PEDESTRIAN", 3, 5, { poly: [[2, 2]] })]);
    expect(r[0].poly).toEqual([[1, 1], [2, 2]]);
  });
});

describe("pickBest: Modi", () => {
  const ctx = (o: Partial<Ctx>): Ctx => ({ mode: "now", now: t0, ...o });
  it("now: ignoriert bereits abgefahrene Fahrten, solange es spätere gibt", () => {
    const gone = buildConn([mkLeg("S2", "SBAHN", -10, 20)]);
    const next = buildConn([mkLeg("S2", "SBAHN", 5, 40)]);
    expect(pickBest([gone, next], ctx({}))).toBe(next);
  });
  it("now: nimmt bei gleicher Ankunft die spätere Abfahrt", () => {
    const early = buildConn([mkLeg("S2", "SBAHN", 5, 40)]);
    const late = buildConn([mkLeg("S2", "SBAHN", 15, 40)]);
    expect(pickBest([early, late], ctx({}))).toBe(late);
  });
  it("start: nimmt die späteste Abfahrt, die noch rechtzeitig ankommt", () => {
    const a = buildConn([mkLeg("S2", "SBAHN", 5, 30)]);
    const b = buildConn([mkLeg("S2", "SBAHN", 15, 45)]);
    const c = buildConn([mkLeg("S2", "SBAHN", 25, 70)]);
    expect(pickBest([a, b, c], ctx({ mode: "start", latest: m(50), deadline: m(55) }))).toBe(b);
  });
  it("start: wenn nichts rechtzeitig ist, die früheste Ankunft", () => {
    const a = buildConn([mkLeg("S2", "SBAHN", 5, 90)]);
    const b = buildConn([mkLeg("S2", "SBAHN", 15, 80)]);
    expect(pickBest([a, b], ctx({ mode: "start", latest: m(50), deadline: m(55) }))).toBe(b);
  });
  it("end: bevorzugt Fahrten nach dem regulären Schulende", () => {
    const before = buildConn([mkLeg("S2", "SBAHN", 5, 20)]);
    const after = buildConn([mkLeg("S2", "SBAHN", 35, 60)]);
    expect(pickBest([before, after], ctx({ mode: "end", regular: m(30) }))).toBe(after);
  });
  it("ergänzte Fahrten (extra) nur als Notlösung", () => {
    const main = buildConn([mkLeg("S2", "SBAHN", 5, 60)]);
    const extra = Object.assign(buildConn([mkLeg("S2", "SBAHN", 5, 30)]), { extra: true });
    expect(pickBest([main, extra], ctx({}))).toBe(main);
    expect(pickBest([extra], ctx({}))).toBe(extra);
  });
  it("liefert null ohne Verbindungen", () => {
    expect(pickBest([], ctx({}))).toBeNull();
  });
});

describe("connStatus", () => {
  const now = new Date();
  const fresh = (dep: number, arr: number, o: Partial<import("../types").Leg> = {}) =>
    buildConn([{ ...mkLeg("S2", "SBAHN", 0, 1), depPlan: new Date(+now + dep * 60000), arrPlan: new Date(+now + arr * 60000),
      depReal: new Date(+now + dep * 60000), arrReal: new Date(+now + arr * 60000), dur: arr - dep, ...o }]);
  const ctx: Ctx = { mode: "now", now };
  it("Ausfall und gefährdeter Anschluss haben Vorrang", () => {
    expect(connStatus(fresh(5, 20, { cancelled: true }), ctx)).toEqual({ cls: "bad", txt: "Ausfall" });
    const risky = buildConn([mkLeg("S2", "SBAHN", 0, 10, { arrDelay: 8 }), mkLeg("708", "BUS", 15, 30)]);
    expect(connStatus(risky, { mode: "now", now: m(-5) })).toEqual({ cls: "bad", txt: "Anschluss gefährdet" });
  });
  it("Modus start: zu spät und sehr knapp", () => {
    const c = fresh(5, 60);
    expect(connStatus(c, { mode: "start", now, latest: new Date(+now + 50 * 60000), deadline: new Date(+now + 55 * 60000) }).txt).toBe("zu spät");
    expect(connStatus(c, { mode: "start", now, latest: new Date(+now + 50 * 60000), deadline: new Date(+now + 70 * 60000) }).txt).toBe("sehr knapp");
  });
  it("Umstieg knapp", () => {
    const c = buildConn([mkLeg("S2", "SBAHN", 5, 10), mkLeg("708", "BUS", 11, 30)]);
    expect(connStatus(c, { mode: "now", now: m(0) })).toEqual({ cls: "warn", txt: "Umstieg knapp" });
  });
  it("abgefahren, unterwegs, Fahrplan", () => {
    expect(connStatus(fresh(-10, -2), ctx).txt).toBe("abgefahren");
    expect(connStatus(fresh(-10, 20), ctx).txt).toBe("unterwegs");
    expect(connStatus(fresh(5, 20, { rt: false }), ctx)).toEqual({ cls: "info", txt: "Fahrplan" });
  });
  it("Anschluss passt nur bei mindestens einem Umstieg", () => {
    expect(connStatus(fresh(5, 20), ctx)).toEqual({ cls: "ok", txt: "" });
    const two = buildConn([mkLeg("S2", "SBAHN", 5, 10), mkLeg("708", "BUS", 20, 30)]);
    expect(connStatus(two, { mode: "now", now: m(0) })).toEqual({ cls: "ok", txt: "Anschluss passt" });
  });
});

describe("dropDetours", () => {
  const bf = { fromId: "de:09174:6800", from: "Dachau Bahnhof" }, stadt = { fromId: "de:09174:6801", from: "Dachau Stadt" };
  const s2Stadt = () => leg("S2", "SBAHN", 29, 44, { ...stadt, toId: "mi", dest: "Altomünster" });
  const s2Bf = () => leg("S2", "SBAHN", 27, 44, { ...bf, toId: "mi", dest: "Altomünster" });
  const bus708 = () => leg("708V", "REGIONAL_BUS", 50, 70, { fromId: "mi", toId: "z" });
  it("entfernt Bus zum nächsten Halt, wenn dieselbe S-Bahn schon am Start hält", () => {
    const umweg = buildConn([leg("722", "BUS", 0, 16, { ...bf, toId: stadt.fromId }), s2Stadt(), bus708()]);
    const direkt = buildConn([s2Bf(), bus708()]);
    expect(dropDetours([umweg, direkt])).toEqual([direkt]);
  });
  it("behält Umstiege ohne direkte Variante und echte Alternativen", () => {
    const umweg = buildConn([leg("722", "BUS", 0, 16, { ...bf, toId: stadt.fromId }), s2Stadt(), bus708()]);
    const andere = buildConn([leg("S2", "SBAHN", 47, 64, { ...bf, toId: "mi", dest: "Altomünster" }), bus708()]);
    expect(dropDetours([umweg, andere])).toHaveLength(2);
    expect(dropDetours([umweg])).toEqual([umweg]);
  });
});

describe("RtMemory", () => {
  it("behält die zuletzt bekannte Echtzeit, wenn sie in der nächsten Antwort fehlt", () => {
    const mem = new RtMemory();
    const late = leg("S2", "SBAHN", 0, 10, { rt: true, depDelay: 5, arrDelay: 5, depReal: new Date(+T0 + 5 * 60000), arrReal: new Date(+T0 + 15 * 60000) });
    mem.apply([late]);
    const plain = leg("S2", "SBAHN", 0, 10, { rt: false, depDelay: null, arrDelay: null });
    const [r] = mem.apply([plain]);
    expect(r.rt).toBe(true);
    expect(r.depDelay).toBe(5);
    expect(+r.depReal).toBe(+T0 + 5 * 60000);
    expect(+r.arrReal).toBe(+T0 + 15 * 60000);
  });
  it("lässt Fahrten ohne bekannte Echtzeit unverändert", () => {
    const l = leg("S2", "SBAHN", 0, 10, { rt: false });
    expect(new RtMemory().apply([l])[0]).toBe(l);
  });
});

describe("inTransfer / walkingNow", () => {
  const leg = (type: string, dep: number, arr: number) => ({ type, cancelled: false, depReal: new Date(dep), arrReal: new Date(arr) }) as never;
  const c = { legs: [leg("BUS", 0, 1000), leg("PEDESTRIAN", 1000, 1180), leg("SBAHN", 2000, 3000)],
    transfers: [{ afterIdx: 0, toIdx: 2, walk: 3 }] } as never;
  it("aktiv zwischen Ankunft und nächster Abfahrt", () => {
    expect(walkingNow(c, 500)).toBe(false);
    expect(walkingNow(c, 1000)).toBe(true);
    expect(walkingNow(c, 1999)).toBe(true);
    expect(walkingNow(c, 2000)).toBe(false);
  });
  it("nicht bei Umstieg ohne Fußweg", () => {
    const c2 = { ...(c as object), transfers: [{ afterIdx: 0, toIdx: 2, walk: 0 }] } as never;
    expect(walkingNow(c2, 1500)).toBe(false);
  });
  it("läuft auch im eigenen Fußweg-Fenster, wenn der Zug verspätet ankommt (Echtzeit-Fenster noch nicht offen)", () => {
    const d = { legs: [leg("BUS", 0, 1500), leg("PEDESTRIAN", 1000, 1180), leg("SBAHN", 2000, 3000)],
      transfers: [{ afterIdx: 0, toIdx: 2, walk: 3 }] } as never;
    expect(walkingAt(d, 1, 1100)).toBe(true);
    expect(walkingAt(d, 0, 1100)).toBe(false);
    expect(walkingNow(d, 1100)).toBe(true);
    expect(walkingNow(d, 1190)).toBe(false);
  });
});
