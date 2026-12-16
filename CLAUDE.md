# Hinweise für Claude und Mitwirkende

## Versionierung (Pflicht bei jedem PR)

- Die Version steht in `public/version.json` (Quelle der Wahrheit) und wird mit `package.json` / `package-lock.json` synchron gehalten.
- **Jeder PR erhöht die Minor-Version um 1** (Patch zurück auf 0, z. B. 1.0.0 → 1.1.0): `npm run bump` ausführen und die geänderten Dateien mit committen.
- Der CI-Schritt `node scripts/version.mjs check origin/<base>` lässt PRs scheitern, wenn die Minor-Version nicht über der des Zielbranches liegt oder die Dateien auseinanderlaufen.
- Die App fragt `version.json` bei Start und Rückkehr in den Vordergrund ab (ohne Cache) und zeigt bei neuerer Version den Button „Jetzt aktualisieren“ (`src/components/UpdateBanner.tsx`).
