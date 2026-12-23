import { Fragment, useState } from "react";
import type { CSSProperties } from "react";
import type { Conn, Ctx, GoneEntry, Leg, LatLng } from "../types";
import { useStore } from "../lib/trips";
import { view360Url } from "../lib/view360";
import type { AltMenu, View } from "../engine/Engine";
import { useEngine } from "../engine/context";
import { connStatus, leaveAt, railFix, railP, transferWalking, walkingAt as walkingAtLeg, walkingNow } from "../lib/conn";
import { connDbDiffers, dbDone, legCancelled } from "../lib/db";
import { diffMin, fmt, sameDay, shortName } from "../lib/format";
import { Chip, colorVar, DateTag, DbTag, Delay, Done, TimeView, useTick, WalkIcon, Wx } from "./common";
import { connText, saveIcs, shareText } from "../lib/share";
import { Icon } from "./Icons";
import { MapBox, MapView } from "./MapView";
import { lineKey } from "../lib/db";

// Aufgeklappt-Zustand an der Basisverbindung merken, damit er beim Wechsel des Anschlusses erhalten bleibt
const OPEN_X = new Set<string>();

const changesText = (c: Conn) => { const n = Math.max(0, c.vehicles.length - 1); return n === 0 ? "ohne Umstieg" : n === 1 ? "1 Umstieg" : `${n} Umstiege`; };

function Rail({ l }: { l: Leg }) {
  useTick();
  if (legCancelled(l)) return <div className="rail" />;
  const ds = dbDone(l, "dp"), as = dbDone(l, "ar");
  const d = +(ds || l.depReal), a = Math.max(+(as || l.arrReal), d);
  const p = railFix(railP(d, a, Date.now()), !!ds, !!as);
  return <div className={`rail${p > 0 && p < 1 ? " run" : ""}`} style={{ "--p": p.toFixed(4) } as CSSProperties}><b className="done" /><i className="pt" /></div>;
}

function XPlan({ c, ti, xkey }: { c: Conn; ti: number; xkey: string }) {
  const t = c.transfers[ti];
  useTick();
  const walking = t.walk > 0 && transferWalking(c, t, Date.now());
  const [open, setOpen] = useState(OPEN_X.has(xkey));
  return (
    <details className="xplan" open={open} onToggle={e => {
      const o = e.currentTarget.open;
      if (o) OPEN_X.add(xkey); else OPEN_X.delete(xkey);
      setOpen(o);
    }}>
      <summary aria-label="Umsteigeplan ein- oder ausblenden">
        <span className={`pill ${t.status}`}>
          <span>Umstiegszeit {t.total} min{t.total !== t.totalPlan ? (t.totalPlan < 0 ? " (planmäßig verpasst)" : ` (geplant ${t.totalPlan})`) : ""}
            {t.walk ? <>, davon <WalkIcon walking={walking} /> {t.walk} min · Puffer {t.real} min</> : null}</span>
          <svg className="caret" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6.6 9.2a1 1 0 0 1 1.4-.1L12 12.6l4-3.5a1 1 0 1 1 1.3 1.5l-4.6 4a1 1 0 0 1-1.3 0l-4.6-4a1 1 0 0 1-.2-1.4z" /></svg>
        </span>
      </summary>
      {open && <div className="mapbox"><MapView conn={c} transferIdx={ti} /></div>}
    </details>
  );
}

function AltSelect({ v, ti, hero }: { v: View; ti: number; hero: boolean }) {
  const engine = useEngine();
  const m: AltMenu | undefined = v.menus.get(ti);
  if (!m || (!m.opts.length && !m.lost)) return null;
  const label = (a: Conn) => {
    const f = a.firstVehicle, more = a.vehicles.length - 1;
    // Abfahrt → Ankunft der ersten Fahrt am Umstiegshalt (wie im Abschnitt darüber), dann die Ankunft am Ziel, die Umstiege zuletzt; kurz genug, damit auf dem iPhone nichts abgeschnitten wird
    return `${f.line} ${fmt(f.depReal)}→${fmt(f.arrReal)} · Ziel ${fmt(a.arrReal)}${more ? ` · ${more} Umst.` : ""}`;
  };
  return (
    <label className={`alt${m.sel ? " picked" : ""}`}>
      {m.sel ? "Selbst gewählter Anschluss" : "Weitere Anschlüsse"}
      <select className="altsel" value={m.sel}
        onFocus={() => engine.setSelectFocus(true)} onBlur={() => engine.setSelectFocus(false)}
        onChange={e => { e.currentTarget.blur(); engine.pickAlt(v.base.sig, ti, e.currentTarget.value, hero); }}>
        <option value="">Geplant: {label(m.planned)}{m.planned.cancelled ? " · fällt aus" : ""}</option>
        {m.opts.map(a => <option key={a.sig} value={a.sig}>{label(a)}</option>)}
      </select>
      {m.lost && <span className="note">Der gewählte Anschluss ist nicht mehr verfügbar, angezeigt wird der geplante.</span>}
    </label>
  );
}

/** Link zur 360°-Ansicht einer Haltestelle (nur, wenn in den Einstellungen eingeschaltet) */
function View360Link({ p, name }: { p: LatLng | null; name: string }) {
  const kind = useStore().prefs.view360;
  const url = view360Url(kind, p);
  if (!url) return null;
  return <> <a className="v360" href={url} target="_blank" rel="noopener noreferrer" aria-label={`360°-Ansicht von ${name} öffnen (${kind === "google" ? "Google Street View" : "Mapillary"})`}>360°</a></>;
}

function Legs({ v, role }: { v: View; role: "hero" | "card" }) {
  useTick();
  const c = v.conn;
  const now = Date.now();
  const walkingAt = (i: number) => walkingAtLeg(c, i, now);
  // Wetter nur in der Karte der besten Verbindung: an jeder Abfahrtsstation zur Abfahrt, am Ziel zur Ankunft
  const wx = role === "hero";
  const lastV = c.vehicles[c.vehicles.length - 1];
  return <>{c.legs.map((l, i) => {
    const walk = l.type === "PEDESTRIAN";
    const t = c.transfers.find(x => x.toIdx === i);
    const ti = t ? c.transfers.indexOf(t) : -1;
    return (
      <Fragment key={i}>
        {t && <div className="xfer"><XPlan c={c} ti={ti} xkey={`${role}x${ti}:${v.base.sig}`} /></div>}
        <div className={`leg${walk ? " walk" : ""}`} style={{ "--c": colorVar(l.type) } as CSSProperties}>
          <div className="tm">{walk ? null : <><TimeView planned={l.depPlan} real={l.depReal} delay={l.depDelay} rt={l.rt} /><DbTag leg={l} kind="dp" /></>}</div>
          <Rail l={l} />
          <div className="txt">
            {walk
              ? <div className="dir"><WalkIcon walking={walkingAt(i)} /> {l.dur} min nach {l.to}</div>
              : <>
                <div>
                  <span className="stn">{l.from}</span><View360Link p={l.fromLL} name={l.from} />
                  {wx && <Wx p={l.fromLL} time={l.depReal} />}
                  {l.platform ? <> <span className="dir plat">Gl./Steig {l.platform}{l.platformChanged ? " (geändert)" : ""}</span></> : null}
                </div>
                <div className="chips">
                  <Chip type={l.type} line={l.line} /><span className="dir">Richtung {l.dest}</span>{" "}
                  {dbDone(l, "dp") ? null : <Delay delay={l.depDelay} rt={l.rt} cancelled={legCancelled(l)} />}{" "}<Done leg={l} kind="dp" />
                </div>
                <div className="dir">
                  an {l.to}{l === lastV && <View360Link p={l.toLL} name={l.to} />} <TimeView planned={l.arrPlan} real={l.arrReal} delay={l.arrDelay} rt={l.rt} /><DbTag leg={l} kind="ar" />{" "}
                  <Done leg={l} kind="ar" />{wx && l === lastV && <Wx p={l.toLL} time={l.arrReal} />}
                </div>
                {l.msgs.map((m, k) => <div key={k} className="note">⚠︎ {m}</div>)}
              </>}
          </div>
        </div>
        {t && <AltSelect v={v} ti={ti} hero={role === "hero"} />}
      </Fragment>
    );
  })}</>;
}

function ConnHead({ c, ctx, isBest }: { c: Conn; ctx: Ctx; isBest: boolean }) {
  useTick();
  const st = connStatus(c, ctx);
  return <>
    <div className="times">
      <TimeView planned={c.depPlan} real={c.depReal} delay={null} rt={c.anyRt} /> → <TimeView planned={c.arrPlan} real={c.arrReal} delay={null} rt={c.anyRt} />
    </div>
    <div className="meta"><DateTag d={c.depPlan} />{diffMin(c.arrReal, c.depReal)} min, {changesText(c)}</div>
    <div className="row2">
      {isBest && <span className="pill ok">Empfohlen</span>}
      {c.custom && <span className="pill info">Eigene Auswahl</span>}
      {st.txt && <span className={`pill ${st.cls}`}>{st.txt}</span>}
      {connDbDiffers(c) && <span className="pill warn" title="Die DB meldet für die S-Bahn eine andere Zeit als der Verbund">DB weicht ab</span>}
      {c.legs.map((l, i) => <Chip key={i} type={l.type} line={l.line} dur={l.dur} walking={l.type === "PEDESTRIAN" && walkingNow(c, Date.now())} />)}
      <span className="sub">über {shortName(c.via)}</span>
    </div>
  </>;
}

/** Was als Nächstes zu tun ist: losgehen, einsteigen oder ankommen */
export function headline(c: Conn, ctx: Ctx, now: Date): { label: string; value: string; sub: string } {
  const f = c.firstVehicle, gone = dbDone(f, "dp"), toDep = diffMin(f.depReal, now), toArr = diffMin(c.arrReal, now);
  const at = `${fmt(f.depReal)} ab ${f.from}${f.platform ? `, Gleis ${f.platform}` : ""}`;
  if (c.cancelled) return { label: "Diese Fahrt", value: "fällt aus", sub: at };
  if (gone || toDep < 0) return toArr > 0
    ? { label: "Unterwegs, Ankunft in", value: `${toArr} min`, sub: `${fmt(c.arrReal)} an ${c.legs[c.legs.length - 1].to}` }
    : { label: "Abgefahren um", value: fmt(gone || f.depReal), sub: at };
  // Losgehen: eigener Fußweg zur Haltestelle und Fußwege, die die Auskunft vor die erste Fahrt setzt
  const leave = leaveAt(c, ctx) ?? c.depReal, walk = diffMin(f.depReal, leave);
  const go = walk > 0 && diffMin(leave, now) >= 0, t = go ? leave : f.depReal, n = diffMin(t, now);
  const label = go ? "Losgehen" : "Abfahrt", sub = walk > 0 ? `${at} · ${walk} min Fußweg` : at;
  if (n > 90 || !sameDay(t, now)) return { label: `${label} um`, value: fmt(t), sub };
  return n === 0 ? { label, value: "jetzt", sub } : { label: `${label} in`, value: `${n} min`, sub };
}

/** Fahrt als Band: Breite der Abschnitte entspricht der Fahrzeit */
function Ribbon({ c }: { c: Conn }) {
  return (
    <div className="ribbon" aria-hidden="true">
      {c.legs.map((l, i) => {
        const t = c.transfers.find(x => x.toIdx === i), wait = t ? Math.max(0, t.real) : 0;
        return <Fragment key={i}>
          {t && <i className={`gap ${t.status}`} style={{ flexGrow: Math.max(1, wait) }} />}
          <span className={`${l.type === "PEDESTRIAN" ? "walk" : ""}${legCancelled(l) ? " gone" : ""}`} style={{ flexGrow: l.dur, "--c": colorVar(l.type) } as CSSProperties}>{l.type === "PEDESTRIAN" ? null : l.line}</span>
        </Fragment>;
      })}
    </div>
  );
}

function Actions({ c, ctx }: { c: Conn; ctx: Ctx }) {
  const [msg, setMsg] = useState("");
  const share = async () => {
    const r = await shareText(connText(c));
    setMsg(r === "copied" ? "In die Zwischenablage kopiert." : r === "failed" ? "Teilen ist in diesem Browser nicht möglich." : "");
    if (r !== "shared") setTimeout(() => setMsg(""), 4000);
  };
  return (
    <div className="actions">
      <button type="button" className="btn" onClick={share}><Icon name="share" size={18} />Teilen</button>
      {c.depReal > new Date() && <button type="button" className="btn" onClick={() => saveIcs(c, ctx)}><Icon name="calendar" size={18} />In den Kalender</button>}
      <span className="hint" role="status">{msg}</span>
    </div>
  );
}

const Skeleton = () => <section className="hero" aria-busy="true" aria-label="Verbindungen werden geladen"><div className="panel skel"><i /><i /><i /></div><div className="skel body"><i /><i /><i /></div></section>;

export function Hero({ v, ctx, nav, error, unchecked = null }: { v: View | null; ctx: Ctx | null; nav: { prev: boolean; next: boolean }; error: unknown; unchecked?: "last" | "pattern" | null }) {
  const engine = useEngine();
  useTick();
  if (error && !v) {
    return (
      <section className="hero notice" aria-live="polite">
        <h2>Keine Live-Daten</h2>
        <p>Die Auskunft ({engine.provider.name}) antwortet gerade nicht. Prüfe deine Internetverbindung und versuche es noch einmal.</p>
        <button type="button" className="btn primary" onClick={() => engine.reload()}>Erneut versuchen</button>
        <p className="hint">Meldung: {String((error as Error)?.message || error)}</p>
      </section>
    );
  }
  if (!ctx) return <Skeleton />;
  const c = v && v.conn;
  if (!c) return (
    <section className="hero notice" aria-live="polite">
      <h2>Keine Verbindung gefunden</h2>
      <p>{ctx.mode === "now" ? (ctx.at ? "Ab dieser Uhrzeit fährt in den nächsten zwei Stunden auf dieser Strecke nichts." : "In den nächsten zwei Stunden fährt auf dieser Strecke nichts.") : "Für diesen Zeitraum gibt es auf dieser Strecke keine Fahrt. Mehr Vorlauf in den Einstellungen der Strecke hilft oft."}</p>
    </section>
  );
  const h = headline(c, ctx, new Date()), st = connStatus(c, ctx);
  return (
    <section className="hero">
      <div className="panel">
        <div className="tagrow">
          <span className="tag">{c.custom ? "Eigene Auswahl" : "Beste Verbindung"}<DateTag d={c.depPlan} /></span>
          <div className="nav">
            <button type="button" aria-label="Frühere Verbindung" disabled={!nav.prev} onClick={() => engine.navigate(-1)}><Icon name="left" /></button>
            <button type="button" aria-label="Spätere Verbindung" disabled={!nav.next} onClick={() => engine.navigate(1)}><Icon name="right" /></button>
          </div>
        </div>
        <div className="count" aria-live="polite"><span>{h.label}</span><b>{h.value}</b></div>
        <div className="countsub">{h.sub}</div>
        <Ribbon c={c} />
        <div className="ends">
          <span><TimeView planned={c.depPlan} real={c.depReal} delay={null} rt={c.anyRt} /></span>
          <span className="mid">{diffMin(c.arrReal, c.depReal)} min, {changesText(c)}</span>
          <span><TimeView planned={c.arrPlan} real={c.arrReal} delay={null} rt={c.anyRt} /></span>
        </div>
        {(st.txt || connDbDiffers(c) || unchecked) && <div className="row2">
          {unchecked && <span className="pill warn" title="Gemerkte Fahrt, die Auskunft hat sie noch nicht bestätigt">{unchecked === "pattern" ? "Gewohnte Fahrt, wird geprüft" : "Zwischenstand, wird geprüft"}</span>}
          {st.txt && <span className={`pill ${st.cls}`}>{st.txt}</span>}
          {connDbDiffers(c) && <span className="pill warn" title="Die DB meldet für die S-Bahn eine andere Zeit als der Verbund">DB weicht ab</span>}
        </div>}
      </div>
      <div className="legs"><Legs v={v} role="hero" /></div>
      <Actions c={c} ctx={ctx} />
      <MapBox conn={c} />
    </section>
  );
}

function GoneCard({ x }: { x: GoneEntry }) {
  return (
    <div className="card gone">
      <div className="times">{fmt(x.depPlan)}</div>
      <div className="meta"><DateTag d={x.depPlan} /><span className="pill bad">{x.db ? "Fällt aus laut DB" : "Fällt aus"}</span></div>
      <div className="row2"><Chip type={x.type} line={x.line} /><span className="sub">{x.from ? `ab ${x.from} · ` : ""}Richtung {x.dest}</span></div>
      {x.msgs.map((m, i) => <div key={i} className="note" style={{ gridColumn: "1/-1" }}>⚠︎ {m}</div>)}
    </div>
  );
}

export function ConnList({ views, best, ctx, cancelled }: { views: View[]; best: Conn | null; ctx: Ctx; cancelled: GoneEntry[] }) {
  const engine = useEngine();
  const [openSig, setOpenSig] = useState<string | null>(null);
  // Ausfälle, die nicht schon als Verbindung in der Liste stehen
  const gone = cancelled.filter(x => !views.some(v => v.conn.vehicles.some(l => legCancelled(l) && l.line === x.line && l.fromId === x.stop && +l.depPlan === +x.depPlan)));
  if (!views.length && !gone.length) return <div className="list"><div className="empty">Keine Verbindungen gefunden.</div></div>;
  const items: { t: number; node: React.ReactNode }[] = views.map(v => {
    const c = v.conn, id = v.base.sig;
    const st = connStatus(c, ctx);
    const isBest = v.base === best && !c.custom;
    const dim = st.txt === "abgefahren" || st.txt === "zu spät" || c.cancelled;
    const open = openSig === id;
    return {
      t: +v.base.depPlan, node: (
        <details key={id} className={`card${isBest ? " best" : ""}${dim ? " dim" : ""}`} open={open}
          onToggle={e => {
            if (e.currentTarget.open) { setOpenSig(id); engine.expanded(id); } else setOpenSig(cur => cur === id ? null : cur);
          }}>
          <summary><ConnHead c={c} ctx={ctx} isBest={isBest} /></summary>
          {open && <div className="legs"><Legs v={v} role="card" /><MapBox conn={c} /></div>}
        </details>
      )
    };
  });
  gone.forEach((x, i) => items.push({ t: +x.depPlan, node: <GoneCard key={`g${i}`} x={x} /> }));
  return <div className="list">{items.sort((a, b) => a.t - b.t).map(x => x.node)}</div>;
}

export function Board({ title, board, cancelled, stopId }: { title: string; board: import("../types").Departure[] | null; cancelled: GoneEntry[]; stopId: string }) {
  return (
    <section>
      <h2 style={{ marginBottom: 8 }}>{title}</h2>
      <div className="board">
        {board === null ? <div className="empty" style={{ padding: 12 }}>Abfahrtstafel gerade nicht verfügbar.</div>
          : !board.length ? <div className="empty" style={{ padding: 12 }}>Keine passenden Abfahrten in nächster Zeit.</div>
          : (
            <table>
              <thead><tr><th>Ab</th><th>Linie</th><th>Ziel</th><th style={{ textAlign: "right" }}>Status</th></tr></thead>
              <tbody>
                {board.map((d, i) => {
                  const dbGone = cancelled.some(x => x.db && x.stop === stopId && lineKey(x.line) === lineKey(d.label) && Math.abs(+x.depPlan - +d.planned) < 60000);
                  return (
                    <tr key={i}>
                      <td><TimeView planned={d.planned} real={d.real} delay={d.delay} rt={d.realtime} /></td>
                      <td><Chip type={d.type} line={d.label} /></td>
                      <td>{d.destination}{d.platform ? <> <span className="sub plat">Gl. {d.platform}{d.platformChanged ? "!" : ""}</span></> : null}</td>
                      <td className="r"><Delay delay={d.delay} rt={d.realtime} cancelled={d.cancelled || dbGone} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
      </div>
    </section>
  );
}
