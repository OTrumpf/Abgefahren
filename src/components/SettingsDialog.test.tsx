// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { SettingsDialog } from "./SettingsDialog";
import { makeTrip, putTrip, resetStore, selectTrip } from "../lib/trips";
import { sanitize } from "../lib/settings";

const noop = () => {};
beforeEach(() => { localStorage.clear(); resetStore(); });
afterEach(cleanup);

it("nennt unter Info die Auskunft des Verbundes der aktuellen Strecke", () => {
  const stop = (id: string) => [{ id, name: id, place: "" }];
  const t = makeTrip(sanitize({ providerId: "vgn", mode: "termin", startStops: stop("de:09564:510"), endStops: stop("de:09564:704") })!, "Zahnarzt", "arzt");
  putTrip(t); selectTrip(t.id);
  render(<SettingsDialog onClose={noop} onEdit={noop} onAdd={noop} onDbSaved={noop} />);
  fireEvent.click(screen.getByRole("tab", { name: "Info" }));
  const link = screen.getByRole("link", { name: "vgn.de" });
  expect(link.getAttribute("href")).toBe("https://www.vgn.de/");
  expect(link.parentElement!.textContent).toContain("Für „Zahnarzt“ findest du sie unter vgn.de (Verkehrsverbund Großraum Nürnberg).");
});
