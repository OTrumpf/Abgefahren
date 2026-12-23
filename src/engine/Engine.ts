import type { Conn, Ctx, Departure, Dir, GoneEntry, Leg, Settings, Stop, When } from "../types";
import type { RouteQuery, TransitProvider } from "../providers/types";
import { getProvider } from "../providers";
import { addMin, atTime, diffMin, fmt, nextSchoolDay } from "../lib/format";
import { buildConn, dropDetours, pickBest, RtMemory } from "../lib/conn";
import { configureDb, dbBoard, sameTrainSlot, dbCancelled, dbCompare, dbConf, dbState, boardIndex, lineKey, nameMatch, resetDb } from "../lib/db";
import { dhidOf } from "../lib/dhid";
import { pathMeters } from "../lib/geo";
import { parseHM } from "../lib/settings";
import { autoDir, autoWhen, saveActiveSettings } from "../lib/trips";
import { recallConns, rememberConns } from "../lib/lastconns";
import { wxEnsure } from "../lib/weather";

const ARRIVE_BUFFER = 5;   // Minuten vor Schulbeginn ankommen
const LEAVE_BUFFER = 5;    // Minuten nach Schulende frühestens abfahren
const REFRESH_MS = 60000;
const GENTLE_REFRESH_MS = 120000;   // Quellen, die um wenige Abfragen bitten
const MAX_WAIT = 60;       // längste Wartezeit an einem Umstieg in Minuten
const EXTRA_WAIT_MS = 2500;
const EXTRA_WAIT_CACHED_MS = 1000;   // steht schon ein Zwischenstand da, nicht lange auf die Teilstrecken warten
const ROUTES_KEY = "abgefahren-routes";
const WATCH_KEY = "abgefahren-watch";

export interface AltMenu { planned: Conn; opts: Conn[]; sel: string; lost: boolean }
export interface View { base: Conn; conn: Conn; menus: Map<number, AltMenu> }
export type StatusKind = "load" | "ok" | "err";

export interface Snapshot {
  version: number;
  viewKey: number;
  settings: Settings;
  dir: Dir;
  when: When;
  offset: number;
  loading: boolean;
  switching: boolean;
  status: { kind: StatusKind; text: string };
  ctx: Ctx | null;
  conns: Conn[];
  views: View[];
  shown: Conn[];
  best: Conn | null;
  shownBest: Conn | null;
  selIdx: number;
  selView: View | null;
  nav: { prev: boolean; next: boolean };
  board: Departure[] | null;
  cancelled: GoneEntry[];
  error: unknown;
  hasData: boolean;
  /** Angezeigt wird ein gemerkter Zwischenstand, die Live-Suche läuft noch */
  fromCache: "last" | "pattern" | null;
}

const vKey = (l: Leg) => `${l.line}@${+l.depPlan}`;
const trainKey = (l: Leg) => `${vKey(l)}@${l.dest}`;
/** Ein Weg = Ausstiegshalte aller Fahrzeuge, das letzte Stück führt bis zum Ziel */
const hubsOf = (c: Conn, dest: string) => [...c.vehicles.slice(0, -1).map(v => v.toId), dest];

interface AltEntry { list: Conn[]; t?: number; pending?: boolean }

export class Engine {
  settings: Settings;
  provider: TransitProvider;
  private dir: Dir;
  private when: When = "now";
  /** Abfahrtszeit-Regler („Unregelmäßig“): Minuten nach jetzt, 0 = jetzt */
  private offset = 0;
  private conns: Conn[] = [];
  private ctx: Ctx | null = null;
  private board: Departure[] | null = [];
  private cancelledList: GoneEntry[] = [];
  private partial = false;
  private loading = false;
  private switching = false;
  private lastOk: Date | null = null;
  private fromCache: "last" | "pattern" | null = null;
  private shownKey: string | null = null;   // Suche (Strecke, Richtung, Zeitpunkt), zu der die angezeigten Verbindungen gehören
  private error: unknown = null;
  private statusKind: StatusKind = "load";
  private statusText = "Lade Verbindungen …";
  private renderedDir: Dir | null = null;
  private pickSig: string | null = null;
  private heroSig: string | null = null;
  private loadSeq = 0;
  private loadedAt = 0;
  private manualChoice = false;
  private version = 0;
  private viewKey = 0;
  private selectFocus = false;
  private renderPending = false;
  private view: Pick<Snapshot, "views" | "shown" | "best" | "shownBest" | "selIdx" | "selView" | "nav"> =
    { views: [], shown: [], best: null, shownBest: null, selIdx: -1, selView: null, nav: { prev: false, next: false } };
  private listeners = new Set<() => void>();
  private snap: Snapshot;
  private timers: number[] = [];
  private onVisible = () => { if (!document.hidden && !this.applyAuto()) this.load(); };

  // Zwischenspeicher (Umstiege, Teilstrecken, Alternativen)
  private ALT = new Map<string, AltEntry>();       // Schlüssel: Umsteigehalt > Ziel @ planmäßige Ankunft
  private SEGALT = new Map<string, AltEntry>();    // Anschlüsse aus den einzelnen Teilstrecken
  private PICKS = new Map<string, Record<number, string>>();   // Basisverbindung (sig) -> {Umstieg-Nr.: sig des gewählten Rests}
  private SEG_CACHE = new Map<string, { t: number; p: Promise<Conn[]> }>();
  private SEG_OK = new Map<string, Conn[]>();
  private watchMem: Record<string, string[]> | null = null;

  constructor(settings: Settings) {
    this.settings = settings;
    this.dir = autoDir(settings); this.when = autoWhen(this.dir, settings);
    this.provider = getProvider(settings.providerId);
    configureDb(settings, true);
    this.recall();
    this.snap = this.makeSnap();
  }

  // ---------- Einstellungen ----------
  get curStart(): Stop { return this.settings.startStops[this.settings.startIdx]; }
  get curEnd(): Stop { return this.settings.endStops[this.settings.endIdx]; }
  private get destId() { return (this.dir === "hin" ? this.curEnd : this.curStart).id; }
  private pairKey() { return this.dir === "hin" ? `${this.curStart.id}>${this.curEnd.id}` : `${this.curEnd.id}>${this.curStart.id}`; }
  private get schoolStart() { return parseHM(this.settings.schoolStart, { h: 7, m: 55 }); }
  private get schoolEnd() { return parseHM(this.settings.schoolEnd, { h: 12, m: 45 }); }

  /** Neue Einstellungen aus dem Dialog übernehmen */
  applySettings(v: Settings, save = true): void {
    const dbChanged = v.dbProxy !== this.settings.dbProxy || v.dbId !== this.settings.dbId || v.dbKey !== this.settings.dbKey || v.dbOn !== this.settings.dbOn;
    const providerChanged = v.providerId !== this.settings.providerId;
    this.settings = v;
    this.provider = getProvider(v.providerId);
    if (save) saveActiveSettings(v);
    configureDb(v, dbChanged);
    this.pickSig = null;
    this.PICKS.clear(); this.ALT.clear(); this.SEGALT.clear(); this.SEG_CACHE.clear(); this.SEG_OK.clear();
    this.cancelledList = [];
    if (providerChanged) { this.conns = []; this.ctx = null; }
    if (!this.conns.length) this.recall();
    this.recompute();
    if (dbChanged) { try { localStorage.removeItem("schulweg-db-eva"); } catch { /* egal */ } }
    this.switchView();
  }

  /** Zu einer anderen gespeicherten Strecke wechseln: Ansicht und Richtung beginnen neu */
  switchTrip(v: Settings): void {
    this.manualChoice = false; this.dir = autoDir(v); this.when = autoWhen(this.dir, v); this.offset = 0;
    this.conns = []; this.ctx = null; this.renderedDir = null; this.board = []; this.error = null; this.lastOk = null; this.fromCache = null; this.shownKey = null;
    this.setStatus("load", "Lade Verbindungen …");
    this.applySettings(v, false);
  }

  pickEndpoint(kind: "start" | "end", i: number): void {
    const s = { ...this.settings };
    if (kind === "start") s.startIdx = Math.min(i, s.startStops.length - 1); else s.endIdx = Math.min(i, s.endStops.length - 1);
    this.settings = s;
    saveActiveSettings(s);
    this.pickSig = null;
    this.switchView();
  }

  // ---------- Letzter Stand ----------
  private lastKey() { return `${this.pairKey()}|${this.when}${this.offset ? "|" + this.offset : ""}`; }
  /** Gemerkte Verbindungen sofort zeigen, bis die neuen da sind; false, wenn nichts Brauchbares gespeichert ist */
  private recall(): boolean {
    const ctx = this.plan().ctx;
    const e = recallConns(this.lastKey(), Date.now(), ctx.mode === "now" ? undefined : ctx.day);
    if (!e) return false;
    e.conns.forEach(c => { c.cached = e.kind; });
    this.conns = e.conns; this.ctx = ctx; this.fromCache = e.kind; this.shownKey = this.lastKey();
    this.lastOk = e.kind === "last" ? e.at : null;
    this.setStatus("load", e.kind === "last" ? `Zwischenstand von ${fmt(e.at)} · wird aktualisiert` : "Gewohnte Fahrten · werden geprüft");
    this.recompute();
    return true;
  }

  // ---------- Lebenszyklus ----------
  start(): void {
    this.load();
    this.timers.push(window.setInterval(() => { if (document.hidden || this.applyAuto()) return;
      if (this.provider.gentle && Date.now() - this.loadedAt < GENTLE_REFRESH_MS - 5000) return;
      this.load();
    }, REFRESH_MS));
    // Countdown jede 20 s neu zeichnen, ohne neu zu laden
    this.timers.push(window.setInterval(() => { if (this.conns.length && !this.loading) this.emit(); }, 20000));
    document.addEventListener("visibilitychange", this.onVisible);
  }
  stop(): void {
    this.timers.forEach(clearInterval); this.timers = [];
    document.removeEventListener("visibilitychange", this.onVisible);
    this.loadSeq++;
  }

  // ---------- Abos für React ----------
  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  getSnapshot = () => this.snap;

  private makeSnap(): Snapshot {
    return {
      version: this.version, viewKey: this.viewKey, settings: this.settings, dir: this.dir, when: this.when, offset: this.offset, loading: this.loading, switching: this.switching,
      status: { kind: this.statusKind, text: this.statusText }, ctx: this.ctx, conns: this.conns, ...this.view,
      board: this.board, cancelled: this.cancelledList, error: this.error, hasData: this.conns.length > 0, fromCache: this.fromCache
    };
  }
  /** Nur Anzeige-Zustand geändert (Laden, Status), die Verbindungen bleiben gleich */
  private notify(): void {
    this.version++;
    this.snap = this.makeSnap();
    this.listeners.forEach(f => f());
  }
  /** Ansicht neu berechnen und melden. Ein geöffnetes Auswahlfeld würde beim Neuzeichnen zuklappen, deshalb bis zum Verlassen warten. */
  private emit(viewChanged = false): void {
    if (!viewChanged && this.selectFocus) { this.renderPending = true; return; }
    this.renderPending = false;
    if (viewChanged) this.viewKey++;
    this.recompute();
    this.notify();
    this.afterRecompute();
  }
  setSelectFocus(on: boolean): void {
    this.selectFocus = on;
    if (!on && this.renderPending) this.emit();
  }

  private setStatus(kind: StatusKind, text: string): void { this.statusKind = kind; this.statusText = text; }
  private okStatus(): void {
    if (!this.lastOk) return;
    const c = dbConf();
    const db = !c ? "" : dbState.status === "ok" ? " · DB\u00A0abgeglichen"
      : dbState.status === "err" ? ([401, 403].includes(dbState.lastErr?.status ?? 0) ? " · DB-Zugang\u00A0abgelehnt\u00A0(Zahnrad)" : " · DB-Abgleich\u00A0fehlgeschlagen")
      : dbState.status === "load" ? " · DB-Abgleich\u00A0…" : "";
    this.setStatus("ok", "Stand " + fmt(this.lastOk) + (this.conns.some(c => c.anyRt) ? " · mit Echtzeit" : " · nur Fahrplan") + db + (this.partial ? " · nicht alle Fahrten geladen" : ""));
    this.notify();
  }

  // ---------- Steuerung ----------
  private applyAuto(): boolean {
    if (this.manualChoice) return false;
    const d = autoDir(this.settings), w = autoWhen(d, this.settings);
    if (d === this.dir && w === this.when) return false;
    this.dir = d; this.when = w; this.switchView(); return true;
  }
  private switchView(): void { this.pickSig = null; if (this.shownKey !== this.lastKey()) this.recall(); this.loading = true; this.switching = true; this.notify(); this.load(); }
  setDir(d: Dir): void {
    if (this.dir === d && !this.loading) return;
    this.manualChoice = true;
    this.dir = d;
    if (this.when === "start" && d === "rueck") this.when = "end";
    if (this.when === "end" && d === "hin") this.when = "start";
    this.switchView();
  }
  setWhen(w: When): void {
    if (this.when === w && !this.loading) return;
    this.manualChoice = true;
    this.when = w; this.offset = 0;
    if (w === "start") this.dir = "hin";
    if (w === "end") this.dir = "rueck";
    this.switchView();
  }
  /** Abfahrt ab „jetzt + Minuten“ (nur Ansicht „Jetzt“); 0 = sofort */
  setOffset(min: number): void {
    const v = Math.max(0, Math.round(min) || 0);
    if (v === this.offset) return;
    this.manualChoice = true;
    this.offset = v; this.when = "now";
    this.switchView();
  }
  reload(): void { this.load(); }
  /** Früher/Später in der Hauptansicht */
  navigate(delta: number): void {
    const cur = this.pickSig || (this.view.best && this.view.best.sig);
    const i = this.conns.findIndex(c => c.sig === cur);
    const n = this.conns[i + delta];
    if (!n) return;
    this.pickSig = n.sig;
    this.emit();
  }
  /** Anschluss gewählt: spätere Wahlen verwerfen, weil sie auf dem bisherigen Weg aufbauen */
  pickAlt(baseSig: string, ti: number, value: string, inHero: boolean): void {
    const picks = { ...this.PICKS.get(baseSig) };
    Object.keys(picks).forEach(k => { if (+k >= ti) delete picks[+k]; });
    if (value) picks[ti] = value;
    if (Object.keys(picks).length) this.PICKS.set(baseSig, picks); else this.PICKS.delete(baseSig);
    if (inHero) this.pickSig = baseSig;   // Ansicht bleibt bei dieser Verbindung
    this.selectFocus = false;
    this.emit();
  }
  /** Beim Aufklappen einer Karte der Liste die Anschlüsse nachladen */
  expanded(baseSig: string): void {
    const i = this.conns.findIndex(x => x.sig === baseSig);
    const c = this.view.shown[i];
    if (c) this.ensureAlts(c);
  }

  // ---------- Planung ----------
  private plan(): { q: RouteQuery[]; ctx: Ctx; from: string } {
    const now = new Date();
    const hin = this.dir === "hin";
    const from = hin ? this.curStart.id : this.curEnd.id;
    const to = hin ? this.curEnd.id : this.curStart.id;
    const query = (when: Date, arrival: boolean): RouteQuery => ({ from, to, when, arrival });
    // Fußwege: vor der ersten und nach der letzten Haltestelle, je nach Richtung
    const { walkStart, walkEnd, days } = this.settings;
    const walk = hin ? walkStart : walkEnd, walkAfter = hin ? walkEnd : walkStart;
    const q: RouteQuery[] = [];
    let ctx: Ctx;
    if (this.when === "now") {
      const at = addMin(now, this.offset);
      q.push(query(at, false));
      if (!this.offset) q.push(query(addMin(now, -40), false));   // laufende Fahrten (sonst verschwinden sie nach der Abfahrt)
      q.push(query(addMin(at, 35), false));
      q.push(query(addMin(at, 75), false));
      ctx = { mode: "now", now, ...(this.offset ? { at } : {}), walk, walkAfter };
    } else if (this.when === "start") {
      const ss = this.schoolStart;
      const day = nextSchoolDay(now, ss.h, ss.m, 0, days);
      const deadline = atTime(day, ss.h, ss.m);
      const lead = this.settings.startLead;
      const latest = addMin(deadline, -ARRIVE_BUFFER - walkAfter);
      q.push(query(latest, true));
      // Abfahrtsbasierte Abfragen ab dem eingestellten Zeitpunkt in 35-min-Schritten
      for (let m = lead, n = 0; m >= 30 && n < 4; m -= 35, n++) q.push(query(addMin(deadline, -m), false));
      ctx = { mode: "start", day, deadline, latest, first: addMin(deadline, -lead), now, walk, walkAfter };
    } else {
      const se = this.schoolEnd;
      const day = nextSchoolDay(now, se.h, se.m, 90, days);
      const end = atTime(day, se.h, se.m);
      const earliest = addMin(end, -this.settings.endLead);
      q.push(query(earliest, false));
      q.push(query(addMin(earliest, 30), false));
      q.push(query(addMin(earliest, 70), false));
      ctx = { mode: "end", day, end, earliest, regular: addMin(end, LEAVE_BUFFER + walk), now, walk, walkAfter };
    }
    if (this.provider.gentle) {
      // Eine breite Suche statt mehrerer kleiner
      const at = ctx.mode === "start" ? ctx.first! : ctx.mode === "end" ? ctx.earliest! : addMin(ctx.at ?? now, ctx.at ? 0 : -30);
      const windowMin = ctx.mode === "start" ? Math.max(30, this.settings.startLead - 10) : 120;
      return { q: [{ ...query(at, false), windowMin }], ctx, from };
    }
    return { q, ctx, from };
  }

  private readonly RT = new RtMemory();
  /** Suche mit gemerkter Echtzeit (siehe RtMemory) */
  private routes(q: RouteQuery): Promise<Leg[][]> {
    return this.provider.routes(q).then(res => (res || []).map(legs => this.RT.apply(legs)));
  }

  async load(): Promise<void> {
    const my = ++this.loadSeq;
    this.loadedAt = Date.now();
    this.loading = true; if (!this.fromCache) this.setStatus("load", "Aktualisiere …"); this.notify();
    const { q, ctx, from } = this.plan();
    this.prefetchSegments(ctx, from);   // Teilstrecken schon während der Hauptsuche laden (Ergebnis liegt im SEG_CACHE)
    try {
      const results = await Promise.allSettled(q.map(x => this.routes(x)));
      if (my !== this.loadSeq) return;
      const ok = results.filter((r): r is PromiseFulfilledResult<Leg[][]> => r.status === "fulfilled");
      if (!ok.length) throw (results[0] as PromiseRejectedResult).reason || new Error("keine Antwort");
      const map = new Map<string, Conn>();
      ok.forEach(r => (r.value || []).forEach(legs => { try { const n = buildConn(legs); if (!map.has(n.sig)) map.set(n.sig, n); } catch { /* unbrauchbar */ } }));
      let conns = [...map.values()].sort((a, b) => +a.depPlan - +b.depPlan);
      if (ctx.mode === "now") {
        const from = ctx.at ?? ctx.now;
        const fut = conns.filter(c => c.depReal >= addMin(from, -1)).slice(0, 8);
        if (ctx.at) conns = fut; else conns = [...conns.filter(c => c.depReal < addMin(ctx.now, -1) && c.arrReal > ctx.now && !c.cancelled), ...fut];
      }
      if (ctx.mode === "start") conns = conns.filter(c => c.arrPlan <= addMin(ctx.deadline!, 15) && c.depPlan >= ctx.first!);
      if (ctx.mode === "end") conns = conns.filter(c => c.depPlan >= ctx.earliest!).slice(0, 8);
      if (my !== this.loadSeq) return;
      const viewChanged = !this.ctx || this.ctx.mode !== ctx.mode || this.renderedDir !== this.dir;
      if (viewChanged) this.pickSig = null;
      // Aus Teilstrecken ergänzte Fahrten: beim Ansichtswechsel nachreichen, beim Auffrischen gleich mitnehmen (sonst springt die Liste)
      const merge = (extra: Conn[]) => dropDetours([...conns, ...extra]).sort((a, b) => +a.depPlan - +b.depPlan);
      this.partial = false;
      const extraP = this.segmentExtras(ctx, conns, from).catch(e => { console.warn("Teilstrecken:", e); return [] as Conn[]; });
      // Beim Auffrischen immer warten (sonst springt die Liste); beim Ansichtswechsel nur kurz, damit die direkte S-Bahn gleich mit erscheint
      let early = false;
      if (!viewChanged) {
        conns = merge(await extraP);
        if (my !== this.loadSeq) return;
      } else {
        const got = await Promise.race([extraP, new Promise<null>(r => setTimeout(() => r(null), this.fromCache ? EXTRA_WAIT_CACHED_MS : EXTRA_WAIT_MS))]);
        if (my !== this.loadSeq) return;
        if (got) { conns = merge(got); early = true; }
      }
      this.conns = dropDetours(conns); this.ctx = ctx; this.error = null; this.lastOk = new Date(); this.fromCache = null; this.shownKey = this.lastKey();
      this.loading = false;
      if (viewChanged) this.cancelledList = [];
      this.rememberWatch(conns);
      rememberConns(this.lastKey(), this.conns);
      this.renderedDir = this.dir;
      this.okStatus();
      this.emit(viewChanged);
      if (viewChanged) extraP.then(extra => {
        if (my !== this.loadSeq) return;
        this.okStatus();
        if (early) { if (dbConf()) dbCompare(this.conns, () => this.okStatus()).then(changed => { this.okStatus(); if (changed && my === this.loadSeq) this.emit(); }); return; }
        if (!extra.length) return;
        this.conns = merge(extra);
        this.rememberWatch(extra);
        this.emit();
        if (dbConf()) dbCompare(this.conns, () => this.okStatus()).then(changed => { this.okStatus(); if (changed && my === this.loadSeq) this.emit(); });
      });
      // Abfahrtstafel erst nach dem Anzeigen laden: Sie hält die Verbindungen sonst unnötig auf
      this.loadBoard(conns, from).then(board => {
        if (my !== this.loadSeq) return;
        this.board = board;
        this.emit();
      });
      this.findCancelled(ctx, conns, from).then(list => {
        if (my !== this.loadSeq) return;
        this.cancelledList = list;
        this.emit();
      });
      if (dbConf()) dbCompare(conns, () => this.okStatus()).then(changed => {
        if (my !== this.loadSeq) return;
        this.okStatus();
        if (changed) this.emit();
      });
    } catch (e) {
      if (my !== this.loadSeq) return;
      this.error = e;
      this.setStatus("err", this.lastOk ? `Offline · Stand ${fmt(this.lastOk)}` : this.fromCache ? "Offline · gewohnte Fahrten, nicht geprüft" : `Keine Verbindung zur Auskunft (${this.provider.name})`);
      this.loading = false;
      this.notify();
    } finally {
      if (my === this.loadSeq) { this.loading = false; this.switching = false; this.notify(); }
    }
  }

  private async loadBoard(conns: Conn[], from: string): Promise<Departure[] | null> {
    try {
      const lines = new Set(conns.map(c => c.firstVehicle.line));
      const dests = new Set(conns.map(c => c.firstVehicle.dest));
      const dep = await this.provider.departures(from, { limit: 40, types: [...new Set(["SBAHN", "REGIONAL_BUS", "BUS", ...conns.map(c => c.firstVehicle.type)])] });
      return dep.filter(d => lines.has(d.label) && (dests.size === 0 || dests.has(d.destination))).slice(0, 8);
    } catch { return null; }
  }

  // ---------- Ansicht berechnen ----------
  private recompute(): void {
    const ctx = this.ctx, conns = this.conns;
    if (!ctx) { this.view = { views: [], shown: [], best: null, shownBest: null, selIdx: -1, selView: null, nav: { prev: false, next: false } }; return; }
    const best = pickBest(conns, ctx);
    let sel = best;
    const now = new Date(), hero = this.heroSig ? conns.find(c => c.sig === this.heroSig) : undefined;
    if (!this.pickSig && ctx.mode === "now" && hero && hero !== best && hero.depReal <= now && hero.arrReal > now && !hero.cancelled) this.pickSig = hero.sig;
    // Schon losgegangen: die gezeigte Fahrt behalten, auch wenn der Fußweg nun rechnerisch nicht mehr reicht
    if (!this.pickSig && ctx.mode === "now" && ctx.walk && hero && hero !== best && hero.depReal > now && !hero.cancelled && !hero.risky && hero.depReal < addMin(now, ctx.walk)) sel = hero;
    if (this.pickSig) { const f = conns.find(c => c.sig === this.pickSig); if (f) sel = f; else this.pickSig = null; }
    const si = sel ? conns.indexOf(sel) : -1;
    this.heroSig = sel ? sel.sig : null;
    const views = conns.map(c => this.effective(c));
    const shown = views.map(v => v.conn);
    this.view = {
      views, shown, best, shownBest: best ? shown[conns.indexOf(best)] : null, selIdx: si,
      selView: sel ? views[si] : null, nav: { prev: si > 0, next: si >= 0 && si < conns.length - 1 }
    };
  }
  private afterRecompute(): void {
    const sv = this.view.selView;
    if (sv) {
      wxEnsure(sv.conn.vehicles.flatMap(l => [l.fromLL, l.toLL]), () => { if (this.conns.length) this.emit(); });
      this.ensureAlts(sv.conn);
    }
    this.view.views.forEach(v => { if (this.PICKS.has(v.base.sig)) this.ensureAlts(v.conn); });
  }

  // ---------- Spätere Anschlüsse ----------
  // Ab jedem Umsteigehalt wird eine eigene Verbindungssuche bis zum Ziel gestellt; jedes Ergebnis enthält auch alle Folgeabschnitte.
  private altKey(prev: Leg) { return `${prev.toId}>${this.destId}@${+prev.arrPlan}`; }
  private segKey(c: Conn, t: { afterIdx: number; toIdx: number }) {
    return `${this.altKey(c.legs[t.afterIdx])}|${hubsOf(c, this.destId).slice(c.vehicles.indexOf(c.legs[t.toIdx])).join("|")}`;
  }

  /** Die Suche ab dem Umsteigehalt lässt den Fußweg zu einer anderen Haltestelle weg (z. B. S-Bahn → Bf. Ost). Er wird ergänzt: aus einer bekannten Verbindung, sonst aus der Entfernung geschätzt. */
  private withWalk(prev: Leg, a: Conn): Conn {
    const first = a.legs[0];
    if (!first || first.type === "PEDESTRIAN" || !first.fromId || first.fromId === prev.toId) return a;
    const known = [...this.conns, ...[...this.ALT.values()].flatMap(e => e.list)].flatMap(c => c.legs)
      .find(l => l.type === "PEDESTRIAN" && l.fromId === prev.toId && l.toId === first.fromId);
    const meters = prev.toLL && first.fromLL ? pathMeters([prev.toLL, first.fromLL]) : 0;
    const dur = known ? known.dur : Math.max(2, Math.ceil(meters * 1.3 / 70));
    const walk: Leg = { type: "PEDESTRIAN", line: "Fußweg", dest: "", from: prev.to, to: first.from, fromId: prev.toId, toId: first.fromId,
      depPlan: prev.arrPlan, arrPlan: addMin(prev.arrPlan, dur), depReal: prev.arrReal, arrReal: addMin(prev.arrReal, dur),
      depDelay: null, arrDelay: null, rt: false, cancelled: false, dur, msgs: [], fromLL: prev.toLL, toLL: first.fromLL, poly: known ? known.poly : null,
      platformChanged: false };
    return buildConn([walk, ...a.legs]);
  }

  private altsFor(c: Conn, ti: number, pick: string | undefined): Conn[] {
    const t = c.transfers[ti], prev = c.legs[t.afterIdx], planned = c.legs[t.toIdx];
    const head = c.legs.slice(0, t.afterIdx + 1).filter(l => l.type !== "PEDESTRIAN").map(vKey).join("|");
    // Verbindungen aus der Hauptliste mit demselben Anfang liefern schon vor der Abfrage Alternativen
    const same = this.conns.filter(x => x.sig.startsWith(head + "|")).map(x => buildConn(x.legs.slice(x.legs.indexOf(x.vehicles[c.vehicles.indexOf(prev)]) + 1)));
    // Halte, an denen schon eingestiegen wurde: dorthin zurückzufahren wäre eine Schleife
    const visited = new Set(c.legs.slice(0, t.afterIdx + 1).filter(l => l.type !== "PEDESTRIAN").map(l => l.fromId).filter(Boolean));
    const out = new Map<string, Conn>();
    [...((this.SEGALT.get(this.segKey(c, t)) || { list: [] }).list), ...((this.ALT.get(this.altKey(prev)) || { list: [] }).list).map(a => this.withWalk(prev, a)), ...same].forEach(a => {
      if (!a.vehicles.length || vKey(a.vehicles[0]) === vKey(planned)) return;
      if (a.sig !== pick && (a.cancelled || a.depReal < prev.arrReal || a.vehicles.some(l => visited.has(l.toId)))) return;   // nur erreichbare Fahrten ohne Schleife
      if (!out.has(a.sig)) out.set(a.sig, a);
    });
    // je erster Fahrt nur die beste Fortsetzung; jede erreichbare Abfahrt bleibt wählbar
    const byFirst = new Map<string, Conn>();
    out.forEach(a => {
      const k = trainKey(a.vehicles[0]), o = byFirst.get(k);
      if (!o || a.sig === pick || (o.sig !== pick && (a.arrReal < o.arrReal || (+a.arrReal === +o.arrReal && a.vehicles.length < o.vehicles.length)))) byFirst.set(k, a);
    });
    const all = [...byFirst.values()].sort((a, b) => +a.depReal - +b.depReal || +a.arrReal - +b.arrReal);
    const list = all.slice(0, 8);
    const chosen = all.find(a => a.sig === pick);
    if (chosen && !list.includes(chosen)) list.push(chosen);
    return list;
  }

  /** Basisverbindung mit den gewählten Anschlüssen; menus beschreibt die Auswahlfelder je Umstieg */
  private effective(base: Conn): View {
    const picks = this.PICKS.get(base.sig) || {}, menus = new Map<number, AltMenu>();
    let c = base;
    for (let ti = 0; ti < c.transfers.length; ti++) {
      const t = c.transfers[ti], pick = picks[ti];
      const planned = buildConn(c.legs.slice(t.afterIdx + 1));
      const opts = this.altsFor(c, ti, pick);
      const a = pick ? opts.find(x => x.sig === pick) : null;
      menus.set(ti, { planned, opts, sel: a ? a.sig : "", lost: !!pick && !a });
      if (a) { c = buildConn([...c.legs.slice(0, t.afterIdx + 1), ...a.legs]); c.custom = true; }
    }
    return { base, conn: c, menus };
  }

  /** Anschlüsse für eine angezeigte Verbindung laden (höchstens einmal pro Minute und Umsteigehalt) */
  private ensureSegAlts(c: Conn, t: { afterIdx: number; toIdx: number }): void {
    if (this.provider.gentle) return;
    const prev = c.legs[t.afterIdx], next = c.legs[t.toIdx], key = this.segKey(c, t), pair = this.pairKey();
    if (!prev.toId) return;
    let e = this.SEGALT.get(key);
    if (e && (e.pending || Date.now() - (e.t || 0) < 90000)) return;
    if (!e) this.SEGALT.set(key, e = { list: [] });
    e.pending = true;
    const entry = e;
    const head = c.legs.slice(0, t.afterIdx + 1);
    const hubs = hubsOf(c, this.destId).slice(c.vehicles.indexOf(next));
    if (!hubs.every(Boolean)) { entry.pending = false; entry.t = Date.now(); return; }
    const start = new Date(Math.floor(+prev.arrPlan / 300000) * 300000);
    this.segments(prev.toId, hubs as string[], start, addMin(start, 75)).then(([first, ...rest]) => {
      const list: Conn[] = [];
      this.nextOptions(head, first).forEach(o => { const legs = this.chain([...head, ...o.legs], rest); if (legs) list.push(buildConn(legs.slice(head.length))); });
      entry.list = list; entry.t = Date.now(); entry.pending = false;
      this.rememberWatch(list, pair);
      this.emit();
      if (dbConf()) dbCompare(list, () => this.okStatus()).then(changed => { this.okStatus(); if (changed) this.emit(); });
    }).catch(err => { entry.t = Date.now(); entry.pending = false; console.warn("Teilstrecken:", err); });
  }

  private ensureAlts(c: Conn): void {
    const dest = this.destId, pair = this.pairKey();
    c.transfers.forEach(t => {
      this.ensureSegAlts(c, t);
      const prev = c.legs[t.afterIdx];
      if (!prev.toId) return;
      const key = this.altKey(prev);
      let e = this.ALT.get(key);
      if (e && (e.pending || Date.now() - (e.t || 0) < (this.provider.gentle ? 5 * 60000 : 55000))) return;
      if (!e) this.ALT.set(key, e = { list: [] });
      e.pending = true;
      const entry = e;
      this.routes({ from: prev.toId, to: dest, when: prev.arrReal, arrival: false }).then(res => {
        const list: Conn[] = [];
        res.forEach(legs => { try { list.push(buildConn(legs)); } catch { /* unbrauchbar */ } });
        entry.list = list; entry.t = Date.now(); entry.pending = false;
        this.rememberWatch(list, pair);
        this.emit();
        if (dbConf()) dbCompare(list, () => this.okStatus()).then(changed => { this.okStatus(); if (changed) this.emit(); });
      }).catch(() => { entry.t = Date.now(); entry.pending = false; });
    });
  }

  // ---------- Teilstrecken einzeln abfragen ----------
  // Die Verbindungssuche über die ganze Strecke lässt Fahrten weg, die nicht früher ankommen als eine spätere (z. B. S2 07:04).
  // Sie dient deshalb nur dazu, die Wege zu finden (Haltestelle → Umstiege → Ziel). Die Fahrten jeder Teilstrecke
  // werden einzeln abgefragt und hier aneinandergehängt.
  private waysFor(conns: Conn[], dest: string): string[][] {
    let all: Record<string, string[]> = {};
    try { all = JSON.parse(localStorage.getItem(ROUTES_KEY) || "{}") || {}; } catch { /* leer */ }
    const k = this.pairKey(), set = new Set(all[k] || []);
    conns.forEach(c => { if (!c.vehicles.length || c.vehicles.length > 4) return; const h = hubsOf(c, dest); if (h.every(Boolean)) { const w = h.join("|"); set.delete(w); set.add(w); } });
    all[k] = [...set].slice(-5);
    try { localStorage.setItem(ROUTES_KEY, JSON.stringify(all)); } catch { /* egal */ }
    return all[k].map(w => w.split("|"));
  }

  private async fetchConns(from: string, to: string, when: Date): Promise<Conn[]> {
    const q: RouteQuery = { from, to, when, arrival: false };
    const res = await this.routes(q);
    const out: Conn[] = [];
    res.forEach(legs => { try { out.push(buildConn(legs)); } catch { /* unbrauchbar */ } });
    return out;
  }

  /** Alle Direktfahrten einer Teilstrecke im Zeitfenster; die Suche liefert nur wenige je Abfrage, deshalb wird weitergeblättert */
  private segment(from: string, to: string, start: Date, end: Date): Promise<Conn[]> {
    const key = `${from}>${to}@${Math.floor(+start / 300000)}-${Math.floor(+end / 300000)}`;
    let e = this.SEG_CACHE.get(key);
    if (e && Date.now() - e.t < 90000) return e.p;
    e = {
      t: Date.now(), p: (async () => {
        const out = new Map<string, Conn>();
        let when = start;
        try {
          for (let i = 0; i < 4; i++) {
            const direct = (await this.fetchConns(from, to, when)).filter(c => c.vehicles.length === 1);
            direct.forEach(c => out.set(trainKey(c.vehicles[0]), c));
            const latest = Math.max(0, ...direct.map(c => +c.vehicles[0].depPlan));
            if (!latest || latest >= +end || latest < +when) break;
            when = new Date(latest + 60000);
          }
          this.SEG_OK.set(key, [...out.values()]);
        } catch (err) {
          // Abfrage fehlgeschlagen: letzten vollständigen Stand weiterverwenden und beim nächsten Mal neu versuchen
          console.warn("Teilstrecke:", from, to, err);
          this.SEG_CACHE.delete(key);
          const old = this.SEG_OK.get(key);
          if (old) old.forEach(c => { const k = trainKey(c.vehicles[0]); if (!out.has(k)) out.set(k, c); });
          else this.partial = true;
        }
        return [...out.values()];
      })()
    };
    this.SEG_CACHE.set(key, e);
    return e.p;
  }
  /** Teilstrecken eines Weges ab "from" laden */
  private segments(from: string, hubs: string[], start: Date, end: Date): Promise<Conn[][]> {
    return Promise.all(hubs.map((to, i) => this.segment(i ? hubs[i - 1] : from, to, start, addMin(end, i * 45))));
  }
  /** Erreichbare Fahrten einer Teilstrecke nach den bisherigen Abschnitten (mit Fußweg), ohne Rückweg zu einem Einstieg */
  private nextOptions(legs: Leg[], list: Conn[]): Conn[] {
    const prev = legs[legs.length - 1];
    const visited = new Set(legs.filter(l => l.type !== "PEDESTRIAN").map(l => l.fromId).filter(Boolean));
    return list.map(c => this.withWalk(prev, c)).filter(c => !c.cancelled && c.depReal >= prev.arrReal && diffMin(c.depReal, prev.arrReal) <= MAX_WAIT && !c.vehicles.some(l => visited.has(l.toId)));
  }
  /** An jedem weiteren Umstieg die Fahrt mit der frühesten Ankunft anhängen; null, wenn ein Anschluss fehlt */
  private chain(legs: Leg[], segs: Conn[][]): Leg[] | null {
    for (const list of segs) {
      const best = this.nextOptions(legs, list).sort((a, b) => +a.arrReal - +b.arrReal || +b.depReal - +a.depReal)[0];
      if (!best) return null;
      legs = [...legs, ...best.legs];
    }
    return legs;
  }
  /** Teilstrecken der zuletzt genutzten Wege vorab abfragen, parallel zur Hauptsuche; segment() merkt sich die Antworten */
  private prefetchSegments(ctx: Ctx, from: string): void {
    if (this.provider.gentle) return;
    try {
      const start = ctx.mode === "start" ? ctx.first! : ctx.mode === "end" ? ctx.earliest! : ctx.at ?? ctx.now;
      const last = ctx.mode === "start" ? ctx.latest! : addMin(start, 60);
      this.waysFor([], this.destId).forEach(hubs => { this.segments(from, hubs, start, last).catch(() => { /* später erneut */ }); });
    } catch { /* Vorabruf ist optional */ }
  }
  /** Fahrten ergänzen, die in der Suche über die ganze Strecke fehlen */
  private async segmentExtras(ctx: Ctx, conns: Conn[], from: string): Promise<Conn[]> {
    if (this.provider.gentle) return [];
    const dest = this.destId;
    const start = ctx.mode === "start" ? ctx.first! : ctx.mode === "end" ? ctx.earliest! : ctx.at ?? ctx.now;
    const last = ctx.mode === "start" ? ctx.latest! : new Date(Math.max(+addMin(start, 60), ...conns.map(c => +c.depPlan)));
    const inWindow = (c: Conn) => ctx.mode === "start" ? c.depPlan >= ctx.first! && c.arrPlan <= addMin(ctx.deadline!, 15)
      : ctx.mode === "end" ? c.depPlan >= ctx.earliest! && c.depPlan <= last
      : c.depReal >= addMin(ctx.now, -1) && c.depPlan <= last;
    const have = new Set(conns.filter(c => c.vehicles.length).map(c => trainKey(c.vehicles[0])));
    const found = new Map<string, Conn>();
    const res = await Promise.allSettled(this.waysFor(conns, dest).map(async hubs => {
      const [first, ...rest] = await this.segments(from, hubs, start, last);
      first.forEach(head => {
        const key = trainKey(head.vehicles[0]);
        if (have.has(key) || head.cancelled) return;
        const legs = this.chain(head.legs, rest);
        if (!legs) return;
        const c = buildConn(legs), old = found.get(key);
        if (inWindow(c) && (!old || c.arrReal < old.arrReal || (+c.arrReal === +old.arrReal && c.vehicles.length < old.vehicles.length))) found.set(key, c);
      });
    }));
    res.forEach(r => { if (r.status === "rejected") console.warn("Teilstrecken:", r.reason); });
    return [...found.values()].sort((a, b) => +a.depPlan - +b.depPlan).slice(0, 14).map(c => { c.extra = true; return c; });
  }

  // ---------- Ausgefallene Fahrten ----------
  // Die Verbindungssuche lässt Ausfälle weg, nur die Abfahrtstafeln melden sie. Gemerkt wird je Strecke, welche
  // Linien an welchem Halt genutzt werden, damit auch ein Totalausfall einer Linie sichtbar bleibt.
  private watchAll(): Record<string, string[]> {
    if (!this.watchMem) { try { this.watchMem = JSON.parse(localStorage.getItem(WATCH_KEY) || "{}") || {}; } catch { this.watchMem = {}; } }
    return this.watchMem!;
  }
  private rememberWatch(conns: Conn[], k = this.pairKey()): void {
    const all = this.watchAll(), set = new Set(all[k] || []);
    conns.forEach(c => c.vehicles.forEach(l => { if (l.fromId) { const w = [l.fromId, l.line, l.dest, l.type].join("|"); set.delete(w); set.add(w); } }));
    all[k] = [...set].slice(-60);
    try { localStorage.setItem(WATCH_KEY, JSON.stringify(all)); } catch { /* egal */ }
  }
  private async findCancelled(ctx: Ctx, conns: Conn[], from: string): Promise<GoneEntry[]> {
    const watch = (this.watchAll()[this.pairKey()] || []).map(w => { const [stop, line, dest, type] = w.split("|"); return { stop, line, dest, type }; });
    const stops = [...new Set([this.provider.stationKey(from), ...watch.map(w => w.stop)])].filter((x): x is string => !!x).slice(0, this.provider.gentle ? 3 : 8);
    const start = ctx.mode === "start" ? ctx.first! : ctx.mode === "end" ? ctx.earliest! : ctx.at ?? ctx.now;
    const end = ctx.mode === "start" ? ctx.deadline! : new Date(Math.max(+addMin(start, 120), ...conns.map(c => +c.depPlan)));
    const offset = Math.max(0, Math.floor((+start - Date.now()) / 60000));
    const names = new Map<string | null, string>();
    conns.forEach(c => c.vehicles.forEach(l => names.set(l.fromId, l.from)));
    const res = await Promise.allSettled(stops.map(id => this.provider.departures(id, { limit: 100, offsetMinutes: offset })));
    const out = new Map<string, GoneEntry>();
    const goneKey = (stop: string, line: string, dep: number) => `${stop}|${lineKey(line)}|${Math.round(dep / 60000)}`;
    res.forEach((r, i) => {
      if (r.status !== "fulfilled") return;
      r.value.forEach(d => {
        const stop = stops[i];
        if (!d.cancelled || !watch.some(w => w.stop === stop && w.line === d.label && w.dest === d.destination)) return;
        const dep = d.planned;
        if (dep < start || dep > end) return;
        out.set(goneKey(stop, d.label, +dep), { stop, line: d.label, dest: d.destination, type: d.type, depPlan: dep, from: names.get(stop) || "", msgs: d.messages });
      });
    });
    // DB-Ausfälle (nur S-Bahn), die der Verbund nicht oder noch nicht meldet
    if (dbConf()) {
      const sStops = stops.filter(id => watch.some(w => w.stop === id && w.type === "SBAHN")).slice(0, 4);
      const dbEnd = new Date(Math.min(+end, +start + 8 * 3600000 - 60000));
      const boards = await Promise.allSettled(sStops.map(id => dbBoard("dp", [dhidOf(id) || id], start, dbEnd)));
      boards.forEach((r, i) => {
        if (r.status !== "fulfilled") { console.warn("DB-Ausfälle:", r.reason); return; }
        const idx = boardIndex(r.value, "dp"), stop = sStops[i];
        idx.list.forEach(d => {
          const dep = new Date(d.timeSchedule);
          if (!dbCancelled(d) || !(dep >= start && dep <= end)) return;
          const t = d.transport || {}, ln = lineKey((t.line && t.line.name) || t.journeyDescription || "");
          const dest = idx.names.get(((d.journeyInfo || {}).destination || {}).evaNumber);
          const w = watch.find(x => x.stop === stop && x.type === "SBAHN" && lineKey(x.line) === ln && nameMatch(dest, x.dest));
          if (!w) return;
          const key = goneKey(stop, w.line, +dep);
          // Derselbe Zug, den der Verbund mit leicht abweichender Zeit meldet: nicht doppelt aufführen
          if ([...out.values()].some(g => sameTrainSlot(g, { stop, line: w.line, dest: w.dest, depPlan: dep }))) return;
          if (!out.has(key)) out.set(key, { stop, line: w.line, dest: w.dest, type: "SBAHN", depPlan: dep, from: names.get(stop) || "", msgs: [], db: true });
        });
      });
    }
    // Haltestellennamen, die in keiner aktuellen Verbindung vorkommen, nachschlagen
    const known = [...this.settings.startStops, ...this.settings.endStops];
    out.forEach(x => { if (!x.from) x.from = (known.find(k => this.provider.stationKey(k.id) === x.stop) || { name: "" }).name; });
    return [...out.values()];
  }

  /** Hilfsfunktion für Tests und die Oberfläche */
  resetDbState(): void { resetDb(); }
}
