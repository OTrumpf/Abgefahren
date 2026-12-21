import { useMemo } from "react";
import type { Trip } from "../types";
import { getStore, MAX_TRIPS, parseTripLink } from "../lib/trips";
import { daysText, stopTitle } from "../lib/format";
import { getProvider } from "../providers";
import { TripGlyph } from "./Icons";

/** Geteilte Strecke ansehen und erst nach Bestätigung übernehmen */
export function ImportTrip({ onAccept, onCancel }: { onAccept: (t: Trip) => void; onCancel: () => void }) {
  const t = useMemo(() => parseTripLink(location.hash), []);
  const full = getStore().trips.length >= MAX_TRIPS;
  if (!t) return (
    <main className="page"><h1>Strecke nicht lesbar</h1><p>Der Link ist unvollständig oder beschädigt. Lass ihn dir noch einmal schicken.</p>
      <button type="button" className="btn primary" onClick={onCancel}>Zur App</button></main>
  );
  const s = t.settings, p = getProvider(s.providerId);
  const rows = [
    ["Start", s.startStops.map(x => stopTitle(x.name, x.place)).join(", ")], ["Ziel", s.endStops.map(x => stopTitle(x.name, x.place)).join(", ")],
    ["Tage", daysText(s.days)], ["Zeiten", `${s.schoolStart} bis ${s.schoolEnd} Uhr`], ["Verkehrsnetz", `${p.name}, ${p.region}`]
  ];
  return (
    <main className="page">
      <h1 className="import-title"><TripGlyph icon={t.icon} size={30} />{t.name}</h1>
      <p>Diese Strecke wurde mit dir geteilt. Du kannst sie nach dem Übernehmen jederzeit ändern.</p>
      <ul className="summary">{rows.map(([k, v]) => <li key={k}><span>{k}</span><span>{v}</span></li>)}</ul>
      {full && <p role="alert">Du hast schon {MAX_TRIPS} Strecken. Lösche zuerst eine davon.</p>}
      <div className="btnrow"><button type="button" className="btn" onClick={onCancel}>Verwerfen</button><button type="button" className="btn primary" disabled={full} onClick={() => onAccept(t)}>Strecke übernehmen</button></div>
    </main>
  );
}
