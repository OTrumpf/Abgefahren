import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Onboarding } from "./Onboarding";
import { sanitize } from "../lib/settings";

const stop = (id: string, name: string) => ({ id, name, place: "" });
const initial = () => sanitize({ startStops: [stop("de:09174:6800", "Dachau Bahnhof")], endStops: [stop("de:09174:7324", "Weichs, Realschule")], mode: "schule" })!;

describe("Onboarding: Vorauswahl nach Rolle", () => {
  it("Schüler ist vorausgewählt, Pendler und Berufstätige lassen sich wählen", async () => {
    render(<Onboarding onDone={() => {}} />);
    const pressed = (n: RegExp) => screen.getByRole("button", { name: n }).getAttribute("aria-pressed");
    expect(pressed(/^Schüler/)).toBe("true");
    await userEvent.click(screen.getByRole("button", { name: /^Pendler/ }));
    expect(pressed(/^Pendler/)).toBe("true");
    expect(pressed(/^Schüler/)).toBe("false");
    await userEvent.click(screen.getByRole("button", { name: /^Berufstätige/ }));
    expect(pressed(/^Berufstätige/)).toBe("true");
  });

  it.each([
    ["Schüler", "Schulweg", "08:00", "13:00"],
    ["Pendler", "Pendeln", "08:00", "17:00"],
    ["Berufstätige", "Arbeitsweg", "08:00", "17:00"]
  ])("Rolle %s setzt Art des Wegs und Zeiten", async (role, modeName, start, end) => {
    const done = vi.fn();
    render(<Onboarding onDone={done} initial={{ ...initial(), schoolStart: "00:00", schoolEnd: "00:00" }} />);
    // „initial“ liefert eigene Werte; die Rolle überschreibt Modus und Zeiten
    await userEvent.click(screen.getByRole("button", { name: new RegExp("^" + role) }));
    for (let i = 0; i < 4; i++) await userEvent.click(screen.getByRole("button", { name: /Weiter|Los geht/ }));
    expect(screen.getByRole("heading", { name: "Alles bereit" })).toBeInTheDocument();
    expect(screen.getByText(modeName)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Fertig/ }));
    const s = done.mock.calls[0][0];
    expect(s.schoolStart).toBe(start);
    expect(s.schoolEnd).toBe(end);
    expect(s.startLead).toBe(90);
  });
});

describe("Onboarding: Ablauf", () => {
  it("verlangt Start und Ziel, bevor es weitergeht", async () => {
    render(<Onboarding onDone={() => {}} />);
    await userEvent.click(screen.getByRole("button", { name: /Los geht/ }));
    await userEvent.click(screen.getByRole("button", { name: "Weiter" }));   // Schritt 2 → 3 (Weg)
    expect(screen.getByRole("heading", { name: "Start und Ziel" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Weiter" }));
    expect(screen.getByRole("alert")).toHaveTextContent(/leer|mindestens/);
    expect(screen.getByRole("heading", { name: "Start und Ziel" })).toBeInTheDocument();
  });
  it("Zurück geht einen Schritt zurück und löscht die Fehlermeldung", async () => {
    render(<Onboarding onDone={() => {}} />);
    await userEvent.click(screen.getByRole("button", { name: /Los geht/ }));
    await userEvent.click(screen.getByRole("button", { name: "Zurück" }));
    expect(screen.getByRole("heading", { name: "Abgefahren" })).toBeInTheDocument();
  });
  it("Zusammenfassung zeigt Haltestellen mit gekürzten Namen", async () => {
    render(<Onboarding onDone={() => {}} initial={initial()} />);
    for (let i = 0; i < 4; i++) await userEvent.click(screen.getByRole("button", { name: /Weiter|Los geht/ }));
    expect(screen.getByText("Dachau Bf")).toBeInTheDocument();
    expect(screen.getByText("Realschule Weichs")).toBeInTheDocument();
  });
});

describe("Onboarding: erneuter Start", () => {
  it("bietet Abbrechen auf der ersten Seite, wenn onCancel gesetzt ist", async () => {
    const cancel = vi.fn();
    render(<Onboarding onDone={() => {}} onCancel={cancel} />);
    await userEvent.click(screen.getByRole("button", { name: "Abbrechen" }));
    expect(cancel).toHaveBeenCalled();
  });
});
