// Abgleich mit der OpenBoards-API der DB InfraGO (nur S-Bahn-Abschnitte).
// POST /departures bzw. /arrivals mit den DHIDs der Haltestellen. Antwort: departures[]/arrivals[] mit timeSchedule (Soll),
// time (beste Zeit), cancelled, transport.line.name, journeyInfo.destination.
import type { Conn, Leg, Settings } from "../types";
import { isoLocal } from "./format";
import { dhidOf } from "./dhid";

const DB_API = "https://apis.deutschebahn.com/db-api-marketplace/apis/open-boards/v1";

export interface DbEntry { plan: Date; real: Date; cancelled: boolean; done: boolean }
interface DbConf { base: string; headers: Record<string, string> }
export interface DbError extends Error { status?: number; detail?: string }

type Kind = "dp" | "ar";

export const dbState = {
  status: null as null | "load" | "ok" | "err",
  lastErr: null as DbError | null,
  res: new Map<string, DbEntry | null>(),
  cache: new Map<string, { t: number; p: Promise<any> }>()
};
let cfg: Pick<Settings, "dbOn" | "dbProxy" | "dbId" | "dbKey"> = { dbOn: false, dbProxy: "", dbId: "", dbKey: "" };

export function configureDb(s: Pick<Settings, "dbOn" | "dbProxy" | "dbId" | "dbKey">, reset = false): void {
  cfg = { dbOn: s.dbOn, dbProxy: s.dbProxy, dbId: s.dbId, dbKey: s.dbKey };
  if (reset) resetDb();
}
export function resetDb(): void {
  dbState.cache.clear(); dbState.res.clear(); dbState.status = null; dbState.lastErr = null;
}

export function dbConf(): DbConf | null {
  if (!cfg.dbOn) return null;
  const proxy = cfg.dbProxy.trim().replace(/\/+$/, "");
  // problem+json mit annehmen: sonst wandelt das Gateway jede Fehlermeldung der DB in ein nichtssagendes 406 um
  const headers: Record<string, string> = { "Accept": "application/vnd.de.db.ris+json, application/problem+json, application/json;q=0.8", "Content-Type": "application/json" };
  if (cfg.dbId.trim()) headers["DB-Client-ID"] = cfg.dbId.trim();
  if (cfg.dbKey.trim()) headers["DB-Api-Key"] = cfg.dbKey.trim();
  if (!proxy && !(headers["DB-Client-ID"] && headers["DB-Api-Key"])) return null;
  return { base: proxy || DB_API, headers };
}

async function dbPost(path: string, body: unknown): Promise<any> {
  const c = dbConf()!;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 12000);
  try {
    const r = await fetch(c.base + path, { method: "POST", signal: ctrl.signal, headers: c.headers, body: JSON.stringify(body) });
    if (r.status === 404) return null;
    if (!r.ok) {
      let detail = "";
      try {
        const txt = await r.text();
        try { const j = JSON.parse(txt); detail = j.detail || j.title || j.moreInformation || j.httpMessage || (j.errors && JSON.stringify(j.errors)) || txt; } catch { detail = txt; }
      } catch { /* kein Text */ }
      const e: DbError = new Error("DB HTTP " + r.status + (detail ? ": " + String(detail).slice(0, 300) : ""));
      e.status = r.status; e.detail = String(detail || "").slice(0, 300);
      throw e;
    }
    return await r.json();
  } finally { clearTimeout(t); }
}

export const normName = (n: unknown) => String(n || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\(.*?\)/g, "").replace(/\b(bahnhof|bf|hbf)\b\.?/g, "").replace(/[^a-z0-9]/g, "");
export const nameMatch = (a: unknown, b: unknown) => { const x = normName(a), y = normName(b); return !!x && !!y && (x.startsWith(y) || y.startsWith(x)); };
export const lineKey = (s: unknown) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/^S(?=\d)/, "");
const dbLegKey = (l: Leg, kind: Kind) => kind === "dp" ? `dp|${l.line}|${l.from}|${+l.depPlan}` : `ar|${l.line}|${l.to}|${+l.arrPlan}`;

/** Eine Tafel-Abfrage (Abfahrten oder Ankünfte) für bis zu 15 Haltestellen; 50 s zwischengespeichert */
export async function dbBoard(kind: Kind, dhids: string[], from: Date, to: Date): Promise<any> {
  const path = kind === "dp" ? "/departures" : "/arrivals";
  const body = {
    // Mehrere DHIDs sind nur ohne Erweiterung auf den Umsteigebereich erlaubt (boardConfigurations NONE)
    stopPlaceOrStation: dhids.length > 1 ? { dhids, boardConfigurations: ["NONE"] } : { dhids },
    timeWindow: { timeStart: isoLocal(from), timeEnd: isoLocal(to) },
    transportTypes: ["CITY_TRAIN"], maxEntriesPerTransportType: 50, maxViaStops: 1, sortBy: "TIME_SCHEDULE", languages: ["deu"]
  };
  const key = path + JSON.stringify(body.stopPlaceOrStation) + body.timeWindow.timeStart.slice(0, 16) + body.timeWindow.timeEnd.slice(0, 16);
  const hit = dbState.cache.get(key);
  if (hit && Date.now() - hit.t < 50000) return hit.p;
  const p = dbPost(path, body);
  dbState.cache.set(key, { t: Date.now(), p });
  p.catch(() => dbState.cache.delete(key));
  return p;
}

export interface BoardIndex { names: Map<unknown, string>; ifopt: Map<unknown, string | null>; list: any[] }
export function boardIndex(resp: any, kind: Kind): BoardIndex {
  const names = new Map<unknown, string>(), ifopt = new Map<unknown, string | null>();
  ((resp && resp.stopPlaces) || []).forEach((s: any) => {
    const n = (s.localizedNames || []).find((x: any) => x.language === "deu") || (s.localizedNames || [])[0];
    if (n) names.set(s.evaNumber, n.name);
    if (s.ifopt) ifopt.set(s.evaNumber, dhidOf(s.ifopt));
  });
  const list = (resp && (kind === "dp" ? resp.departures : resp.arrivals)) || [];
  return { names, ifopt, list };
}

export const dbCancelled = (d: any): boolean => !!(d.cancelled || (d.journeyInfo && d.journeyInfo.journeyCancelled) || /CANCEL/i.test(d.timeType || ""));

/** Sucht den passenden Eintrag: gleiche Linie und Sollzeit, gleiche Haltestelle, passende Richtung */
export function dbMatch(idx: BoardIndex, l: Leg, kind: Kind): DbEntry | null {
  const when = kind === "dp" ? l.depPlan : l.arrPlan;
  const dhid = dhidOf(kind === "dp" ? l.fromId : l.toId);
  const station = kind === "dp" ? l.from : l.to;
  const line = lineKey(l.line);
  let cands = idx.list.filter(d => {
    const ts = Date.parse(d.timeSchedule);
    if (!Number.isFinite(ts) || Math.abs(ts - +when) > 30000) return false;
    const t = d.transport || {};
    const ln = lineKey((t.line && t.line.name) || t.journeyDescription || "");
    return !ln || ln === line;
  });
  if (cands.length > 1) {
    const here = cands.filter(d => (idx.ifopt.get(d.evaNumber) && idx.ifopt.get(d.evaNumber) === dhid) || nameMatch(idx.names.get(d.evaNumber), station));
    if (here.length) cands = here;
  }
  if (cands.length > 1 && kind === "dp") {
    const dir = cands.filter(d => { const ji = d.journeyInfo || {}; const ev = (ji.differingDestination || ji.destination || {}).evaNumber; return nameMatch(idx.names.get(ev), l.dest); });
    if (dir.length) cands = dir;
  }
  if (cands.length > 1 && kind === "ar") {
    const dir = cands.filter(d => { const ji = d.journeyInfo || {}; const ev = (ji.differingOrigin || ji.origin || {}).evaNumber; const n = idx.names.get(ev); return n && !nameMatch(n, station); });
    if (dir.length) cands = dir;
  }
  const d = cands[0];
  if (!d) return null;
  const real = new Date(d.time || d.timeSchedule);
  // timeType REAL: Abfahrt bzw. Ankunft ist tatsächlich erfolgt (PREVIEW = Prognose, SCHEDULE = nur Fahrplan)
  return { plan: when, real: isNaN(+real) ? when : real, cancelled: dbCancelled(d), done: d.timeType === "REAL" && !isNaN(+real) };
}

/** Gleicht alle S-Bahn-Abschnitte der Verbindungen ab. Liefert true, wenn sich etwas geändert hat. */
export async function dbCompare(conns: Conn[], onStatus?: () => void): Promise<boolean> {
  dbState.status = "load"; onStatus?.();
  const legs: Leg[] = [];
  conns.forEach(c => c.legs.forEach(l => { if (l.type === "SBAHN") legs.push(l); }));
  if (!legs.length) { dbState.status = "ok"; dbState.lastErr = null; return false; }
  const jobs: Promise<boolean>[] = [];
  for (const kind of ["dp", "ar"] as Kind[]) {
    const ids = [...new Set(legs.map(l => dhidOf(kind === "dp" ? l.fromId : l.toId)).filter((x): x is string => !!x))].slice(0, 15);
    if (!ids.length) continue;
    const times = legs.map(l => +(kind === "dp" ? l.depPlan : l.arrPlan));
    const from = new Date(Math.min(...times) - 5 * 60000);
    const to = new Date(Math.min(Math.max(...times) + 5 * 60000, +from + 8 * 3600000 - 60000));
    jobs.push(dbBoard(kind, ids, from, to).then(resp => {
      const idx = boardIndex(resp, kind);
      let changed = false;
      legs.forEach(l => {
        const k = dbLegKey(l, kind);
        const r = dbMatch(idx, l, kind);
        if (JSON.stringify(dbState.res.get(k)) !== JSON.stringify(r)) changed = true;
        dbState.res.set(k, r);
      });
      return changed;
    }));
  }
  const res = await Promise.allSettled(jobs);
  const fails = res.filter((r): r is PromiseRejectedResult => r.status === "rejected");
  dbState.status = jobs.length && fails.length === jobs.length ? "err" : "ok";
  dbState.lastErr = fails.length ? fails[0].reason : null;
  if (fails.length) console.warn("DB-Abgleich:", fails[0].reason);
  return res.some(r => r.status === "fulfilled" && r.value);
}

export const dbFor = (l: Leg, kind: Kind): DbEntry | null | undefined => dbConf() ? dbState.res.get(dbLegKey(l, kind)) : null;
/** Abschnitt fällt aus: laut Verbund oder (S-Bahn) laut DB bei Abfahrt oder Ankunft */
export const legCancelled = (l: Leg): boolean => l.cancelled || (l.type === "SBAHN" && !!((dbFor(l, "dp") || {} as any).cancelled || (dbFor(l, "ar") || {} as any).cancelled));
/** Laut DB gemeldete Abfahrt/Ankunft (nur S-Bahn mit DB-Vergleich); null, wenn nicht gemeldet */
export const dbDone = (l: Leg, kind: Kind): Date | null => { if (l.type !== "SBAHN") return null; const e = dbFor(l, kind); return e && e.done && !e.cancelled ? e.real : null; };

/** Abweichung nur, wenn die angezeigte Minute (Sekunden abgeschnitten) eine andere ist */
const minDiffers = (a: Date, b: Date): boolean => Math.floor(+a / 60000) !== Math.floor(+b / 60000);

/** Abweichende DB-Angabe: Text für das Etikett oder null */
export function dbDiffText(e: DbEntry | null | undefined, mvvReal: Date, mvvCancelled: boolean, fmtTime: (d: Date) => string): string | null {
  if (!e) return null;
  if (e.cancelled && !mvvCancelled) return "DB fällt aus";
  if (!e.cancelled && minDiffers(e.real, mvvReal)) return `DB ${fmtTime(e.real)}`;
  return null;
}
const same = (e: DbEntry | null | undefined, real: Date, canc: boolean) => {
  if (!e) return false;
  return (e.cancelled && !canc) || (!e.cancelled && minDiffers(e.real, real));
};
export const connDbDiffers = (c: Conn): boolean => c.vehicles.some(l => l.type === "SBAHN" && (same(dbFor(l, "dp"), l.depReal, l.cancelled) || same(dbFor(l, "ar"), l.arrReal, l.cancelled)));

export function dbErrText(e: DbError | null): string {
  const st = e && e.status;
  if (st === 401 || st === 403) return `Letzter Abgleich fehlgeschlagen: Die DB lehnt den Zugang ab (HTTP ${st}). Prüfen, ob die Anwendung im DB API Marketplace „OpenBoards“ (Plan Free) abonniert hat und Client-ID und Client-Secret richtig eingetragen sind.`;
  if (st === 429) return "Letzter Abgleich fehlgeschlagen: zu viele Anfragen an die DB (HTTP 429). Kurz warten.";
  if (st) return `Letzter Abgleich fehlgeschlagen: DB-Fehler HTTP ${st}${e && e.detail ? ` (${e.detail})` : ""}.`;
  if (e && e.name === "AbortError") return "Letzter Abgleich fehlgeschlagen: Die DB hat nicht rechtzeitig geantwortet.";
  return "Letzter Abgleich fehlgeschlagen: Der Browser hat die Anfrage blockiert oder es gibt keine Verbindung. Dann hilft nur der Proxy (db-proxy/worker.js).";
}

/**
 * Status „abgefahren“/„angekommen“ je Abschnitt (alle Verkehrsmittel).
 * Vorrang: von der DB gemeldet (S-Bahn); sonst aus der Echtzeit- bzw. Planzeit des Verbunds abgeleitet.
 * Ausfälle und Fußwege liefern null.
 */
export function legDone(l: Leg, kind: Kind, now: number = Date.now()): { t: Date; db: boolean } | null {
  if (l.type === "PEDESTRIAN" || legCancelled(l)) return null;
  const d = dbDone(l, kind);
  if (d) return { t: d, db: true };
  const t = kind === "dp" ? l.depReal : l.arrReal;
  return +t <= now ? { t, db: false } : null;
}

/** Zwei Ausfallmeldungen derselben Haltestelle, Linie und Richtung, die nur wenige Minuten auseinanderliegen, sind ein Zug
 *  (Verbund und DB nennen für denselben Zug teils unterschiedliche Planzeiten). Gleiche Richtung fährt sonst im Takt von ≥ 20 min. */
export const SAME_TRAIN_MIN = 6;
export function sameTrainSlot(a: { stop: string; line: string; dest: string; depPlan: Date }, b: { stop: string; line: string; dest: string; depPlan: Date }): boolean {
  return a.stop === b.stop && lineKey(a.line) === lineKey(b.line) && nameMatch(a.dest, b.dest)
    && Math.abs(+a.depPlan - +b.depPlan) <= SAME_TRAIN_MIN * 60000;
}
