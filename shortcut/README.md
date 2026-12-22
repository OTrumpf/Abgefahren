# Kurzbefehl „Termin an Abgefahren“

`build.py` erzeugt den Kurzbefehl, `sign.sh` baut und signiert ihn. iOS importiert nur signierte Dateien, und `shortcuts sign` verlangt einen auf dem Mac bei iCloud angemeldeten Account (auf GitHub-Runnern geht das nicht).

Einmalig oder nach einer Änderung an `build.py`, auf einem Mac:

```sh
shortcut/sign.sh public    # erzeugt public/Termin-an-Abgefahren.shortcut
git add public/Termin-an-Abgefahren.shortcut && git commit
```

Die Datei liegt danach unter `<App-Adresse>/Termin-an-Abgefahren.shortcut`. In der App (Einstellungen, Info) öffnet „Kurzbefehl hinzufügen“ die Kurzbefehle-App über `shortcuts://import-shortcut?url=…`, das Hinzufügen bestätigst du dort.
