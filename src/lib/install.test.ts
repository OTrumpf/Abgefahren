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
