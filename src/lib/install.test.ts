import { describe, expect, it } from "vitest";
import { detectEnv, installGuide } from "./install";

const UA = {
  iphoneSafari: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
  iphoneChrome: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/130.0.0.0 Mobile/15E148 Safari/604.1",
  iphoneFirefox: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/130.0 Mobile/15E148 Safari/605.1.15",
  ipadSafari: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15",
  macSafari: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15",
  androidChrome: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36",
  androidSamsung: "Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0.0.0 Mobile Safari/537.36",
  androidFirefox: "Mozilla/5.0 (Android 14; Mobile; rv:130.0) Gecko/130.0 Firefox/130.0"
};

describe("detectEnv", () => {
  it("erkennt iOS-Browser", () => {
    expect(detectEnv({ ua: UA.iphoneSafari })).toMatchObject({ os: "ios", browser: "safari", ipad: false });
    expect(detectEnv({ ua: UA.iphoneChrome })).toMatchObject({ os: "ios", browser: "chrome" });
    expect(detectEnv({ ua: UA.iphoneFirefox })).toMatchObject({ os: "ios", browser: "firefox" });
  });
  it("erkennt iPadOS trotz Mac-Kennung, aber keinen echten Mac", () => {
    expect(detectEnv({ ua: UA.ipadSafari, platform: "MacIntel", maxTouchPoints: 5 })).toMatchObject({ os: "ios", browser: "safari", ipad: true });
    expect(detectEnv({ ua: UA.macSafari, platform: "MacIntel", maxTouchPoints: 0 }).os).toBe("other");
  });
  it("erkennt Android-Browser", () => {
    expect(detectEnv({ ua: UA.androidChrome })).toMatchObject({ os: "android", browser: "chrome" });
    expect(detectEnv({ ua: UA.androidSamsung })).toMatchObject({ os: "android", browser: "samsung" });
    expect(detectEnv({ ua: UA.androidFirefox })).toMatchObject({ os: "android", browser: "firefox" });
  });
});

describe("installGuide", () => {
  it("liefert Anleitungen für mobile Umgebungen, nicht für Desktop", () => {
    expect(installGuide({ os: "ios", browser: "safari", ipad: true })?.title).toContain("iPad");
    expect(installGuide({ os: "android", browser: "samsung", ipad: false })?.steps.join(" ")).toContain("Startbildschirm");
    expect(installGuide({ os: "other", browser: "chrome", ipad: false })).toBeNull();
  });
});

import { isStandalone } from "./install";
import { vi } from "vitest";

describe("detectEnv: weitere Browser", () => {
  it("Edge und Opera auf Android, Edge auf iOS", () => {
    expect(detectEnv({ ua: "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/130.0 Mobile Safari/537.36 EdgA/130.0" }).browser).toBe("edge");
    expect(detectEnv({ ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 EdgiOS/130.0 Mobile/15E148 Safari/605.1.15" })).toMatchObject({ os: "ios", browser: "edge" });
    expect(detectEnv({ ua: "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/130.0 Mobile Safari/537.36 OPR/80" }).browser).toBe("opera");
  });
  it("echtes iPad-UA", () => {
    expect(detectEnv({ ua: "Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1" })).toMatchObject({ os: "ios", ipad: true });
  });
  it("Desktop-Chrome und unbekannt", () => {
    expect(detectEnv({ ua: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/130.0 Safari/537.36" })).toMatchObject({ os: "other", browser: "chrome" });
    expect(detectEnv({ ua: "" })).toMatchObject({ os: "other", browser: "other" });
  });
});

describe("installGuide: Varianten", () => {
  it("jeder mobile Browser hat eine Anleitung mit Schritten", () => {
    for (const os of ["ios", "android"] as const)
      for (const browser of ["safari", "chrome", "firefox", "samsung", "edge", "opera", "other"] as const) {
        const g = installGuide({ os, browser, ipad: false });
        expect(g?.steps.length).toBeGreaterThanOrEqual(2);
      }
  });
  it("iPhone vs. iPad im Titel", () => {
    expect(installGuide({ os: "ios", browser: "safari", ipad: false })?.title).toContain("iPhone");
    expect(installGuide({ os: "ios", browser: "safari", ipad: true })?.title).toContain("iPad");
  });
  it("Safari-Hinweis nennt „Zum Home-Bildschirm“", () => {
    expect(installGuide({ os: "ios", browser: "safari", ipad: false })?.steps.join(" ")).toContain("Zum Home-Bildschirm");
  });
  it("Android ohne bekannten Browser: Notiz entfällt, wenn der Installationsdialog verfügbar ist", () => {
    expect(installGuide({ os: "android", browser: "other", ipad: false }, false)?.note).toBeDefined();
    expect(installGuide({ os: "android", browser: "other", ipad: false }, true)?.note).toBeUndefined();
  });
});

describe("isStandalone", () => {
  it("false im normalen Browser", () => {
    expect(isStandalone()).toBe(false);
  });
  it("true bei iOS-Startbildschirm-App (navigator.standalone)", () => {
    Object.defineProperty(navigator, "standalone", { value: true, configurable: true });
    try { expect(isStandalone()).toBe(true); } finally { delete (navigator as any).standalone; }
  });
  it("true bei display-mode: standalone", () => {
    window.matchMedia = vi.fn().mockImplementation((q: string) => ({ matches: q.includes("standalone") })) as any;
    try { expect(isStandalone()).toBe(true); } finally { delete (window as any).matchMedia; }
  });
});
