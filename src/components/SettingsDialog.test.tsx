import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { SettingsDialog } from "./SettingsDialog";
import { makeTrip, putTrip, resetStore, selectTrip } from "../lib/trips";
import { sanitize } from "../lib/settings";

const noop = () => {};
const stop = (id: string) => [{ id, name: id, place: "" }];
const add = (name: string, providerId: string, a: string, b: string) => {
  const t = makeTrip(sanitize({ providerId, mode: "termin", startStops: stop(a), endStops: stop(b) })!, name);
  putTrip(t); selectTrip(t.id);
};
const openInfo = () => {
  const { container } = render(<SettingsDialog onClose={noop} onEdit={noop} onAdd={noop} onDbSaved={noop} />);
  fireEvent.click(screen.getByRole("tab", { name: "Info" }));
  return container.ownerDocument.querySelector(".about")!;
};
const links = (el: Element) => [...el.querySelectorAll("a[target=_blank]")].map(a => a.textContent);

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
