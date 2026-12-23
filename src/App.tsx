import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { Engine, type Snapshot } from "./engine/Engine";
import { EngineContext, useEngine, useSnapshot } from "./engine/context";
import { isFlexible, termsOf } from "./lib/settings";
import { activeTrip, applyTheme, autoSelect, dbAccess, makeTrip, putTrip, removeTrip, selectTrip, useStore } from "./lib/trips";
import { SLIDER_STEPS, stepOffset } from "./lib/slider";
import { stopTitle } from "./lib/format";
import { geoAllowedBefore, startGeo } from "./lib/geoloc";
import { Onboarding } from "./components/Onboarding";
import { Impressum } from "./components/Impressum";
import { UpdateBanner } from "./components/UpdateBanner";
import { SettingsDialog } from "./components/SettingsDialog";
import { Board, ConnList, Hero } from "./components/Connections";
import { Gantt } from "./components/Gantt";
import { TripBar } from "./components/TripBar";
import { TripEditor } from "./components/TripEditor";
import { ImportTrip } from "./components/ImportTrip";
import { ImportTermin } from "./components/ImportTermin";
import { Icon } from "./components/Icons";
import type { Trip } from "./types";

const logo = `${import.meta.env.BASE_URL}icon.svg`;

function useRoute(): string {
  const get = () => location.hash.replace(/^#\/?/, "");
  return useSyncExternalStore(fn => { addEventListener("hashchange", fn); return () => removeEventListener("hashchange", fn); }, get);
}
const goHome = () => { location.hash = "/"; };

/** Engine zur aktiven Strecke; beim Öffnen wird die gerade passende Strecke gewählt */
function firstEngine(): Engine | null {
  autoSelect();
  const t = activeTrip();
  return t && new Engine(t.settings);
}

export default function App() {
  const route = useRoute();
  const [engine, setEngine] = useState<Engine | null>(firstEngine);
  const { theme } = useStore().prefs;
  useLayoutEffect(() => applyTheme(theme), [theme]);

  const accept = (t: Trip) => {
    putTrip(t);
    if (engine) engine.switchTrip(t.settings); else setEngine(new Engine(t.settings));
    goHome();
  };
  let page;
  if (route === "impressum") page = <Impressum onBack={goHome} />;
  else if (route.startsWith("strecke/")) page = <ImportTrip key={route} onAccept={accept} onCancel={goHome} />;
  else if (route === "termin" || route.startsWith("termin/")) page = <ImportTermin key={route} onAccept={accept} onCancel={goHome} />;
  else if (route === "einfuehrung" && engine) {
    // Einführung mit den gespeicherten Angaben der aktiven Strecke; am Ende wird genau diese Strecke aktualisiert
    const cur = activeTrip()!;
    page = <Onboarding key="again" initial={cur.settings} onCancel={goHome} onDone={s => accept(makeTrip({ ...s, ...dbAccess(cur.settings) }, cur.name, cur.icon, cur.id))} />;
  }
  else if (!engine) page = <Onboarding onDone={s => accept(makeTrip(s))} />;
  else page = <EngineContext.Provider value={engine}><Main /></EngineContext.Provider>;
  return <><UpdateBanner />{page}</>;
}

function TitlePart({ s, kind }: { s: Snapshot; kind: "start" | "end" }) {
  const engine = useEngine();
  const list = kind === "start" ? s.settings.startStops : s.settings.endStops;
  const idx = kind === "start" ? s.settings.startIdx : s.settings.endIdx;
  if (list.length < 2) return <span className="dotrow"><span className="tsel">{stopTitle(list[0].name, list[0].place)}</span></span>;
  return (
    <span className="dotrow"><select className="tsel" aria-label={kind === "start" ? "Start wählen" : "Ziel wählen"} value={idx} onChange={e => engine.pickEndpoint(kind, +e.target.value)}>
      {list.map((x, i) => <option key={x.id} value={i}>{stopTitle(x.name, x.place)}</option>)}
    </select></span>
  );
}

/** Regler für die Abfahrtszeit bei „Unregelmäßig“: links jetzt, danach volle 5 Minuten; Verbindungen laden nach kurzer Ruhe */
function DepartureSlider({ offset, onCommit }: { offset: number; onCommit: (min: number) => void }) {
  const [step, setStep] = useState(0);
  const timer = useRef<number>(0);
  useEffect(() => { if (offset === 0) setStep(0); }, [offset]);
  useEffect(() => () => clearTimeout(timer.current), []);
  const change = (n: number) => { setStep(n); clearTimeout(timer.current); timer.current = window.setTimeout(() => onCommit(stepOffset(n)), 400); };
  const at = new Date(Date.now() + stepOffset(step) * 60000);
  const label = step === 0 ? "jetzt" : `${at.getHours()}:${String(at.getMinutes()).padStart(2, "0")} Uhr`;
  return (
    <div className="depslider">
      <label htmlFor="dep-slider">Abfahrt ab <b>{label}</b></label>
      <input id="dep-slider" type="range" min={0} max={SLIDER_STEPS} step={1} value={step} aria-valuetext={label} onChange={e => change(+e.target.value)} />
    </div>
  );
}

const TABS = [["best", "Verbindung", "route"], ["gantt", "Zeitplan", "timeline"], ["all", "Alle Fahrten", "list"]] as const;
type Tab = (typeof TABS)[number][0];

function Main() {
  const engine = useEngine();
  const s = useSnapshot();
  const store = useStore();
  const trip = store.trips.find(t => t.id === store.active)!;
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [edit, setEdit] = useState<{ trip: Trip | null } | null>(null);
  const [tab, setTab] = useState<Tab>("best");
  const terms = termsOf(s.settings.mode);
  const hin = s.dir === "hin";

  useEffect(() => { engine.start(); if (geoAllowedBefore()) startGeo(); return () => engine.stop(); }, [engine]);
  useEffect(() => { document.title = `${trip.name} – Abgefahren`; }, [trip.name]);

  const go = (t: Trip) => { engine.switchTrip(t.settings); setTab("best"); };
  const choose = (id: string) => {
    if (id === store.active) { setEdit({ trip }); return; }
    selectTrip(id); go(activeTrip()!);
  };
  const ctx = s.ctx;
  const hm = (t: string) => { const [h, m] = t.split(":"); return `${+h}:${m}`; };
  const boardStop = hin ? engine.curStart : engine.curEnd;
  const src = engine.provider.attribution;

  return (
    <div className={`wrap${s.switching ? " stale" : s.fromCache ? " unchecked" : ""}`}>
      <header className="top">
        <img src={logo} alt="Abgefahren" width={36} height={36} />
        <TripBar trips={store.trips} active={store.active} onSelect={choose} onAdd={() => setEdit({ trip: null })} onTermin={() => { location.hash = "/termin"; }} />
        <button className="iconbtn" type="button" aria-label="Einstellungen" onClick={() => setSettingsOpen(true)}><Icon name="gear" size={22} /></button>
      </header>

      <div className="routehead">
        <h1 className="title">
          <TitlePart s={s} kind={hin ? "start" : "end"} />
          <TitlePart s={s} kind={hin ? "end" : "start"} />
        </h1>
        <button className="iconbtn" type="button" aria-label={`Strecke „${trip.name}“ bearbeiten`} onClick={() => setEdit({ trip })}><Icon name="edit" /></button>
      </div>

      <div className="controls">
        <div className="seg" role="group" aria-label="Richtung">
          {(["hin", "rueck"] as const).map(d => (
            <button key={d} type="button" aria-pressed={s.dir === d} onClick={() => engine.setDir(d)}>{d === "hin" ? terms.hin : terms.rueck}</button>
          ))}
        </div>
        {isFlexible(s.settings.mode) ? <div className="whenrow">
          <div className="seg when" role="group" aria-label="Zeitpunkt">
            <button type="button" aria-pressed={s.offset === 0} onClick={() => engine.setOffset(0)}><b>Jetzt</b><small>Nächste Fahrt</small></button>
          </div>
          <DepartureSlider offset={s.offset} onCommit={m => engine.setOffset(m)} />
        </div> : <div className="seg when" role="group" aria-label="Zeitpunkt">
          <button type="button" aria-pressed={s.when === "now"} onClick={() => engine.setWhen("now")}><b>Jetzt</b><small>Nächste Fahrt</small></button>
          <button type="button" aria-pressed={s.when === "start"} onClick={() => engine.setWhen("start")}><b>{hm(s.settings.schoolStart)}</b><small>{terms.begin}</small></button>
          <button type="button" aria-pressed={s.when === "end"} onClick={() => engine.setWhen("end")}><b>{hm(s.settings.schoolEnd)}</b><small>{terms.end}</small></button>
        </div>}
        <div className="status">
          <span className={`dot${s.status.kind === "load" ? " load" : s.status.kind === "err" ? " err" : ""}`} />
          <span className="statustext">{s.status.text}</span>
          <button className={`iconbtn small${s.loading ? " spin" : ""}`} type="button" aria-label="Aktualisieren" onClick={() => engine.reload()}><Icon name="refresh" size={18} /></button>
        </div>
      </div>

      <nav className="tabs" role="tablist" aria-label="Ansicht">
        {TABS.map(([k, n, icon]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => { setTab(k); scrollTo({ top: 0 }); }}>
            <Icon name={icon} size={22} /><span>{n}</span>
            {k === "all" && s.cancelled.length > 0 && <em aria-label={`${s.cancelled.length} Ausfälle`}>{s.cancelled.length}</em>}
          </button>
        ))}
      </nav>

      <main className="tabpanel" role="tabpanel">
        {tab === "best" && <Hero v={s.selView} ctx={ctx} nav={s.nav} error={s.error} unchecked={s.fromCache} />}
        {tab === "gantt" && (ctx ? <Gantt conns={s.shown} best={s.shownBest} ctx={ctx} mode={s.settings.mode} viewKey={s.viewKey} /> : <p className="empty">Verbindungen werden geladen …</p>)}
        {tab === "all" && <>
          {ctx ? <ConnList views={s.views} best={s.best} ctx={ctx} cancelled={s.cancelled} /> : <p className="empty">Verbindungen werden geladen …</p>}
          <Board title={`Abfahrten ${stopTitle(boardStop.name, boardStop.place)}`} board={s.board} cancelled={s.cancelled} stopId={engine.provider.stationKey(boardStop.id) || boardStop.id} />
        </>}
      </main>

      <footer className="sitefoot">
        <span>Daten: {src ? <a href={src.url} target="_blank" rel="noopener">{src.label}</a> : engine.provider.name}{s.settings.dbOn ? " und DB" : ""}, ohne Gewähr</span>
        <a href="#/impressum">Impressum</a>
      </footer>

      {settingsOpen && <SettingsDialog onClose={() => setSettingsOpen(false)}
        onEdit={id => { setSettingsOpen(false); setEdit({ trip: store.trips.find(t => t.id === id)! }); }}
        onAdd={() => { setSettingsOpen(false); setEdit({ trip: null }); }}
        onDbSaved={() => engine.applySettings(activeTrip()!.settings, false)} />}
      {edit && <TripEditor key={edit.trip?.id ?? "neu"} trip={edit.trip} base={s.settings} canDelete={store.trips.length > 1} onClose={() => setEdit(null)}
        onSave={t => { setEdit(null); putTrip(t); go(t); }}
        onDelete={() => { setEdit(null); removeTrip(edit.trip!.id); go(activeTrip()!); }} />}
    </div>
  );
}
