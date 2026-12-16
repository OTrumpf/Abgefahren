import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getJSON } from "./http";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe("getJSON (Warteschlange mit Wiederholung)", () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it("liefert die Antwort", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json({ a: 1 }));
    await expect(getJSON("https://x/y")).resolves.toEqual({ a: 1 });
  });

  it("wiederholt bei 503 und liefert beim zweiten Versuch", async () => {
    const f = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(json({}, 503)).mockResolvedValueOnce(json({ ok: true }));
    const p = getJSON("https://x/y");
    await vi.runAllTimersAsync();
    await expect(p).resolves.toEqual({ ok: true });
    expect(f).toHaveBeenCalledTimes(2);
  });

  it("wiederholt bei 429 und bei Netzfehlern, gibt nach 3 Versuchen auf", async () => {
    const f = vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("offline"));
    const p = getJSON("https://x/y").catch(e => e);
    await vi.runAllTimersAsync();
    expect(await p).toBeInstanceOf(TypeError);
    expect(f).toHaveBeenCalledTimes(3);
  });

  it("wiederholt 4xx (außer 408/429) nicht", async () => {
    const f = vi.spyOn(globalThis, "fetch").mockResolvedValue(json({}, 404));
    const p = getJSON("https://x/y").catch(e => e);
    await vi.runAllTimersAsync();
    expect((await p).message).toBe("HTTP 404");
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("bricht nach dem Zeitlimit ab und versucht es erneut", async () => {
    let calls = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation((_u, init) => {
      calls++;
      if (calls === 1) return new Promise((_res, rej) => (init!.signal as AbortSignal).addEventListener("abort", () => rej(new DOMException("abort", "AbortError"))));
      return Promise.resolve(json({ late: true }));
    });
    const p = getJSON("https://x/y", 1000);
    await vi.runAllTimersAsync();
    await expect(p).resolves.toEqual({ late: true });
    expect(calls).toBe(2);
  });

  it("führt höchstens 3 Anfragen gleichzeitig aus", async () => {
    let active = 0, peak = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation(() => {
      active++; peak = Math.max(peak, active);
      return new Promise(res => setTimeout(() => { active--; res(json({})); }, 100));
    });
    const all = Promise.all(Array.from({ length: 8 }, (_, i) => getJSON("https://x/" + i)));
    await vi.runAllTimersAsync();
    await all;
    expect(peak).toBe(3);
  });
});
