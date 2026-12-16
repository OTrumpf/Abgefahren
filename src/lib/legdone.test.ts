import { describe, expect, it } from "vitest";
import { legDone } from "./db";
import type { Leg } from "../types";

const mk = (o: Partial<Leg>) => ({ type: "BUS", cancelled: false, depReal: new Date(1000), arrReal: new Date(2000), rt: true, ...o }) as unknown as Leg;

describe("legDone", () => {
  it("meldet abgefahren, aber noch nicht angekommen", () => {
    expect(legDone(mk({}), "dp", 1500)?.t).toEqual(new Date(1000));
    expect(legDone(mk({}), "ar", 1500)).toBeNull();
  });
  it("meldet angekommen nach der Ankunftszeit", () => {
    expect(legDone(mk({}), "ar", 2500)?.db).toBe(false);
  });
  it("nichts vor Abfahrt, bei Fußweg und Ausfall", () => {
    expect(legDone(mk({}), "dp", 500)).toBeNull();
    expect(legDone(mk({ type: "PEDESTRIAN" }), "dp", 5000)).toBeNull();
    expect(legDone(mk({ cancelled: true }), "dp", 5000)).toBeNull();
  });
});

describe("legDone: Randfälle", () => {
  it("genau zur Abfahrtszeit gilt als abgefahren", () => {
    expect(legDone(mk({}), "dp", 1000)).not.toBeNull();
  });
  it("nutzt die Echtzeit statt der Planzeit", () => {
    const l = mk({ depReal: new Date(5000) });
    expect(legDone(l, "dp", 3000)).toBeNull();
    expect(legDone(l, "dp", 5000)?.t).toEqual(new Date(5000));
  });
});
