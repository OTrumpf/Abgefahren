/** Abfahrtsregler („Unregelmäßig“): Stufe 0 = jetzt, Stufe n = n-te volle 5 Minuten danach (17:52 → 17:55, 18:00, …) */
export const SLIDER_STEPS = 72;
/** Minuten von jetzt bis zur Uhrzeit der Stufe */
export function stepOffset(step: number, now = new Date()): number {
  if (step <= 0) return 0;
  return 5 - (now.getMinutes() % 5) + (step - 1) * 5;
}
