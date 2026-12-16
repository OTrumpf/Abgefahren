import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { UpdateBanner } from "./UpdateBanner";
import * as update from "../lib/update";

describe("UpdateBanner", () => {
  it("zeigt nichts, wenn die Version aktuell ist", async () => {
    const spy = vi.spyOn(update, "fetchLatestVersion").mockResolvedValue(__APP_VERSION__);
    render(<UpdateBanner />);
    await waitFor(() => expect(spy).toHaveBeenCalled());
    expect(screen.queryByRole("status")).toBeNull();
  });
  it("zeigt nichts, wenn die Abfrage fehlschlägt (offline)", async () => {
    const spy = vi.spyOn(update, "fetchLatestVersion").mockResolvedValue(null);
    render(<UpdateBanner />);
    await waitFor(() => expect(spy).toHaveBeenCalled());
    expect(screen.queryByRole("status")).toBeNull();
  });
  it("zeigt bei neuerer Version den Button und lädt frisch", async () => {
    vi.spyOn(update, "fetchLatestVersion").mockResolvedValue("99.0.0");
    const reload = vi.spyOn(update, "reloadFresh").mockResolvedValue();
    render(<UpdateBanner />);
    expect(await screen.findByRole("status")).toHaveTextContent("Neue Version 99.0.0");
    await userEvent.click(screen.getByRole("button", { name: "Jetzt aktualisieren" }));
    expect(reload).toHaveBeenCalledOnce();
    expect(screen.getByRole("button")).toBeDisabled();
  });
  it("prüft erneut, wenn die App wieder in den Vordergrund kommt", async () => {
    const spy = vi.spyOn(update, "fetchLatestVersion").mockResolvedValue(__APP_VERSION__);
    render(<UpdateBanner />);
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(1));
    window.dispatchEvent(new Event("focus"));
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(2));
    window.dispatchEvent(new Event("pageshow"));
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(3));
  });
});
