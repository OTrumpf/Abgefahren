import { describe, expect, it } from "vitest";
import { dhidOf } from "./dhid";

describe("dhidOf", () => {
  it("schneidet die Haltestellen-ID ab", () => {
    expect(dhidOf("de:09174:6800")).toBe("de:09174:6800");
    expect(dhidOf("de:09174:6800:1:2")).toBe("de:09174:6800");
    expect(dhidOf("DE:09162:6")).toBe("DE:09162:6");
  });
  it("liefert null bei ungültigen Werten", () => {
    expect(dhidOf(undefined)).toBeNull();
    expect(dhidOf("")).toBeNull();
    expect(dhidOf("Dachau")).toBeNull();
    expect(dhidOf(12345)).toBeNull();
  });
});
