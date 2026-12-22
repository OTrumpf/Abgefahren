import { beforeEach, describe, expect, it, vi } from "vitest";
import { boardIndex, configureDb, connDbDiffers, dbBoard, dbCancelled, dbCompare, dbConf, dbDiffText, dbDone, dbErrText, dbFor, dbMatch, dbState, legCancelled, legDone, lineKey, nameMatch, normName, resetDb, sameTrainSlot } from "./db";
import { buildConn } from "./conn";
import { leg, min } from "../test/leg";

const board = (deps: any[], stopPlaces: any[] = []) => ({ stopPlaces, departures: deps, arrivals: deps });
const sp = [{ evaNumber: 1, localizedNames: [{ language: "deu", name: "Dachau Bahnhof" }], ifopt: "de:09174:1:1" }, { evaNumber: 2, localizedNames: [{ language: "deu", name: "Altomünster" }] }];
const entry = (o: any = {}) => ({ evaNumber: 1, timeSchedule: min(10).toISOString(), time: min(10).toISOString(), timeType: "PREVIEW", transport: { line: { name: "S2" } }, journeyInfo: { destination: { evaNumber: 2 } }, ...o });
const sbahn = (o: any = {}) => leg("S2", "SBAHN", 10, 30, { from: "Dachau Bahnhof", to: "Altomünster", fromId: "de:09174:1", toId: "de:09174:2", dest: "Altomünster", ...o });

beforeEach(() => { resetDb(); configureDb({ dbOn: false, dbProxy: "", dbId: "", dbKey: "" }); });

describe("Namen und Linien", () => {
  it("normName entfernt Bahnhof, Klammern, Umlaut-Akzente und Sonderzeichen", () => {
    expect(normName("Dachau Bahnhof")).toBe("dachau");
    expect(normName("München Hbf")).toBe("munchen");
    expect(normName("Dachau (S) Bf.")).toBe("dachau");
  });
  it("nameMatch ist ein Präfix-Vergleich und lehnt Leeres ab", () => {
    expect(nameMatch("Dachau Bahnhof", "Dachau")).toBe(true);
    expect(nameMatch("Dachau", "Karlsfeld")).toBe(false);
    expect(nameMatch("", "x")).toBe(false);
  });
  it("lineKey ignoriert das S-Präfix vor Ziffern", () => {
    expect(lineKey("S2")).toBe("2");
    expect(lineKey("s 2")).toBe("2");
    expect(lineKey("RB16")).toBe("RB16");
    expect(lineKey(undefined)).toBe("");
  });
});

describe("dbConf", () => {
  it("ist aus, solange der Abgleich nicht aktiviert ist", () => {
    expect(dbConf()).toBeNull();
  });
  it("braucht Proxy oder Client-ID mit Schlüssel", () => {
    configureDb({ dbOn: true, dbProxy: "", dbId: "id", dbKey: "" });
    expect(dbConf()).toBeNull();
    configureDb({ dbOn: true, dbProxy: "", dbId: " id ", dbKey: " key " });
    expect(dbConf()).toMatchObject({ base: expect.stringContaining("open-boards/v1"), headers: { "DB-Client-ID": "id", "DB-Api-Key": "key" } });
  });
  it("nutzt einen Proxy ohne Schlüssel und entfernt den Schrägstrich am Ende", () => {
    configureDb({ dbOn: true, dbProxy: "https://p.example/", dbId: "", dbKey: "" });
    expect(dbConf()!.base).toBe("https://p.example");
  });
});

describe("boardIndex und dbMatch", () => {
  it("indexiert Namen und DHIDs", () => {
    const idx = boardIndex(board([entry()], sp), "dp");
    expect(idx.names.get(1)).toBe("Dachau Bahnhof");
    expect(idx.ifopt.get(1)).toBe("de:09174:1");
    expect(idx.list).toHaveLength(1);
    expect(boardIndex(null, "ar").list).toEqual([]);
  });
  it("findet Abfahrt mit gleicher Linie und Sollzeit", () => {
    const m = dbMatch(boardIndex(board([entry({ time: min(14).toISOString() })], sp), "dp"), sbahn(), "dp")!;
    expect(m.plan).toEqual(min(10));
    expect(m.real).toEqual(min(14));
    expect(m.cancelled).toBe(false);
    expect(m.done).toBe(false);
  });
  it("kein Treffer bei anderer Linie oder Zeit", () => {
    expect(dbMatch(boardIndex(board([entry({ transport: { line: { name: "S3" } } })], sp), "dp"), sbahn(), "dp")).toBeNull();
    expect(dbMatch(boardIndex(board([entry({ timeSchedule: min(11).toISOString() })], sp), "dp"), sbahn(), "dp")).toBeNull();
  });
  it("trennt mehrere Treffer nach Haltestelle und Fahrtrichtung", () => {
    const wrongStop = entry({ evaNumber: 2, time: min(20).toISOString() });
    const wrongDir = entry({ time: min(30).toISOString(), journeyInfo: { destination: { evaNumber: 1 } } });
    const good = entry({ time: min(12).toISOString() });
    const m = dbMatch(boardIndex(board([wrongStop, wrongDir, good], sp), "dp"), sbahn(), "dp")!;
    expect(m.real).toEqual(min(12));
  });
  it("erkennt Ausfall und tatsächlich erfolgte Fahrt", () => {
    expect(dbCancelled({ cancelled: true })).toBe(true);
    expect(dbCancelled({ journeyInfo: { journeyCancelled: true } })).toBe(true);
    expect(dbCancelled({ timeType: "CANCELLED" })).toBe(true);
    expect(dbCancelled({})).toBe(false);
    const m = dbMatch(boardIndex(board([entry({ timeType: "REAL" })], sp), "dp"), sbahn(), "dp")!;
    expect(m.done).toBe(true);
  });
});

describe("dbBoard und dbCompare (Netz gemockt)", () => {
  beforeEach(() => configureDb({ dbOn: true, dbProxy: "https://p.example", dbId: "", dbKey: "" }));
  const okResp = (b: unknown) => new Response(JSON.stringify(b), { status: 200 });

  it("schickt POST mit DHIDs und cached 50 s", async () => {
    const f = vi.spyOn(globalThis, "fetch").mockImplementation(async () => okResp(board([])));
    const from = min(0), to = min(60);
    await dbBoard("dp", ["de:09174:1"], from, to);
    await dbBoard("dp", ["de:09174:1"], from, to);
    expect(f).toHaveBeenCalledTimes(1);
    const [url, init] = f.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://p.example/departures");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string).stopPlaceOrStation).toEqual({ dhids: ["de:09174:1"] });
  });
  it("mehrere DHIDs ohne Erweiterung auf den Umsteigebereich", async () => {
    const f = vi.spyOn(globalThis, "fetch").mockImplementation(async () => okResp(board([])));
    await dbBoard("ar", ["de:09174:1", "de:09174:2"], min(0), min(60));
    expect(JSON.parse((f.mock.calls[0][1] as RequestInit).body as string).stopPlaceOrStation).toEqual({ dhids: ["de:09174:1", "de:09174:2"], boardConfigurations: ["NONE"] });
  });
  it("404 heißt: nichts gefunden (null)", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("", { status: 404 }));
    expect(await dbBoard("dp", ["de:09174:1"], min(0), min(60))).toBeNull();
  });
  it("Fehler tragen Status und Meldung und werden nicht zwischengespeichert", async () => {
    const f = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(JSON.stringify({ title: "Kein Zugang" }), { status: 403 }));
    await expect(dbBoard("dp", ["de:09174:9"], min(0), min(60))).rejects.toMatchObject({ status: 403, detail: "Kein Zugang" });
    await expect(dbBoard("dp", ["de:09174:9"], min(0), min(60))).rejects.toBeDefined();
    expect(f).toHaveBeenCalledTimes(2);
  });

  it("dbCompare gleicht S-Bahn-Abschnitte ab und meldet Änderungen", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (u) => okResp(board(String(u).endsWith("departures") ? [entry({ time: min(15).toISOString() })] : [entry({ timeSchedule: min(30).toISOString(), time: min(36).toISOString(), journeyInfo: { origin: { evaNumber: 1 } }, evaNumber: 2 })], sp)));
    const c = buildConn([sbahn()]);
    expect(await dbCompare([c])).toBe(true);
    expect(dbState.status).toBe("ok");
    expect(dbFor(c.legs[0], "dp")!.real).toEqual(min(15));
    expect(connDbDiffers(c)).toBe(true);
    expect(await dbCompare([c])).toBe(false);   // gleiche Antwort: keine Änderung
  });
  it("gleiche angezeigte Minute (nur Sekunden verschieden) gilt nicht als Abweichung", () => {
    const base = new Date("2026-12-18T07:17:00");
    const e = { plan: base, real: new Date(+base + 50000), cancelled: false, done: false };
    expect(dbDiffText(e, base, false, d => d.toISOString())).toBeNull();
    const e2 = { ...e, real: new Date(+base + 60000) };
    expect(dbDiffText(e2, base, false, () => "07:18")).toBe("DB 07:18");
  });
  it("dbCompare setzt den Status auf err, wenn alle Abfragen scheitern", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("blockiert"));
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await dbCompare([buildConn([sbahn()])]);
    expect(dbState.status).toBe("err");
    expect(dbState.lastErr).toBeInstanceOf(TypeError);
  });
  it("ohne S-Bahn-Abschnitte keine Abfrage", async () => {
    const f = vi.spyOn(globalThis, "fetch");
    expect(await dbCompare([buildConn([leg("708", "BUS", 0, 10)])])).toBe(false);
    expect(f).not.toHaveBeenCalled();
    expect(dbState.status).toBe("ok");
  });
});

describe("Auswertung der DB-Daten", () => {
  const withDb = (l: ReturnType<typeof sbahn>, kind: "dp" | "ar", e: any) => {
    configureDb({ dbOn: true, dbProxy: "https://p.example", dbId: "", dbKey: "" });
    dbState.res.set(kind === "dp" ? `dp|${l.line}|${l.from}|${+l.depPlan}` : `ar|${l.line}|${l.to}|${+l.arrPlan}`, e);
  };
  it("dbFor ist leer, solange der Abgleich aus ist", () => {
    expect(dbFor(sbahn(), "dp")).toBeNull();
  });
  it("legCancelled berücksichtigt Verbund und DB (nur S-Bahn)", () => {
    const l = sbahn();
    expect(legCancelled(l)).toBe(false);
    withDb(l, "dp", { plan: min(10), real: min(10), cancelled: true, done: false });
    expect(legCancelled(l)).toBe(true);
    expect(legCancelled(leg("708", "BUS", 0, 10, { cancelled: true }))).toBe(true);
  });
  it("dbDone und legDone bevorzugen die DB-Meldung", () => {
    const l = sbahn();
    withDb(l, "dp", { plan: min(10), real: min(11), cancelled: false, done: true });
    expect(dbDone(l, "dp")).toEqual(min(11));
    expect(legDone(l, "dp", +min(5))).toEqual({ t: min(11), db: true });
    expect(dbDone(leg("708", "BUS", 0, 10), "dp")).toBeNull();
  });
  it("dbDiffText nur bei Abweichung", () => {
    const f = (d: Date) => "T" + d.getTime();
    expect(dbDiffText(null, min(10), false, f)).toBeNull();
    expect(dbDiffText({ plan: min(10), real: min(10), cancelled: false, done: false }, min(10), false, f)).toBeNull();
    expect(dbDiffText({ plan: min(10), real: min(12), cancelled: false, done: false }, min(10), false, f)).toBe("DB " + f(min(12)));
    expect(dbDiffText({ plan: min(10), real: min(10), cancelled: true, done: false }, min(10), false, f)).toBe("DB fällt aus");
    expect(dbDiffText({ plan: min(10), real: min(10), cancelled: true, done: false }, min(10), true, f)).toBeNull();
  });
  it("Fehlertexte nach Status", () => {
    expect(dbErrText(Object.assign(new Error(), { status: 401 }))).toContain("lehnt den Zugang ab");
    expect(dbErrText(Object.assign(new Error(), { status: 429 }))).toContain("zu viele Anfragen");
    expect(dbErrText(Object.assign(new Error(), { status: 500, detail: "kaputt" }))).toContain("HTTP 500 (kaputt)");
    expect(dbErrText(Object.assign(new Error(), { name: "AbortError" }))).toContain("nicht rechtzeitig");
    expect(dbErrText(null)).toContain("Proxy");
  });
});

describe("sameTrainSlot", () => {
  const t = (h: number, m: number) => new Date(2026, 11, 22, h, m);
  const base = { stop: "de:09174:6800", line: "S2", dest: "Altomünster" };
  it("erkennt denselben Zug bei 3 min Zeitunterschied", () => {
    expect(sameTrainSlot({ ...base, depPlan: t(7, 4) }, { ...base, depPlan: t(7, 7) })).toBe(true);
  });
  it("trennt andere Richtung und Takt", () => {
    expect(sameTrainSlot({ ...base, depPlan: t(7, 4) }, { ...base, dest: "Petershausen", depPlan: t(7, 12) })).toBe(false);
    expect(sameTrainSlot({ ...base, depPlan: t(7, 4) }, { ...base, depPlan: t(7, 34) })).toBe(false);
  });
});
