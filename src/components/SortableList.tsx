import { useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { Icon } from "./Icons";

/** Was `renderItem` für den Griff braucht: Sie setzt die Eigenschaften auf ein beliebiges Element (meist den Griff-Knopf). */
export interface SortHandle {
  "data-sort-handle": string;
  onPointerDown: (e: PointerEvent<HTMLElement>) => void;
  onPointerMove: (e: PointerEvent<HTMLElement>) => void;
  onPointerUp: (e: PointerEvent<HTMLElement>) => void;
  onPointerCancel: (e: PointerEvent<HTMLElement>) => void;
  onKeyDown: (e: KeyboardEvent<HTMLElement>) => void;
}

/** Neue Reihenfolge nach dem Verschieben von `from` nach `to` */
export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return [...list];
  const out = [...list];
  out.splice(to, 0, out.splice(from, 1)[0]);
  return out;
}

/** Ziel-Position beim Ziehen: Der Mittelpunkt des gezogenen Eintrags liegt über dem Eintrag, dessen Bereich ihn enthält */
export function dropIndex(rects: { top: number; bottom: number }[], from: number, dy: number): number {
  const r = rects[from];
  if (!r) return from;
  const c = (r.top + r.bottom) / 2 + dy;
  if (c <= rects[0].top) return 0;
  const last = rects.length - 1;
  if (c >= rects[last].bottom) return last;
  const i = rects.findIndex(x => c >= x.top && c < x.bottom);
  return i < 0 ? from : i; // Lücke zwischen zwei Einträgen: Position behalten
}

interface Drag { from: number; to: number; dy: number; startY: number; rects: { top: number; bottom: number }[]; id: number }

/**
 * Sortierbare Liste: Ziehen am Griff (Maus, Finger, Stift) oder mit den Pfeiltasten auf dem Griff.
 * Nur der Griff fängt Touch-Gesten ab (touch-action: none), der Rest der Liste scrollt normal.
 * Die Liste ist „kontrolliert“: `onMove(von, nach)` meldet die Änderung, der Aufrufer speichert die neue Reihenfolge.
 */
export function SortableList<T>({ items, getKey, onMove, renderItem, label, className, itemClassName, as: Tag = "ul" }: {
  items: readonly T[];
  getKey: (item: T) => string;
  onMove: (from: number, to: number) => void;
  renderItem: (item: T, index: number, handle: SortHandle, state: { dragging: boolean }) => ReactNode;
  /** Beschreibung der Liste für Screenreader, z. B. „Strecken“ */
  label: string;
  className?: string;
  itemClassName?: string;
  as?: "ul" | "ol" | "div";
}) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const [live, setLive] = useState("");
  const nodes = useRef(new Map<string, HTMLElement>());
  const refocus = useRef<string | null>(null);
  const names = items.map(getKey);

  // Nach einer Verschiebung per Tastatur bleibt der Fokus auf dem Griff desselben Eintrags
  useLayoutEffect(() => {
    const k = refocus.current;
    if (k == null) return;
    refocus.current = null;
    nodes.current.get(k)?.querySelector<HTMLElement>("[data-sort-handle]")?.focus();
  });

  const announce = (i: number) => setLive(`Position ${i + 1} von ${items.length}`);

  const handleFor = (i: number): SortHandle => ({
    "data-sort-handle": names[i],
    onPointerDown: e => {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      if (items.length < 2) return;
      const rects = names.map(k => { const r = nodes.current.get(k)!.getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; });
      e.currentTarget.setPointerCapture?.(e.pointerId);
      e.preventDefault();
      setDrag({ from: i, to: i, dy: 0, startY: e.clientY, rects, id: e.pointerId });
    },
    onPointerMove: e => {
      if (!drag || e.pointerId !== drag.id) return;
      const dy = e.clientY - drag.startY;
      setDrag({ ...drag, dy, to: dropIndex(drag.rects, drag.from, dy) });
    },
    onPointerUp: e => {
      if (!drag || e.pointerId !== drag.id) return;
      const { from, to } = drag;
      setDrag(null);
      if (from !== to) { onMove(from, to); announce(to); }
    },
    onPointerCancel: () => setDrag(null),
    onKeyDown: e => {
      const to = e.key === "ArrowUp" ? i - 1 : e.key === "ArrowDown" ? i + 1 : e.key === "Home" ? 0 : e.key === "End" ? items.length - 1 : -1;
      if (to < 0) return;
      e.preventDefault(); // kein Scrollen der Seite
      if (to >= items.length || to === i) return;
      refocus.current = names[i];
      onMove(i, to); announce(to);
    }
  });

  const shift = (i: number): CSSProperties | undefined => {
    if (!drag) return undefined;
    const { from, to, dy, rects } = drag;
    if (i === from) return { transform: `translateY(${dy}px)`, zIndex: 2, position: "relative", transition: "none" };
    const h = rects[from].bottom - rects[from].top, gap = rects.length > 1 ? Math.max(0, rects[1].top - rects[0].bottom) : 0;
    if (from < to && i > from && i <= to) return { transform: `translateY(${-(h + gap)}px)` };
    if (from > to && i >= to && i < from) return { transform: `translateY(${h + gap}px)` };
    return undefined;
  };

  const Wrap = Tag as "ul";
  const Item = (Tag === "div" ? "div" : "li") as "li";
  return (
    <>
      <Wrap className={`sortable${drag ? " is-dragging" : ""}${className ? " " + className : ""}`} aria-label={label}>
        {items.map((it, i) => (
          <Item key={names[i]} ref={(el: HTMLElement | null) => { if (el) nodes.current.set(names[i], el); else nodes.current.delete(names[i]); }}
            className={`sortitem${drag?.from === i ? " dragging" : ""}${itemClassName ? " " + itemClassName : ""}`} style={shift(i)}>
            {renderItem(it, i, handleFor(i), { dragging: drag?.from === i })}
          </Item>
        ))}
      </Wrap>
      <span className="sr-only" role="status" aria-live="polite">{live}</span>
    </>
  );
}

/** Griff-Knopf: sechs Punkte, mindestens 44 px groß. Mit den Pfeiltasten verschiebt man den Eintrag. */
export function GripButton({ handle, label }: { handle: SortHandle; label: string }) {
  return (
    <button type="button" className="grip" aria-label={`${label} verschieben`} title="Ziehen oder mit Pfeiltasten verschieben" {...handle}>
      <Icon name="grip" size={20} />
    </button>
  );
}
