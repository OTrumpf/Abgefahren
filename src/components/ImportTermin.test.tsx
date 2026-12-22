import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ImportTermin } from "./ImportTermin";
import { getStore, makeTrip, putTrip, resetStore } from "../lib/trips";
import { sanitize } from "../lib/settings";

const stop = (id: string, name: string, place: string) => ({ id, name, place });
const mk = (name: string, end: string, mode: string) => makeTrip(sanitize({ mode, startStops: [stop("de:09174:6800", "Dachau Bahnhof", "Dachau")], endStops: [stop("de:09174:7324", end, "Weichs")], days: [1, 2] })!, name);
const b64 = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode("~" + s)));
const day = new Date(Date.now() + 86400000), pad = (n: number) => String(n).padStart(2, "0");
const iso = (h: number) => `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}T${pad(h)}:00`;
const text = (title: string) => `abgefahren-termin:1:${b64(title)}.${b64("Praxis")}.${iso(14)}.${iso(15)}`;

beforeEach(() => { localStorage.clear(); resetStore(); location.hash = "/termin"; });

describe("Termin übernehmen", () => {
  it("fügt den Termin von Hand ein, wählt die passende Strecke vor und legt eine neue Strecke an", async () => {
    putTrip(mk("Schule", "Realschule", "schule")); putTrip(mk("Zahnarzt", "Praxis", "termin"));
    const accept = vi.fn();
    render(<ImportTermin onAccept={accept} onCancel={() => {}} />);
    await userEvent.click(screen.getByText("Von Hand einfügen"));
    await userEvent.click(screen.getByLabelText("Text aus dem Kurzbefehl"));
    await userEvent.paste(text("Zahnarzt Müller"));
    expect(screen.getByText("Zahnarzt Müller")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /Zahnarzt:/ })).toBeChecked();
    await userEvent.click(screen.getByRole("button", { name: "Übernehmen" }));
    expect(accept).toHaveBeenCalledOnce();
    expect(accept.mock.calls[0][0]).toMatchObject({ name: "Zahnarzt Müller", settings: { mode: "termin", schoolStart: "14:00", schoolEnd: "15:00" } });
    expect(getStore().trips).toHaveLength(2);   // gespeichert wird erst durch die App, nichts wurde überschrieben
  });
  it("verlangt eine Auswahl, wenn keine Strecke eindeutig passt, und ändert eine Schulstrecke nie", async () => {
    putTrip(mk("Schule", "Realschule", "schule"));
    const accept = vi.fn();
    render(<ImportTermin onAccept={accept} onCancel={() => {}} />);
    await userEvent.click(screen.getByText("Von Hand einfügen"));
    await userEvent.click(screen.getByLabelText("Text aus dem Kurzbefehl"));
    await userEvent.paste(text("Kino"));
    expect(screen.getByRole("button", { name: "Übernehmen" })).toBeDisabled();
    await userEvent.click(screen.getByRole("radio", { name: /Schule:/ }));
    expect(screen.queryByRole("radio", { name: /ändern/ })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Übernehmen" }));
    expect(accept.mock.calls[0][0].id).not.toBe(getStore().trips[0].id);
  });
  it("zeigt bei fremdem Text eine Meldung", async () => {
    putTrip(mk("Schule", "Realschule", "schule"));
    render(<ImportTermin onAccept={() => {}} onCancel={() => {}} />);
    await userEvent.click(screen.getByText("Von Hand einfügen"));
    await userEvent.click(screen.getByLabelText("Text aus dem Kurzbefehl"));
    await userEvent.paste("Einkaufsliste");
    expect(screen.getByRole("alert")).toHaveTextContent("kein Termin aus dem Kurzbefehl");
  });
});
