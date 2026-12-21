import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ErrorBoundary } from "./ErrorBoundary";

function Bomb(): never { throw new Error("kaputt"); }

describe("ErrorBoundary", () => {
  it("zeigt Kinder normal an", () => {
    render(<ErrorBoundary><p>Hallo</p></ErrorBoundary>);
    expect(screen.getByText("Hallo")).toBeTruthy();
  });
  it("zeigt bei Fehlern eine verständliche Meldung", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    render(<ErrorBoundary><Bomb /></ErrorBoundary>);
    expect(screen.getByRole("alert").textContent).toContain("nicht geklappt");
    expect(screen.getByRole("button", { name: "Seite neu laden" })).toBeTruthy();
  });
});
