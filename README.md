<p align="center"><img src="public/apple-touch-icon.png" alt="Abgefahren" width="120"></p>

# Abgefahren

Live-Abfahrten, Umstiege und Verspätungen für den täglichen Weg mit S-Bahn und Bus. Gedacht für Schüler, Pendler und Berufstätige mit längeren Wegen über mehrere Verkehrsmittel, vor allem dort, wo die S-Bahn gern zu spät kommt. Die App zeigt die beste Verbindung, prüft jeden Anschluss und bietet Alternativen an.

Statische Web-App (Vite, React, TypeScript), gehostet auf GitHub Pages: https://otrumpf.github.io/Abgefahren/

## Was die App kann

- **Mehrere Strecken** (bis zu 8), z. B. Schule, Arbeit, Zahnarzt: je eigene Haltestellen, Wochentage, Zeiten, Fußwege und eigenes Verkehrsnetz. Beim Öffnen erscheint die Strecke, die nach Tag und Uhrzeit passt (abschaltbar).
- **Losgeh-Zeit:** Mit eingestelltem Fußweg zählt die App bis zum Losgehen herunter und empfiehlt nur erreichbare Fahrten.
- **Verkehrsnetze:** ganz Bayern (MVV, VGN, AVV und alle übrigen Orte) über dieselbe MVG-Schnittstelle wie bisher, das übrige Deutschland über [Transitous](https://transitous.org).
- **Weitergeben:** Verbindung als Text teilen oder mit Erinnerung in den Kalender legen; ganze Strecke als Link oder QR-Code (ohne Fußwege und DB-Zugang).
- **Offline:** Die App öffnet ohne Empfang und zeigt die zuletzt geladenen Fahrten (bis 4 Stunden alt).

Beim ersten Aufruf führt eine kurze Einführung zur ersten Strecke. Alles liegt nur im Browser (`localStorage`, Schlüssel `abgefahren-trips`; die aktive Strecke zusätzlich im früheren Schlüssel `abgefahren-settings`, der beim Update übernommen wird). Den optionalen DB-Abgleich richtest du unter Einstellungen → DB ein.

## Entwickeln

```sh
npm ci
npm run dev        # http://localhost:5173/Abgefahren/
npm run typecheck  # TypeScript-Prüfung
npm test           # Tests (Vitest, Testing Library); npm run test:watch zum Mitlaufen
npm run test:coverage  # Tests mit Abdeckungsbericht
npm run build      # Typprüfung + Produktions-Build nach dist/
```

Die Live-Daten kommen direkt aus dem Browser von der MVG-Schnittstelle (`www.mvg.de/api/bgw-pt/v3`, CORS offen, inoffiziell, nur private Nutzung). Sie deckt auch das übrige Bayern ab. Alle anderen Netze laufen über Transitous (MOTIS-API). Deren [Nutzungsregeln](https://transitous.org/api/) verlangen quelloffene, nicht kommerzielle Apps, sparsame Abfragen und einen Link auf die Quellen; deshalb stellt die App dort eine breite Suche statt vieler kleiner (`gentle` im `TransitProvider`). Es werden keine Schlüssel im Repository gespeichert.

## Tests und Qualitätssicherung

- Tests liegen neben dem Code (`*.test.ts`/`*.test.tsx`), Hilfen in `src/test/`. Die Zeitzone ist auf `Europe/Berlin` festgelegt, Netzwerkzugriffe werden gemockt (kein Test spricht mit MVG oder DB).
- Die CI (`.github/workflows/ci.yml`) prüft bei jedem Pull Request und jedem Push auf `main`: Versionsregel, Typprüfung, Tests mit Abdeckung und Build.
- Lokal läuft vor jedem Commit ein Hook (husky): Typprüfung und Tests. Er wird bei `npm ci`/`npm install` eingerichtet; im Notfall überspringbar mit `git commit --no-verify`.
- **Pflicht-Check einrichten:** GitHub → Settings → Branches → Branch protection rule für `main` → „Require status checks to pass before merging“ → Check `check` (Workflow „CI“) auswählen, dazu „Require branches to be up to date“. Dann lässt sich ein PR mit roten Tests nicht mehr mergen.

## Aufbau

| Pfad | Inhalt |
| --- | --- |
| `src/providers/` | Verkehrsverbünde hinter dem Interface `TransitProvider` (`mvv.ts`, `transitous.ts`); Verbünde in `regions.ts`, Liste in `index.ts` |
| `src/engine/Engine.ts` | Planung, Laden, Teilstrecken, Anschlüsse, Ausfälle; Zustand für React über `useSnapshot` |
| `src/lib/` | Verbindungslogik (`conn.ts`), DB-Abgleich (`db.ts`), Wetter, Geo, Einstellungen, Formatierung |
| `src/lib/trips.ts` | Gespeicherte Strecken, automatische Auswahl, Strecken-Links |
| `public/sw.js` | Offline-Start |
| `src/components/` | Oberfläche: Hauptansicht, Karte (Leaflet), Zeitstrahl, Einstellungen, Einführung, Impressum |
| `src/config/impressum.ts` | Name und Anschrift für das Impressum |
| `db-proxy/worker.js` | optionaler Cloudflare-Worker als Proxy für die DB-Schnittstelle OpenBoards |

### Weiteren Verkehrsverbund hinzufügen

1. `src/providers/<verbund>.ts` anlegen und `TransitProvider` implementieren: Haltestellensuche, Verbindungen (als Abschnitte `Leg[]`), Abfahrtstafel. Haltestellen-IDs sollen DHIDs sein (z. B. `de:09174:6800`), damit der DB-Abgleich funktioniert.
2. Den Provider in `src/providers/index.ts` in `PROVIDERS` eintragen. Sobald es mehr als einen gibt, erscheint in Einführung und Einstellungen eine Auswahl.

## Veröffentlichen

`.github/workflows/pages.yml` baut bei jedem Push auf `main` und veröffentlicht auf GitHub Pages. Einmalig nötig: Repository → Settings → Pages → Source „GitHub Actions“. Die Vite-Basis ist `/Abgefahren/` (`vite.config.ts`).

## Datenquellen

MVG/MVV-Fahrplanauskunft, OpenStreetMap-Kacheln, [Open-Meteo](https://open-meteo.com) (Wetter), optional DB OpenBoards. Verspätungen sind Prognosen der Verkehrsunternehmen, alle Angaben ohne Gewähr. Näheres steht im Impressum der App.

## Versionen

Die aktuelle Version steht in `public/version.json`. Bei jedem PR wird sie mit `npm run bump` um eine Minor-Version erhöht; die CI prüft das. Die App zeigt bei einer neueren veröffentlichten Version einen Update-Button.
