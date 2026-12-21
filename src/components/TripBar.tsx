import { useEffect, useRef } from "react";
import type { Trip } from "../types";
import { MAX_TRIPS } from "../lib/trips";
import { Icon, TripGlyph } from "./Icons";

/** Gespeicherte Strecken zum schnellen Wechseln */
export function TripBar({ trips, active, onSelect, onAdd }: { trips: Trip[]; active: string; onSelect: (id: string) => void; onAdd: () => void }) {
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const b = bar.current, el = b?.querySelector<HTMLElement>("[aria-pressed=true]");
    if (b && el) b.scrollLeft = el.offsetLeft - (b.clientWidth - el.offsetWidth) / 2;
  }, [active, trips.length]);
  return (
    <div className="tripbar" ref={bar} role="group" aria-label="Meine Strecken">
      {trips.map(t => (
        <button key={t.id} type="button" className="trip" aria-pressed={t.id === active} onClick={() => onSelect(t.id)}>
          <TripGlyph icon={t.icon} size={18} />{t.name}
        </button>
      ))}
      {trips.length < MAX_TRIPS && <button type="button" className="trip add" aria-label="Neue Strecke" onClick={onAdd}><Icon name="plus" size={18} />{trips.length === 1 ? "Strecke" : ""}</button>}
    </div>
  );
}
