import { useLayoutEffect, useRef, useState } from "react";
import type { Conn, Ctx } from "../types";
import { connStatus } from "../lib/conn";
import { legCancelled } from "../lib/db";
import { diffMin, fmt } from "../lib/format";
import { colorVar, legendType, VEHICLE_TYPES, WalkIcon } from "./common";
import { axisLabels } from "../lib/axis";
import { termsOf } from "../lib/settings";
import type { ModeId } from "../types";

const PX_MAX = 9;   // Pixel pro Minute bei maximaler Vergrößerung (bisherige Darstellung)
const ZOOMS = [0.25, 0.35, 0.5, 0.7, 1];   // 1 = max. Vergrößerung
const TOP = 34, ROW_H = 34;
const markColor = (cls: "bad" | "ok" | "now") => cls === "now" ? "var(--fg)" : cls === "bad" ? "var(--bad)" : "var(--ok)";

export function Gantt({ conns, best, ctx, mode, viewKey }: { conns: Conn[]; best: Conn | null; ctx: Ctx; mode: ModeId; viewKey: number }) {
  const scroll = useRef<HTMLDivElement>(null);
  const [zi, setZi] = useState(ZOOMS.length - 1);
  const PX = PX_MAX * ZOOMS[zi];
  const pending = useRef<{ t: number; off: number } | null>(null);
  const terms = termsOf(mode);
  const now = new Date();
  let tMin = conns.length ? Math.min(...conns.map(c => Math.min(+c.depPlan, +c.depReal))) : 0;
  let tMax = conns.length ? Math.max(...conns.map(c => Math.max(+c.arrPlan, +c.arrReal))) : 0;
  const marks: { t: number; label: string; cls: "bad" | "ok" | "now" }[] = [];
  if (conns.length) {
    if (ctx.mode === "start") { marks.push({ t: +ctx.deadline!, label: terms.begin, cls: "bad" }); tMax = Math.max(tMax, +ctx.deadline!); }
    if (ctx.mode === "end") { marks.push({ t: +ctx.end!, label: terms.end, cls: "ok" }); tMin = Math.min(tMin, +ctx.end!); }
    if (+now > tMin - 600000 && +now < tMax) { marks.push({ t: +now, label: "jetzt", cls: "now" }); tMin = Math.min(tMin, +now); }
    tMin = Math.floor(tMin / 600000) * 600000 - 300000; tMax = Math.ceil(tMax / 600000) * 600000 + 300000;
  }
  const H = TOP + conns.length * ROW_H + 22;
  const W = Math.round((tMax - tMin) / 60000 * PX) + 56;
  const x = (t: number | Date) => 28 + (+t - tMin) / 60000 * PX;

  // Zoom: Zeitpunkt in der Mitte der Ansicht beibehalten
  const zoom = (d: number) => {
    const sc = scroll.current, n = Math.min(ZOOMS.length - 1, Math.max(0, zi + d));
    if (!sc || n === zi) return;
    const off = sc.clientWidth / 2;
    pending.current = { t: tMin + ((sc.scrollLeft + off - 28) / PX) * 60000, off };
    setZi(n);
  };
  useLayoutEffect(() => {
    const sc = scroll.current, p = pending.current;
    if (sc && p) { sc.scrollLeft = Math.max(0, x(p.t) - p.off); pending.current = null; }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zi]);

  // Beim Ansichtswechsel zur besten Verbindung scrollen, sonst die Stelle behalten
  useLayoutEffect(() => {
    const sc = scroll.current;
    if (sc && best) sc.scrollLeft = Math.max(0, x(Math.min(+best.depReal, +now > tMin ? +now : Infinity)) - sc.clientWidth / 3);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewKey]);

  if (!conns.length) return <div className="gantt"><div className="empty" style={{ padding: "0 12px" }}>Keine Verbindungen.</div></div>;

  const grid: React.ReactNode[] = [];
  for (let t = Math.ceil(tMin / 300000) * 300000; t <= tMax; t += 300000) {
    const major = new Date(t).getMinutes() % 15 === 0;
    grid.push(<line key={`l${t}`} x1={x(t)} x2={x(t)} y1={TOP - 8} y2={H - 18} stroke="var(--line)" strokeWidth={major ? 1.2 : 0.6} />);
  }
  for (const l of axisLabels(tMin, tMax, PX, x)) grid.push(<text key={`t${l.t}`} className={l.minor ? "axis minor" : "axis"} x={x(l.t)} y={17} textAnchor="middle">{l.text}</text>);
  const accent = "color-mix(in srgb, var(--accent) 14%, transparent)";
  const rows = conns.map((c, i) => {
    const y = TOP + i * ROW_H;
    const st = connStatus(c, ctx);
    const gLate = c.anyRt && diffMin(c.depReal, c.depPlan) > 0;
    const bad = st.cls === "bad" || gLate;
    return {
      fixed: <g key={i}>
        {c === best && <rect x={0} y={y} width={58} height={ROW_H - 4} fill={accent} />}
        <text className="lbl" x={50} y={y + 19} textAnchor="end" style={bad ? { fill: "var(--bad)" } : undefined}>{fmt(gLate ? c.depReal : c.depPlan)}</text>
      </g>,
      main: <g key={i}>
        {c === best && <rect x={0} y={y} width={W} height={ROW_H - 4} fill={accent} />}
        <line x1={x(c.depReal)} x2={x(c.arrReal)} y1={y + 15} y2={y + 15} stroke="var(--muted)" strokeWidth={1.5} strokeDasharray="2 3" />
        {c.legs.map((l, k) => {
          const x1 = x(l.depReal), x2 = Math.max(x(l.arrReal), x1 + 3), fill = colorVar(l.type);
          if (l.type === "PEDESTRIAN") return <line key={k} x1={x1} x2={x2} y1={y + 15} y2={y + 15} stroke={fill} strokeWidth={4} strokeDasharray="3 3" />;
          return <g key={k}>
            <rect x={x1} y={y + 5} width={x2 - x1} height={20} rx={4} fill={fill} opacity={legCancelled(l) ? .35 : undefined} />
            {x2 - x1 > 36 && <text className="seglbl" x={(x1 + x2) / 2} y={y + 19} textAnchor="middle">{l.line}</text>}
            {l.rt && (l.depDelay || 0) > 0 && <rect x={x(l.depPlan)} y={y + 26} width={Math.max(2, x1 - x(l.depPlan))} height={3} fill="var(--bad)" />}
          </g>;
        })}
        {c.transfers.filter(t => t.status !== "ok").map((t, k) => <circle key={k} cx={x(c.legs[t.toIdx].depReal)} cy={y + 15} r={6} fill="none" stroke={`var(--${t.status === "bad" ? "bad" : "warn"})`} strokeWidth={2.5} />)}
      </g>
    };
  });
  return (
    <div className="gantt">
      <div className="gwrap">
        <div className="gfix"><svg width={58} height={H} viewBox={`0 0 58 ${H}`}>{rows.map(r => r.fixed)}</svg></div>
        <div className="gscroll" ref={scroll}>
          <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Zeitstrahl der Verbindungen">
            {grid}
            {/* Marken-Linien hinter den Balken, damit Beschriftungen lesbar bleiben */}
            {marks.map(m => <line key={`ml${m.label}`} x1={x(m.t)} x2={x(m.t)} y1={TOP - 8} y2={H - 16} stroke={markColor(m.cls)} strokeWidth={2} strokeDasharray={m.cls === "now" ? "4 3" : undefined} />)}
            {rows.map(r => r.main)}
            {marks.map(m => <text key={`mt${m.label}`} x={x(m.t) + 4} y={H - 4} style={{ fill: markColor(m.cls), fontWeight: 700, fontSize: 12 }}>{m.label} {fmt(new Date(m.t))}</text>)}
          </svg>
        </div>
      </div>
      <div className="gzoom">
        <button type="button" onClick={() => zoom(-1)} disabled={zi === 0} aria-label="Zeitstrahl verkleinern">−</button>
        <button type="button" onClick={() => zoom(1)} disabled={zi === ZOOMS.length - 1} aria-label="Zeitstrahl vergrößern">+</button>
      </div>
      <div className="ghint">Seitlich wischen, um den Zeitstrahl zu verschieben.</div>
      <div className="legend">
        {VEHICLE_TYPES.filter(([t]) => conns.some(c => c.legs.some(l => legendType(l.type) === t))).map(([t, n]) => <span key={t}><i style={{ background: colorVar(t) }} />{n}</span>)}
        <span><i style={{ background: "repeating-linear-gradient(90deg,var(--walk) 0 3px,transparent 3px 6px)" }} /><WalkIcon /></span>
        <span><i style={{ background: "var(--bad)", height: 3 }} />Verspätung</span>
        <span><i style={{ background: "color-mix(in srgb,var(--accent) 30%,transparent)" }} />beste Verbindung</span>
      </div>
    </div>
  );
}
