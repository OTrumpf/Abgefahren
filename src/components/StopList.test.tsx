import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { StopList } from "./StopPicker";
import { HolidayFields } from "./HolidayFields";
import { getProvider } from "../providers";
import { emptyDraft } from "../lib/settings";

afterEach(cleanup);
const stop = (n: string) => ({ id: "de:09174:" + n, name: "Halt " + n, place: "Ort" });

describe("Start-/Ziel-Liste", () => {
  const provider = getProvider("mvv");
  it("zeigt bei einem Eintrag weder Griff noch Hinweis", () => {
    render(<StopList provider={provider} kind="start" list={[stop("1")]} onChange={() => {}} />);
    expect(screen.queryByText("wird automatisch ausgewählt")).toBeNull();
    expect(screen.queryByRole("button", { name: /verschieben/ })).toBeNull();
  });
  it("kennzeichnet nur den ersten von mehreren Einträgen und verschiebt per Tastatur", () => {
    const onChange = vi.fn();
    render(<StopList provider={provider} kind="end" list={[stop("1"), stop("2")]} onChange={onChange} />);
    expect(screen.getAllByText("wird automatisch ausgewählt")).toHaveLength(1);
    fireEvent.keyDown(screen.getByRole("button", { name: "Halt 2 verschieben" }), { key: "ArrowUp" });
    expect(onChange).toHaveBeenCalledWith([stop("2"), stop("1")]);
  });
});

describe("Ferien-Feld", () => {
  it("verlangt bei Verbünden über mehrere Länder ein Bundesland", () => {
    render(<HolidayFields d={{ ...emptyDraft("vrn") }} set={() => {}} />);
    expect(screen.getByText(/mehreren Ländern/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Schulferien aktualisieren" })).toBeNull();
  });
  it("bietet Aktualisieren und Quelle bei bekanntem Bundesland", () => {
    render(<HolidayFields d={{ ...emptyDraft("mvv") }} set={() => {}} />);
    expect(screen.getByRole("button", { name: "Schulferien aktualisieren" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "OpenHolidays API" })).toBeTruthy();
    expect(screen.getByLabelText("In Ferien nicht anzeigen")).toBeTruthy();
  });
});
