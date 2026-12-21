import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";
import App from "./App";
import { ErrorBoundary } from "./components/ErrorBoundary";

createRoot(document.getElementById("root")!).render(<StrictMode><ErrorBoundary><App /></ErrorBoundary></StrictMode>);

// Offline-Start (nur in der gebauten App). Der erste Besuch lädt die Dateien vor der Anmeldung, daher einmal nachreichen.
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  addEventListener("load", async () => {
    try {
      await navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`);
      if (navigator.serviceWorker.controller) return;
      await navigator.serviceWorker.ready;
      const cache = await caches.open("abgefahren-v1");
      const urls = performance.getEntriesByType("resource").map(e => e.name).filter(u => u.startsWith(location.origin + import.meta.env.BASE_URL) && /\/assets\/|\.svg$/.test(u));
      await cache.addAll([...new Set(urls)]);
    } catch { /* ohne Offline-Start weiter */ }
  });
}
