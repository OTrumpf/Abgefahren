import { useState } from "react";
import type { ModeId, Settings } from "../types";
import { emptyDraft, termsOf } from "../lib/settings";
import { daysText, stopTitle } from "../lib/format";
import { getProvider } from "../providers";
import { defaultIcon } from "../lib/trips";
import { TripGlyph } from "./Icons";
import { InstallHint } from "./InstallHint";
import { Draft, ModeField, PRESETS, ProviderField, StopFields, TimeFields, draftToSettings, validateDraft } from "./Fields";

const STEPS = 5;
const logo = `${import.meta.env.BASE_URL}icon.svg`;

/** Auswahl auf der Startseite: legt die Art des Wegs und passende Vorgaben für die nächsten Seiten fest */
const ROLES: { mode: ModeId; title: string; text: string }[] = [
  { mode: "schule", title: "Schüler", text: "Pünktlich zum Unterricht und nach Schulschluss wieder heim." },
  { mode: "pendeln", title: "Pendler", text: "Längere Fahrten mit Umstiegen, Anschlüsse immer im Blick." },
  { mode: "arbeit", title: "Berufstätige", text: "Jeden Tag derselbe Weg, jeden Tag die passende Verbindung." },
  { mode: "termin", title: "Regelmäßiger Termin", text: "Arzt, Training oder Musikschule an festen Tagen." }
];

/** Einführung beim ersten Aufruf: Zweck der App, dann Schritt für Schritt durch die Einstellungen (ohne DB-Schlüssel) */
export function Onboarding({ onDone, onCancel, initial }: { onDone: (s: Settings) => void; onCancel?: () => void; initial?: Settings }) {
  const [step, setStep] = useState(0);
  const [d, setD] = useState<Draft>(() => initial ? { ...initial, startStops: [...initial.startStops], endStops: [...initial.endStops] } : { ...emptyDraft(), ...PRESETS.schule });
  const [err, setErr] = useState("");
  const set = (p: Partial<Draft>) => { setD(x => ({ ...x, ...p })); setErr(""); };
  const t = termsOf(d.mode);
  const provider = getProvider(d.providerId);

  const next = () => {
    if (step === 2 || step === 3) {
      const bad = validateDraft(d, step === 2 ? "route" : "times");
      if (bad && (step === 2 ? bad.tab === "route" : true)) { setErr(bad.error); return; }
    }
    setErr(""); setStep(s => s + 1);
  };
  const finish = () => onDone(draftToSettings(d, initial?.startStops[initial.startIdx], initial?.endStops[initial.endIdx]));
  const summary = () => {
    const s = draftToSettings(d);
    return [
      ["Art des Wegs", t.name],
      ["Verkehrsnetz", `${provider.name}, ${provider.region}`],
      ["Start", s.startStops.map(x => stopTitle(x.name, x.place)).join(", ")],
      ["Ziel", s.endStops.map(x => stopTitle(x.name, x.place)).join(", ")],
      ["Tage", daysText(s.days)],
      [t.begin, s.schoolStart + " Uhr"], [t.end, s.schoolEnd + " Uhr"]
    ];
  };

  return (
    <main className="onb">
      <div className="onb-steps" aria-label={`Schritt ${step + 1} von ${STEPS}`}>
        {Array.from({ length: STEPS }, (_, i) => <i key={i} className={i <= step ? "on" : ""} />)}
      </div>

      <div className="onb-body form">
        {step === 0 && <>
          <img className="onb-logo" src={logo} alt="" />
          <h1>Abgefahren</h1>
          <p className="lead">Deine Wege mit Bus und Bahn, live und auf einen Blick.</p>
          <p>Die App kennt deine Strecken und zeigt sofort die beste Verbindung, mit aktuellen Verspätungen und der Antwort auf die Frage, die wirklich zählt: <b>Erreiche ich meinen Anschluss noch?</b></p>
          <div className="onb-for" role="group" aria-label="Ich bin">
            {ROLES.map(r => (
              <button key={r.mode} type="button" aria-pressed={d.mode === r.mode} onClick={() => set({ mode: r.mode, ...PRESETS[r.mode] })}>
                <TripGlyph icon={defaultIcon(r.mode)} size={26} /><b>{r.title}</b><span>{r.text}</span>
              </button>
            ))}
          </div>
          <p className="hint">Womit möchtest du anfangen? Weitere Strecken legst du später mit einem Tipp an.</p>
          <p className="hint">Deine Angaben bleiben nur auf diesem Gerät.</p>
          <InstallHint />
        </>}

        {step === 1 && <>
          <h2 className="onb-h">Welchen Weg fährst du?</h2>
          <p className="hint">Die Art des Wegs bestimmt die Beschriftungen, zum Beispiel „Zur Schule“ und „Nach Hause“ oder „Zur Arbeit“.</p>
          <ModeField d={d} set={set} />
          <ProviderField d={d} set={set} />
        </>}

        {step === 2 && <>
          <h2 className="onb-h">Start und Ziel</h2>
          <p className="hint">Suche die Haltestellen und wähle sie aus der Liste. Du kannst bis zu drei Starts und drei Ziele anlegen, etwa Bahnhof und Bushaltestelle.</p>
          <StopFields d={d} set={set} />
        </>}

        {step === 3 && <>
          <h2 className="onb-h">Zeiten</h2>
          <p className="hint">Damit die App zum richtigen Zeitpunkt die passenden Verbindungen zeigt, brauchst du {t.begin} und {t.end}. Die Vorlaufzeiten bestimmen, ab wann Verbindungen erscheinen.</p>
          <TimeFields d={d} set={set} />
        </>}

        {step === 4 && <>
          <h2 className="onb-h">Alles bereit</h2>
          <ul className="summary">{summary().map(([k, v]) => <li key={k}><span>{k}</span><span>{v}</span></li>)}</ul>
          <p className="hint">Über das Plus neben deiner Strecke legst du weitere an, zum Beispiel für die Arbeit oder den Arzt. Ändern kannst du alles über das Zahnrad.</p>
        </>}

        <div className="hint" role="alert" style={{ color: "var(--bad)" }}>{err}</div>
      </div>

      <div className="onb-nav">
        {step > 0 ? <button type="button" className="btn" onClick={() => { setErr(""); setStep(s => s - 1); }}>Zurück</button>
          : onCancel ? <button type="button" className="btn" onClick={onCancel}>Abbrechen</button> : <span />}
        {step < STEPS - 1
          ? <button type="button" className="btn primary" onClick={next}>{step === 0 ? "Los geht’s" : "Weiter"}</button>
          : <button type="button" className="btn primary" onClick={finish}>Fertig, Verbindungen anzeigen</button>}
      </div>
      <div className="sitefoot"><a href="#/impressum">Impressum</a></div>
    </main>
  );
}
