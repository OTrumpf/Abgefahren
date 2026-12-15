// GPS-Standort für die Karten
import type { LatLng } from "../types";

const KEY = "abgefahren-geo";
const state = { pos: null as LatLng | null, acc: 0, err: null as string | null, watchId: null as number | null, status: "off" as "off" | "wait" | "on", v: 0 };
const subs = new Set<() => void>();
const bump = () => { state.v++; subs.forEach(f => f()); };

export const geo = state;
export const geoSubscribe = (fn: () => void) => { subs.add(fn); return () => { subs.delete(fn); }; };
export const geoVersion = () => state.v;

export function geoAllowedBefore(): boolean { try { return localStorage.getItem(KEY) === "1"; } catch { return false; } }

export function startGeo(onFirst?: () => void): void {
  if (!("geolocation" in navigator)) { state.err = "Standort wird von diesem Browser nicht unterstützt."; bump(); return; }
  if (state.watchId != null) { if (onFirst && state.pos) onFirst(); return; }
  let first = true;
  state.status = "wait"; bump();
  state.watchId = navigator.geolocation.watchPosition(p => {
    state.pos = [p.coords.latitude, p.coords.longitude]; state.acc = p.coords.accuracy || 0; state.err = null;
    try { localStorage.setItem(KEY, "1"); } catch { /* egal */ }
    state.status = "on"; bump();
    if (first && onFirst) { first = false; onFirst(); }
  }, e => {
    state.err = e.code === 1 ? "Standortfreigabe abgelehnt. In iOS: Einstellungen → Datenschutz → Ortungsdienste → Safari-Websites." : "Standort gerade nicht verfügbar.";
    if (state.watchId != null) navigator.geolocation.clearWatch(state.watchId);
    state.watchId = null;
    try { if (e.code === 1) localStorage.removeItem(KEY); } catch { /* egal */ }
    state.status = "off"; bump();
  }, { enableHighAccuracy: true, maximumAge: 15000, timeout: 20000 });
}
