import type { Conn, Ctx, Leg, Transfer } from "../types";
import { addMin, diffMin } from "./format";
import { dbDone, legCancelled } from "./db";

/** Aufeinanderfolgende Fußwege (z. B. Ost → West → Bahnhof) zu einem Abschnitt zusammenfassen: Gesamtdauer, Ziel = letzter Halt */
export function mergeWalks(legs: Leg[]): Leg[] {
  const out: Leg[] = [];
  for (const l of legs) {
    const p = out[out.length - 1];
    if (p && p.type === "PEDESTRIAN" && l.type === "PEDESTRIAN") {
      out[out.length - 1] = {
        ...p, to: l.to, toId: l.toId, toLL: l.toLL, toPlatform: l.toPlatform,
        arrPlan: addMin(p.arrPlan, l.dur), arrReal: addMin(p.arrReal, l.dur), dur: p.dur + l.dur,
        poly: p.poly && l.poly ? [...p.poly, ...l.poly] : p.poly || l.poly,
        msgs: [...new Set([...p.msgs, ...l.msgs])]
      };
    } else out.push(l);
  }
  return out;
}

/** Verbindung aus fertigen Abschnitten zusammensetzen (auch für selbst gewählte Anschlüsse) */
export function buildConn(rawLegs: Leg[]): Conn {
  const legs = mergeWalks(rawLegs);
  const vehicles = legs.filter(l => l.type !== "PEDESTRIAN");
  // Umstiege prüfen: Abfahrt (real) des nächsten Fahrzeugs minus Ankunft (real) des vorherigen minus Fußweg
  const transfers: Transfer[] = [];
  for (let i = 0, prev: Leg | null = null, walk = 0; i < legs.length; i++) {
    const l = legs[i];
    if (l.type === "PEDESTRIAN") { if (prev) walk += l.dur; continue; }
    if (prev) {
      // total = Ankunft bis Abfahrt (inkl. Fußweg), real = Puffer nach dem Fußweg
      const totalPlan = diffMin(l.depPlan, prev.arrPlan);
      const total = diffMin(l.depReal, prev.arrReal);
      const planned = totalPlan - walk;
      const real = total - walk;
      transfers.push({ at: l.from, afterIdx: legs.indexOf(prev), toIdx: i, walk, planned, real, total, totalPlan,
        status: real < 0 ? "bad" : real < 2 ? "warn" : "ok" });
    }
    prev = l; walk = 0;
  }
  const first = legs[0], last = legs[legs.length - 1];
  const via = vehicles[0] ? vehicles[0].to : "";
  const anyRt = vehicles.some(v => v.rt);
  const risky = transfers.some(t => t.status === "bad");
  const tight = transfers.some(t => t.status === "warn");
  const sig = vehicles.map(l => l.line + "@" + l.depPlan.getTime()).join("|");
  // Start/Ende aus dem ersten bzw. letzten Fahrzeug ableiten: Fußwege davor/danach haben keine eigene Echtzeit
  // (MVG schiebt sie teils schon mit der Verspätung mit), daher Soll und Ist über das Fahrzeug minus/plus Gehzeit
  const fv = vehicles[0], lv = vehicles[vehicles.length - 1];
  const preWalk = fv ? legs.slice(0, legs.indexOf(fv)).reduce((a, l) => a + l.dur, 0) : 0;
  const postWalk = lv ? legs.slice(legs.indexOf(lv) + 1).reduce((a, l) => a + l.dur, 0) : 0;
  const depPlan = fv ? addMin(fv.depPlan, -preWalk) : first.depPlan, depReal = fv ? addMin(fv.depReal, -preWalk) : first.depReal;
  const arrPlan = lv ? addMin(lv.arrPlan, postWalk) : last.arrPlan, arrReal = lv ? addMin(lv.arrReal, postWalk) : last.arrReal;
  return {
    legs, vehicles, transfers, via, anyRt, risky, tight, sig,
    get cancelled() { return vehicles.some(legCancelled); },
    depPlan, depReal, arrPlan, arrReal,
    firstVehicle: vehicles[0] || first
  };
}

/** Dieselbe Fahrt eines Fahrzeugs: gleiche Linie, Richtung, Ziel-Halt und Ankunft (der Einstieg kann abweichen) */
const sameRide = (a: Leg, b: Leg) => a.line === b.line && a.dest === b.dest && a.toId === b.toId && +a.arrPlan === +b.arrPlan;

/**
 * Umwege entfernen: Eine Verbindung, die erst mit einem Fahrzeug zu einem anderen Halt fährt und dort in dieselbe
 * Fahrt steigt, die auch am Startpunkt hält (z. B. Bus Dachau Bahnhof → Dachau Stadt, dann S2 ab Dachau Stadt, obwohl
 * dieselbe S2 schon in Dachau Bahnhof hält), ist sinnlos – die direkte Variante kommt gleich schnell ans Ziel.
 */
export function dropDetours(conns: Conn[]): Conn[] {
  const isDetour = (a: Conn) => {
    if (a.vehicles.length < 2) return false;
    const [v0, v1, ...tail] = a.vehicles;
    return conns.some(b => b !== a && b.vehicles.length === a.vehicles.length - 1 && !b.cancelled
      && b.vehicles[0].fromId === v0.fromId && b.vehicles[0].fromId != null
      && sameRide(b.vehicles[0], v1) && +b.vehicles[0].depPlan >= +v0.depPlan
      && tail.every((t, i) => sameRide(b.vehicles[i + 1], t)));
  };
  return conns.filter(c => !isDetour(c));
}

/** Auswahl der besten Verbindung */
export function pickBest(conns: Conn[], ctx: Ctx): Conn | null {
  const usable = conns.filter(c => !c.cancelled && !c.risky);
  const main = usable.filter(c => !c.extra);   // ergänzte Fahrten nur empfehlen, wenn sonst nichts geht
  let pool = main.length ? main : usable.length ? usable : conns;
  const walk = ctx.walk || 0;
  if (ctx.mode === "now" && walk) { const reach = pool.filter(c => c.depReal >= addMin(ctx.now, walk)); if (reach.length) pool = reach; }
  if (ctx.mode === "now") { const fut = pool.filter(c => c.depReal >= addMin(ctx.at ?? ctx.now, -1)); if (fut.length) pool = fut; }
  if (!pool.length) return null;
  const arrFirst = (a: Conn, b: Conn) => (b.arrReal < a.arrReal || (+b.arrReal === +a.arrReal && b.depReal > a.depReal)) ? b : a;
  if (ctx.mode === "start") {
    const latest = ctx.latest!;
    const onTime = pool.filter(c => c.arrReal <= latest && c.depReal >= addMin(ctx.now, walk));
    const cand = onTime.length ? onTime : pool.filter(c => c.arrReal <= latest);
    if (cand.length) return cand.reduce((a, b) => (b.depReal > a.depReal || (+b.depReal === +a.depReal && b.arrReal < a.arrReal)) ? b : a);
    return pool.reduce((a, b) => b.arrReal < a.arrReal ? b : a);
  }
  if (ctx.mode === "end") {   // beste Fahrt nach dem offiziellen Schulende
    const reg = pool.filter(c => c.depReal >= ctx.regular!);
    if (reg.length) return reg.reduce(arrFirst);
  }
  return pool.reduce(arrFirst);
}

export interface ConnStatus { cls: "ok" | "warn" | "bad" | "info"; txt: string }
export function connStatus(c: Conn, ctx: Ctx): ConnStatus {
  if (c.cancelled) return { cls: "bad", txt: "Ausfall" };
  if (c.risky) return { cls: "bad", txt: "Anschluss gefährdet" };
  if (ctx.mode === "start" && addMin(c.arrReal, ctx.walkAfter || 0) > ctx.deadline!) return { cls: "bad", txt: "zu spät" };
  if (ctx.mode === "start" && c.arrReal > ctx.latest!) return { cls: "warn", txt: "sehr knapp" };
  if (c.tight) return { cls: "warn", txt: "Umstieg knapp" };
  if ((ctx.mode !== "start" && c.depReal < ctx.now) || dbDone(c.firstVehicle, "dp")) return { cls: "info", txt: c.arrReal > new Date() ? "unterwegs" : "abgefahren" };
  if (!c.anyRt) return { cls: "info", txt: "Fahrplan" };
  // „Anschluss passt“ nur bei mindestens einem Umstieg zwischen Fahrzeugen (Fußweg am Ende zählt nicht)
  if (!c.transfers.length) return { cls: "ok", txt: "" };
  return { cls: "ok", txt: "Anschluss passt" };
}

/** Wann man losgehen muss: Abfahrt minus Fußweg zur ersten Haltestelle; null ohne eingestellten Fußweg */
export const leaveAt = (c: Conn, ctx: Ctx): Date | null => ctx.walk ? addMin(c.depReal, -ctx.walk) : null;

/** Fortschritt einer Fahrt: 0 = noch nicht abgefahren, 1 = angekommen */
/** Ist man gerade im Umstieg? Zwischen Ankunft des vorherigen und Abfahrt des nächsten Fahrzeugs (Echtzeit). */
export function inTransfer(c: Conn, t: Transfer, now: number): boolean {
  const a = c.legs[t.afterIdx], b = c.legs[t.toIdx];
  if (!a || !b || a.cancelled || b.cancelled) return false;
  return now >= +a.arrReal && now < +b.depReal;
}
/**
 * Läuft man gerade auf dem Fußweg-Abschnitt i? Entweder liegt „jetzt“ im Umstiegsfenster (Echtzeit-Ankunft bis Abfahrt)
 * oder im eigenen Zeitfenster des Fußwegs. Die Fußweg-Zeiten kommen unverspätet vom Verbund; deshalb muss auch das
 * eigene Fenster zählen, sonst zeigt der Positionspunkt „unterwegs“, die Animation steht aber still.
 */
export function walkingAt(c: Conn, i: number, now: number): boolean {
  const l = c.legs[i];
  if (!l || l.type !== "PEDESTRIAN" || l.cancelled) return false;
  if (c.transfers.some(x => x.walk > 0 && x.afterIdx < i && i < x.toIdx && inTransfer(c, x, now))) return true;
  return now >= +l.depReal && now < +l.arrReal;
}
export const walkingNow = (c: Conn, now: number) => c.legs.some((_, i) => walkingAt(c, i, now));
export const transferWalking = (c: Conn, t: Transfer, now: number) => c.legs.some((_, i) => t.afterIdx < i && i < t.toIdx && walkingAt(c, i, now));

export const railP = (d: number, a: number, now: number) => a > d ? Math.min(1, Math.max(0, (now - d) / (a - d))) : (now >= a ? 1 : 0);
/** Gemeldete Abfahrt: Punkt mindestens am Anfang; gemeldete Ankunft: Fahrt vollständig */
export const railFix = (p: number, s: boolean, e: boolean) => e ? 1 : s ? Math.min(Math.max(p, .02), .98) : p;

/**
 * Echtzeit merken: Der Verbund liefert bei bereits abgefahrenen Fahrten teils keine Echtzeit mehr.
 * Dann gilt die zuletzt bekannte Verspätung weiter, statt auf die Planzeit zurückzufallen.
 */
const rtKey = (l: Leg) => `${l.line}|${l.fromId || l.from}|${l.toId || l.to}|${+l.depPlan}`;
export class RtMemory {
  private m = new Map<string, { dep: number | null; arr: number | null }>();
  apply(legs: Leg[]): Leg[] {
    return legs.map(l => {
      if (l.type === "PEDESTRIAN") return l;
      const k = rtKey(l);
      if (l.rt) {
        this.m.set(k, { dep: l.depDelay, arr: l.arrDelay });
        if (this.m.size > 500) this.m.delete(this.m.keys().next().value as string);
        return l;
      }
      const e = this.m.get(k);
      if (!e || l.cancelled) return l;
      const depDelay = e.dep, arrDelay = e.arr ?? e.dep;
      return { ...l, rt: true, depDelay, arrDelay, depReal: addMin(l.depPlan, depDelay || 0), arrReal: addMin(l.arrPlan, arrDelay || 0) };
    });
  }
}
