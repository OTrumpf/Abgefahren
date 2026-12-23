import type { Ctx } from "../types";
import { fmt, fmtShortDay } from "./format";

/** Text unter „Keine Verbindung gefunden“: nennt Tag, Uhrzeit und (falls bekannt) die Ferien */
export function noConnText(ctx: Ctx, holiday?: { name: string } | null): string {
  if (ctx.mode === "now" && ctx.at) return `Ab ${fmt(ctx.at)} Uhr fährt in den nächsten zwei Stunden auf dieser Strecke nichts.`;
  if (ctx.mode === "now") return "In den nächsten zwei Stunden fährt auf dieser Strecke nichts.";
  const day = ctx.day ? fmtShortDay(ctx.day) : "";
  const ferien = holiday ? ` (${holiday.name})` : "";
  if (ctx.mode === "start" && ctx.deadline) return `Am ${day}${ferien} kommt auf dieser Strecke bis ${fmt(ctx.deadline)} Uhr keine Fahrt an.`;
  if (ctx.mode === "end" && ctx.earliest) return `Am ${day}${ferien} gibt es auf dieser Strecke ab ${fmt(ctx.earliest)} Uhr keine Fahrt.`;
  return "Für diesen Zeitraum gibt es auf dieser Strecke keine Fahrt.";
}
