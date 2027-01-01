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
die Inbox. Wartet eine Task auf eine andere eigene Task, ist sie **Blocked**.
_Avoid_: Blocked (das ist etwas anderes)

**Blocked** (Blockiert, ab M5):
Abgeleitete Anzeige an einer offenen Task mit mindestens einem offenen **Blocker**, der nicht im **Trash** liegt. Sie
steht nicht in der Inbox, sondern in der Gruppe Blocked, und kommt von selbst oben in die Inbox zurück, sobald kein
offener Blocker mehr da ist. Kein **Status** und keine **Availability**, nie gespeichert, kein Verbot: Bearbeiten und
Complete gehen weiter. **Waiting** und **Snooze** gehen in der Anzeige vor.
_Avoid_: Waiting (wartet auf Dritte), gesperrt

**Blocker** (Blocker, ab M5):
Eine Task, die vor einer anderen Task desselben **Project** erledigt sein muss. In der Oberfläche steht sie dort unter
**Blocked by**, in der Gegenrichtung heißt es **Blocks**. Beliebig viele je Task, nie im Kreis.
_Avoid_: Abhängigkeit, Dependency, Vorgänger, Relation, Link, „wartet auf“

**Blocked by** (Verbindung, ab M5):
Die Angabe, dass eine Task von einer bestimmten anderen aufgehalten wird: ein Paar aus blockierter Task und **Blocker**.
Wird nur angelegt oder entfernt, nie geändert. Im Code `BlockedBy`, gespeichert in der Collection `blockers`.
_Avoid_: Link (nur im Text „Removes 2 “Blocked by” links“), Relation, Abhängigkeit

**Snooze** (Zurückstellen):
Aktion, die eine Task bis zu einem **Snooze date** aus der Inbox nimmt: **Tomorrow**, **Next week** (der nächste
Montag), ein gewähltes Datum oder **Until it starts** (ab M10, Beginn der **Period**), immer ohne Uhrzeit.
_Avoid_: Verschieben (das ist **Move**), Erinnerung

**Back to inbox** (Zurück in die Inbox):
Holt eine wartende oder zurückgestellte Task von Hand zurück in die Inbox; sie steht dann oben.

**Pick date** (Datum wählen):
Wahl eines bestimmten Tages ohne Uhrzeit: beim **Snooze** ab morgen, beim **Due date** ab heute.

**Snooze date** (Rückkehrtag):
Tag, ab dem eine zurückgestellte Task von selbst wieder in der Inbox steht, ab 0:00 Uhr deutscher Zeit. Hat die
Task ein **Due date** nach dem Tag des Zurückstellens, ist der Rückkehrtag höchstens das Due date. Ab M10 setzt ihn bei einer
zurückgestellten Task auch der Beginn ihrer **Period**, sobald dieser sich ändert (ADR 0008).

**Inbox** (Inbox):
Alle Tasks mit Status `open`, die gerade verfügbar sind (`available` oder ein erreichtes **Snooze date**), nicht
**Blocked** sind (ab M5) und nicht im **Trash** liegen. Die Liste dessen, was man jetzt angehen kann – nicht die Liste aller Aufgaben.
**Inbox zero** heißt: gerade nichts unmittelbar zu tun. Die Inbox ist flach, ohne Gruppen nach Area oder
Project; oben steht, was zuletzt in die Inbox gekommen ist (neu erfasst, zurückgeholt oder von selbst
zurückgekehrt oder nicht mehr **Blocked**).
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
**Waiting** setzen, **Snooze**. Nicht das **Due date**. An einer **Card** oder **Column** (ab M6) heißt Move, sie an einen
anderen Platz desselben **Board** zu legen.
_Avoid_: Triage, Einordnen

**Today mark** (Heute-Stern):
Markierung einer Task für den heutigen Tag, als Stern an der Zeile. Verschiebt nichts, sortiert nichts um und
verschwindet um Mitternacht deutscher Zeit von selbst. Weder Priorität noch Fälligkeit. Nur an offenen,
verfügbaren Tasks; wer eine markierte Task auf Waiting setzt oder zurückstellt, entfernt den Stern. An einer
**Blocked** Task ist er nur ausgeblendet.
_Avoid_: Priorität, Favorit, Heute-Ansicht, Today-Gruppe

## Bereiche und Projekte

**Area** (Lebensbereich):
Einer von drei festen Bereichen: **Work** (Arbeit), **Personal** (Privat), **Side projects** (eigene Vorhaben).
Eine Task hat höchstens eine Area; neu erfasste Tasks haben keine.
_Avoid_: Kategorie, Bereich-Projekt, „Projects“ für eigene Vorhaben

**Project** (Projekt):
Optionale Gruppe von Tasks innerhalb genau einer Area, mit eigener Farbe und eigenem **Symbol** (ab M8). Eine Task in einem Project
hat immer dessen Area. Ein Project lässt sich nur löschen, wenn keine Task mehr darin liegt (auch keine erledigte
oder im Trash).
_Avoid_: Ordner, Liste, Tag

**Symbol** (Symbol, ab M8):
Zeichen eines **Project**, vor seinem Namen und in seiner Farbe: ein Symbol aus der Sammlung Lucide oder ein **Logo** aus Simple Icons. Ohne Wahl
ein Ordner.
_Avoid_: Icon (nur im Code für die Zeichnung selbst), Emoji, Avatar

**Project progress** (Fortschritt eines Project, ab M8):
„3 of 7 done“ mit **Progress bar**: erledigte von allen Tasks des Project, ohne die im Trash. Je Project abschaltbar (`Show progress bar`). Reine
Anzeige, nie gespeichert.

**Area filter** (Bereichsfilter):
Auswahl **All · Work · Personal · Side projects** oben in der Sidebar. Engt Inbox und Gruppen auf eine Area ein;
Tasks ohne Area erscheinen nur unter **All**.

**Search** (Suche):
Suche im **Title** über offene und alle erledigten Tasks, nicht im Trash.

**Undo** (Rückgängig):
Nimmt genau **eine** Aktion an genau **einer** Task zurück (Complete, Delete, Waiting oder Snooze) bzw. holt einen
gelöschten **Checklist item**, ein gelöschtes **Progress update** oder eine vom Board genommene **Card** (ab M6) zurück,
10 Sekunden lang angeboten. Ab M10 auch eine geänderte **Period** und eine gelöschte **Timeline** oder **Matrix**.
Andere Änderungen in der Zwischenzeit bleiben unberührt. Undo spielt nie einen früheren Gesamtzustand zurück.
_Avoid_: Snapshot, Wiederherstellen (das ist **Restore**)

## Wiederkehrendes (ab M9)

**TEP** (TEP, kleines Versprechen an sich selbst):
Steht für „Trivial Easy Promise“: etwas Kleines, das man täglich oder an festen Wochentagen tun will. Hat nur Titel und **Rhythm**. Keine **Task**: kein
Status, kein Project, nie in **Inbox** oder **Search** (ADR 0006). Wer ihn am fälligen Tag nicht schafft, holt ihn nicht nach.
_Avoid_: Habit, Gewohnheit, Routine, Streak, wiederkehrende Task

**Rhythm** (Rhythmus):
An welchen Tagen ein **TEP** fällig ist: **Every day** oder gewählte Wochentage. Eine Änderung gilt ab heute.
_Avoid_: Repeat (das gibt es nur an Tasks), Intervall

**History** (Verlauf):
Kästchen je fälligem Tag eines **TEP**: geschafft, nicht geschafft oder heute. Zugeklappt die letzten sieben fälligen Tage, aufgeklappt zwölf Wochen.
Beginnt am Tag des Anlegens.
_Avoid_: Statistik, Streak, Progress

**Pause** (Pausieren):
Nimmt einen **TEP** aus dem Tag, bis er mit **Resume** weiterläuft. Pausierte Tage zählen als nicht fällig.
_Avoid_: Snooze (das gibt es nur an Tasks), Archiv

**Repeat** (Wiederholung):
Angabe an einer **Task** mit **Due date**: **Monthly** oder **Yearly**. Beim **Complete** entsteht genau eine nächste Task, auf die Repeat übergeht (ADR 0007).
_Avoid_: Serie, Vorlage, Rhythm

**Show in inbox** (Vorlauf):
Wann die nächste Task einer Wiederholung in die **Inbox** kommt: am **Due date** oder eine Zahl von Tagen vorher. Bis dahin ist sie **Snoozed**.
_Avoid_: Erinnerung, Reminder

## Papierkorb

**Delete** (Löschen):
Legt eine Task in den **Trash**. Status und Availability bleiben dabei erhalten. Einen **Checklist item** oder ein
**Progress update** löscht Delete endgültig, mit 10 Sekunden **Undo**; einen Trash gibt es nur für Tasks.

**Trash** (Papierkorb):
Ansicht der gelöschten Tasks. Einzige Aktion: **Restore**. Nach 30 Tagen **Purge**.

**Restore** (Wiederherstellen):
Holt eine Task aus dem Trash dorthin zurück, wo sie vorher war: offen in die Inbox, erledigt in die Done list.

**Purge** (endgültig löschen):
Entfernt eine Task unwiderruflich. In M1 nur automatisch, 30 Tage nach dem Delete. Von Hand erst nach dem MVP.

## Oberfläche

**Sidebar** (Leiste):
Linke Leiste: Kennung mit **App menu**, Knopf **New task**, **Search**, **Inbox**, **Projects**, **TEPs** (ab M9),
**Area filter**, Inbox-Liste, Gruppen Blocked (ab M5), Waiting, Snoozed und Done list. Am iPhone ist sie
der Startbildschirm.

**App menu** (Menü):
Öffnet sich über die Taskroom-Kennung oben links. Enthält All done, Trash, **Settings** und Sign out.

**Settings** (Einstellungen):
Ansicht aus dem **App menu** mit **Color strength**, **Appearance**, **Accent color** (alle ab M8), **Column style** (ab M6, nur am PC) und
**Animation strength**, in der iPhone-App dazu **App icon** und **App icon appearance**. Alle gelten je Gerät.

**App icon** (App-Symbol, ab M8, nur in der iPhone-App):
Welches Symbol auf dem Home-Bildschirm steht: **Lines** (drei Striche, Vorgabe) oder **T**. Die Farbe folgt der **Accent color**.

**App icon appearance** (Darstellung des App-Symbols, nur in der iPhone-App):
**Automatic** (folgt der Darstellung der Symbole auf dem Home-Bildschirm, Vorgabe) oder **Always dark**. Unabhängig von **Appearance**.

**Color strength** (Farbstärke, ab M8):
Wie weit die Farbe eines **Project** an seinen Tasks reicht: **Subtle** (nur das Symbol), **Normal** (Symbol, Name und Kästchen, Vorgabe) oder
**Strong** (die ganze Zeile).
_Avoid_: Theme, Sättigung

**Appearance** (Hell oder dunkel, ab M8):
**Light** (Vorgabe), **Dark** oder **System** (folgt dem Gerät).
_Avoid_: Theme, Modus, Graphite (das abgelöste Design bis M7)

**Accent color** (Akzentfarbe, ab M8):
Farbe für alles, was man tun kann oder gewählt hat: **Rust** (Rostrot, Vorgabe) oder **Blue** (Blau). Unabhängig von den Farben der Projects.

**Animation strength** (Animationsstärke):
Wie deutlich die Oberfläche auf eigene Aktionen reagiert: **Subtle**, **Normal** (Vorgabe) oder **Strong**. Gilt je Gerät.
_Avoid_: Bewegung, Effekte, Haptik

**Projects** (Projektübersicht):
Ansicht aus der **Sidebar**: alle Projects nach Area, mit Anlegen, Umbenennen und Löschen leerer Projects. Ein
Project öffnet die **Project view**.

**Project view** (Projektansicht):
Alle offenen Tasks eines Project, auch die mit Waiting und Snoozed. Ab M5 alle Schritte: machbare, Blocked, Waiting,
Snoozed und aufklappbar alle erledigten. Ab M6 mit Reitern: **List** (diese Ansicht) und je einem für jedes **Board**, ab M10
für jedes **Project tool**.

**Project tool** (Werkzeug, ab M10):
Zusätzliche Ansicht eines **Project** mit eigenem Namen und Reiter: **Board**, **Timeline** oder **Matrix**. Zeigt immer dieselben **Tasks** wie Inbox und
List. Ein Project tool zu löschen löscht keine Task.
_Avoid_: Plan, Room, Bereich, Tool view (das sind Ansichten wie All done)

**Timeline** (Zeitansicht, ab M10):
**Project tool**, das zeigt, wann die Tasks des Project dran sind. Höchstens eine je Project, mit allen offenen Tasks von selbst. Drei **Timeline views**.
_Avoid_: Gantt, Plan, Roadmap, Kalender

**Period** (Zeitraum, ab M10):
Beginn und Ende einer Task in der **Timeline**, zwei Tage ohne Uhrzeit. Zu sehen als Balken. Kein **Due date** und kein Feld der Task (ADR 0008).
_Avoid_: Start date an der Task, Termin, Dauer, Progress bar

**Timeline view** (Darstellung der Timeline, ab M10):
**Weeks** (eine Zeile je Task, Balken über Wochen), **Calendar** (Monat mit Balken) oder **Agenda** (Liste nach Wochen). Gilt je Gerät.

**Matrix** (Matrix nach Eisenhower, ab M10):
**Project tool** mit vier festen **Quadrants**, auf die man Tasks einzeln als **Cards** legt. Beliebig viele je Project. Erledigte sind nicht zu sehen.
_Avoid_: Priorität, Eisenhower in der Oberfläche

**Quadrant** (Feld der Matrix, ab M10):
**Do first**, **Plan**, **Squeeze in** oder **Maybe never**. Nur ein Platz, ändert nichts an der Task.
_Avoid_: Column, Priorität, Status

**Board** (Board, ab M6):
Zusätzliche Ansicht eines Project mit eigenem Namen und eigenen **Columns**, auf der ausgewählte Tasks des Project als
**Cards** liegen. Beliebig viele je Project. Löschen eines Board löscht keine Task.
_Avoid_: Kanban, Tafel, Sprint

**Column** (Spalte, ab M6):
Stufe eines **Board** mit frei gewähltem Namen. Setzt wahlweise nichts, **In progress** oder **Waiting**; die letzte Column
setzt immer Done. Eine Column, die nichts setzt (z. B. „Review“), ist nur ein Platz und kein **Status**.
_Avoid_: Liste, Phase, Status

**Column style** (Aussehen der Spalten, ab M6):
Wie sich die **Columns** eines **Board** am PC voneinander abheben: **Panels** (Flächen, Vorgabe) oder **Lines** (Linien). Gilt je
Gerät.
_Avoid_: Theme, Layout

**Card** (Karte, ab M6):
Platz einer **Task** auf einem **Board** oder einer **Matrix** (ab M10). Merkt sich nur ihre **Column** bzw. ihren **Quadrant**, nie einen eigenen
Zustand (ADR 0004). Eine Card wegzunehmen löscht die Task nicht.
_Avoid_: Landkarte, eigene Aufgabe

**Task view** (Aufgabenansicht):
Mittlerer Bereich mit der ausgewählten Task: Titel, darunter **Note** und **Checklist** (sonst die Links „+ Note“
und „+ Checklist“). Progress updates und Due date stehen im **Inspector** bzw. **Context sheet**.

**Inspector** (Kontextleiste):
Schwebende Leiste rechts neben der Task view (am PC). Beschriftung in der Oberfläche: „Context“. Bündelt Status
und Aktionen. Am iPhone ersetzt durch die **Action bar**.
_Avoid_: Sidebar rechts, Panel, Dashboard

**Action bar** (Aktionsleiste):
Kompakte Leiste am unteren Rand der Task view am iPhone. Ab M3 mit dem Knopf **Context**, der das **Context sheet**
öffnet.

**Context sheet** (Kontext-Blatt):
Blatt von unten am iPhone mit Details und Progress updates wie im **Inspector**. Am Ende steht der Fortschritt der
**Checklist**. Ein Tipp darauf springt zur Checklist.

**Colored block** (farbiger Block, ab M8):
Baustein für **Checklist**, **Projects** und **Columns** mit Fläche in Project-Farbe und einer neutralen Karte für den Inhalt.
Bei **Subtle** bleibt die Fläche neutral.

**Toast** (Meldung):
Kurze Meldung am unteren Rand, z. B. „Completed“ mit dem Titel der Task und **Undo**. Bis zu drei stehen übereinander, die neueste
unten, jede 10 Sekunden; eine vierte verdrängt die älteste (#138).

**Capture** (Erfassen):
Neue Task anlegen, nur mit Titel. Am PC über **New task** in der Sidebar oder die Taste N, am iPhone über den
runden Knopf unten rechts. Ab M5 zusätzlich über **Add task** in der **Project view**: Die Task liegt dann gleich in diesem
Project. **Add task** in einer **Column** (ab M6) nimmt auch vorhandene Tasks und legt eine **Card** an.

**Draft** (Entwurf):
Text in einem Eingabefeld, der noch nicht gespeichert ist. Ein Draft geht bei einem Netzfehler nicht verloren,
solange die App offen bleibt. In einem Fenster zum Anlegen (z. B. **New project**, ab M10) gehört die ganze Auswahl dazu, sobald ein
Name dasteht. Er bleibt nach dem Schließen, bis man ihn speichert, mit `Cancel` verwirft oder den Namen leert. Nach einem
gescheiterten Speichern gehört der nächste Versuch zum selben Eintrag. Leert man den Namen vorher, ist es ein neuer, ebenso in der Timeline, wenn die
Task beim nächsten Öffnen des Fensters schon dasteht: Nie überschreibt ein neuer Eintrag still einen gespeicherten.

## iPhone-App (ab M7)

**iPhone app** (iPhone-App):
Eigene App, die Taskroom anzeigt und das **Widget** mitbringt. Hat keine eigenen Funktionen für Tasks.
_Avoid_: native App, Client, Taskroom Mobile

**Widget** (Widget):
Fläche auf dem Home-Bildschirm des iPhones, die Tasks zeigt und nie etwas ändert. Ein Tipp öffnet die **iPhone app**. Sein
Inhalt ist **Today**, **Inbox** oder **Inbox + TEPs** (ab M9), eingeengt auf eine Area oder **All**. TEPs engt die Area nicht ein.
_Avoid_: Kachel, Dashboard

**Today** (Heute, nur im Widget):
Inhalt eines Widget: verfügbare Tasks, die **Overdue** oder heute fällig sind oder einen **Today mark** tragen. In Taskroom
selbst gibt es keine Ansicht und keine Gruppe Today.
_Avoid_: Tagesplan, Heute-Ansicht, Agenda

**Last state** (Letzter Stand):
Die Tasks und TEPs, die ein Widget zuletzt vom Server bekommen hat. Wird gezeigt, wenn Taskroom nicht erreichbar ist, und beim
**Sign out** gelöscht.
_Avoid_: Snapshot, Offline-Modus, Cache

## Inhalt größerer Tasks

**Note** (Notiz):
Optionaler reiner Text an einer Task, ohne Formatierung, automatisch gespeichert. Erscheint nur, wenn er Inhalt
hat oder bewusst hinzugefügt wird. Hat ein anderes Gerät sie inzwischen geändert, entscheidet der Nutzer, welche
Fassung gilt.
_Avoid_: Beschreibung, Kommentar, Journal

**Checklist** (Checkliste):
Optionale flache Liste von **Checklist items** an einer Task, ohne Unterpunkte. Macht aus einer Task keinen
anderen Typ.
_Avoid_: Unteraufgaben, Subtasks

**Checklist item** (Punkt):
Ein Eintrag einer **Checklist** mit Text und Haken. Keine **Task**: keine Area, kein Project, nicht in Inbox oder
Search, nicht umwandelbar. Gehört immer genau zu einer Task.
_Avoid_: Subtask, Unteraufgabe, Schritt

**Reorder** (Umsortieren):
Einen **Checklist item** innerhalb seiner Checklist an eine andere Stelle ziehen (nur am PC). Ändert nur die
Reihenfolge dieser einen Checklist.
_Avoid_: Verschieben (das ist **Move**)

**In progress** (In Bearbeitung):
Abgeleitete Anzeige an einer offenen Task, sobald mindestens ein **Checklist item** abgehakt ist. Kein **Status**,
nie gespeichert, kein Startknopf. Note und Progress updates zählen nicht. Ab M6 gilt sie auch, wenn eine **Card** der Task
in einer **Column** liegt, die In progress setzt.
_Avoid_: gestartet, aktiv, Phase

**Progress bar** (Fortschrittsbalken, ab M8):
Balken, der den Anteil abgehakter **Checklist items** einer Task oder den **Project progress** zeigt, bis 8 Punkte in Abschnitten, darüber durchgehend.
Reine Anzeige, nie gespeichert.
_Avoid_: Progress ring (so bis M7)

**Progress update** (Zwischenstand):
Kurzer Text mit Anlagedatum an einer Task, damit man nach Tagen wieder einsteigen kann. Freiwillig, kein Protokoll.
_Avoid_: Progress note, Log, Journal, Kommentar

**Due date** (Fälligkeit):
Optionaler Tag ohne Uhrzeit, bis zu dem eine Task erledigt sein soll. Keine Erinnerung, ändert keine Sortierung.
Einzige Wirkung: eine zurückgestellte Task kommt spätestens an diesem Tag in die Inbox zurück. Ab dem Tag danach
ist die Task **Overdue**.
_Avoid_: Termin, Deadline, Frist, Erinnerung, Fälligkeitsdatum als Priorität

**Overdue** (Überfällig):
Anzeige an einer offenen Task, deren **Due date** vor dem heutigen Tag (Berlin) liegt.

## Technik

**Design token** (Design-Wert):
Zentral festgelegte Farbe, Abstand, Radius oder Schrift als CSS-Variable. Grundlage für spätere Designs.

**Workset** (Arbeitsbestand):
Alle Tasks, die die App gerade braucht: offene, in den letzten 7 Tagen erledigte und die im **Trash**. Inbox,
Done list und Trash werden daraus abgeleitet, nie getrennt gespeichert.

**Day rollover** (Tagesumschaltung):
Serveraufgabe, die jede Minute prüft, ob in Berlin ein neuer Tag begonnen hat: holt Tasks mit erreichtem
**Snooze date** (also spätestens am **Due date**) in die Inbox zurück und entfernt **Today marks** vergangener Tage. Wiederholbar; holt
Versäumtes nach.

**String table** (Sprachdatei):
Alle sichtbaren Texte an einer Stelle, je Sprache eine Datei.
