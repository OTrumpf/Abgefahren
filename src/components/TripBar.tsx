import { useEffect, useRef } from "react";
import type { Trip } from "../types";
import { inHolidays, MAX_TRIPS } from "../lib/trips";
import { Icon, TripGlyph } from "./Icons";

/** Gespeicherte Strecken zum schnellen Wechseln */
export function TripBar({ trips, active, onSelect, onAdd, onTermin }: { trips: Trip[]; active: string; onSelect: (id: string) => void; onAdd: () => void; onTermin: () => void }) {
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const b = bar.current, el = b?.querySelector<HTMLElement>("[aria-pressed=true]");
    if (b && el) b.scrollLeft = el.offsetLeft - (b.clientWidth - el.offsetWidth) / 2;
  }, [active, trips.length]);
  // Schulweg mit Haken „In Ferien nicht anzeigen“ ist in den Ferien ausgeblendet (die aktive Strecke bleibt sichtbar)
  const now = new Date();
  const shown = trips.filter(t => t.id === active || !(t.settings.skipHolidays && inHolidays(t.settings, now)));
  return (
    <div className="tripbar" ref={bar} role="group" aria-label="Meine Strecken">
      {shown.map(t => (
        <button key={t.id} type="button" className="trip" aria-pressed={t.id === active} onClick={() => onSelect(t.id)}>
          <TripGlyph icon={t.icon} size={18} />{t.name}
        </button>
      ))}
      <button type="button" className="trip add" aria-label="Termin aus dem Kalender übernehmen" onClick={onTermin}><Icon name="calendar" size={18} /></button>
      {trips.length < MAX_TRIPS && <button type="button" className="trip add" aria-label="Neue Strecke" onClick={onAdd}><Icon name="plus" size={18} />{trips.length === 1 ? "Strecke" : ""}</button>}
    </div>
  );
}
