import { describe, expect, it } from "vitest";
import { isView360, view360Url } from "./view360";

describe("view360Url", () => {
  it("baut den Street-View-Link", () => {
    expect(view360Url("google", [48.2601, 11.4342])).toBe("https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=48.260100,11.434200");
  });
  it("baut den Mapillary-Link", () => {
    expect(view360Url("mapillary", [48.2601, 11.4342])).toBe("https://www.mapillary.com/app/?lat=48.260100&lng=11.434200&z=18");
  });
  it("liefert nichts bei aus, fehlenden oder ungültigen Koordinaten", () => {
    expect(view360Url("off", [48, 11])).toBeNull();
    expect(view360Url("google", null)).toBeNull();
    expect(view360Url("google", [NaN, 11])).toBeNull();
    expect(view360Url("google", [91, 11])).toBeNull();
    expect(view360Url("google", [48, 181])).toBeNull();
  });
  it("erkennt nur gültige Einstellungen", () => {
    expect(["off", "google", "mapillary"].every(isView360)).toBe(true);
    expect(isView360("bing")).toBe(false);
  });
});
