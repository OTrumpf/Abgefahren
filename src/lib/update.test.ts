import { describe, expect, it, vi } from "vitest";
import { fetchLatestVersion, newer } from "./update";

describe("newer", () => {
  it("erkennt höhere Versionen", () => {
    expect(newer("1.1.0", "1.0.0")).toBe(true);
    expect(newer("2.0.0", "1.9.9")).toBe(true);
    expect(newer("1.0.1", "1.0.0")).toBe(true);
  });
  it("meldet bei gleicher oder älterer Version kein Update", () => {
    expect(newer("1.0.0", "1.0.0")).toBe(false);
    expect(newer("1.0.0", "1.1.0")).toBe(false);
    expect(newer("1.10.0", "1.9.0")).toBe(true);
  });
});

describe("newer: Randfälle", () => {
  it("behandelt fehlende Teile als 0", () => {
    expect(newer("1.2", "1.2.0")).toBe(false);
    expect(newer("1.2.1", "1.2")).toBe(true);
  });
  it("Major schlägt Minor", () => {
    expect(newer("2.0.0", "1.99.99")).toBe(true);
    expect(newer("1.99.99", "2.0.0")).toBe(false);
  });
});

describe("fetchLatestVersion", () => {
  const ok = (body: unknown, status = 200) => vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify(body), { status }));
  it("liest die Version ohne Cache", async () => {
    const f = ok({ version: "1.2.0" });
    expect(await fetchLatestVersion()).toBe("1.2.0");
    expect(f.mock.calls[0][0]).toMatch(/version\.json\?t=\d+/);
    expect(f.mock.calls[0][1]).toMatchObject({ cache: "no-store" });
  });
  it("liefert null bei Fehlerstatus, ungültiger Version oder Netzfehler", async () => {
    ok({ version: "1.2.0" }, 500);
    expect(await fetchLatestVersion()).toBeNull();
    ok({ version: "abc" });
    expect(await fetchLatestVersion()).toBeNull();
    ok({});
    expect(await fetchLatestVersion()).toBeNull();
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("offline"));
    expect(await fetchLatestVersion()).toBeNull();
  });
});
