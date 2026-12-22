import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { SettingsDialog } from "./SettingsDialog";
import { getStore, makeTrip, putTrip, resetStore, selectTrip } from "../lib/trips";
import { sanitize } from "../lib/settings";

const noop = () => {};
const stop = (id: string) => [{ id, name: id, place: "" }];
const add = (name: string, providerId: string, a: string, b: string) => {
  const t = makeTrip(sanitize({ providerId, mode: "termin", startStops: stop(a), endStops: stop(b) })!, name);
  putTrip(t); selectTrip(t.id);
};
const openInfo = () => {
  const { container } = render(<SettingsDialog onClose={noop} onEdit={noop} onAdd={noop} onDbSaved={noop} />);
  fireEvent.click(screen.getByRole("tab", { name: "Info/App teilen" }));
  return container.ownerDocument.querySelector(".about")!;
};
const links = (el: Element) => [...el.querySelectorAll("a[target=_blank]:not(.btn)")].map(a => a.textContent);

beforeEach(() => { localStorage.clear(); resetStore(); });
afterEach(cleanup);

describe("Hinweis zur offiziellen Auskunft", () => {
  it("nennt einen Verbund im Satz, auch bei mehreren Strecken", () => {
    add("Schule", "mvv", "de:09174:6800", "de:09174:7324"); add("Arbeit", "mvv", "de:09174:6800", "de:09162:6");
    const el = openInfo();
    expect(links(el)).toEqual(["mvv-muenchen.de"]);
    expect(el.textContent).toContain("Auskunft deines Verkehrsverbundes: mvv-muenchen.de (Münchner Verkehrs- und Tarifverbund).");
    expect(el.querySelector("ul")).toBeNull();
  });
  it("listet alle Verbünde der gespeicherten Strecken je einmal auf", () => {
    add("Schule", "mvv", "de:09174:6800", "de:09174:7324"); add("Oma", "vvs", "de-DELFI_de:08111:6118", "de-DELFI_de:08111:6056");
    add("Arzt", "vgn", "de:09564:510", "de:09564:704"); add("Arbeit", "mvv", "de:09174:6800", "de:09162:6");
    const el = openInfo();
    expect(links(el)).toEqual(["mvv-muenchen.de", "vvs.de", "vgn.de"]);
    expect(el.querySelectorAll("ul")[0].children).toHaveLength(2);
  });
});

const open = () => render(<SettingsDialog onClose={noop} onEdit={noop} onAdd={noop} onDbSaved={noop} />);
const names = () => screen.getAllByRole("listitem").map(li => li.querySelector("b")?.textContent);

describe("Strecken sortieren und auswählen", () => {
  const three = () => { add("Schule", "mvv", "de:09174:6800", "de:09174:7324"); add("Arzt", "mvv", "de:09162:1", "de:09162:2"); add("Arbeit", "mvv", "de:09162:3", "de:09162:4"); };

  it("verschiebt eine Strecke mit den Pfeiltasten und speichert die Reihenfolge", () => {
    three(); open();
    expect(names()).toEqual(["Schule", "Arzt", "Arbeit"]);
    fireEvent.keyDown(screen.getByRole("button", { name: "Arbeit verschieben" }), { key: "ArrowUp" });
    expect(names()).toEqual(["Schule", "Arbeit", "Arzt"]);
    expect(JSON.parse(localStorage.getItem("abgefahren-trips")!).trips.map((t: any) => t.name)).toEqual(["Schule", "Arbeit", "Arzt"]);
  });
  it("löscht ausgewählte Strecken erst nach Rückfrage", () => {
    three(); open();
    fireEvent.click(screen.getByRole("button", { name: "Auswahl" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Arzt auswählen" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Arbeit auswählen" }));
    fireEvent.click(screen.getByRole("button", { name: "2 Strecken löschen" }));
    expect(names()).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "Löschen" }));
    expect(names()).toEqual(["Schule"]);
  });
  it("lässt nie alle Strecken löschen", () => {
    three(); open();
    fireEvent.click(screen.getByRole("button", { name: "Auswahl" }));
    fireEvent.click(screen.getByRole("button", { name: "Alle" }));
    expect(screen.getByRole("button", { name: "3 Strecken löschen" })).toBeDisabled();
  });
});

describe("Deutsche Bahn und Info", () => {
  it("verlinkt den DB API Marketplace und setzt Felder für Passwortmanager", () => {
    add("Schule", "mvv", "de:09162:1", "de:09162:2"); open();
    fireEvent.click(screen.getByRole("tab", { name: "Deutsche Bahn" }));
    expect(screen.getByRole("link", { name: /DB API Marketplace/ }).getAttribute("href")).toBe("https://developers.deutschebahn.com/db-api-marketplace/apis/product/open-boards");
    expect(screen.getByLabelText("DB Client-ID")).toHaveAttribute("autocomplete", "username");
    expect(screen.getByLabelText(/DB API-Key/)).toHaveAttribute("autocomplete", "current-password");
    expect(screen.getByLabelText(/DB API-Key/)).toHaveAttribute("type", "password");
  });
  it("zeigt QR-Code, Adresse mit Kopieren-Knopf, Impressum und Einführung unter Info", () => {
    add("Schule", "mvv", "de:09162:1", "de:09162:2"); open();
    fireEvent.click(screen.getByRole("tab", { name: "Info/App teilen" }));
    expect(screen.getByRole("img", { name: /QR-Code/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Kopieren" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Impressum und Datenschutz" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Einführung erneut starten" }).getAttribute("href")).toBe("#/einfuehrung");
  });
  it("hat „App weitergeben“ nicht mehr unter Ansicht", () => {
    add("Schule", "mvv", "de:09162:1", "de:09162:2"); open();
    fireEvent.click(screen.getByRole("tab", { name: "Ansicht" }));
    expect(screen.queryByText("App weitergeben")).toBeNull();
  });
});

describe("360°-Ansicht", () => {
  it("steht unter Ansicht, ist vorgewählt auf Google Street View und lässt sich umstellen und behalten", () => {
    add("Schule", "mvv", "de:09162:1", "de:09162:2"); open();
    fireEvent.click(screen.getByRole("tab", { name: "Ansicht" }));
    expect(screen.getByRole("button", { name: "Google Street View" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Mapillary" }));
    expect(screen.getByRole("button", { name: "Mapillary" })).toHaveAttribute("aria-pressed", "true");
    expect(getStore().prefs.view360).toBe("mapillary");
    resetStore();
    expect(getStore().prefs.view360).toBe("mapillary");
    fireEvent.click(screen.getByRole("button", { name: "Aus" }));
    expect(getStore().prefs.view360).toBe("off");
  });
  it("ersetzt einen unbekannten gespeicherten Wert durch die Vorgabe", () => {
    localStorage.setItem("abgefahren-trips", JSON.stringify({ trips: [], prefs: { view360: "bing" } }));
    resetStore();
    expect(getStore().prefs.view360).toBe("google");
  });
});

describe("Passwortmanager", () => {
  it("bleibt bei den DB-Zugangsdaten erlaubt und ist bei anderen Feldern ausgeschlossen", () => {
    add("Schule", "mvv", "de:09162:1", "de:09162:2"); open();
    fireEvent.click(screen.getByRole("tab", { name: "Deutsche Bahn" }));
    expect(screen.getByLabelText("DB Client-ID")).not.toHaveAttribute("data-1p-ignore");
    expect(screen.getByLabelText(/DB API-Key/)).not.toHaveAttribute("data-1p-ignore");
    expect(screen.getByLabelText(/Proxy-Adresse/)).toHaveAttribute("data-1p-ignore");
  });
});
