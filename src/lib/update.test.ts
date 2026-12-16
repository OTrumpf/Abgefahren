import { describe, expect, it } from "vitest";
import { newer } from "./update";

describe("newer", () => {
  it("erkennt höhere Versionen", () => {
    expect(newer("1.1.0", "1.0.0")).toBe(true);
    expect(newer("2.0.0", "1.9.9")).toBe(true);
    expect(newer("1.0.1", "1.0.0")).toBe(true);
  });
  it("meldet bei gleicher oder älterer Version kein Update", () => {
    expect(newer("1.0.0", "1.0.0")).toBe(false);
    expect(newer("1.0.0", "1.1.0")).toBe(false);
    expect(newer("1.10.0", "1.9.0")).toBe(true);
  });
});
