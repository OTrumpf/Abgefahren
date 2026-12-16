import { useEffect, useState } from "react";
import { fetchLatestVersion, newer, reloadFresh } from "../lib/update";

/** Prüft bei Start und bei jeder Rückkehr in die App, ob eine neuere Version veröffentlicht ist, und bietet dann das Neuladen an. */
export function UpdateBanner() {
  const [latest, setLatest] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let running = false;
    const check = async () => {
      if (running || document.visibilityState === "hidden") return;
      running = true;
      const v = await fetchLatestVersion();
      running = false;
      if (v && newer(v, __APP_VERSION__)) setLatest(v);
    };
    check();
    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    window.addEventListener("pageshow", check);
    return () => {
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("focus", check);
      window.removeEventListener("pageshow", check);
    };
  }, []);

  if (!latest) return null;
  return (
    <div className="update-banner" role="status">
      <span>Neue Version {latest} verfügbar (installiert: {__APP_VERSION__}).</span>
      <button type="button" disabled={busy} onClick={() => { setBusy(true); reloadFresh(); }}>{busy ? "Lädt …" : "Jetzt aktualisieren"}</button>
    </div>
  );
}
