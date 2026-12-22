#!/bin/sh
# Baut den Kurzbefehl und signiert ihn (nur auf macOS möglich; iOS importiert nur signierte Dateien).
# Aufruf: shortcut/sign.sh <Ausgabeordner>   → <Ausgabeordner>/Termin-an-Abgefahren.shortcut
set -eu
out="${1:?Ausgabeordner fehlt}"
tmp="$(mktemp -d)"
mkdir -p "$out"
python3 "$(dirname "$0")/build.py" "$tmp/Termin-an-Abgefahren.shortcut"
plutil -lint "$tmp/Termin-an-Abgefahren.shortcut"
shortcuts sign --mode anyone --input "$tmp/Termin-an-Abgefahren.shortcut" --output "$out/Termin-an-Abgefahren.shortcut"
ls -l "$out/Termin-an-Abgefahren.shortcut"
