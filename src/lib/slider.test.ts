import { describe, expect, it } from "vitest";
import { stepOffset } from "./slider";

const hm = (now: Date, step: number) => { const t = new Date(+now + stepOffset(step, now) * 60000); return `${t.getHours()}:${String(t.getMinutes()).padStart(2, "0")}`; };

describe("Abfahrtsregler", () => {
  it("Stufe 0 ist jetzt, danach nur volle 5 Minuten", () => {
    const now = new Date(2026, 11, 23, 17, 52, 30);
    expect(stepOffset(0, now)).toBe(0);
    expect([1, 2, 3].map(s => hm(now, s))).toEqual(["17:55", "18:00", "18:05"]);
  });
  it("auf einer vollen 5 Minuten ist die nächste Stufe fünf Minuten später", () => {
    expect(hm(new Date(2026, 11, 23, 17, 50, 10), 1)).toBe("17:55");
    expect(hm(new Date(2026, 11, 23, 17, 59, 0), 1)).toBe("18:00");
  });
});
