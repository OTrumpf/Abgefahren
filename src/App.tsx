import { useEffect, useState, useSyncExternalStore } from "react";
import { Engine, type Snapshot } from "./engine/Engine";
import { EngineContext, useEngine, useSnapshot } from "./engine/context";
import { loadSettings, saveSettings, termsOf } from "./lib/settings";
import { fmt, fmtDay, stopTitle } from "./lib/format";
import { dhidOf } from "./lib/dhid";
import { geoAllowedBefore, startGeo } from "./lib/geoloc";
import { Onboarding } from "./components/Onboarding";
import { Impressum } from "./components/Impressum";
import { SettingsDialog } from "./components/SettingsDialog";
import { Board, ConnList, Hero } from "./components/Connections";
import { Gantt } from "./components/Gantt";
import type { Settings } from "./types";

const logo = `${import.meta.env.BASE_URL}icon.svg`;

function useRoute(): string {
  const get = () => location.hash.replace(/^#\/?/, "");
  return useSyncExternalStore(fn => { addEventListener("hashchange", fn); return () => removeEventListener("hashchange", fn); }, get);
}
const goHome = () => { location.hash = "/"; };

export default function App() {
  const route = useRoute();
  const [engine, setEngine] = useState<Engine | null>(() => { const s = loadSettings(); return s ? new Engine(s) : null; });

  if (route === "impressum") return <Impressum onBack={goHome} />;
  if (!engine || route === "einfuehrung") {
    return <Onboarding initial={engine?.settings} onDone={s => {
      saveSettings(s);
      if (engine) engine.applySettings(s); else setEngine(new Engine(s));
      goHome();
    }} />;
  }
  return <EngineContext.Provider value={engine}><Main /></EngineContext.Provider>;
}

function TitlePart({ s, kind }: { s: Snapshot; kind: "start" | "end" }) {
  const engine = useEngine();
  const list = kind === "start" ? s.settings.startStops : s.settings.endStops;
  const idx = kind === "start" ? s.settings.startIdx : s.settings.endIdx;
  if (list.length < 2) return <>{stopTitle(list[0].name)}</>;
  return (
    <select className="tsel" aria-label={kind === "start" ? "Start wählen" : "Ziel wählen"} value={idx} onChange={e => engine.pickEndpoint(kind, +e.target.value)}>
      {list.map((x, i) => <option key={x.id} value={i}>{stopTitle(x.name)}</option>)}
    </select>
  );
}

function Main() {
  const engine = useEngine();
  const s = useSnapshot();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [tab, setTab] = useState<"best" | "gantt" | "all">("best");
  const terms = termsOf(s.settings.mode);
  const hin = s.dir === "hin";

  useEffect(() => { engine.start(); if (geoAllowedBefore()) startGeo(); return () => engine.stop(); }, [engine]);
  useEffect(() => { document.title = `Abgefahren – ${terms.name}`; }, [terms.name]);

  const ctx = s.ctx;
  let sub = `Live aus dem ${engine.provider.name}`;
  if (ctx?.mode === "start") sub = `${fmtDay(ctx.day!)}: Ankunft bis ${fmt(ctx.latest!)} (${terms.begin} ${fmt(ctx.deadline!)})`;
  if (ctx?.mode === "end") sub = `${fmtDay(ctx.day!)}: Abfahrt ab ${fmt(ctx.earliest!)} (${terms.end} ${fmt(ctx.end!)})`;
  const hm = (t: string) => { const [h, m] = t.split(":"); return `${+h}:${m}`; };
  const boardStop = hin ? engine.curStart : engine.curEnd;

  return (
    <div className={`wrap${s.switching ? " stale" : ""}`}>
      <header>
        <div className="brand">
          <img src={logo} alt="" width={44} height={44} />
          <div>
            <h1 className="title">
              <TitlePart s={s} kind={hin ? "start" : "end"} />
              <span aria-hidden="true">→</span>
              <TitlePart s={s} kind={hin ? "end" : "start"} />
            </h1>
            <div className="sub">{sub}</div>
          </div>
        </div>
      </header>

      <div className="controls">
        <div className="dirrow">
          <div className="seg" role="group" aria-label="Richtung">
            {(["hin", "rueck"] as const).map(d => (
              <button key={d} type="button" aria-pressed={s.dir === d} className={s.dir === d && s.loading ? "busy" : undefined} onClick={() => engine.setDir(d)}>{d === "hin" ? terms.hin : terms.rueck}</button>
            ))}
          </div>
          <button className="gear" type="button" aria-label="Einstellungen" title="Einstellungen" onClick={() => setSettingsOpen(true)}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" /></svg>
          </button>
        </div>
        <div className="seg" role="group" aria-label="Zeitpunkt">
          <button type="button" aria-pressed={s.when === "now"} className={s.when === "now" && s.loading ? "busy" : undefined} onClick={() => engine.setWhen("now")}>Jetzt</button>
          <button type="button" aria-pressed={s.when === "start"} className={s.when === "start" && s.loading ? "busy" : undefined} onClick={() => engine.setWhen("start")}>{terms.begin} {hm(s.settings.schoolStart)}</button>
          <button type="button" aria-pressed={s.when === "end"} className={s.when === "end" && s.loading ? "busy" : undefined} onClick={() => engine.setWhen("end")}>{terms.end} {hm(s.settings.schoolEnd)}</button>
        </div>
        <div className="status">
          <span className={`dot${s.status.kind === "load" ? " load" : s.status.kind === "err" ? " err" : ""}`} />
          <span>{s.status.text}</span><span style={{ flex: 1 }} />
          <button className="icon" type="button" onClick={() => engine.reload()}>Aktualisieren</button>
        </div>
      </div>

      <div className="tabs" role="tablist" aria-label="Ansicht">
        {([["best", "Beste Verbindung"], ["gantt", "Zeitplan"], ["all", "Alle Verbindungen"]] as const).map(([k, n]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{n}</button>
        ))}
      </div>

      {tab === "best" && <div className="tabpanel" role="tabpanel"><Hero v={s.selView} ctx={ctx} nav={s.nav} error={s.error} /></div>}
      {tab === "gantt" && (
        <div className="tabpanel" role="tabpanel">
          <section>
            <h2 style={{ marginBottom: 8 }}>Alle Verbindungen im Zeitstrahl</h2>
            {ctx ? <Gantt conns={s.shown} best={s.shownBest} ctx={ctx} mode={s.settings.mode} viewKey={s.viewKey} /> : <div className="gantt"><div className="empty">…</div></div>}
          </section>
        </div>
      )}
      {tab === "all" && (
        <div className="tabpanel" role="tabpanel">
          <section>
            <h2 style={{ marginBottom: 8 }}>Verbindungen und Umstiege</h2>
            {ctx ? <ConnList views={s.views} best={s.best} ctx={ctx} cancelled={s.cancelled} /> : <div className="list" />}
          </section>
          <Board title={`Live-Abfahrten ${boardStop.name}`} board={s.board} cancelled={s.cancelled} stopId={dhidOf(boardStop.id) || boardStop.id} />
        </div>
      )}

      <footer className="sitefoot">
        <a href="#/impressum">Impressum</a>
        <button type="button" className="linkbtn" onClick={() => setSettingsOpen(true)}>Einstellungen</button>
        <span>Daten: {engine.provider.name}{s.settings.dbOn ? " + DB" : ""} · Angaben ohne Gewähr</span>
      </footer>

      <SettingsDialog open={settingsOpen} settings={s.settings} curStart={engine.curStart} curEnd={engine.curEnd}
        onClose={() => setSettingsOpen(false)}
        onSave={(v: Settings) => { setSettingsOpen(false); engine.applySettings(v); }} />
    </div>
  );
}
