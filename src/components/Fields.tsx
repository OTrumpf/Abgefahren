import type { ModeId, Settings, Stop } from "../types";
import { NO_PM } from "../lib/nopm";
import { PROVIDERS, getProvider } from "../providers";
import { isFlexible, MODES, MODE_IDS, parseHM, termsOf } from "../lib/settings";
import { daysText, minusTime } from "../lib/format";
import { StopList } from "./StopPicker";

/** Entwurf der Einstellungen im Dialog bzw. in der Einführung (Haltestellen noch nicht alle gewählt) */
export interface Draft extends Omit<Settings, "startStops" | "endStops"> { startStops: (Stop | null)[]; endStops: (Stop | null)[] }

/** Vorgaben je Art des Wegs für Einführung und neue Strecken */
export const PRESETS: Record<ModeId, Pick<Settings, "schoolStart" | "schoolEnd" | "startLead" | "endLead" | "days">> = {
  schule: { schoolStart: "08:00", schoolEnd: "13:00", startLead: 90, endLead: 15, days: [1, 2, 3, 4, 5] },
  arbeit: { schoolStart: "08:00", schoolEnd: "17:00", startLead: 90, endLead: 15, days: [1, 2, 3, 4, 5] },
  pendeln: { schoolStart: "08:00", schoolEnd: "17:00", startLead: 90, endLead: 15, days: [1, 2, 3, 4, 5] },
  termin: { schoolStart: "14:00", schoolEnd: "15:00", startLead: 90, endLead: 0, days: [new Date().getDay()] },
  unregelmaessig: { schoolStart: "08:00", schoolEnd: "17:00", startLead: 90, endLead: 0, days: [1, 2, 3, 4, 5] }
};

type Patch = (p: Partial<Draft>) => void;

export function ModeField({ d, set }: { d: Draft; set: Patch }) {
  return (
    <fieldset>
      <legend>Art des Wegs</legend>
      <div className="seg wrap4" role="group" aria-label="Art des Wegs">
        {MODE_IDS.map(m => <button key={m} type="button" aria-pressed={d.mode === m} onClick={() => set({ mode: m as ModeId })}>{MODES[m].name}</button>)}
      </div>
    </fieldset>
  );
}

export function ProviderField({ d, set }: { d: Draft; set: Patch }) {
  const provider = getProvider(d.providerId);
  return (
    <fieldset>
      <legend>Verkehrsnetz</legend>
      {PROVIDERS.length > 1
        ? <select aria-label="Verkehrsnetz" value={d.providerId} onChange={e => {
          // Haltestellen behalten, wenn das neue Netz sie kennt (innerhalb Bayerns und außerhalb gibt es je eine gemeinsame Auskunft)
          const p = getProvider(e.target.value), keep = (l: (Stop | null)[]) => { const k = l.filter(x => x && p.isValidStopId(x.id)); return k.length ? k : [null]; };
          set({ providerId: p.id, startStops: keep(d.startStops), endStops: keep(d.endStops), startIdx: 0, endIdx: 0 });
        }}>
          {PROVIDERS.map(p => <option key={p.id} value={p.id}>{p.region}{p.id === "bayern" || p.id === "de" ? "" : ` (${p.name})`}</option>)}
        </select>
        : <div><b>{provider.name}</b> · {provider.longName}</div>}
      <p className="hint">{provider.longName}. {provider.gentle ? "Verspätungen erscheinen, soweit der Verbund sie veröffentlicht." : provider.id === "mvv" ? "Mit Echtzeit für S-Bahn, U-Bahn, Tram und Bus." : "Verspätungen erscheinen, soweit sie gemeldet werden. Gib bei der Suche den Ort mit an, z. B. „Nürnberg Plärrer“."}</p>
    </fieldset>
  );
}

export function StopFields({ d, set }: { d: Draft; set: Patch }) {
  const provider = getProvider(d.providerId);
  const t = termsOf(d.mode);
  return <>
    <fieldset>
      <legend>Start (bis zu 3)</legend>
      <StopList provider={provider} kind="start" list={d.startStops} onChange={startStops => set({ startStops })} />
    </fieldset>
    <fieldset>
      <legend>Ziel (bis zu 3)</legend>
      <StopList provider={provider} kind="end" list={d.endStops} onChange={endStops => set({ endStops })} />
    </fieldset>
    <div className="hint">„{t.hin}“ fährt vom Start zum Ziel, „{t.rueck}“ zurück. Bei mehreren Punkten wechselst du über das Auswahlfeld in der Überschrift.</div>
  </>;
}

export function RouteFields({ d, set }: { d: Draft; set: Patch }) {
  return <><ModeField d={d} set={set} /><ProviderField d={d} set={set} /><StopFields d={d} set={set} /></>;
}

/** Zahlenfeld mit Minus- und Plus-Taste; Tippen bleibt möglich */
function Stepper({ label, hint, value, min, max, step, onChange }: { label: string; hint?: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void }) {
  const cur = Number.isFinite(value) ? value : min;
  const go = (v: number) => onChange(Math.min(max, Math.max(min, v)));
  return (
    <div className="steprow">
      <span className="steplabel">{label}{hint && <small>{hint}</small>}</span>
      <span className="stepper">
        <button type="button" aria-label={`${label}: weniger`} disabled={cur <= min} onClick={() => go(cur - step)}>−</button>
        <input type="number" {...NO_PM} aria-label={`${label} (Minuten)`} min={min} max={max} step={step} inputMode="numeric" required value={Number.isFinite(value) ? value : ""} onChange={e => onChange(e.target.value === "" ? NaN : Number(e.target.value))} />
        <span className="unit" aria-hidden="true">min</span>
        <button type="button" aria-label={`${label}: mehr`} disabled={cur >= max} onClick={() => go(cur + step)}>+</button>
      </span>
    </div>
  );
}

export function TimeFields({ d, set }: { d: Draft; set: Patch }) {
  const t = termsOf(d.mode);
  const st = parseHM(d.schoolStart, { h: 7, m: 55 }), en = parseHM(d.schoolEnd, { h: 12, m: 45 });
  const toggle = (day: number) => { const n = d.days.includes(day) ? d.days.filter(x => x !== day) : [...d.days, day].sort(); if (n.length) set({ days: n }); };
  const sl = Number.isFinite(d.startLead) ? d.startLead : 0, el = Number.isFinite(d.endLead) ? d.endLead : 0;
  // Unregelmäßig: keine Tage, Zeiten und Vorlaufzeiten, nur die Fußwege
  const flex = isFlexible(d.mode);
  return <>
    {!flex && <fieldset className="card">
      <legend>Tage</legend>
      <div className="days" role="group" aria-label="Wochentage">
        {([[1, "Mo", "Montag"], [2, "Di", "Dienstag"], [3, "Mi", "Mittwoch"], [4, "Do", "Donnerstag"], [5, "Fr", "Freitag"], [6, "Sa", "Samstag"], [0, "So", "Sonntag"]] as const).map(([n, s, l]) =>
          <button key={n} type="button" aria-label={l} aria-pressed={d.days.includes(n)} onClick={() => toggle(n)}>{s}</button>)}
      </div>
      <p className="hint">Fahrten für {t.begin} und {t.end} werden für den nächsten dieser Tage gesucht ({daysText(d.days)}).</p>
    </fieldset>}
    {!flex && <fieldset className="card">
      <legend>{t.period}</legend>
      <div className="pair">
        <label>{t.begin}<input type="time" {...NO_PM} value={d.schoolStart} required onChange={e => set({ schoolStart: e.target.value })} /></label>
        <label>{t.end}<input type="time" {...NO_PM} value={d.schoolEnd} required onChange={e => set({ schoolEnd: e.target.value })} /></label>
      </div>
    </fieldset>}
    <fieldset className="card">
      <legend>Fußweg zur Haltestelle</legend>
      <Stepper label="Von zu Hause zum Start" value={d.walkStart} min={0} max={60} step={1} onChange={walkStart => set({ walkStart })} />
      <Stepper label="Von der Zielhaltestelle bis ans Ziel" value={d.walkEnd} min={0} max={60} step={1} onChange={walkEnd => set({ walkEnd })} />
      <p className="hint">Damit sagt dir die App, wann du losgehen musst, und plant den Weg am Ziel ein. 0 lässt den Fußweg weg.</p>
    </fieldset>
    {flex ? <p className="hint">Bei „Unregelmäßig“ gibt es keine festen Tage und Zeiten: In der Verbindungsansicht wählst du „Jetzt“ oder stellst mit dem Regler die Abfahrtszeit ein.</p> : <fieldset className="card">
      <legend>Angezeigte Verbindungen</legend>
      <Stepper label={`${t.hin}: Verbindungen ab`} hint={`vor ${t.begin}`} value={d.startLead} min={20} max={240} step={5} onChange={startLead => set({ startLead })} />
      <Stepper label={`${t.rueck}: Verbindungen ab`} hint={`vor ${t.end}`} value={d.endLead} min={0} max={120} step={5} onChange={endLead => set({ endLead })} />
      <div className="leadsum" aria-live="polite">
        <span>{t.hin}: Abfahrten ab <b>{minusTime(st.h, st.m, sl)} Uhr</b></span>
        <span>{t.rueck}: Abfahrten ab <b>{minusTime(en.h, en.m, el)} Uhr</b></span>
      </div>
    </fieldset>}
  </>;
}

/** Prüft den Entwurf; liefert eine Fehlermeldung und den Tab, in dem sie zu beheben ist */
export function validateDraft(d: Draft, tab: "route" | "times"): { error: string; tab: "route" | "times" } | null {
  const t = termsOf(d.mode);
  if (!isFlexible(d.mode) && (!parseHM(d.schoolStart) || !parseHM(d.schoolEnd))) return { error: `Bitte ${t.begin} und ${t.end} als Uhrzeit angeben.`, tab: "times" };
  if (tab === "times" || tab === "route") {
    if (d.startStops.some(x => !x) || d.endStops.some(x => !x)) return { error: "Ein Suchfeld ist noch leer. Bitte eine Haltestelle wählen oder das Feld entfernen.", tab: "route" };
    const s = d.startStops as Stop[], e = d.endStops as Stop[];
    if (!s.length || !e.length) return { error: "Bitte mindestens einen Start und ein Ziel wählen.", tab: "route" };
    if (s.some(a => e.some(b => b.id === a.id))) return { error: "Eine Haltestelle kann nicht gleichzeitig Start und Ziel sein.", tab: "route" };
  }
  return null;
}

/** Entwurf in gültige Einstellungen umwandeln (doppelte Haltestellen entfernen, Werte begrenzen) */
export function draftToSettings(d: Draft, keepStart?: Stop, keepEnd?: Stop): Settings {
  const dedupe = (l: Stop[]) => l.filter((x, i) => l.findIndex(y => y.id === x.id) === i);
  const startStops = dedupe(d.startStops.filter((x): x is Stop => !!x)), endStops = dedupe(d.endStops.filter((x): x is Stop => !!x));
  const keep = (list: Stop[], cur?: Stop) => Math.max(0, cur ? list.findIndex(x => x.id === cur.id) : 0);
  const clamp = (v: number, lo: number, hi: number, def: number) => Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : def;
  return {
    ...d, startStops, endStops,
    startIdx: keep(startStops, keepStart), endIdx: keep(endStops, keepEnd),
    startLead: clamp(d.startLead, 20, 240, 110), endLead: clamp(d.endLead, 0, 120, 15),
    walkStart: clamp(d.walkStart, 0, 60, 0), walkEnd: clamp(d.walkEnd, 0, 60, 0),
    dbProxy: d.dbProxy.trim(), dbId: d.dbId.trim(), dbKey: d.dbKey.trim()
  };
}
