/** Versionsprüfung: Die gebaute App kennt ihre Version (__APP_VERSION__), die aktuelle steht in version.json auf dem Server. */

export function newer(remote: string, local: string): boolean {
  const a = remote.split(".").map(Number), b = local.split(".").map(Number);
  for (let i = 0; i < 3; i++) {
    const d = (a[i] || 0) - (b[i] || 0);
    if (d) return d > 0;
  }
  return false;
}

/** Liefert die veröffentlichte Version oder null (offline, Fehler). Umgeht jeden Cache. */
export async function fetchLatestVersion(): Promise<string | null> {
  try {
    const url = `${import.meta.env.BASE_URL}version.json?t=${Date.now()}`;
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) return null;
    const v = (await res.json())?.version;
    return typeof v === "string" && /^\d+\.\d+\.\d+$/.test(v) ? v : null;
  } catch { return null; }
}

/** Lädt die Seite neu und holt dabei Startseite und Version frisch am Cache vorbei (auch in der Startbildschirm-App). */
export async function reloadFresh(): Promise<void> {
  try {
    await Promise.all([
      fetch(location.pathname, { cache: "reload" }),
      fetch(`${import.meta.env.BASE_URL}version.json`, { cache: "reload" })
    ]);
  } catch { /* offline: einfaches Neuladen versuchen */ }
  try {
    const regs = await navigator.serviceWorker?.getRegistrations?.();
    await Promise.all((regs ?? []).map(r => r.unregister()));
  } catch { /* kein Service Worker */ }
  location.reload();
}
