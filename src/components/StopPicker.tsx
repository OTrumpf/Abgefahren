import { useEffect, useRef, useState } from "react";
import type { Stop, StopHit } from "../types";
import type { TransitProvider } from "../providers/types";
import { MAX_STOPS } from "../lib/settings";

interface FieldProps { provider: TransitProvider; label: string; value: Stop | null; onChange: (s: Stop) => void; onRemove?: () => void; autoFocus?: boolean }

/** Eine Haltestelle suchen und aus der Vorschlagsliste wählen */
export function StopField({ provider, label, value, onChange, onRemove, autoFocus }: FieldProps) {
  const [text, setText] = useState(value ? value.name : "");
  const [items, setItems] = useState<StopHit[] | null>(null);
  const [msg, setMsg] = useState("");
  const seq = useRef(0);
  const ctrl = useRef<AbortController | null>(null);
  const timer = useRef<number>(0);
  const list = useRef<HTMLUListElement>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => { setText(value ? value.name : ""); }, [value]);
  useEffect(() => () => { clearTimeout(timer.current); ctrl.current?.abort(); }, []);
  useEffect(() => { if (autoFocus) input.current?.focus(); }, [autoFocus]);

  const pick = (it: StopHit) => { onChange({ id: it.id, name: it.name, place: it.place }); setText(it.name); setItems(null); setMsg(""); };
  const onInput = (v: string) => {
    setText(v);
    clearTimeout(timer.current);
    const q = v.trim();
    if (q.length < 2) { setItems(null); setMsg(""); return; }
    timer.current = window.setTimeout(async () => {
      const my = ++seq.current;
      ctrl.current?.abort();
      const c = ctrl.current = new AbortController();
      const kill = setTimeout(() => c.abort(), 10000);
      try {
        const r = await provider.searchStops(q, c.signal);
        if (my === seq.current) { setItems(r); setMsg(""); }
      } catch (e) {
        if (my !== seq.current) return;
        setItems([]); setMsg(`Suche gerade nicht möglich (${(e as Error)?.message || e}).`);
      } finally { clearTimeout(kill); }
    }, 300);
  };
  const buttons = () => [...(list.current?.querySelectorAll("button") || [])] as HTMLButtonElement[];
  const differs = !!value && text.trim() !== value.name;

  return (
    <div className="stopfield">
      <div className="stoprow">
        <label>{label} ({provider.name})
          <input ref={input} type="search" value={text} placeholder="Haltestelle suchen …" autoComplete="off" autoCapitalize="off" spellCheck={false} enterKeyHint="search"
            onChange={e => onInput(e.target.value)}
            onKeyDown={e => {
              if (e.key === "Enter") { e.preventDefault(); if (items && items[0]) pick(items[0]); }
              else if (e.key === "ArrowDown" && buttons()[0]) { e.preventDefault(); buttons()[0].focus(); }
            }} />
        </label>
        {onRemove && <button type="button" className="rm" aria-label="Entfernen" onClick={onRemove}>✕</button>}
      </div>
      {items && (
        <ul className="sugg" ref={list}
          onKeyDown={e => {
            const bs = buttons(), i = bs.indexOf(document.activeElement as HTMLButtonElement);
            if (e.key === "ArrowDown" && bs[i + 1]) { e.preventDefault(); bs[i + 1].focus(); }
            if (e.key === "ArrowUp") { e.preventDefault(); (bs[i - 1] || input.current)?.focus(); }
          }}>
          {items.length
            ? items.map(it => (
              <li key={it.id}><button type="button" onClick={() => pick(it)}>{it.name}
                <small>{[it.place && !it.name.includes(it.place.split(" ")[0]) ? it.place : "", it.types.join(" · ")].filter(Boolean).join(" · ")}</small></button></li>))
            : <li className="msg">{msg || "Keine Haltestelle gefunden."}</li>}
        </ul>
      )}
      {!value
        ? <div className="chosen warn">Bitte eine Haltestelle suchen und aus der Liste wählen.</div>
        : <div className={`chosen${differs ? " warn" : ""}`}>{differs
          ? `Noch nicht übernommen. Bitte aus der Liste wählen. Aktuell: ${value.name}`
          : `Gewählt: ${value.name}${value.place && !value.name.includes(value.place.split(" ")[0]) ? " (" + value.place + ")" : ""}`}</div>}
    </div>
  );
}

/** Bis zu drei Haltestellen; null = noch nicht gewählt */
export function StopList({ provider, kind, list, onChange }: { provider: TransitProvider; kind: "start" | "end"; list: (Stop | null)[]; onChange: (l: (Stop | null)[]) => void }) {
  const label = kind === "start" ? "Start" : "Ziel";
  const [focusLast, setFocusLast] = useState(false);
  return (
    <>
      <div className="stoplist">
        {list.map((s, i) => (
          <StopField key={i} provider={provider} label={`${label}${list.length > 1 ? " " + (i + 1) : ""}`} value={s}
            autoFocus={focusLast && i === list.length - 1}
            onChange={n => onChange(list.map((x, k) => k === i ? n : x))}
            onRemove={list.length > 1 ? () => onChange(list.filter((_, k) => k !== i)) : undefined} />
        ))}
      </div>
      {list.length < MAX_STOPS && (
        <button type="button" className="addstop" onClick={() => { setFocusLast(true); onChange([...list, null]); }}>+ weiterer {label.toLowerCase() === "start" ? "Start" : "Ziel"}</button>
      )}
    </>
  );
}
