import { describe, expect, it } from "vitest";
import { connIcs, connText } from "./share";
import { buildConn, connStatus, leaveAt, pickBest } from "./conn";
import { recallConns, rememberConns } from "./lastconns";
import { daysText, nextSchoolDay } from "./format";
import { leg, min, T0 } from "../test/leg";
import type { Ctx } from "../types";

const c = (dep: number, arr = dep + 20) => buildConn([leg("S2", "SBAHN", dep, arr, { from: "Dachau, Bahnhof", to: "Weichs", platform: "2" })]);
const now: Ctx = { mode: "now", now: T0, walk: 8, walkAfter: 5 };

describe("Teilen und Kalender", () => {
  it("Text nennt Ankunft, Linie und Gleis", () => {
    expect(connText(c(10), T0)).toBe("Ankunft 07:30, Weichs\n07:10 S2 ab Dachau, Bahnhof (Gl. 2)");
  });
  it("Kalendereintrag beginnt beim Losgehen und endet am Ziel", () => {
    const ics = connIcs(c(10), now, T0);
    expect(ics).toContain("DTSTART:20261214T060200Z");
    expect(ics).toContain("DTEND:20261214T063500Z");
    expect(ics).toContain("LOCATION:Dachau\\, Bahnhof");
    expect(ics.split("\r\n").every(l => new TextEncoder().encode(l).length <= 75)).toBe(true);
  });
});

describe("Fußweg", () => {
  it("empfiehlt nur Fahrten, die zu Fuß noch erreichbar sind", () => {
    const a = c(5), b = c(12);
    expect(pickBest([a, b], now)).toBe(b);
    expect(pickBest([a, b], { ...now, walk: 0 })).toBe(a);
    expect(pickBest([a], now)).toBe(a);   // sonst lieber die knappe als keine
    expect(leaveAt(b, now)).toEqual(min(4));
    expect(leaveAt(b, { ...now, walk: 0 })).toBeNull();
  });
  it("zählt den Weg am Ziel für „zu spät“ mit", () => {
    const ctx: Ctx = { mode: "start", now: T0, deadline: min(33), latest: min(23), walkAfter: 5 };
    expect(connStatus(c(10), ctx).txt).toBe("zu spät");
    expect(connStatus(c(10), { ...ctx, walkAfter: 0 }).txt).toBe("sehr knapp");
  });
});

describe("letzter Stand", () => {
  it("stellt Verbindungen mit Zeiten wieder her und verwirft beendete und alte", () => {
    localStorage.clear();
    rememberConns("k", [c(-40), c(10)], +T0);
    const r = recallConns("k", +T0)!;
    expect(r.conns).toHaveLength(1);
    expect(r.conns[0].depPlan).toEqual(min(10));
    expect(recallConns("k", +T0 + 5 * 3600000)).toBeNull();
    expect(recallConns("anders", +T0)).toBeNull();
  });
});

describe("Tage", () => {
  it("daysText", () => {
    expect(daysText([1, 2, 3, 4, 5])).toBe("Mo–Fr");
    expect(daysText([4, 2])).toBe("Di, Do");
    expect(daysText([0, 6])).toBe("Sa, So");
    expect(daysText([0, 1, 2, 3, 4, 5, 6])).toBe("täglich");
  });
  it("nextSchoolDay beachtet die gewählten Tage", () => {
    expect(nextSchoolDay(new Date(2026, 11, 14, 9), 14, 30, 0, [4]).getDate()).toBe(17);
    expect(nextSchoolDay(new Date(2026, 11, 17, 15), 14, 30, 0, [4]).getDate()).toBe(24);
  });
});
