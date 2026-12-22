import { useEffect, useState } from "react";
import { defaultState, ensureHolidays, fetchHolidays, HOLIDAY_SOURCE, holidayOn, nextHoliday, STATES, stateName, useHolidayData } from "../lib/holidays";
import type { Draft } from "./Fields";

const fmt = (iso: string) => new Date(iso + "T12:00:00").toLocaleDateString("de-DE", { day: "numeric", month: "short" });

/** Schulferien für den Schulweg: Bundesland, Aktualisieren, „In Ferien nicht anzeigen“ */
export function HolidayFields({ d, set }: { d: Draft; set: (p: Partial<Draft>) => void }) {
  const auto = defaultState(d.providerId);
  const state = d.holidayState || auto;
  const data = useHolidayData(state);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => { setErr(""); if (state) void ensureHolidays(state); }, [state]);

  const update = async () => {
    setBusy(true); setErr("");
    try { await fetchHolidays(state); } catch (e) { setErr(`Die Ferien konnten nicht geladen werden (${(e as Error).message}). Bitte später erneut versuchen.`); }
    setBusy(false);
  };
  const now = new Date(), cur = holidayOn(data?.items, now), next = nextHoliday(data?.items, now);
  return (
    <fieldset className="card">
      <legend>Schulferien</legend>
      <label>Bundesland
        <select value={d.holidayState} onChange={e => set({ holidayState: e.target.value })}>
          <option value="">{auto ? `Automatisch: ${stateName(auto)}` : "Bitte wählen"}</option>
          {STATES.map(s => <option key={s.code} value={s.code}>{s.name}</option>)}
        </select>
      </label>
      <label className="chk"><input type="checkbox" checked={d.skipHolidays} onChange={e => set({ skipHolidays: e.target.checked })} /> In Ferien nicht anzeigen</label>
      <p className="hint">In den Ferien wählt die App den Schulweg nicht von selbst aus. Mit dem Haken verschwindet er in dieser Zeit auch aus der Streckenleiste.</p>
      {!state
        ? <p className="holnote">Dieses Verkehrsnetz liegt in mehreren Ländern. Bitte ein Bundesland wählen.</p>
        : <>
          <button type="button" className="btn" disabled={busy} onClick={update}>{busy ? "Lädt …" : "Schulferien aktualisieren"}</button>
          <p className="holnote" aria-live="polite">{err || (data
            ? `${cur ? `Gerade ${cur.name} (bis ${fmt(cur.end)}).` : next ? `Nächste Ferien: ${next.name}, ${fmt(next.start)} bis ${fmt(next.end)}.` : "Keine weiteren Ferien bekannt."} Stand ${new Date(data.fetchedAt).toLocaleDateString("de-DE")}.`
            : "Noch keine Ferien geladen. Bis dahin gilt jeder Tag als Schultag.")}</p>
        </>}
      <p className="holnote">Quelle: <a href={HOLIDAY_SOURCE.url} target="_blank" rel="noopener noreferrer">{HOLIDAY_SOURCE.name}</a></p>
    </fieldset>
  );
}
