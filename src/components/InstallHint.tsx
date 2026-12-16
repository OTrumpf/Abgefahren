import { useEffect, useMemo, useState } from "react";
import { currentEnv, installGuide, isStandalone } from "../lib/install";

interface InstallPromptEvent extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> }

/** Hinweis, wie die Seite als App auf den Startbildschirm kommt. Erkennt Gerät und Browser selbst; im Standalone-Modus unsichtbar. */
export function InstallHint() {
  const env = useMemo(currentEnv, []);
  const [standalone, setStandalone] = useState(isStandalone);
  const [prompt, setPrompt] = useState<InstallPromptEvent | null>(null);

  useEffect(() => {
    const onPrompt = (e: Event) => { e.preventDefault(); setPrompt(e as InstallPromptEvent); };
    const onInstalled = () => { setPrompt(null); setStandalone(true); };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => { window.removeEventListener("beforeinstallprompt", onPrompt); window.removeEventListener("appinstalled", onInstalled); };
  }, []);

  if (standalone) return null;
  const guide = installGuide(env, !!prompt);
  if (!guide) return null;

  const install = async () => {
    if (!prompt) return;
    await prompt.prompt();
    const { outcome } = await prompt.userChoice;
    if (outcome === "accepted") setPrompt(null);
  };

  return (
    <section className="install-hint" aria-label="Als App installieren">
      <h2>{guide.title}</h2>
      {prompt && <button type="button" className="btn primary" onClick={install}>Jetzt installieren</button>}
      <ol>{guide.steps.map(s => <li key={s}>{s}</li>)}</ol>
      {guide.note && <p className="hint">{guide.note}</p>}
    </section>
  );
}
