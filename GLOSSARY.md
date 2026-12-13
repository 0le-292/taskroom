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
Ob eine offene Task gerade in der **Inbox** auftaucht: `available` (jetzt machbar), `waiting` (wartet auf
Dritte) oder `snoozed` (zurückgestellt bis zu einem **Snooze date**). Eine Zuordnung zu **Area** oder **Project**
ändert die Availability **nicht**.
_Avoid_: Ablage, Triage, Einordnung, Bucket, planned/Geplant (entfällt seit M2)

**Waiting** (Wartet):
Availability einer Task, die auf eine Antwort oder Voraussetzung von außen wartet. Kommt nur von Hand zurück in
die Inbox.

**Snooze** (Zurückstellen):
Aktion, die eine Task bis zu einem **Snooze date** aus der Inbox nimmt: **Tomorrow**, **Next week** (der nächste
Montag) oder ein gewähltes Datum, immer ohne Uhrzeit.
_Avoid_: Verschieben (das ist **Move**), Erinnerung

**Back to inbox** (Zurück in die Inbox):
Holt eine wartende oder zurückgestellte Task von Hand zurück in die Inbox; sie steht dann oben.

**Pick date** (Datum wählen):
Wahl beim **Snooze**: ein bestimmter Tag ab morgen, ohne Uhrzeit.

**Snooze date** (Rückkehrtag):
Tag, ab dem eine zurückgestellte Task von selbst wieder in der Inbox steht, ab 0:00 Uhr deutscher Zeit.

**Inbox** (Inbox):
Alle Tasks mit Status `open`, die gerade verfügbar sind (`available` oder ein erreichtes **Snooze date**) und
nicht im **Trash** liegen. Die Liste dessen, was man jetzt angehen kann – nicht die Liste aller Aufgaben.
**Inbox zero** heißt: gerade nichts unmittelbar zu tun. Die Inbox ist flach, ohne Gruppen nach Area oder
Project; oben steht, was zuletzt in die Inbox gekommen ist (neu erfasst, zurückgeholt oder von selbst
zurückgekehrt).
_Avoid_: Eingang, Triage-Inbox, Backlog

**Complete** (Erledigen):
Aktion, die den Status auf `done` setzt. Die Task verlässt sofort die Inbox. Ein Klick, keine Rückfrage.

**Reopen** (Zurückholen):
Aktion, die eine erledigte Task wieder auf `open` setzt.

**Done list** (Erledigt-Gruppe):
Aufklappbare Gruppe in der **Sidebar** mit den Tasks, die in den letzten 7 Tagen erledigt wurden, neueste zuerst.

**All done** (Alle erledigten):
Ansicht aus dem **App menu** mit allen erledigten Tasks, neueste zuerst, jede mit **Reopen**.

**Move** (Verschieben):
Eine Auswahl an einer Task, die bündelt, was sie „woanders hinlegt“: **Area**/**Project** zuordnen, auf
**Waiting** setzen, **Snooze**.
_Avoid_: Triage, Einordnen

**Today mark** (Heute-Stern):
Markierung einer Task für den heutigen Tag, als Stern an der Zeile. Verschiebt nichts, sortiert nichts um und
verschwindet um Mitternacht deutscher Zeit von selbst. Weder Priorität noch Fälligkeit. Nur an offenen,
verfügbaren Tasks; wer eine markierte Task auf Waiting setzt oder zurückstellt, entfernt den Stern.
_Avoid_: Priorität, Favorit, Heute-Ansicht, Today-Gruppe

## Bereiche und Projekte

**Area** (Lebensbereich):
Einer von drei festen Bereichen: **Work** (Arbeit), **Personal** (Privat), **Side projects** (eigene Vorhaben).
Eine Task hat höchstens eine Area; neu erfasste Tasks haben keine.
_Avoid_: Kategorie, Bereich-Projekt, „Projects“ für eigene Vorhaben

**Project** (Projekt):
Optionale Gruppe von Tasks innerhalb genau einer Area, mit kleiner Farbmarkierung. Eine Task in einem Project
hat immer dessen Area. Ein Project lässt sich nur löschen, wenn keine Task mehr darin liegt (auch keine erledigte
oder im Trash).
_Avoid_: Ordner, Liste, Tag

**Area filter** (Bereichsfilter):
Auswahl **All · Work · Personal · Side projects** oben in der Sidebar. Engt Inbox und Gruppen auf eine Area ein;
Tasks ohne Area erscheinen nur unter **All**.

**Search** (Suche):
Suche im **Title** über offene und alle erledigten Tasks, nicht im Trash.

**Undo** (Rückgängig):
Nimmt genau **eine** Aktion an genau **einer** Task zurück (Complete, Delete, Waiting oder Snooze), 10 Sekunden lang angeboten.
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
Linke, dunkle Leiste: Kennung mit **App menu**, Knopf **New task**, **Search**, **Inbox**, **Projects**,
**Area filter**, Inbox-Liste, Gruppen Waiting, Snoozed und Done list. Am iPhone ist sie
der Startbildschirm.

**App menu** (Menü):
Öffnet sich über die Taskroom-Kennung oben links. Ab M2: All done, Trash, Sign out. Settings kommen mit der
ersten echten Einstellung.

**Projects** (Projektübersicht):
Ansicht aus der **Sidebar**: alle Projects nach Area, mit Anlegen, Umbenennen und Löschen leerer Projects. Ein
Project öffnet die **Project view**.

**Project view** (Projektansicht):
Alle offenen Tasks eines Project, auch die mit Waiting und Snoozed.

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

**Note**, **Checklist**, **Progress update** (Notiz, Unteraufgaben, Zwischenstand, M3).
**In progress** (In Bearbeitung, M3): abgeleitete Anzeige, sobald mindestens ein Punkt der Checklist erledigt ist.

## Technik

**Design token** (Design-Wert):
Zentral festgelegte Farbe, Abstand, Radius oder Schrift als CSS-Variable. Grundlage für spätere Designs.

**Workset** (Arbeitsbestand):
Alle Tasks, die die App gerade braucht: offene, in den letzten 7 Tagen erledigte und die im **Trash**. Inbox,
Done list und Trash werden daraus abgeleitet, nie getrennt gespeichert.

**Day rollover** (Tagesumschaltung):
Serveraufgabe, die jede Minute prüft, ob in Berlin ein neuer Tag begonnen hat: holt Tasks mit erreichtem
**Snooze date** in die Inbox zurück und entfernt **Today marks** vergangener Tage. Wiederholbar; holt
Versäumtes nach.

**String table** (Sprachdatei):
Alle sichtbaren Texte an einer Stelle, je Sprache eine Datei.
