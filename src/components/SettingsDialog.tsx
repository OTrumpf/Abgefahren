import { useState } from "react";
import type { Stop, Theme, Trip } from "../types";
import { dbErrText, dbState } from "../lib/db";
import { dbAccess, saveDbAccess, savePrefs, tripLink, useStore } from "../lib/trips";
import { shareText } from "../lib/share";
import { daysText, stopTitle } from "../lib/format";
import { getProvider, type TransitProvider } from "../providers";
import { Dialog } from "./Dialog";
import { Icon, TripGlyph } from "./Icons";
import { QrCode } from "./QrCode";

const title = (x: Stop) => stopTitle(x.name, x.place);
type Tab = "trips" | "app" | "db" | "info";
const TABS: [Tab, string][] = [["trips", "Strecken"], ["app", "Ansicht"], ["db", "DB"], ["info", "Info"]];
const THEMES: [Theme, string][] = [["auto", "Automatisch"], ["light", "Hell"], ["dark", "Dunkel"]];
export const appUrl = () => location.origin + location.pathname;

function ShareTrip({ t }: { t: Trip }) {
  const [msg, setMsg] = useState("");
  const link = tripLink(t, appUrl());
  return (
    <div className="sharebox">
      <QrCode url={link} />
      <p className="hint">Mit der Kamera eines anderen Handys scannen. Der Code enthält Haltestellen, Tage und Zeiten, aber keine Fußwege und keinen DB-Zugang.</p>
      <button type="button" className="btn" onClick={async () => { const r = await shareText(`Strecke „${t.name}“ für Abgefahren`, link); setMsg(r === "copied" ? "Link kopiert." : r === "failed" ? "Teilen ist in diesem Browser nicht möglich." : ""); }}>Link teilen</button>
      <span className="hint" role="status">{msg}</span>
    </div>
  );
}

export function SettingsDialog({ onClose, onEdit, onAdd, onDbSaved }: { onClose: () => void; onEdit: (id: string) => void; onAdd: () => void; onDbSaved: () => void }) {
  const store = useStore();
  const active = store.trips.find(t => t.id === store.active)!;
  const [tab, setTab] = useState<Tab>("trips");
  const [shared, setShared] = useState<string | null>(null);
  const [db, setDb] = useState(() => dbAccess(active.settings));
  const [saved, setSaved] = useState(false);
  const patch = (p: Partial<typeof db>) => { setDb(x => ({ ...x, ...p })); setSaved(false); };
  const ready = db.dbProxy.trim() || (db.dbId.trim() && db.dbKey.trim());
  const dbText = !db.dbOn ? "Der Vergleich ist aus." : !ready ? "Es fehlen noch Client-ID und API-Key oder eine Proxy-Adresse." : dbState.status === "err" ? dbErrText(dbState.lastErr) : "Der Vergleich ist eingerichtet.";
  // Jeder Verbund und jede Datenquelle der gespeicherten Strecken genau einmal
  const providers = [...new Set(store.trips.map(t => getProvider(t.settings.providerId)))];
  const sources = [...new Set(providers.map(p => p.sourceNote))];
  const official = (p: TransitProvider) => <><a href={p.officialUrl} target="_blank" rel="noopener">{p.officialLabel}</a> ({p.longName})</>;

  return (
    <Dialog title="Einstellungen" onClose={onClose}>
      <div className="form sheet-form">
        <div className="seg stabs" role="tablist" aria-label="Einstellungen">
          {TABS.map(([k, n]) => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{n}</button>)}
        </div>
        <div className="sheet-body">
          {tab === "trips" && <>
            <ul className="triplist">
              {store.trips.map(t => (
                <li key={t.id}>
                  <div className="triprow">
                    <span className="tripicon"><TripGlyph icon={t.icon} size={22} /></span>
                    <div className="tripinfo"><b>{t.name}</b>
                      <span>{title(t.settings.startStops[t.settings.startIdx])} nach {title(t.settings.endStops[t.settings.endIdx])}</span>
                      <span>{daysText(t.settings.days)}, {t.settings.schoolStart} bis {t.settings.schoolEnd} Uhr, {getProvider(t.settings.providerId).name}</span></div>
                    <button type="button" className="iconbtn" aria-label={`${t.name} teilen`} aria-expanded={shared === t.id} onClick={() => setShared(shared === t.id ? null : t.id)}><Icon name="share" /></button>
                    <button type="button" className="iconbtn" aria-label={`${t.name} bearbeiten`} onClick={() => onEdit(t.id)}><Icon name="edit" /></button>
                  </div>
                  {shared === t.id && <ShareTrip t={t} />}
                </li>
              ))}
            </ul>
            <button type="button" className="addstop" onClick={onAdd}>+ Neue Strecke</button>
            <label className="chk"><input type="checkbox" checked={store.prefs.autoTrip} onChange={e => savePrefs({ autoTrip: e.target.checked })} /> Beim Öffnen die gerade passende Strecke zeigen</label>
            <p className="hint">Richtet sich nach Wochentag und Uhrzeit. Wenn du selbst eine Strecke wählst, bleibt sie mindestens eine Stunde stehen.</p>
          </>}
          {tab === "app" && <>
            <fieldset>
              <legend>Darstellung</legend>
              <div className="seg" role="group" aria-label="Darstellung">
                {THEMES.map(([k, n]) => <button key={k} type="button" aria-pressed={store.prefs.theme === k} onClick={() => savePrefs({ theme: k })}>{n}</button>)}
              </div>
            </fieldset>
            <fieldset>
              <legend>App weitergeben</legend>
              <QrCode url={appUrl()} />
              <p className="hint">{appUrl()}</p>
            </fieldset>
          </>}
          {tab === "db" && (
            <form className="form" onSubmit={e => { e.preventDefault(); saveDbAccess({ dbOn: db.dbOn, dbProxy: db.dbProxy.trim(), dbId: db.dbId.trim(), dbKey: db.dbKey.trim() }); setSaved(true); onDbSaved(); }}>
              <label className="chk"><input type="checkbox" checked={db.dbOn} onChange={e => patch({ dbOn: e.target.checked })} /> S-Bahn-Zeiten mit der Deutschen Bahn vergleichen</label>
              <p className="hint">Nutzt die kostenlose DB-Schnittstelle „OpenBoards“ (DB API Marketplace, Plan „Free“). DB-Zeiten erscheinen nur, wenn sie abweichen. Trage Client-ID und API-Key ein oder die Adresse eines eigenen Proxys. Die Angaben gelten für alle Strecken und bleiben auf diesem Gerät.</p>
              <label>DB Client-ID<input type="text" value={db.dbId} autoComplete="off" autoCapitalize="off" spellCheck={false} onChange={e => patch({ dbId: e.target.value })} /></label>
              <label>DB Client-Secret (API-Key)<input type="password" value={db.dbKey} autoComplete="off" onChange={e => patch({ dbKey: e.target.value })} /></label>
              <label>Proxy-Adresse (optional)<input type="url" value={db.dbProxy} placeholder="https://…workers.dev" autoComplete="off" autoCapitalize="off" spellCheck={false} onChange={e => patch({ dbProxy: e.target.value })} /></label>
              <p className="hint">{dbText}</p>
              <div className="btnrow"><span className="hint" role="status">{saved ? "Gespeichert." : ""}</span><button type="submit" className="btn primary">Speichern</button></div>
            </form>
          )}
          {tab === "info" && <div className="about">
            {sources.length === 1 ? <p>Quelle der Fahrplandaten: {sources[0]}.</p>
              : <><p>Quellen der Fahrplandaten:</p><ul>{sources.map(x => <li key={x}>{x}</li>)}</ul></>}
            <p>Verspätungen sind Prognosen der Verkehrsunternehmen. Ohne Echtzeitmeldung steht „Fahrplan“ dabei.</p>
            {providers.length === 1
              ? <p>Alle Angaben sind ohne Gewähr. Im Zweifel gilt die offizielle Auskunft deines Verkehrsverbundes: {official(providers[0])}.</p>
              : <><p>Alle Angaben sind ohne Gewähr. Im Zweifel gilt die offizielle Auskunft des Verkehrsverbundes, in dem du unterwegs bist:</p>
                <ul>{providers.map(p => <li key={p.id}>{official(p)}</li>)}</ul></>}
            <p><a href="#/impressum" onClick={onClose}>Impressum und Datenschutz</a></p>
            <p>Version {__APP_VERSION__}</p>
          </div>}
        </div>
      </div>
    </Dialog>
  );
}
