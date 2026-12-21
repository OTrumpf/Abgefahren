import type { LatLng } from "../types";

export function decodePolyline(str: string, precision = 5): LatLng[] {
  const pts: LatLng[] = [], f = 10 ** precision;
  let i = 0, lat = 0, lng = 0;
  while (i < str.length) {
    for (const k of [0, 1]) {
      let shift = 0, result = 0, b: number;
      do { b = str.charCodeAt(i++) - 63; result |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20 && i < str.length);
      const d = (result & 1) ? ~(result >> 1) : (result >> 1);
      if (k === 0) lat += d; else lng += d;
    }
    pts.push([lat / f, lng / f]);
  }
  return pts;
}

export function safeDecode(str: unknown): LatLng[] | null {
  try { return (typeof str === "string" && str.length > 3) ? decodePolyline(str) : null; } catch { return null; }
}

export function pathMeters(pts: LatLng[]): number {
  let m = 0;
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = pts[i - 1], [c, d] = pts[i], R = 6371000, rad = Math.PI / 180;
    const h = Math.sin((c - a) * rad / 2) ** 2 + Math.cos(a * rad) * Math.cos(c * rad) * Math.sin((d - b) * rad / 2) ** 2;
    m += 2 * R * Math.asin(Math.sqrt(h));
  }
  return Math.round(m);
}

/** Punkt in festem Abstand (Meter) entlang einer Linie, vom Anfang oder vom Ende gemessen, samt Fahrtrichtung (Grad, 0 = Norden) */
export function pointAlong(pts: LatLng[], meters: number, fromEnd: boolean): { pos: LatLng; brg: number } | null {
  const P = fromEnd ? [...pts].reverse() : pts;
  const R = 6371000, rad = Math.PI / 180;
  let left = meters;
  for (let i = 1; i < P.length; i++) {
    const [a, b] = P[i - 1], [c, d] = P[i];
    const dy = (c - a) * rad * R, dx = (d - b) * rad * R * Math.cos(a * rad);
    const seg = Math.hypot(dx, dy);
    if (seg > 0 && left <= seg) {
      const f = left / seg, pos: LatLng = [a + (c - a) * f, b + (d - b) * f];
      let brg = Math.atan2(dx, dy) / rad;
      if (fromEnd) brg += 180;
      return { pos, brg };
    }
    left -= seg;
  }
  return null;
}
