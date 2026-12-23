import { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { emptyDraft } from "../lib/settings";
import { Draft, PRESETS, TimeFields } from "./Fields";

function Host() {
  const [d, setD] = useState<Draft>({ ...emptyDraft("bayern"), ...PRESETS.termin, mode: "termin", walkStart: 0, walkEnd: 0 });
  return <TimeFields d={d} set={p => setD(x => ({ ...x, ...p }))} />;
}

describe("Minuten-Felder", () => {
  it("Plus und Minus ändern den Wert, Grenzen bleiben gewahrt, die Zusammenfassung folgt", async () => {
    render(<Host />);
    const walk = screen.getByLabelText("Von zu Hause zum Start (Minuten)") as HTMLInputElement;
    await userEvent.click(screen.getByRole("button", { name: "Von zu Hause zum Start: mehr" }));
    expect(walk.value).toBe("1");
    expect(screen.getByRole("button", { name: "Von zu Hause zum Start: weniger" })).toBeEnabled();
    await userEvent.click(screen.getByRole("button", { name: "Von zu Hause zum Start: weniger" }));
    expect(walk.value).toBe("0");
    expect(screen.getByRole("button", { name: "Von zu Hause zum Start: weniger" })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: /^Hinfahrt: Verbindungen ab: weniger/ }));
    expect(screen.getByText("12:35 Uhr")).toBeInTheDocument();
  });
});

describe("Unregelmäßig", () => {
  it("fragt weder Tage noch Zeiten ab, nur die Fußwege", () => {
    function Flex() {
      const [d, setD] = useState<Draft>({ ...emptyDraft("bayern"), ...PRESETS.unregelmaessig, mode: "unregelmaessig" });
      return <TimeFields d={d} set={p => setD(x => ({ ...x, ...p }))} />;
    }
    render(<Flex />);
    expect(screen.queryByRole("group", { name: "Wochentage" })).toBeNull();
    expect(screen.queryByText("Angezeigte Verbindungen")).toBeNull();
    expect(screen.getByLabelText("Von zu Hause zum Start (Minuten)")).toBeInTheDocument();
  });
});
