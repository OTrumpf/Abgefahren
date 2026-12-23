import { describe, expect, it } from "vitest";
import { noConnText } from "./noconn";

const day = new Date(2026, 11, 24);
describe("noConnText", () => {
  it("nennt Tag, Beginn und Ferien", () => {
    const t = noConnText({ mode: "start", now: new Date(2026, 11, 23, 8, 13), day, deadline: new Date(2026, 11, 24, 7, 55) }, { name: "Weihnachtsferien" });
    expect(t).toContain("24.");
    expect(t).toContain("Weihnachtsferien");
    expect(t).toContain("07:55");
  });
  it("lässt Ferien ohne Treffer weg", () => {
    expect(noConnText({ mode: "start", now: day, day, deadline: new Date(2026, 11, 24, 7, 55) })).not.toContain("(");
  });
});
