import { describe, expect, it } from "vitest";
import { axisLabels } from "./axis";

const t0 = new Date(2026, 11, 1, 6, 40).getTime();
const t1 = new Date(2026, 11, 1, 8, 10).getTime();

describe("axisLabels", () => {
  for (const f of [0.25, 0.35, 0.5, 0.7, 1]) {
    it(`überlappt bei Zoom ${f} nicht`, () => {
      const px = 9 * f, x = (t: number) => 28 + (t - t0) / 60000 * px;
      const ls = axisLabels(t0, t1, px, x);
      for (let i = 1; i < ls.length; i++) {
        const a = ls[i - 1], b = ls[i];
        const wa = a.minor ? 20 : 46, wb = b.minor ? 20 : 46;
        expect(x(b.t) - x(a.t)).toBeGreaterThanOrEqual((wa + wb) / 2);
      }
    });
  }
  it("zeigt bei max. Zoom auch 5-Minuten-Labels", () => {
    const x = (t: number) => (t - t0) / 60000 * 9;
    expect(axisLabels(t0, t1, 9, x).some(l => l.minor)).toBe(true);
  });
  it("blendet bei Zoom 0.7 die Zwischenlabels aus, behält Viertelstunden", () => {
    const x = (t: number) => (t - t0) / 60000 * 6.3;
    const ls = axisLabels(t0, t1, 6.3, x);
    expect(ls.some(l => l.text === "07:15")).toBe(true);
    expect(ls.some(l => l.minor && new Date(l.t).getHours() === 7)).toBe(false);
  });
});
