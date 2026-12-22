import { useState } from "react";
import type { Stop, Theme, Trip } from "../types";
import { dbErrText, dbState } from "../lib/db";
import { dbAccess, moveTrip, removeTrips, saveDbAccess, savePrefs, tripLink, useStore } from "../lib/trips";
import { copyText, shareText } from "../lib/share";
import { shortcutFileUrl, shortcutImportUrl } from "../lib/termin";
import { VIEW360 } from "../lib/view360";
import { daysText, stopTitle } from "../lib/format";
import { getProvider, type TransitProvider } from "../providers";
import { Dialog } from "./Dialog";
import { Icon, TripGlyph } from "./Icons";
import { NO_PM } from "../lib/nopm";
import { QrCode } from "./QrCode";
import { GripButton, SortableList } from "./SortableList";

const title = (x: Stop) => stopTitle(x.name, x.place);
type Tab = "trips" | "app" | "db" | "info";
const TABS: [Tab, string][] = [["trips", "Strecken"], ["app", "Ansicht"], ["db", "Deutsche Bahn"], ["info", "Info/App teilen"]];
const THEMES: [Theme, string][] = [["auto", "Automatisch"], ["light", "Hell"], ["dark", "Dunkel"]];
export const appUrl = () => location.origin + location.pathname;
/** DB API Marketplace, Produkt „OpenBoards“: dort beantragt man Client-ID und API-Key */
export const DB_MARKETPLACE_URL = "https://developers.deutschebahn.com/db-api-marketplace/apis/product/open-boards";

function CopyUrl({ url }: { url: string }) {
  const [msg, setMsg] = useState("");
  return (
    <div className="copyrow">
      <input type="text" readOnly {...NO_PM} value={url} aria-label="Adresse der App" onFocus={e => e.currentTarget.select()} />
      <button type="button" className="btn" onClick={async () => setMsg(await copyText(url) ? "Kopiert." : "Kopieren nicht möglich. Markiere die Adresse von Hand.")}>Kopieren</button>
      <span className="hint" role="status">{msg}</span>
    </div>
  );
}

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
  // Auswahl-Modus: Strecken markieren und gemeinsam bearbeiten (derzeit: löschen)
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [sureDel, setSureDel] = useState(false);
  const stopSelecting = () => { setSelecting(false); setPicked([]); setSureDel(false); };
  const togglePick = (id: string) => { setPicked(p => p.includes(id) ? p.filter(x => x !== id) : [...p, id]); setSureDel(false); };
  const allPicked = picked.length === store.trips.length;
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
            <div className="selbar">
              {selecting
                ? <>
                  <button type="button" className="btn" onClick={() => { setPicked(allPicked ? [] : store.trips.map(t => t.id)); setSureDel(false); }}>{allPicked ? "Keine" : "Alle"}</button>
                  <span className="hint" role="status">{picked.length} von {store.trips.length} ausgewählt</span>
                  <button type="button" className="btn" onClick={stopSelecting}>Fertig</button>
                </>
                : <>
                  <span className="hint">Mit dem Griff links verschiebst du die Reihenfolge.</span>
                  {store.trips.length > 1 && <button type="button" className="btn" onClick={() => setSelecting(true)}>Auswahl</button>}
                </>}
            </div>
            {selecting
              ? <ul className="triplist" aria-label="Strecken auswählen">
                {store.trips.map(t => (
                  <li key={t.id} className={picked.includes(t.id) ? "picked" : undefined}>
                    <label className="triprow pickrow">
                      <input type="checkbox" checked={picked.includes(t.id)} onChange={() => togglePick(t.id)} aria-label={`${t.name} auswählen`} />
                      <span className="tripicon"><TripGlyph icon={t.icon} size={22} /></span>
                      <span className="tripinfo"><b>{t.name}</b>
                        <span>{title(t.settings.startStops[t.settings.startIdx])} nach {title(t.settings.endStops[t.settings.endIdx])}</span>
                        <span>{daysText(t.settings.days)}, {t.settings.schoolStart} bis {t.settings.schoolEnd} Uhr, {getProvider(t.settings.providerId).name}</span></span>
                    </label>
                  </li>
                ))}
              </ul>
              : <SortableList className="triplist" label="Strecken, Reihenfolge ändern" items={store.trips} getKey={t => t.id} onMove={moveTrip}
                renderItem={(t, _i, handle) => (
                  <>
                    <div className="triprow">
                      {store.trips.length > 1 && <GripButton handle={handle} label={t.name} />}
                      <span className="tripicon"><TripGlyph icon={t.icon} size={22} /></span>
                      <div className="tripinfo"><b>{t.name}</b>
                        <span>{title(t.settings.startStops[t.settings.startIdx])} nach {title(t.settings.endStops[t.settings.endIdx])}</span>
                        <span>{daysText(t.settings.days)}, {t.settings.schoolStart} bis {t.settings.schoolEnd} Uhr, {getProvider(t.settings.providerId).name}</span></div>
                      <button type="button" className="iconbtn" aria-label={`${t.name} teilen`} aria-expanded={shared === t.id} onClick={() => setShared(shared === t.id ? null : t.id)}><Icon name="share" /></button>
                      <button type="button" className="iconbtn" aria-label={`${t.name} bearbeiten`} onClick={() => onEdit(t.id)}><Icon name="edit" /></button>
                    </div>
                    {shared === t.id && <ShareTrip t={t} />}
                  </>
                )} />}
            {selecting
              ? (sureDel
                ? <div className="danger"><span>{picked.length === 1 ? "Diese Strecke" : `Diese ${picked.length} Strecken`} wirklich löschen?</span>
                  <button type="button" className="btn bad" onClick={() => { removeTrips(picked); stopSelecting(); }}>Löschen</button>
                  <button type="button" className="btn" onClick={() => setSureDel(false)}>Behalten</button></div>
                : <>
                  <button type="button" className={`btn delbtn${picked.length ? " bad" : ""}`} disabled={!picked.length || allPicked} onClick={() => setSureDel(true)}>{picked.length ? (picked.length === 1 ? "1 Strecke löschen" : `${picked.length} Strecken löschen`) : "Strecken zum Löschen auswählen"}</button>
                  {allPicked && <p className="hint">Mindestens eine Strecke muss bleiben.</p>}
                </>)
              : <button type="button" className="addstop" onClick={onAdd}>+ Neue Strecke</button>}
            {!selecting && <>
              <label className="chk"><input type="checkbox" checked={store.prefs.autoTrip} onChange={e => savePrefs({ autoTrip: e.target.checked })} /> Beim Öffnen die gerade passende Strecke zeigen</label>
              <p className="hint">Richtet sich nach Wochentag und Uhrzeit. Wenn du selbst eine Strecke wählst, bleibt sie mindestens eine Stunde stehen.</p>
            </>}
          </>}
          {tab === "app" && <>
            <fieldset>
              <legend>Darstellung</legend>
              <div className="seg" role="group" aria-label="Darstellung">
                {THEMES.map(([k, n]) => <button key={k} type="button" aria-pressed={store.prefs.theme === k} onClick={() => savePrefs({ theme: k })}>{n}</button>)}
              </div>
            </fieldset>
            <fieldset>
              <legend>360°-Ansicht</legend>
              <div className="seg" role="group" aria-label="360°-Ansicht">
                {VIEW360.map(([k, n]) => <button key={k} type="button" aria-pressed={store.prefs.view360 === k} onClick={() => savePrefs({ view360: k })}>{n}</button>)}
              </div>
              <p className="hint">Zeigt bei Start, Umstiegen und Ziel einen Link „360°“. Erst wenn du ihn antippst, öffnet sich der gewählte Dienst am Standort der Haltestelle, bis dahin wird nichts von dort geladen. Die Abdeckung ist je nach Ort verschieden, der Blick kann auch auf der Straße statt am Bahnsteig beginnen.</p>
            </fieldset>
          </>}
          {tab === "db" && (
            <form className="form" id="db-login" name="db-login" method="post" action="#" onSubmit={e => { e.preventDefault(); saveDbAccess({ dbOn: db.dbOn, dbProxy: db.dbProxy.trim(), dbId: db.dbId.trim(), dbKey: db.dbKey.trim() }); setSaved(true); onDbSaved(); }}>
              <label className="chk"><input type="checkbox" name="db-on" {...NO_PM} checked={db.dbOn} onChange={e => patch({ dbOn: e.target.checked })} /> S-Bahn-Zeiten mit der Deutschen Bahn vergleichen</label>
              <p className="hint">Nutzt die kostenlose DB-Schnittstelle „OpenBoards“ (DB API Marketplace, Plan „Free“). DB-Zeiten erscheinen nur, wenn sie abweichen. Trage Client-ID und API-Key ein oder die Adresse eines eigenen Proxys. Die Angaben gelten für alle Strecken und bleiben auf diesem Gerät.</p>
              <p className="hint">Client-ID und API-Key beantragst du kostenlos im <a href={DB_MARKETPLACE_URL} target="_blank" rel="noopener">DB API Marketplace (Produkt OpenBoards)</a>. Dafür brauchst du ein DB-Konto und legst dort eine Anwendung an, die OpenBoards abonniert.</p>
              {/* Echtes Anmeldeformular mit username/password: Passwortmanager (iCloud-Schlüsselbund, 1Password, Google) erkennen und speichern es so */}
              <label>DB Client-ID<input type="text" id="db-client-id" name="username" value={db.dbId} autoComplete="username" autoCapitalize="off" autoCorrect="off" spellCheck={false} inputMode="text" onChange={e => patch({ dbId: e.target.value })} /></label>
              <label>DB API-Key (Client-Secret)<input type="password" id="db-api-key" name="password" value={db.dbKey} autoComplete="current-password" autoCapitalize="off" autoCorrect="off" spellCheck={false} onChange={e => patch({ dbKey: e.target.value })} /></label>
              <label>Proxy-Adresse (optional)<input type="url" name="db-proxy" value={db.dbProxy} placeholder="https://…workers.dev" {...NO_PM} autoCapitalize="off" spellCheck={false} onChange={e => patch({ dbProxy: e.target.value })} /></label>
              <p className="hint">{dbText}</p>
              <div className="btnrow"><span className="hint" role="status">{saved ? "Gespeichert." : ""}</span><button type="submit" className="btn primary">Speichern</button></div>
            </form>
          )}
          {tab === "info" && <div className="about">
            <h3>App weitergeben</h3>
            <QrCode url={appUrl()} />
            <p className="hint">Mit der Kamera eines anderen Handys scannen oder die Adresse weitergeben.</p>
            <CopyUrl url={appUrl()} />
            <h3>Datenquellen</h3>
            {sources.length === 1 ? <p>Quelle der Fahrplandaten: {sources[0]}.</p>
              : <><p>Quellen der Fahrplandaten:</p><ul>{sources.map(x => <li key={x}>{x}</li>)}</ul></>}
            <p>Verspätungen sind Prognosen der Verkehrsunternehmen. Ohne Echtzeitmeldung steht „Fahrplan“ dabei.</p>
            {providers.length === 1
              ? <p>Alle Angaben sind ohne Gewähr. Im Zweifel gilt die offizielle Auskunft deines Verkehrsverbundes: {official(providers[0])}.</p>
              : <><p>Alle Angaben sind ohne Gewähr. Im Zweifel gilt die offizielle Auskunft des Verkehrsverbundes, in dem du unterwegs bist:</p>
                <ul>{providers.map(p => <li key={p.id}>{official(p)}</li>)}</ul></>}
            <h3>Termine aus dem Kalender</h3>
            <p>Ein Kurzbefehl auf dem iPhone liest einen Kalendertermin und legt ihn in die Zwischenablage. In Abgefahren übernimmst du ihn mit dem Kalender-Symbol oben. Es gehen nur Titel, Ort und Zeit durch die Zwischenablage, nichts wird versendet.</p>
            <p><a className="btn" href={shortcutFileUrl()} target="_blank" rel="noopener">Kurzbefehl laden</a> <a className="btn" href="#/termin" onClick={onClose}>Termin einfügen</a></p>
            <p className="hint">„Kurzbefehl laden“ öffnet die Datei in Safari. Wähle dort „Öffnen in Kurzbefehle“ oder lade sie und tippe sie in Dateien an, dann „Kurzbefehl hinzufügen“. Klappt das nicht, versuche <a href={shortcutImportUrl()}>direkt in Kurzbefehle öffnen</a>.</p>
            <h3>Mehr</h3>
            <p><a href="#/impressum" onClick={onClose}>Impressum und Datenschutz</a></p>
            <p><a className="btn" href="#/einfuehrung" onClick={onClose}>Einführung erneut starten</a></p>
            <p className="hint">Zeigt die Einrichtung wie beim ersten Start, vorausgefüllt mit den Angaben der aktuellen Strecke. Am Ende wird diese Strecke aktualisiert. Andere Strecken und der DB-Zugang bleiben unverändert, mit „Abbrechen“ ändert sich nichts.</p>
            <p>Version {__APP_VERSION__}</p>
          </div>}
        </div>
      </div>
    </Dialog>
  );
}
