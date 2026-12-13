# Glossar

Die Begriffe sind englisch, weil Oberfläche und Code englisch sind. Die deutsche Entsprechung steht in Klammern.
Im Code genau diese Begriffe verwenden. Spalte _Avoid_ nennt Wörter, die nicht benutzt werden.

## Aufgaben

**Task** (Aufgabe):
Etwas, das der Nutzer erledigen will. Pflicht ist nur der **Title**; alles andere ist optional. Eine einfache
und eine große Aufgabe sind derselbe Typ – die große hat nur mehr Inhalt.
_Avoid_: Todo, Item, Ticket, Eintrag

**Title** (Titel):
Der Name einer **Task**, 1 bis 500 Zeichen, ohne führende und folgende Leerzeichen gespeichert.

**Status** (Arbeitszustand):
`open` (offen) oder `done` (erledigt). Unabhängig von **Availability** und **Trash** (ADR 0003).
_Avoid_: State, Phase, completed

**Availability** (Verfügbarkeit):
Ob eine offene Task gerade in der **Inbox** auftaucht: `available` (jetzt machbar), `planned` (geplant),
`waiting` (wartet auf Dritte), `snoozed` (zurückgestellt). In M1 gibt es nur `available`, die übrigen Werte
kommen in M2. Eine Zuordnung zu Bereich oder Projekt ändert die Availability **nicht**.
_Avoid_: Ablage, Triage, Einordnung, Bucket

**Inbox** (Inbox):
Alle Tasks mit Status `open`, Availability `available`, die nicht im **Trash** liegen. Die Liste dessen, was
man jetzt angehen kann – nicht die Liste aller Aufgaben. **Inbox zero** heißt: gerade nichts unmittelbar zu tun.
_Avoid_: Eingang, Triage-Inbox, Backlog

**Complete** (Erledigen):
Aktion, die den Status auf `done` setzt. Die Task verlässt sofort die Inbox. Ein Klick, keine Rückfrage.

**Reopen** (Zurückholen):
Aktion, die eine erledigte Task wieder auf `open` setzt.

**Done list** (Erledigt-Gruppe):
Aufklappbare Gruppe in der **Sidebar** mit den Tasks, die in den letzten 7 Tagen erledigt wurden, neueste zuerst.

**Undo** (Rückgängig):
Nimmt genau **eine** Aktion an genau **einer** Task zurück (Complete oder Delete), 10 Sekunden lang angeboten.
Andere Änderungen in der Zwischenzeit bleiben unberührt. Undo spielt nie einen früheren Gesamtzustand zurück.
_Avoid_: Snapshot, Wiederherstellen (das ist **Restore**)

## Papierkorb

**Delete** (Löschen):
Legt eine Task in den **Trash**. Status und Availability bleiben dabei erhalten.

**Trash** (Papierkorb):
Ansicht der gelöschten Tasks. Einzige Aktion: **Restore**. Nach 30 Tagen **Purge**.

**Restore** (Wiederherstellen):
Holt eine Task aus dem Trash dorthin zurück, wo sie vorher war: offen in die Inbox, erledigt in die Done list.

**Purge** (endgültig löschen):
Entfernt eine Task unwiderruflich. In M1 nur automatisch, 30 Tage nach dem Delete. Von Hand erst nach dem MVP.

## Oberfläche

**Sidebar** (Leiste):
Linke, dunkle Leiste: Kennung mit **App menu**, Knopf **New task**, Inbox-Liste, Done list. Am iPhone ist sie
der Startbildschirm.

**App menu** (Menü):
Öffnet sich über die Taskroom-Kennung oben links. In M1: Trash, Sign out. Settings kommen mit der ersten echten
Einstellung.

**Task view** (Aufgabenansicht):
Mittlerer Bereich mit der ausgewählten Task: Titel, später Notiz, Checkliste, Zwischenstände.

**Inspector** (Kontextleiste):
Schwebende Leiste rechts neben der Task view (am PC). Beschriftung in der Oberfläche: „Context“. Bündelt Status
und Aktionen. Am iPhone ersetzt durch die **Action bar**.
_Avoid_: Sidebar rechts, Panel, Dashboard

**Action bar** (Aktionsleiste):
Kompakte Leiste am unteren Rand der Task view am iPhone.

**Toast** (Meldung):
Kurze Meldung am unteren Rand, z. B. „Completed“ mit **Undo**. 10 Sekunden sichtbar; eine neue ersetzt die vorige.

**Capture** (Erfassen):
Neue Task anlegen, nur mit Titel. Am PC über **New task** in der Sidebar oder die Taste N, am iPhone über den
runden Knopf unten rechts.

**Draft** (Entwurf):
Text in einem Eingabefeld, der noch nicht gespeichert ist. Ein Draft geht bei einem Netzfehler nicht verloren,
solange die App offen bleibt.

## Kommt später

**Area** (Lebensbereich, M2): Arbeit, Privat und eigene Projekte; englische Namen werden in M2 festgelegt.
**Project** (Projekt, M2): optional, gehört zu einer Area, hat eine kleine Farbmarkierung.
**Today mark** (Heute-Stern, M2): temporäre Tagesmarkierung, weder Priorität noch Fälligkeit.
**Note**, **Checklist**, **Progress update** (Notiz, Unteraufgaben, Zwischenstand, M3).
**In progress** (In Bearbeitung, M3): abgeleitete Anzeige, sobald mindestens ein Punkt der Checklist erledigt ist.

## Technik

**Design token** (Design-Wert):
Zentral festgelegte Farbe, Abstand, Radius oder Schrift als CSS-Variable. Grundlage für spätere Designs.

**Workset** (Arbeitsbestand):
Alle Tasks, die die App gerade braucht: offene, in den letzten 7 Tagen erledigte und die im **Trash**. Inbox,
Done list und Trash werden daraus abgeleitet, nie getrennt gespeichert.

**String table** (Sprachdatei):
Alle sichtbaren Texte an einer Stelle, je Sprache eine Datei.
