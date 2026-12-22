#!/usr/bin/env python3
"""Baut den iOS-Kurzbefehl „Termin an Abgefahren“ als unsignierte .shortcut-Datei (binäre Property List).

Ablauf im Kurzbefehl: kommende Termine holen, einen wählen lassen, Titel/Ort/Beginn/Ende lesen und als Text
`abgefahren-termin:1:<Titel base64>.<Ort base64>.<Beginn>.<Ende>` in die Zwischenablage legen. Es wird nichts versendet.
Aufruf: python3 shortcut/build.py <Ausgabedatei>
"""
import plistlib
import sys
import uuid

OBJ = "\ufffc"  # Platzhalter für Variablen in Texten


def uid():
    return str(uuid.uuid4()).upper()


def ref(uuid_, name):
    """Verweis auf die Ausgabe einer früheren Aktion (Variable)"""
    return {"Value": {"OutputName": name, "OutputUUID": uuid_, "Type": "ActionOutput"}, "WFSerializationType": "WFTextTokenAttachment"}


def text(parts):
    """Text aus festen Teilen (str) und Variablen ((uuid, name)); jede Variable steht für ein Zeichen"""
    s, att = "", {}
    for p in parts:
        if isinstance(p, str):
            s += p
        else:
            att["{%d, 1}" % len(s)] = {"OutputName": p[1], "OutputUUID": p[0], "Type": "ActionOutput"}
            s += OBJ
    return {"Value": {"string": s, "attachmentsByRange": att}, "WFSerializationType": "WFTextTokenString"}


def action(ident, params, out=None):
    p = dict(params)
    if out:
        p["UUID"] = out
    return {"WFWorkflowActionIdentifier": "is.workflow.actions." + ident, "WFWorkflowActionParameters": p}


events, chosen = uid(), uid()
title, place, start, end = uid(), uid(), uid(), uid()
start_s, end_s = uid(), uid()
title_t, place_t, title_b, place_b, result = uid(), uid(), uid(), uid(), uid()

DATE_FORMAT = "yyyy-MM-dd'T'HH:mm"


def detail(prop, out):
    return action("properties.calendarevents", {"WFContentItemPropertyName": prop, "WFInput": ref(chosen, "Gewähltes Element")}, out)


def fmt_date(src, name, out):
    return action("format.date", {"WFDateFormatStyle": "Custom", "WFDateFormat": DATE_FORMAT, "WFDate": ref(src, name)}, out)


def b64(src, out):
    return action("base64encode", {"WFEncodeMode": "Encode", "WFInput": ref(src, "Text")}, out)


actions = [
    action("getupcomingevents", {"WFGetUpcomingItemCount": 5}, events),
    action("choosefromlist", {"WFChooseFromListActionPrompt": "Welcher Termin?"}, chosen),
    detail("Title", title), detail("Location", place), detail("Start Date", start), detail("End Date", end),
    fmt_date(start, "Startdatum", start_s), fmt_date(end, "Enddatum", end_s),
    # „~“ vorweg, damit auch ein leerer Ort kodiert werden kann; die App entfernt es wieder
    action("gettext", {"WFTextActionText": text(["~", (title, "Titel")])}, title_t), b64(title_t, title_b),
    action("gettext", {"WFTextActionText": text(["~", (place, "Ort")])}, place_t), b64(place_t, place_b),
    action("gettext", {"WFTextActionText": text(["abgefahren-termin:1:", (title_b, "Base64-codierter Text"), ".", (place_b, "Base64-codierter Text"), ".", (start_s, "Formatiertes Datum"), ".", (end_s, "Formatiertes Datum")])}, result),
    action("setclipboard", {"WFInput": ref(result, "Text")}),
    action("alert", {"WFAlertActionTitle": "Termin kopiert", "WFAlertActionMessage": "Öffne jetzt Abgefahren und tippe oben auf das Kalender-Symbol, dann auf „Einfügen“.", "WFAlertActionCancelButtonShown": False}),
]

shortcut = {
    "WFWorkflowActions": actions,
    "WFWorkflowClientVersion": "2900.0.1",
    "WFWorkflowClientRelease": "18.0",
    "WFWorkflowMinimumClientVersion": 900,
    "WFWorkflowMinimumClientVersionString": "900",
    "WFWorkflowIcon": {"WFWorkflowIconStartColor": 4282601983, "WFWorkflowIconGlyphNumber": 59511},
    "WFWorkflowImportQuestions": [],
    "WFWorkflowInputContentItemClasses": [],
    "WFWorkflowTypes": ["NCWidget", "WatchKit"],
    "WFWorkflowHasShortcutInputVariables": False,
    "WFWorkflowHasOutputFallback": False,
}

if __name__ == "__main__":
    with open(sys.argv[1], "wb") as f:
        plistlib.dump(shortcut, f, fmt=plistlib.FMT_BINARY)
