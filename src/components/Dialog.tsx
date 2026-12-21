import { useEffect, useRef, type ReactNode } from "react";
import { Icon } from "./Icons";

/** Modaler Dialog; auf dem Handy als Blatt von unten, das die ganze Breite nutzt */
export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d || d.open) return;
    if (typeof d.showModal === "function") d.showModal(); else d.setAttribute("open", "");
  }, []);
  return (
    <dialog className="sheet" ref={ref} aria-label={title} onCancel={e => { e.preventDefault(); onClose(); }}>
      <div className="sheet-head"><h2>{title}</h2><button type="button" className="iconbtn" aria-label="Schließen" onClick={onClose}><Icon name="close" /></button></div>
      {children}
    </dialog>
  );
}
