import { describe, expect, it, vi } from "vitest";
import { wxAt, wxEnsure, wxIcon, wxKey } from "./weather";

describe("Wetter", () => {
  it("wxKey rundet auf etwa 1 km", () => {
    expect(wxKey([48.2612, 11.4349])).toBe("48.26,11.43");
    expect(wxKey(null)).toBeNull();
  });
  it("wxIcon nach Wettercode und Tageszeit", () => {
    expect(wxIcon(0, 1)).toBe("☀️");
    expect(wxIcon(0, 0)).toBe("🌙");
    expect(wxIcon(3, 1)).toBe("☁️");
    expect(wxIcon(45, 1)).toBe("🌫️");
    expect(wxIcon(61, 1)).toBe("🌧️");
    expect(wxIcon(73, 1)).toBe("🌨️");
    expect(wxIcon(95, 1)).toBe("⛈️");
    expect(wxIcon(null, 1)).toBe("");
  });
  it("lädt eine Vorhersage und liefert Wetter zur Zeit", async () => {
    const base = Math.floor(Date.parse("2026-12-14T06:00:00Z") / 1000);
    const resp = { minutely_15: { time: [base, base + 900], temperature_2m: [1.4, 2.6], precipitation: [0, 0.4], weather_code: [3, 61], is_day: [1, 1] }, hourly: { time: [base], precipitation_probability: [70] } };
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify(resp)));
    const done = new Promise<void>(r => wxEnsure([[48.5, 11.5]], r));
    await done;
    const w = wxAt([48.5, 11.5], new Date((base + 900) * 1000), d => d.toISOString())!;
    expect(w).toMatchObject({ icon: "🌧️", temp: 3, prob: 70 });
    expect(w.tip).toContain("Regenwahrscheinlichkeit 70 %");
    expect(w.tip).toContain("0.4 mm");
    // weit außerhalb der Vorhersage: kein Wetter
    expect(wxAt([48.5, 11.5], new Date((base + 86400 * 30) * 1000), String)).toBeNull();
    expect(wxAt([1, 1], new Date(), String)).toBeNull();
  });
  it("merkt sich fehlgeschlagene Abfragen und fragt nicht sofort erneut", async () => {
    const f = vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("offline"));
    await new Promise<void>(r => wxEnsure([[10.1, 10.1]], r));
    const calls = f.mock.calls.length;
    expect(calls).toBeGreaterThan(0);
    wxEnsure([[10.1, 10.1]], () => {});
    expect(f.mock.calls.length).toBe(calls);
  });
});
