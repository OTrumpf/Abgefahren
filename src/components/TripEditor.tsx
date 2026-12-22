import { useState } from "react";
import type { Settings, Trip, TripIcon } from "../types";
import { emptyDraft } from "../lib/settings";
import { cleanName, dbAccess, defaultIcon, defaultName, makeTrip, parseTripLink, TRIP_ICONS } from "../lib/trips";
import { NO_PM } from "../lib/nopm";
import { Dialog } from "./Dialog";
import { Draft, draftToSettings, ModeField, PRESETS, ProviderField, StopFields, TimeFields, validateDraft } from "./Fields";
import { TripGlyph } from "./Icons";
import { HolidayFields } from "./HolidayFields";

/** Strecke anlegen (`trip` = null) oder bearbeiten */
export function TripEditor({ trip, base, canDelete, onClose, onSave, onDelete }: {
  trip: Trip | null; base: Settings; canDelete: boolean; onClose: () => void; onSave: (t: Trip) => void; onDelete: () => void;
}) {
  const [d, setD] = useState<Draft>(() => trip
    ? { ...trip.settings, startStops: [...trip.settings.startStops], endStops: [...trip.settings.endStops] }
    : { ...emptyDraft(base.providerId), ...dbAccess(base), ...PRESETS.termin, mode: "termin", startStops: [base.startStops[base.startIdx]] });
  const [name, setName] = useState(trip?.name ?? "");
  const [icon, setIcon] = useState<TripIcon>(trip?.icon ?? "arzt");
  const [touched, setTouched] = useState(!!trip);
  const [link, setLink] = useState("");
  const [err, setErr] = useState("");
  const [sure, setSure] = useState(false);
  const set = (p: Partial<Draft>) => {
    setErr("");
    // Neue Strecke: Die Art bringt passende Vorgaben für Symbol, Zeiten und Tage mit
    if (p.mode && !trip) { if (!touched) setIcon(defaultIcon(p.mode)); p = { ...PRESETS[p.mode], ...p }; }
    setD(x => ({ ...x, ...p }));
  };
  const paste = () => {
    const t = parseTripLink(link);
    if (!t) { setErr("Das ist kein gültiger Strecken-Link."); return; }
    setD({ ...t.settings, ...dbAccess(base) }); setName(t.name); setIcon(t.icon); setTouched(true); setLink(""); setErr("");
  };
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const bad = validateDraft(d, "route");
    if (bad) { setErr(bad.error); return; }
    const s = draftToSettings(d, trip?.settings.startStops[trip.settings.startIdx], trip?.settings.endStops[trip.settings.endIdx]);
    // Der erste Start/das erste Ziel wird automatisch gewählt: Ändert sich die Reihenfolge an erster Stelle, gilt sie sofort
    if (trip) {
      if (trip.settings.startStops[0]?.id !== s.startStops[0]?.id) s.startIdx = 0;
      if (trip.settings.endStops[0]?.id !== s.endStops[0]?.id) s.endIdx = 0;
    }
    onSave(makeTrip(s, name, icon, trip?.id));
  };

  return (
    <Dialog title={trip ? "Strecke bearbeiten" : "Neue Strecke"} onClose={onClose}>
      <form className="form sheet-form" autoComplete="off" data-1p-ignore onSubmit={submit}>
        <div className="sheet-body">
          <ModeField d={d} set={set} />
          <fieldset>
            <legend>Name und Symbol</legend>
            <label>Name<input type="text" id="trip-label" name="trip-label" {...NO_PM} autoCapitalize="words" value={name} maxLength={24} placeholder={defaultName(d.mode)} onChange={e => setName(e.target.value)} /></label>
            <div className="iconpick" role="group" aria-label="Symbol">
              {TRIP_ICONS.map(i => <button key={i.id} type="button" aria-label={i.label} title={i.label} aria-pressed={icon === i.id} onClick={() => { setIcon(i.id); setTouched(true); }}><TripGlyph icon={i.id} size={22} /></button>)}
            </div>
          </fieldset>
          <ProviderField d={d} set={set} />
          <StopFields d={d} set={set} />
          <TimeFields d={d} set={set} />
          {d.mode === "schule" && <HolidayFields d={d} set={set} />}
          {!trip && (
            <details className="more">
              <summary>Link einer geteilten Strecke einfügen</summary>
              <div className="inrow"><input type="url" aria-label="Strecken-Link" {...NO_PM} value={link} placeholder="https://…#/strecke/…" onChange={e => setLink(e.target.value)} /><button type="button" className="btn" disabled={!link.trim()} onClick={paste}>Übernehmen</button></div>
            </details>
          )}
          {trip && canDelete && (sure
            ? <div className="danger"><span>„{cleanName(trip.name)}“ wirklich löschen?</span><button type="button" className="btn bad" onClick={onDelete}>Löschen</button><button type="button" className="btn" onClick={() => setSure(false)}>Behalten</button></div>
            : <button type="button" className="linkbtn dangerlink" onClick={() => setSure(true)}>Strecke löschen</button>)}
        </div>
        <div className="sheet-foot">
          <div className="formerr" role="alert">{err}</div>
          <button type="button" className="btn" onClick={onClose}>Abbrechen</button>
          <button type="submit" className="btn primary">Speichern</button>
        </div>
      </form>
    </Dialog>
  );
}
