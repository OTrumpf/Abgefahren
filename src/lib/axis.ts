// Beschriftung der Zeitachse: wählt Labels nach Priorität (Stunde/halbe > Viertel > 5 min)
// und lässt jedes weg, das mit einem bereits gesetzten überlappen würde.
export interface AxisLabel { t: number; text: string; minor: boolean }

const MIN5 = 300000;
const W_MAJOR = 46, W_MINOR = 20, GAP = 6;   // geschätzte Textbreiten in px (+ Mindestabstand)

export function axisLabels(tMin: number, tMax: number, pxPerMin: number, xOf: (t: number) => number): AxisLabel[] {
  const cand: (AxisLabel & { prio: number; w: number })[] = [];
  for (let t = Math.ceil(tMin / MIN5) * MIN5; t <= tMax; t += MIN5) {
    const d = new Date(t), m = d.getMinutes();
    const hh = String(d.getHours()).padStart(2, "0"), mm = String(m).padStart(2, "0");
    if (m === 0) cand.push({ t, text: `${hh}:${mm}`, minor: false, prio: 0, w: W_MAJOR });
    else if (m === 30) cand.push({ t, text: `${hh}:${mm}`, minor: false, prio: 1, w: W_MAJOR });
    else if (m % 15 === 0) cand.push({ t, text: `${hh}:${mm}`, minor: false, prio: 2, w: W_MAJOR });
    else cand.push({ t, text: mm, minor: true, prio: 3, w: W_MINOR });
  }
  const placed: { x: number; w: number }[] = [], out: AxisLabel[] = [];
  const free = (x: number, w: number) => placed.every(p => Math.abs(p.x - x) >= (p.w + w) / 2 + GAP);
  for (const c of [...cand].sort((a, b) => a.prio - b.prio)) {
    const x = xOf(c.t);
    if (!free(x, c.w)) continue;
    placed.push({ x, w: c.w });
    out.push(c);
  }
  void pxPerMin;
  return out.sort((a, b) => a.t - b.t);
}
