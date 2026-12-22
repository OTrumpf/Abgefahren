import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { TripEditor } from "./TripEditor";
import { emptyDraft } from "../lib/settings";

afterEach(cleanup);

describe("TripEditor: Passwortmanager", () => {
  it("hält 1Password und Co. aus dem Namensfeld heraus", () => {
    const base = { ...emptyDraft(), startStops: [{ id: "de:09162:1", name: "A", place: "" }], endStops: [{ id: "de:09162:2", name: "B", place: "" }] } as any;
    render(<TripEditor trip={null} base={base} canDelete={false} onClose={() => {}} onSave={() => {}} onDelete={() => {}} />);
    const name = screen.getByLabelText("Name");
    expect(name).toHaveAttribute("autocomplete", "off");
    expect(name).toHaveAttribute("data-1p-ignore");
    expect(name).toHaveAttribute("data-lpignore", "true");
    expect(name.getAttribute("name")).not.toBe("name");
  });
});
