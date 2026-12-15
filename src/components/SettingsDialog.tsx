import { useEffect, useRef, useState } from "react";
import type { Settings } from "../types";
import { dbErrText, dbState } from "../lib/db";
import { DEFAULTS, termsOf } from "../lib/settings";
import { getProvider } from "../providers";
import { QrCode } from "./QrCode";
import { Draft, RouteFields, TimeFields, draftToSettings, validateDraft } from "./Fields";
import type { Stop } from "../types";

type Tab = "route" | "times" | "db" | "qr" | "info";

const toDraft = (s: Settings): Draft => ({ ...s, startStops: [...s.startStops], endStops: [...s.endStops] });
export const appUrl = () => location.origin + location.pathname;

export function SettingsDialog({ open, settings, onClose, onSave, curStart, curEnd }: {
  open: boolean; settings: Settings; onClose: () => void; onSave: (s: Settings) => void; curStart: Stop; curEnd: Stop;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [d, setD] = useState<Draft>(() => toDraft(settings));
  const [tab, setTab] = useState<Tab>("route");
  const [err, setErr] = useState("");
  const set = (p: Partial<Draft>) => setD(x => ({ ...x, ...p }));

  useEffect(() => {
    const dlg = ref.current;
    if (!dlg) return;
    if (open && !dlg.open) { setD(toDraft(settings)); setTab("route"); setErr(""); if (typeof dlg.showModal === "function") dlg.showModal(); else dlg.setAttribute("open", ""); }
    if (!open && dlg.open) dlg.close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const terms = termsOf(d.mode);
  const reset = () => {
    if (tab === "route") set({ mode: DEFAULTS.mode, startStops: [null], endStops: [null] });
    else if (tab === "times") set({ schoolStart: DEFAULTS.schoolStart, schoolEnd: DEFAULTS.schoolEnd, startLead: DEFAULTS.startLead, endLead: DEFAULTS.endLead });
    else set({ dbOn: false, dbProxy: "", dbId: "", dbKey: "" });
  };
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const bad = validateDraft(d, "route");
    if (bad) { setErr(bad.error); setTab(bad.tab); return; }
    onSave(draftToSettings(d, curStart, curEnd));
  };
  const ready = d.dbProxy.trim() || (d.dbId.trim() && d.dbKey.trim());
  const dbText = !d.dbOn ? "DB-Abgleich ist aus." : ready ? (dbState.status === "err" ? dbErrText(dbState.lastErr) : "DB-Abgleich ist eingerichtet.") : "Für den Abgleich fehlen Client-ID und API-Key oder eine Proxy-Adresse.";
  const provider = getProvider(d.providerId);
  const tabs: [Tab, string][] = [["route", terms.name], ["times", "Zeiten"], ["db", "DB-Vergleich"]];

  return (
    <dialog className="settings" ref={ref} aria-labelledby="settingsTitle" onClose={onClose} onCancel={onClose}>
      <form className="form" onSubmit={submit}>
        <h3 id="settingsTitle">Einstellungen</h3>
        <div className="stabs" role="tablist" aria-label="Einstellungen">
          {tabs.map(([k, n]) => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{n}</button>)}
          <button type="button" role="tab" aria-selected={tab === "qr"} aria-label="QR-Code" title="QR-Code" style={{ flex: "0 0 40px" }} onClick={() => setTab("qr")}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style={{ verticalAlign: -3 }}><path d="M3 3h8v8H3V3zm2 2v4h4V5H5zm8-2h8v8h-8V3zm2 2v4h4V5h-4zM3 13h8v8H3v-8zm2 2v4h4v-4H5zm8-2h2v2h-2v-2zm2 2h2v2h-2v-2zm2-2h4v2h-4v-2zm-4 4h2v4h-2v-4zm4 0h4v2h-2v2h-2v-4zm-2 2h2v2h-2v-2z" /></svg>
          </button>
          <button type="button" role="tab" aria-selected={tab === "info"} aria-label="Info" title="Info" style={{ flex: "0 0 40px" }} onClick={() => setTab("info")}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style={{ verticalAlign: -4 }}><path d="M11 7h2v2h-2zm0 4h2v6h-2zm1-9C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8z" /></svg>
          </button>
        </div>

        {tab === "route" && <div className="spanel"><RouteFields d={d} set={set} /></div>}
        {tab === "times" && <div className="spanel"><TimeFields d={d} set={set} /></div>}
        {tab === "db" && (
          <div className="spanel">
            <fieldset>
              <legend>Vergleich mit der Deutschen Bahn</legend>
              <label className="chk"><input type="checkbox" checked={d.dbOn} onChange={e => set({ dbOn: e.target.checked })} /> DB-Zeiten der S-Bahn abgleichen</label>
              <div className="hint">Nutzt die kostenlose DB-Schnittstelle „OpenBoards“ (DB API Marketplace, Plan „Free“). DB-Zeiten erscheinen nur, wenn sie von den Daten des Verkehrsverbunds abweichen. Entweder Client-ID und Client-Secret (API-Key) eintragen oder die Adresse eines eigenen Proxys, der die Schlüssel enthält. Die Angaben bleiben nur auf diesem Gerät.</div>
              <label>Proxy-Adresse (optional)<input type="url" value={d.dbProxy} placeholder="https://…workers.dev" autoComplete="off" autoCapitalize="off" spellCheck={false} onChange={e => set({ dbProxy: e.target.value })} /></label>
              <label>DB Client-ID<input type="text" value={d.dbId} autoComplete="off" autoCapitalize="off" spellCheck={false} onChange={e => set({ dbId: e.target.value })} /></label>
              <label>DB Client-Secret (API-Key)<input type="password" value={d.dbKey} autoComplete="off" onChange={e => set({ dbKey: e.target.value })} /></label>
              <div className="hint">{dbText}</div>
            </fieldset>
          </div>
        )}
        {tab === "qr" && (
          <div className="spanel">
            <fieldset>
              <legend>Diese App teilen</legend>
              <QrCode url={appUrl()} />
              <div className="hint" style={{ textAlign: "center", wordBreak: "break-all" }}>{appUrl()}</div>
            </fieldset>
          </div>
        )}
        {tab === "info" && (
          <div className="spanel">
            <fieldset>
              <legend>Über diese App</legend>
              <p className="about" style={{ margin: 0 }}>Daten: {provider.sourceNote}, optional abgeglichen mit der DB-Schnittstelle „OpenBoards“. Verspätungen sind Prognosen der Verkehrsunternehmen; ohne Echtzeitmeldung wird „Fahrplan“ angezeigt. Die Seite aktualisiert sich jede Minute, solange sie offen ist. Angaben ohne Gewähr, im Zweifel <a href={provider.officialUrl} target="_blank" rel="noopener">{provider.officialLabel}</a> prüfen.</p>
              <p className="about" style={{ margin: 0 }}><a href="#/impressum" onClick={onClose}>Impressum</a> · <a href="#/einfuehrung" onClick={onClose}>Einführung noch einmal ansehen</a></p>
              <p className="about" style={{ margin: 0 }}>Version {__APP_VERSION__}</p>
            </fieldset>
          </div>
        )}

        <div className="hint" role="alert" style={{ color: "var(--bad)" }}>{err}</div>
        <div className="btns">
          {tab !== "qr" && tab !== "info" && <button type="button" onClick={reset}>Vorgaben</button>}
          <button type="button" onClick={onClose}>Abbrechen</button>
          <button type="submit" className="primary">Speichern</button>
        </div>
      </form>
    </dialog>
  );
}
