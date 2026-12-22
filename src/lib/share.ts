// Verbindung teilen (Text) und als Kalendereintrag mit Erinnerung ausgeben
import type { Conn, Ctx } from "../types";
import { leaveAt } from "./conn";
import { addMin, fmt, fmtShortDay, p2, sameDay } from "./format";

export function connText(c: Conn, now = new Date()): string {
  const day = sameDay(c.depReal, now) ? "" : `${fmtShortDay(c.depReal)}, `;
  const rides = c.vehicles.map(v => `${fmt(v.depReal)} ${v.line} ab ${v.from}${v.platform ? ` (Gl. ${v.platform})` : ""}`).join("\n");
  const last = c.legs[c.legs.length - 1];
  return `${day}Ankunft ${fmt(c.arrReal)}, ${last.to}\n${rides}`;
}

const utc = (d: Date) => `${d.getUTCFullYear()}${p2(d.getUTCMonth() + 1)}${p2(d.getUTCDate())}T${p2(d.getUTCHours())}${p2(d.getUTCMinutes())}00Z`;
const esc = (s: string) => s.replace(/[\\;,]/g, m => "\\" + m).replace(/\n/g, "\\n");
/** Zeilen dürfen höchstens 75 Byte lang sein (RFC 5545) */
function fold(line: string): string {
  const out: string[] = [];
  let cur = "", size = 0;
  for (const ch of line) {
    const n = new TextEncoder().encode(ch).length;
    if (size + n > 73) { out.push(cur); cur = " "; size = 1; }
    cur += ch; size += n;
  }
  return [...out, cur].join("\r\n");
}

export function connIcs(c: Conn, ctx: Ctx, now = new Date()): string {
  const first = c.firstVehicle, last = c.legs[c.legs.length - 1];
  const start = leaveAt(c, ctx) ?? c.depReal;
  const lead = 10;
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Abgefahren//DE", "BEGIN:VEVENT",
    `UID:${+c.depPlan}-${Math.round(+c.arrPlan / 60000)}@abgefahren`, `DTSTAMP:${utc(now)}`,
    `DTSTART:${utc(start)}`, `DTEND:${utc(addMin(c.arrReal, ctx.walkAfter || 0))}`,
    `SUMMARY:${esc(`${first.line} ${fmt(first.depReal)} nach ${last.to}`)}`, `LOCATION:${esc(first.from)}`, `DESCRIPTION:${esc(connText(c, now))}`,
    "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${esc(start < first.depReal ? "Gleich losgehen" : `${first.line} fährt gleich`)}`, `TRIGGER:-PT${lead}M`, "END:VALARM",
    "END:VEVENT", "END:VCALENDAR"
  ].map(fold).join("\r\n") + "\r\n";
}

/** Text über das Teilen-Menü oder die Zwischenablage weitergeben */
export async function shareText(text: string, url?: string): Promise<"shared" | "copied" | "cancelled" | "failed"> {
  if (navigator.share) {
    try { await navigator.share(url ? { text, url } : { text }); return "shared"; } catch (e) { if ((e as Error).name === "AbortError") return "cancelled"; }
  }
  try { await navigator.clipboard.writeText(url ? `${text}\n${url}` : text); return "copied"; } catch { return "failed"; }
}

/** Text in die Zwischenablage legen; true, wenn es geklappt hat */
export async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* Zwischenablage gesperrt: Ersatzweg unten */ }
  try {
    const ta = document.createElement("textarea");
    ta.value = text; ta.setAttribute("readonly", ""); ta.style.cssText = "position:fixed;top:0;opacity:0";
    document.body.append(ta); ta.select(); ta.setSelectionRange(0, text.length);
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  } catch { return false; }
}

export async function saveIcs(c: Conn, ctx: Ctx): Promise<void> {
  const name = `abfahrt-${p2(c.depReal.getHours())}${p2(c.depReal.getMinutes())}.ics`;
  const file = new File([connIcs(c, ctx)], name, { type: "text/calendar" });
  // Installierte App auf iPhone und iPad: Herunterladen geht dort nicht, das Teilen-Menü schon
  const standalone = (navigator as any).standalone === true;
  if (standalone && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); } catch { /* abgebrochen */ }
    return;
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
