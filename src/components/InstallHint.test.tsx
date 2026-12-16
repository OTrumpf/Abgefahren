import { afterEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { InstallHint } from "./InstallHint";

const SAFARI_IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const setUA = (ua: string) => vi.spyOn(navigator, "userAgent", "get").mockReturnValue(ua);

afterEach(() => { delete (navigator as any).standalone; delete (window as any).matchMedia; });

describe("InstallHint", () => {
  it("zeigt auf dem iPhone in Safari die Anleitung", () => {
    setUA(SAFARI_IPHONE);
    render(<InstallHint />);
    expect(screen.getByRole("heading", { name: /iPhone als App ablegen/ })).toBeInTheDocument();
    expect(screen.getByText(/Zum Home-Bildschirm/)).toBeInTheDocument();
  });
  it("bleibt auf dem Desktop unsichtbar", () => {
    render(<InstallHint />);   // jsdom: unbekanntes System
    expect(screen.queryByRole("region")).toBeNull();
  });
  it("bleibt in der installierten App unsichtbar", () => {
    setUA(SAFARI_IPHONE);
    Object.defineProperty(navigator, "standalone", { value: true, configurable: true });
    render(<InstallHint />);
    expect(screen.queryByRole("region")).toBeNull();
  });
  it("blendet sich nach „appinstalled“ aus", () => {
    setUA(SAFARI_IPHONE);
    render(<InstallHint />);
    expect(screen.getByRole("region")).toBeInTheDocument();
    act(() => { window.dispatchEvent(new Event("appinstalled")); });
    expect(screen.queryByRole("region")).toBeNull();
  });
  it("bietet bei beforeinstallprompt (Android) den Installieren-Button", () => {
    setUA("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36");
    render(<InstallHint />);
    expect(screen.queryByRole("button", { name: "Jetzt installieren" })).toBeNull();
    const ev = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), { prompt: vi.fn().mockResolvedValue(undefined), userChoice: Promise.resolve({ outcome: "accepted" }) });
    act(() => { window.dispatchEvent(ev); });
    expect(ev.defaultPrevented).toBe(true);
    expect(screen.getByRole("button", { name: "Jetzt installieren" })).toBeInTheDocument();
  });
});
