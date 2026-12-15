import type { ModeId, Settings, Stop } from "../types";
import { PROVIDERS, getProvider } from "../providers";
import { MODES, MODE_IDS, parseHM, termsOf } from "../lib/settings";
import { minusTime } from "../lib/format";
import { StopList } from "./StopPicker";

/** Entwurf der Einstellungen im Dialog bzw. in der Einführung (Haltestellen noch nicht alle gewählt) */
export interface Draft extends Omit<Settings, "startStops" | "endStops"> { startStops: (Stop | null)[]; endStops: (Stop | null)[] }

type Patch = (p: Partial<Draft>) => void;

export function ModeField({ d, set }: { d: Draft; set: Patch }) {
  return (
    <fieldset>
      <legend>Art des Wegs</legend>
      <div className="seg" role="group" aria-label="Art des Wegs">
        {MODE_IDS.map(m => <button key={m} type="button" aria-pressed={d.mode === m} onClick={() => set({ mode: m as ModeId })}>{MODES[m].name}</button>)}
      </div>
    </fieldset>
  );
}

export function ProviderField({ d, set }: { d: Draft; set: Patch }) {
  const provider = getProvider(d.providerId);
  return (
    <fieldset>
      <legend>Verkehrsverbund</legend>
      {PROVIDERS.length > 1
        ? <select aria-label="Verkehrsverbund" value={d.providerId} onChange={e => set({ providerId: e.target.value, startStops: [null], endStops: [null], startIdx: 0, endIdx: 0 })}>
          {PROVIDERS.map(p => <option key={p.id} value={p.id}>{p.name} · {p.region}</option>)}
        </select>
        : <div><b>{provider.name}</b> · {provider.longName}<div className="hint">{provider.region}. Weitere Verkehrsverbünde sind vorbereitet.</div></div>}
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
    <div className="hint">„{t.hin}“ fährt vom Start zum Ziel, „{t.rueck}“ zurück. Bei mehreren Punkten wechselst du über das Auswahlfeld in der Überschrift. Es werden nur Haltestellen der {provider.name}-Fahrplanauskunft angeboten.</div>
  </>;
}

export function RouteFields({ d, set }: { d: Draft; set: Patch }) {
  return <><ModeField d={d} set={set} /><ProviderField d={d} set={set} /><StopFields d={d} set={set} /></>;
}

export function TimeFields({ d, set }: { d: Draft; set: Patch }) {
  const t = termsOf(d.mode);
  const st = parseHM(d.schoolStart, { h: 7, m: 55 }), en = parseHM(d.schoolEnd, { h: 12, m: 45 });
  return <>
    <fieldset>
      <legend>{t.period}</legend>
      <label>{t.begin}<input type="time" value={d.schoolStart} required onChange={e => set({ schoolStart: e.target.value })} /></label>
      <label>{t.end}<input type="time" value={d.schoolEnd} required onChange={e => set({ schoolEnd: e.target.value })} /></label>
    </fieldset>
    <fieldset>
      <legend>Angezeigte Verbindungen</legend>
      <label>{t.hin}: Verbindungen ab
        <span className="inrow"><input type="number" min={20} max={240} step={5} inputMode="numeric" required value={d.startLead} onChange={e => set({ startLead: e.target.value === "" ? NaN : Number(e.target.value) })} /> <span>min vor {t.begin}</span></span>
      </label>
      <label>{t.rueck}: Verbindungen ab
        <span className="inrow"><input type="number" min={0} max={120} step={5} inputMode="numeric" required value={d.endLead} onChange={e => set({ endLead: e.target.value === "" ? NaN : Number(e.target.value) })} /> <span>min vor {t.end}</span></span>
      </label>
      <div className="hint">{t.hin}: Abfahrten ab {minusTime(st.h, st.m, Number.isFinite(d.startLead) ? d.startLead : 0)} Uhr · {t.rueck}: Abfahrten ab {minusTime(en.h, en.m, Number.isFinite(d.endLead) ? d.endLead : 0)} Uhr</div>
    </fieldset>
  </>;
}

/** Prüft den Entwurf; liefert eine Fehlermeldung und den Tab, in dem sie zu beheben ist */
export function validateDraft(d: Draft, tab: "route" | "times"): { error: string; tab: "route" | "times" } | null {
  const t = termsOf(d.mode);
  if (!parseHM(d.schoolStart) || !parseHM(d.schoolEnd)) return { error: `Bitte ${t.begin} und ${t.end} als Uhrzeit angeben.`, tab: "times" };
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
    dbProxy: d.dbProxy.trim(), dbId: d.dbId.trim(), dbKey: d.dbKey.trim()
  };
}
