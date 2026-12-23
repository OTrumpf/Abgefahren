// Die Kurzbefehl-Datei (.shortcut) geht nie über diesen Speicher: Sonst benennt Safari den Download um (.shortcut.html).
// Offline-Start: Die App öffnet auch ohne Empfang. Seite immer zuerst aus dem Netz (sonst bliebe eine alte Version stehen),
// Dateien mit Prüfsumme im Namen aus dem Speicher. Fahrplandaten laufen nie über diesen Speicher.
const CACHE = "abgefahren-v1";
const MAX_FILES = 80;

self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.add(self.registration.scope)).catch(() => {}).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith("abgefahren-") && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

async function put(req, res) {
  const c = await caches.open(CACHE);
  await c.put(req, res);
  const keys = await c.keys();
  // Älteste Dateien früherer Versionen entfernen, die Startseite behalten
  const old = keys.filter(k => k.url.includes("/assets/"));
  await Promise.all(old.slice(0, Math.max(0, old.length - MAX_FILES)).map(k => c.delete(k)));
}

self.addEventListener("fetch", e => {
  const { request } = e, url = new URL(request.url), scope = self.registration.scope;
  if (request.method !== "GET" || !request.url.startsWith(scope) || url.pathname.endsWith("/version.json") || url.pathname.endsWith(".shortcut")) return;
  if (request.mode === "navigate") {
    e.respondWith(fetch(request).then(res => { if (res.ok && (res.headers.get("content-type") || "").includes("text/html")) e.waitUntil(put(scope, res.clone())); return res; }).catch(async () => (await caches.match(scope, { ignoreVary: true })) || Response.error()));
    return;
  }
  if (!url.pathname.includes("/assets/") && !/\.(svg|png|webmanifest)$/.test(url.pathname)) return;
  e.respondWith(caches.match(request, { ignoreVary: true }).then(hit => hit || fetch(request).then(res => { if (res.ok) e.waitUntil(put(request, res.clone())); return res; })));
});
