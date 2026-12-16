export const fmt = (d: Date) => d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
export const fmtDay = (d: Date) => d.toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long" });
export const fmtShortDay = (d: Date) => d.toLocaleDateString("de-DE", { weekday: "short", day: "numeric", month: "short" });
export const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
export const addMin = (d: Date, m: number) => new Date(d.getTime() + m * 60000);
export const diffMin = (a: Date | number, b: Date | number) => Math.round((+a - +b) / 60000);
export const isWeekday = (d: Date) => { const w = d.getDay(); return w >= 1 && w <= 5; };
export const p2 = (n: number) => String(n).padStart(2, "0");

export function atTime(day: Date, h: number, m: number): Date {
  const d = new Date(day);
  d.setHours(h, m, 0, 0);
  return d;
}

export function nextSchoolDay(now: Date, h: number, m: number, graceMin: number): Date {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  for (let i = 0; i < 8; i++) {
    const t = atTime(d, h, m);
    if (isWeekday(d) && addMin(t, graceMin) > now) return d;
    d.setDate(d.getDate() + 1);
  }
  return d;
}

export function isoLocal(d: Date): string {
  const o = -d.getTimezoneOffset(), sg = o >= 0 ? "+" : "-", a = Math.abs(o);
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}T${p2(d.getHours())}:${p2(d.getMinutes())}:00${sg}${p2(Math.floor(a / 60))}:${p2(a % 60)}`;
}

/** Haltestellennamen für Überschriften: "Dachau Bahnhof" → "Dachau Bf", "Weichs, Realschule" → "Realschule Weichs" */
export function stopTitle(name: string): string {
  const n = String(name || "").replace(/\bBahnhof\b/g, "Bf").replace(/\bHauptbahnhof\b/g, "Hbf");
  const i = n.indexOf(", ");
  return i > 0 ? `${n.slice(i + 2)} ${n.slice(0, i)}` : n;
}

export function shortName(name: string): string {
  return String(name || "").replace(/^Weichs,\s*/, "Weichs ").replace(/ Bf\. (Ost|West)$/, " $1").replace(/\s*\(S\)\s*/, " ");
}

export const hm = (h: number, m: number) => `${h}:${p2(m)}`;
export const minusTime = (h: number, m: number, d: number) => { const t = h * 60 + m - d; return hm((((Math.floor(t / 60)) % 24) + 24) % 24, ((t % 60) + 60) % 60); };
