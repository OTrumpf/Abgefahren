import { useState } from "react";
import type { ModeId, Settings } from "../types";
import { emptyDraft, termsOf } from "../lib/settings";
import { stopTitle } from "../lib/format";
import { getProvider } from "../providers";
import { InstallHint } from "./InstallHint";
import { Draft, ModeField, ProviderField, StopFields, TimeFields, draftToSettings, validateDraft } from "./Fields";

const STEPS = 5;
const logo = `${import.meta.env.BASE_URL}icon.svg`;

/** Auswahl auf der Startseite: legt die Art des Wegs und passende Vorgaben für die nächsten Seiten fest */
const ROLES: { mode: ModeId; title: string; text: string; preset: Partial<Pick<Settings, "schoolStart" | "schoolEnd" | "startLead" | "endLead">> }[] = [
  { mode: "schule", title: "Schüler", text: "Pünktlich zum Unterricht, auch wenn die S-Bahn wackelt, und wieder heim nach Schulschluss.", preset: { schoolStart: "08:00", schoolEnd: "13:00", startLead: 90, endLead: 15 } },
  { mode: "pendeln", title: "Pendler", text: "Längere Fahrten mit mehreren Verkehrsmitteln: Anschlüsse im Blick, Alternativen mit einem Tipp.", preset: { schoolStart: "08:00", schoolEnd: "17:00", startLead: 90, endLead: 15 } },
  { mode: "arbeit", title: "Berufstätige", text: "Jeden Tag derselbe Weg, jeden Tag die passende Verbindung, ohne lange zu suchen.", preset: { schoolStart: "08:00", schoolEnd: "17:00", startLead: 90, endLead: 15 } }
];

/** Einführung beim ersten Aufruf: Zweck der App, dann Schritt für Schritt durch die Einstellungen (ohne DB-Schlüssel) */
export function Onboarding({ onDone, initial }: { onDone: (s: Settings) => void; initial?: Settings }) {
  const [step, setStep] = useState(0);
  const [d, setD] = useState<Draft>(() => initial ? { ...initial, startStops: [...initial.startStops], endStops: [...initial.endStops] } : { ...emptyDraft(), ...ROLES[0].preset });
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
  const finish = () => onDone(draftToSettings(d));
  const summary = () => {
    const s = draftToSettings(d);
    return [
      ["Art des Wegs", t.name],
      ["Verkehrsverbund", `${provider.name} · ${provider.region}`],
      ["Start", s.startStops.map(x => stopTitle(x.name)).join(", ")],
      ["Ziel", s.endStops.map(x => stopTitle(x.name)).join(", ")],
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
          <img className="onb-logo" src={logo} alt="Abgefahren: ein neonfarbener Bus von vorn" />
          <h1 style={{ textAlign: "center" }}>Abgefahren</h1>
          <p className="lead" style={{ textAlign: "center" }}>Dein Weg mit S-Bahn, U-Bahn und Bus, live und auf einen Blick.</p>
          <p>Abgefahren zeigt dir die beste Verbindung für deinen täglichen Weg: Abfahrts- und Ankunftszeiten, aktuelle Verspätungen, Umstiege mit Fußweg und Puffer und die Frage, die wirklich zählt: <b>Erreiche ich meinen Anschluss noch?</b> Fällt eine Fahrt aus oder kommt die S-Bahn mal wieder zu spät, siehst du sofort die Alternativen.</p>
          <div className="onb-for" role="group" aria-label="Ich bin">
            {ROLES.map(r => (
              <button key={r.mode} type="button" aria-pressed={d.mode === r.mode} onClick={() => set({ mode: r.mode, ...r.preset })}>
                <b>{r.title}</b><span>{r.text}</span>
              </button>
            ))}
          </div>
          <p className="hint" style={{ textAlign: "center" }}>Tippe auf das, was zu dir passt. Das ist die Vorauswahl für die nächste Seite, du kannst sie dort ändern.</p>
          <p className="hint">In wenigen Schritten richtest du deinen Weg ein. Die Angaben bleiben nur auf diesem Gerät gespeichert.</p>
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
          <p className="hint">Du kannst alles jederzeit über das Zahnrad ändern. Dort findest du auch den optionalen Abgleich mit der Deutschen Bahn (DB-Schlüssel) und das Impressum.</p>
        </>}

        <div className="hint" role="alert" style={{ color: "var(--bad)" }}>{err}</div>
      </div>

      <div className="onb-nav">
        {step > 0 ? <button type="button" className="btn" onClick={() => { setErr(""); setStep(s => s - 1); }}>Zurück</button> : <span />}
        {step < STEPS - 1
          ? <button type="button" className="btn primary" onClick={next}>{step === 0 ? "Los geht’s" : "Weiter"}</button>
          : <button type="button" className="btn primary" onClick={finish}>Fertig, Verbindungen anzeigen</button>}
      </div>
      <div className="sitefoot"><a href="#/impressum">Impressum</a></div>
    </main>
  );
}
