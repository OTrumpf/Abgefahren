import { describe, expect, it } from "vitest";
import { headline } from "./Connections";
import { buildConn } from "../lib/conn";
import { leg, min } from "../test/leg";
import type { Ctx } from "../types";

const ride = leg("S2", "SBAHN", 20, 40, { from: "Dachau", platform: "2" });
const foot = leg("", "PEDESTRIAN", 15, 20, { rt: false });
const ctx = (walk = 0): Ctx => ({ mode: "now", now: min(0), walk });

describe("headline", () => {
  it("zählt ohne Fußweg bis zur Abfahrt", () => {
    expect(headline(buildConn([ride]), ctx(), min(0))).toEqual({ label: "Abfahrt in", value: "20 min", sub: "07:20 ab Dachau, Gleis 2" });
  });
  it("rechnet eigenen Fußweg und Fußweg der Auskunft zusammen", () => {
    expect(headline(buildConn([foot, ride]), ctx(8), min(0))).toEqual({ label: "Losgehen in", value: "7 min", sub: "07:20 ab Dachau, Gleis 2 · 13 min Fußweg" });
  });
  it("zeigt nach dem Losgehen die Abfahrt, dann die Ankunft", () => {
    expect(headline(buildConn([ride]), ctx(8), min(14))).toMatchObject({ label: "Abfahrt in", value: "6 min" });
    expect(headline(buildConn([ride]), ctx(8), min(25))).toMatchObject({ label: "Unterwegs, Ankunft in", value: "15 min" });
    expect(headline(buildConn([ride]), ctx(8), min(45))).toMatchObject({ label: "Abgefahren um", value: "07:20" });
  });
});
