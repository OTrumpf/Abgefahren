import { useMemo, useState } from "react";
import type { Trip } from "../types";
import { getStore, MAX_TRIPS, useStore } from "../lib/trips";
import { farAway, matchTrip, parseTermin, shortcutFileUrl, terminTrip } from "../lib/termin";
import { fmt, fmtShortDay, stopTitle } from "../lib/format";
import { NO_PM } from "../lib/nopm";
import { TripGlyph } from "./Icons";

/** Termin aus dem Kalender (per Kurzbefehl) ansehen, Strecke wählen und erst nach Bestätigung speichern */
export function ImportTermin({ onAccept, onCancel }: { onAccept: (t: Trip) => void; onCancel: () => void }) {
  const { trips } = useStore();
  const fromLink = useMemo(() => (location.hash.startsWith("#/termin/") ? parseTermin(location.hash) : null), []);
  const [res, setRes] = useState(fromLink);
  const [typed, setTyped] = useState("");
  const [err, setErr] = useState(fromLink && !fromLink.ok ? fromLink.error : "");
  const termin = res?.ok ? res.termin : null;
  const hit = useMemo(() => (termin ? matchTrip(termin, trips) : null), [termin, trips]);
  const [src, setSrc] = useState<string | null>(null);
  const [replace, setReplace] = useState(false);

  const read = (text: string) => {
    const r = parseTermin(text);
    setRes(r); setErr(r.ok ? "" : r.error); setSrc(null); setReplace(false);
  };
  const paste = async () => {
    try { read(await navigator.clipboard.readText()); } catch { setErr("Die Zwischenablage ist nicht lesbar. Füge den Text unten von Hand ein."); }
  };

  if (!trips.length) return (
    <main className="page"><h1>Termin übernehmen</h1><p>Hier sind noch keine Strecken gespeichert. Öffne Abgefahren auf dem Gerät, auf dem du sie angelegt hast (zum Beispiel vom Home-Bildschirm), und füge den Termin dort ein.</p>
      <button type="button" className="btn primary" onClick={onCancel}>Zur App</button></main>
  );

  if (!termin) return (
    <main className="page">
      <h1>Termin übernehmen</h1>
      <p>Führe zuerst den Kurzbefehl „Termin an Abgefahren“ aus. Er legt den gewählten Kalendertermin in die Zwischenablage. Dann tippst du hier auf „Einfügen“.</p>
      <div className="btnrow"><button type="button" className="btn" onClick={onCancel}>Zurück</button><button type="button" className="btn primary" onClick={paste}>Einfügen</button></div>
      <p className="hint">Den Kurzbefehl gibt es noch nicht auf diesem Gerät? <a href={shortcutFileUrl()} download="Termin-an-Abgefahren.shortcut">Kurzbefehl laden</a></p>
      <details className="more">
        <summary>Von Hand einfügen</summary>
        <textarea rows={3} aria-label="Text aus dem Kurzbefehl" {...NO_PM} value={typed} placeholder="abgefahren-termin:1:…" onChange={e => { setTyped(e.target.value); if (e.target.value.trim()) read(e.target.value); }} />
      </details>
      <div className="formerr" role="alert">{err}</div>
    </main>
  );

  const chosen = trips.find(t => t.id === (src ?? hit)) ?? null;
  const full = trips.length >= MAX_TRIPS;
  const canReplace = !!chosen && chosen.settings.mode === "termin";
  const doReplace = canReplace && (replace || full);
  const day = fmtShortDay(termin.start);
  const rows = [["Termin", termin.title || "(ohne Titel)"], ...(termin.place ? [["Ort", termin.place]] : []), ["Wann", `${day}, ${fmt(termin.start)} bis ${fmt(termin.end)} Uhr`]];
  return (
    <main className="page">
      <h1>Termin übernehmen</h1>
      <ul className="summary">{rows.map(([k, v]) => <li key={k}><span>{k}</span><span>{v}</span></li>)}</ul>
      {farAway(termin) && <p className="hint">Der Termin liegt mehr als eine Woche entfernt. Abgefahren zeigt immer den nächsten passenden Wochentag.</p>}
      <form className="form" autoComplete="off" data-1p-ignore onSubmit={e => { e.preventDefault(); if (chosen) onAccept(terminTrip(termin, getStore().trips.find(t => t.id === chosen.id) ?? chosen, doReplace)); }}>
        <fieldset>
          <legend>Welche Strecke soll es sein?</legend>
          <p className="hint">{hit ? "Passend zum Termin ist vorgewählt." : "Keine Strecke passt eindeutig zum Termin. Wähle die Strecke, deren Haltestellen du brauchst."} Start und Ziel kommen von dieser Strecke.</p>
          {trips.map(t => (
            <label key={t.id} className="chk"><input type="radio" name="termin-trip" checked={chosen?.id === t.id} onChange={() => { setSrc(t.id); setReplace(false); }} />
              <TripGlyph icon={t.icon} size={18} /> {t.name}: {t.settings.startStops.map(x => stopTitle(x.name, x.place)).join(", ")} nach {t.settings.endStops.map(x => stopTitle(x.name, x.place)).join(", ")}</label>
          ))}
        </fieldset>
        {chosen && <fieldset>
          <legend>Speichern</legend>
          <label className="chk"><input type="radio" name="termin-how" disabled={full} checked={!doReplace} onChange={() => setReplace(false)} /> Als neue Strecke „{terminTrip(termin, chosen, false).name}“</label>
          {canReplace && <label className="chk"><input type="radio" name="termin-how" checked={doReplace} onChange={() => setReplace(true)} /> Strecke „{chosen.name}“ ändern: Tag und Zeit ersetzen</label>}
          {full && !canReplace && <p role="alert">Du hast schon {MAX_TRIPS} Strecken. Lösche zuerst eine davon.</p>}
        </fieldset>}
        <div className="btnrow"><button type="button" className="btn" onClick={onCancel}>Verwerfen</button><button type="submit" className="btn primary" disabled={!chosen || (full && !canReplace)}>Übernehmen</button></div>
      </form>
    </main>
  );
}
