// Wetter (Open-Meteo, frei und ohne Schlüssel). Pro Station (auf ~1 km gerundet) eine Vorhersage im 15-Minuten-Raster.
import type { LatLng } from "../types";
import { getJSON } from "./http";

interface WxEntry { t: number[]; temp: number[]; pr: number[]; code: number[]; day: number[]; ht: number[]; prob: number[]; at: number; fail?: undefined }
type WxCache = WxEntry | { fail: number; t?: undefined };
const WX = new Map<string, WxCache>();
const WX_TTL = 30 * 60000, WX_RETRY = 5 * 60000;
let busy = false;
export const wxKey = (p: LatLng | null) => p ? `${p[0].toFixed(2)},${p[1].toFixed(2)}` : null;

export function wxEnsure(points: (LatLng | null)[], onDone: () => void): void {
  if (busy) return;
  const now = Date.now();
  const keys = [...new Set(points.map(wxKey).filter((k): k is string => !!k))].filter(k => {
    const e = WX.get(k);
    return !e || (e.fail ? now - e.fail > WX_RETRY : now - (e as WxEntry).at > WX_TTL);
  });
  if (!keys.length) return;
  busy = true;
  const lat = keys.map(k => k.split(",")[0]).join(","), lon = keys.map(k => k.split(",")[1]).join(",");
  getJSON(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
    `&minutely_15=temperature_2m,precipitation,weather_code,is_day&hourly=precipitation_probability` +
    `&forecast_days=4&timeformat=unixtime&timezone=Europe%2FBerlin`)
    .then(r => {
      const arr: any[] = Array.isArray(r) ? r : [r];
      keys.forEach((k, i) => {
        const d = arr[i], m = d && d.minutely_15, h = d && d.hourly;
        if (!m || !m.time) { WX.set(k, { fail: Date.now() }); return; }
        WX.set(k, { t: m.time, temp: m.temperature_2m, pr: m.precipitation, code: m.weather_code, day: m.is_day,
          ht: h ? h.time : [], prob: h ? h.precipitation_probability : [], at: Date.now() });
      });
    })
    .catch(() => keys.forEach(k => WX.set(k, { fail: Date.now() })))
    .finally(() => { busy = false; onDone(); });
}

function wxIdx(times: number[], sec: number, step: number): number {
  if (!times || !times.length || sec < times[0] - step || sec > times[times.length - 1] + step) return -1;
  let best = 0;
  for (let i = 1; i < times.length; i++) if (Math.abs(times[i] - sec) < Math.abs(times[best] - sec)) best = i;
  return best;
}

export function wxIcon(code: number | null | undefined, day: number | undefined): string {
  if (code == null) return "";
  if (code === 0) return day === 0 ? "🌙" : "☀️";
  if (code <= 2) return day === 0 ? "🌙" : "🌤️";
  if (code === 3) return "☁️";
  if (code === 45 || code === 48) return "🌫️";
  if (code >= 95) return "⛈️";
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "🌨️";
  if (code === 56 || code === 57 || code === 66 || code === 67) return "🧊";
  if (code >= 51 && code <= 55) return "🌦️";
  return "🌧️";
}

export interface WxInfo { icon: string; temp: number; prob: number | null; tip: string }
export function wxAt(p: LatLng | null, time: Date, fmtTime: (d: Date) => string): WxInfo | null {
  const k = wxKey(p);
  const e = k ? WX.get(k) : undefined;
  if (!e || !e.t) return null;
  const sec = Math.round(+time / 1000);
  const i = wxIdx(e.t, sec, 900);
  if (i < 0 || e.temp[i] == null) return null;
  const hi = wxIdx(e.ht, sec, 3600);
  const prob = hi >= 0 ? e.prob[hi] : null;
  const pr = e.pr[i] || 0;
  const tip = `Wetter um ${fmtTime(new Date(e.t[i] * 1000))}: ${Math.round(e.temp[i])} °C` +
    (prob != null ? `, Regenwahrscheinlichkeit ${prob} %` : "") + (pr > 0 ? `, ${pr.toFixed(1)} mm Niederschlag` : "") + " (Open-Meteo)";
  return { icon: wxIcon(e.code[i], e.day && e.day[i]), temp: Math.round(e.temp[i]), prob, tip };
}
