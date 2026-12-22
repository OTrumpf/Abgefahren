import { beforeEach, describe, expect, it } from "vitest";
import type { Leg } from "../types";
import { buildConn } from "./conn";
import { recallConns, rememberConns } from "./lastconns";

// Dienstag, 15.12.2026 um 07:40 (Berlin)
const base = (day: number, h: number, m: number) => new Date(2026, 11, day, h, m);
function leg(dep: Date, mins: number, o: Partial<Leg> = {}): Leg {
  const arr = new Date(+dep + mins * 60000);
  return {
    type: "SBAHN", line: "S2", dest: "Ziel", from: "A", to: "B", fromId: "de:09174:1", toId: "de:09174:2", platformChanged: false,
    depPlan: dep, arrPlan: arr, depDelay: 3, arrDelay: 3, rt: true, cancelled: false, depReal: new Date(+dep + 180000), arrReal: new Date(+arr + 180000),
    dur: mins, msgs: [], fromLL: null, toLL: null, poly: null, ...o
  };
}
const conn = (day: number, h: number, m: number) => buildConn([leg(base(day, h, m), 20)]);

beforeEach(() => localStorage.clear());

describe("recallConns", () => {
  it("zeigt den letzten Stand samt Echtzeit und lässt Abgefahrenes weg", () => {
    rememberConns("a>b|now", [conn(15, 7, 30), conn(15, 7, 50), conn(15, 8, 10)], +base(15, 7, 40));
    const r = recallConns("a>b|now", +base(15, 7, 55))!;
    expect(r.kind).toBe("last");
    expect(r.conns.map(c => c.depPlan.getMinutes())).toEqual([10]);
    expect(r.conns[0].anyRt).toBe(true);
  });
  it("nutzt den letzten Stand nicht nach über 4 Stunden und nicht für eine andere Suche", () => {
    rememberConns("a>b|now", [conn(15, 12, 30)], +base(15, 7, 40));
    expect(recallConns("a>b|now", +base(15, 12, 0))).toBeNull();
    expect(recallConns("b>a|now", +base(15, 7, 41))).toBeNull();
  });
  it("übernimmt am selben Wochentag eine Woche später die gewohnten Fahrten, ohne Echtzeit", () => {
    rememberConns("a>b|now", [conn(15, 7, 50), conn(15, 8, 10)], +base(15, 7, 40));
    const r = recallConns("a>b|now", +base(22, 7, 45))!;
    expect(r.kind).toBe("pattern");
    expect(r.conns.map(c => c.depPlan.getDate() + ":" + c.depPlan.getHours() + ":" + c.depPlan.getMinutes())).toEqual(["22:7:50", "22:8:10"]);
    expect(r.conns.every(c => !c.anyRt && !c.cancelled && +c.depReal === +c.depPlan)).toBe(true);
  });
  it("übernimmt nichts von einem anderen Wochentag oder einer anderen Tageszeit", () => {
    rememberConns("a>b|now", [conn(15, 7, 50)], +base(15, 7, 40));
    expect(recallConns("a>b|now", +base(23, 7, 45))).toBeNull();   // Mittwoch
    expect(recallConns("a>b|now", +base(22, 12, 45))).toBeNull();   // Mittag
  });
  it("übernimmt nichts, was älter als fünf Wochen ist", () => {
    rememberConns("a>b|now", [conn(15, 7, 50)], +base(15, 7, 40));
    expect(recallConns("a>b|now", +new Date(2027, 0, 26, 7, 45))).toBeNull();
  });
  it("bei Abfahrt zum Schulende nur Fahrten des gesuchten Tages", () => {
    rememberConns("a>b|end", [conn(15, 12, 50)], +base(15, 9, 0));
    expect(recallConns("a>b|end", +base(15, 9, 5), base(16, 0, 0))).toBeNull();
    expect(recallConns("a>b|end", +base(15, 9, 5), base(15, 0, 0))!.kind).toBe("last");
    const next = recallConns("a>b|end", +base(22, 9, 5), base(22, 0, 0))!;
    expect(next.kind).toBe("pattern");
    expect(next.conns[0].depPlan.getDate()).toBe(22);
  });
});
