import type { Leg } from "../types";

export const T0 = new Date("2026-12-14T06:00:00Z");
export const min = (m: number) => new Date(+T0 + m * 60000);

/** Abschnitt für Tests: Zeiten in Minuten ab T0, Verspätung über depDelay/arrDelay */
export function leg(line: string, type: string, dep: number, arr: number, o: Partial<Leg> = {}): Leg {
  const dd = o.depDelay ?? 0, ad = o.arrDelay ?? 0;
  return {
    type, line, dest: "Ziel", from: "A", to: "B", fromId: "de:09174:1", toId: "de:09174:2", platformChanged: false,
    depPlan: min(dep), arrPlan: min(arr), depDelay: dd, arrDelay: ad, rt: true, cancelled: false,
    depReal: min(dep + dd), arrReal: min(arr + ad), dur: arr - dep, msgs: [], fromLL: null, toLL: null, poly: null, ...o
  };
}
