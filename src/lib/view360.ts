// Links zur 360°-Ansicht einer Haltestelle. Es wird nichts geladen oder eingebettet; erst der Tipp öffnet den Dienst.
import type { LatLng, View360 } from "../types";

export const VIEW360: [View360, string][] = [["off", "Aus"], ["google", "Google Street View"], ["mapillary", "Mapillary"]];
export const isView360 = (v: unknown): v is View360 => VIEW360.some(([k]) => k === v);

/** Adresse der 360°-Ansicht am Ort; null, wenn aus oder die Koordinaten fehlen oder ungültig sind */
export function view360Url(kind: View360, p: LatLng | null | undefined): string | null {
  if (kind === "off" || !p || !Number.isFinite(p[0]) || !Number.isFinite(p[1]) || Math.abs(p[0]) > 90 || Math.abs(p[1]) > 180) return null;
  const lat = p[0].toFixed(6), lng = p[1].toFixed(6);
  return kind === "google"
    ? `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${lat},${lng}`
    : `https://www.mapillary.com/app/?lat=${lat}&lng=${lng}&z=18`;
}
