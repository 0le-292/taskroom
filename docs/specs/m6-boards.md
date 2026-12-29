# Spec M6 · Boards

Ergebnis der Befragung vom 23.12.2026, ergänzt am 26.12.2026. **Stand: freigegeben.** Vorlage ist das klickbare Muster
(Branch `muster/m6-boards`, Ordner `docs/muster/m6-boards/`), Gestaltung in `docs/design/DESIGN.md` 8.6 und 9. Das
Datenmodell hat M6.1 mit Tests festgelegt (Abschnitt „Datenmodell“). M6 wartet nicht auf Erfahrungen aus dem Alltag.
Begriffe siehe `GLOSSARY.md`, Grundsatz in ADR 0004.

## Problem

Die Project view zeigt, welche Schritte es gibt und was blockiert ist, aber nicht, wie weit sie sind. Für mehrere Wochen
lange Projekte fehlt eine Ansicht, in der Tasks durch selbst gewählte Stufen wandern, etwa „Review“.

## Lösung

Ein Project kann beliebig viele **Boards** bekommen, jedes mit eigenen Spalten. Auf einem Board liegen ausgewählte Tasks
des Project. Eine Spalte kann einen Zustand der Task setzen oder nur ein Platz sein. Inbox, List und Boards zeigen immer
denselben Stand derselben Tasks.

**Fertig, wenn:** Das Beispielprojekt aus M5 liegt auf einem Board mit eigener Spalte „Review“. Eine Task, in der Inbox
auf Waiting gesetzt, steht auf dem Board in der Waiting-Spalte und kehrt nach **Back to inbox** in ihre vorige Spalte
zurück. Abhaken in der Inbox und Ziehen nach „Done“ führen zum selben Ergebnis.

## User Stories

**Reiter im Project**

1. Die Project view hat Reiter: **List** (immer da, Ansicht aus M5) und je einen für jedes Board, dazu **New board**. Ohne
   Board steht nur ein leises „New board“, sonst sieht das Project aus wie in M5.
2. Das Project öffnet mit dem zuletzt benutzten Reiter. List und Board stehen nie nebeneinander, eine geöffnete Task
   schon (Story 7).
3. Ein Board hat einen Namen und lässt sich umbenennen und nach kurzer Rückfrage löschen. **Die Tasks bleiben im
   Project.**

**Karten**

4. Auf ein Board kommen nur Tasks desselben Project: vorhandene über ein Suchfeld oder neue direkt in einer Spalte. Eine
   Task ohne Project lässt sich auch wählen und kommt damit ins Project. Tasks anderer Projects werden nicht angeboten.
5. Neue Tasks des Project landen nicht von selbst auf einem Board. Eine Karte vom Board zu nehmen löscht die Task nicht.
6. Eine Task darf auf mehreren Boards liegen, je Board einmal.
7. Eine Karte zeigt Titel, Checklist-Zähler, Due date und **Blocked**, aber keinen Kreis zum Abhaken: Erledigt wird durch
   Ziehen nach Done, über das Menü an der Karte oder in der Task. Ein Klick öffnet die Task: am PC rechts neben dem Board,
   das sichtbar und bedienbar bleibt, am iPhone über den ganzen Bildschirm (Nutzer 26.12.2026).
8. Board-Tasks stehen weiter in der Inbox, wenn sie verfügbar und nicht blockiert sind. Eine Einstellung je Spalte, die sie
   heraushält, gibt es in M6 nicht (Nutzer 26.12.2026); sie lässt sich nachrüsten, falls die Inbox zu voll wird.

**Spalten**

9. Ein neues Board hat **To do**, **Doing** (setzt In progress) und **Done**. Spalten lassen sich anlegen, umbenennen,
   umsortieren und löschen. **Done** gibt es immer, steht am Ende und lässt sich nur umbenennen.
10. Jede andere Spalte setzt wahlweise **nichts**, **In progress** oder **Waiting**. Jeder Zustand gehört auf einem Board zu
    höchstens einer Spalte. Mindestens eine Spalte setzt nichts oder In progress.
11. Beim Löschen einer Spalte rücken ihre Karten in die Spalte daneben.
12. Der Name der Spalte steht an der Task unter Details, z. B. „Board: Umbau · Review“.

**Zustand in beide Richtungen**

13. Karte nach **Done** ziehen = Complete. Complete an anderer Stelle: Die Karte steht unter Done.
14. Karte in die **Waiting**-Spalte ziehen = Waiting. Waiting an anderer Stelle: Die Karte steht in der Waiting-Spalte; hat
    das Board keine, bleibt sie liegen und zeigt die Pille.
15. Bei **Reopen** und **Back to inbox** steht die Karte wieder in ihrer vorigen Spalte. Zieht man sie selbst aus Done oder
    Waiting heraus, passiert dasselbe in der gewählten Spalte.
16. **In progress** gilt künftig, wenn ein Checklist item abgehakt ist **oder** die Karte in einer Spalte liegt, die In
    progress setzt. Ein Haken in der Checklist verschiebt keine Karte.
17. Eine blockierte Karte ist markiert, lässt sich aber frei verschieben. Eine zurückgestellte bleibt in ihrer Spalte und
    zeigt „Snoozed“.

**PC und iPhone**

18. Am PC zieht man Karten zwischen Spalten und innerhalb einer Spalte. In Done stehen die neuesten oben, dort gibt es kein
    Umsortieren.
19. Am iPhone füllt eine Spalte den Bildschirm, gewischt wird zwischen Spalten. Verschoben wird über ein Menü an der
    Karte, nicht durch Ziehen.
20. Zieht eine Task in ein anderes Project um, verlässt sie die Boards des alten. Der Hinweis aus M5 nennt das mit.

**Aussehen**

21. In den Settings wähle ich unter **Column style**, ob Spalten als Flächen (**Panels**, Vorgabe) oder durch Linien getrennt
    (**Lines**) erscheinen. Gilt je Gerät und wirkt sofort. Am iPhone füllt eine Spalte den Bildschirm, dort gibt es keinen
    Unterschied und deshalb auch die Einstellung nicht (Nutzer 26.12.2026).

## Abweichungen vom Konzept

- Das Konzept schließt „komplexe Projektplanung“ aus. Boards sind optional, die Inbox bleibt das Zentrum. Kein Scrum:
  keine Sprints, keine Schätzungen, keine Auswertungen (Nutzer 23.12.2026).
- Der Grundsatz „kein manueller Start einer Aufgabe“ gilt weiter ohne Board; auf einem Board setzt eine Spalte In
  progress (Story 16).

## Entscheidungen zur Umsetzung

- **Die Task ist die Wahrheit, die Karte merkt sich nur ihren Platz** (ADR 0004). Done und Waiting stehen nie zusätzlich an
  der Karte. „Vorige Spalte“ ist deshalb einfach die gemerkte Spalte.
- Zustand und Platz ändern sich in **einer** Transaktion auf dem Server.
- **Drei neue Collections** (Boards, Columns, Cards), siehe Datenmodell. Vorhandene Tasks bekommen kein neues
  Feld. Zugriff wie bei Tasks: nur der eigene Nutzer.
- **Alle Regeln prüft der Server:** höchstens eine Spalte je Zustand, Done immer da und am Ende, mindestens eine Spalte ohne
  Waiting und Done, eine Task je Board nur einmal und nur aus demselben Project.
- Column style ist reines Aussehen und steht nur im Browser, wie die Animation strength. Die Komponenten kennen die Wahl nicht.
- Waiting lässt sich einer Spalte nur geben oder nehmen, solange sie leer ist. Sonst würden viele Tasks auf einmal umgestellt.
- **Aus Builderr:** Vorgehen beim Schnellwechsler (Tasks suchen und hinzufügen) und bei Auswahllisten (umbenennen ohne
  Bezug zu verlieren). Karten ziehen gibt es dort nicht; Grundlage ist das Umsortieren der Checklist in Taskroom.

## Datenmodell (Vorgabe M6.1, Issue #75)

Verbindlich sind die Tests `server/m6_*_test.go` und `web/src/lib/boards.test.ts`. Namen und Signaturen der Platzhalter in
`web/src/lib/boards.ts` gehören zur Vorgabe. Am Server gibt es keine Platzhalter, die Tests sprechen nur die HTTP-Schnittstelle an.

**Drei neue Collections.** Jeder Datensatz hat `id` (vergibt die App, ADR 0002; nur die drei Spalten eines neuen Board
bekommen ihre vom Server), `owner`, `created` und `updated`.

| Collection | Felder | Direkt über die Collection |
|---|---|---|
| `boards` | `project`, `name` | lesen, `name` ändern, löschen |
| `columns` | `board`, `name`, `sets` (`""`, `in_progress`, `waiting`, `done`), `position` | lesen, anlegen, `name` und `sets` ändern, löschen |
| `cards` | `board`, `task`, `column`, `position` | lesen, löschen (= Remove from board) |

- Namen haben 1 bis 60 Zeichen, getrimmt. `owner`, `project`, `board` und `task` stehen nach dem Anlegen fest.
- `column` einer Karte ist die **gemerkte** Spalte, nie eine mit Waiting oder Done.
- `position` setzt nur der Server, eindeutig je Board. Die der Karten gilt über alle Spalten des Board hinweg, dadurch haben auch
  Karten in Waiting eine Reihenfolge.

**Eigene Aufrufe**, je in einer Transaktion. Alle sind wiederholbar: zweimal senden ergibt dasselbe wie einmal.

| `POST /api/taskroom/…` | sendet | antwortet |
|---|---|---|
| `boards` | `id`, `project`, `name`, `columns` (die Namen von To do, Doing und Done aus der Sprachdatei) | `board`, `columns` |
| `columns/{id}/move` | `before` (ID einer Spalte, `""` = vor Done) | `columns` |
| `cards` | `id`, `task`, `column`, `before`, wahlweise `restoreOnly` | `task`, `cards` |
| `cards/{id}/move` | `column`, wahlweise `before` | `task`, `cards`, `undo` |
| `cards/{id}/undo-move` | `undo`, so wie es kam | `task`, `applied` |

`columns` und `cards` in der Antwort sind alle des Board in ihrer Reihenfolge, damit die App ohne Nachladen stimmt. `before` nennt die
Karte bzw. Spalte, vor der die verschobene in der Reihenfolge des Board stehen soll; `""` heißt ans Ende. Eine Karte darf dabei auch in
einer anderen Spalte liegen. Gibt es sie auf dem Board nicht mehr, kommt die verschobene ans Ende.

**Regeln am Server**

- Zugriff wie bei Tasks: nur der eigene Nutzer, anonym nichts, keine Verbindung zu fremden Tasks oder Projects.
- **Spalten:** je Zustand höchstens eine. Done gibt es immer genau einmal, am Ende, nur umbenennbar. Mindestens eine Spalte setzt
  nichts oder In progress. Waiting lässt sich nur geben oder nehmen, solange keine Karte in der Spalte zu sehen ist.
- **Karte anlegen:** nur Tasks desselben Project oder ohne Project; die ohne kommt damit ins Project. Je Board eine Karte je Task.
  Nicht in Done, keine Task im Trash. In der Waiting-Spalte angelegt, wartet die Task, und die Karte merkt sich die erste Spalte
  ohne Waiting und Done.
- **Verschieben** ändert an der Task nur, was nötig ist, damit die Karte in der gewählten Spalte steht:
  - nach Done: wie Complete. Nach Waiting: Status `open` und Availability `waiting`. Der gemerkte Platz bleibt in beiden Fällen.
  - in eine andere Spalte: Status `open`; wartet die Task und hat das Board eine Waiting-Spalte, auch Availability `available`.
    Trifft beides schon zu, wird die Task nicht angefasst.
  - Eine Task im Trash lässt sich nicht verschieben.
  - Ohne `before` ändert sich nichts, wenn die Karte schon in der Spalte steht, sonst kommt sie ans Ende. Mit `before` kommt sie genau
    dorthin. In Done zählt `before` nie. In Waiting sortiert es Karten um, die dort schon stehen; mit `before` hinein lehnt der Server
    ab, sonst sortierte dieselbe Anfrage beim zweiten Senden um.
- **Undo** (`undo` ist `null`, wenn es nichts anzubieten gibt) gibt es nach Done und Waiting. Es stellt nur den Zustand der Task wieder
  her und tut nichts (`applied: false`), wenn die Task inzwischen anders dasteht. Ist die Karte weg, antwortet der Server mit 404.
  Undo nach Remove from board legt die Karte mit derselben `id`, Spalte und Nachbarin neu an. Mit `restoreOnly` lehnt der Server ab,
  wenn das die Task ändern würde, etwa weil sie inzwischen in einem anderen Project liegt.
- Undo nach „Done → Waiting“ setzt die Task wieder auf Done; als Zeitpunkt zählt dieses Undo, die Karte steht dann oben in Done.
- **Spalte löschen:** Alle Karten, die sich die Spalte merken, auch erledigte, wartende und die im Trash, rücken in die nächste
  daneben, die nichts oder In progress setzt, bei gleichem Abstand nach links. Untereinander behalten sie ihre Reihenfolge.
- **Board löschen** und **Karte entfernen** ändern keine Task. **Purge** einer Task entfernt ihre Karten, sonst nichts.
- **Wechsel des Project** entfernt in derselben Transaktion alle Karten der Task auf Boards des alten Project.
- Ein Project ohne Tasks lässt sich samt seinen Boards löschen.
- Die Migration ist eine neue Datei und legt nur die drei leeren Collections an.

**Ableitungen in der App** (`web/src/lib/boards.ts`)

- Boards, Columns und Cards sind ein gemeinsamer Bestand. `undefined` (noch nicht vollständig geladen oder Fehler): keine Boards, Inbox
  und List sind unverändert.
- Länger erledigte Tasks liegen nicht im Workset. Für die Spalte Done braucht `boardColumnsOf` sie zusätzlich; bis sie geladen
  sind, fehlen nur ihre Karten.
- Fehlt die gemerkte Spalte einer Karte in den Daten, steht sie in der ersten ohne Waiting und Done, damit keine verschwindet.

**In M6.1 festgelegt, weil die Spec es offen ließ** (Einspruch jederzeit möglich):

1. **Nach Waiting gezogen, behält die Karte ihren Platz.** Sie landet in Waiting dort, wohin sie der Reihenfolge nach gehört, nicht dort,
   wo sie losgelassen wurde (wie im Muster). Dafür steht sie nach Back to inbox genau wie vorher. Umsortieren in Waiting geht danach.
2. **„Leer“ heißt: keine Karte zu sehen.** Merkt sich eine erledigte oder gelöschte Task die Spalte noch, sperrt das nicht; ihre Karte
   rückt wie beim Löschen der Spalte nach nebenan. (Im Muster sperrt sie, ohne dass ein Grund zu sehen wäre.)
3. **Board ohne Waiting-Spalte:** Eine wartende Karte von To do nach Doing zu ziehen beendet das Warten nicht. (Im Muster schon.)
4. Eine wartende, zurückgestellte oder erledigte Task aufs Board zu legen ändert ihren Zustand nicht, außer in der Waiting-Spalte. Eine
   wartende steht gleich unter Waiting, egal in welcher Spalte sie hinzugefügt wurde.
5. Eine zurückgestellte Karte aus Done herauszuziehen öffnet die Task, sie bleibt zurückgestellt.
6. Unter **Add task** stehen erst die Tasks des Project, dann die ohne Project, je früher angelegt zuerst.
7. Boards stehen in den Reitern und in den Details in der Reihenfolge, in der sie angelegt wurden.

**Hinweise für die nächsten Issues**

- M6.3 (#77): Die Gründe an gesperrten Einträgen („Set by Doing“, „Only while empty“) leitet die App selbst ab. Der Server
  lehnt nur ab.
- M6.4 (#78): Das Menü an der Karte und das Ziehen nach Waiting oder Done senden **kein** `before`. Der gestrichelte Platz beim
  Ziehen steht in Waiting dort, wo die Karte landen wird.
- M6.5 (#79): `pillStateOf` ersetzt `pillState` in `TaskRow.tsx`. Der Hinweis vor dem Umzug nimmt `boardsLeftByMove`.

## Abnahme-Szenarien (Entwurf)

1. PC: Im Project „Werkstatt einrichten“ ein Board anlegen, Spalten „Review“ und „Waiting“ ergänzen, Tasks daraufheben.
2. PC: Eine Karte nach „Doing“, dann nach „Review“ ziehen → Inbox und List zeigen dieselbe Task, in „Doing“ mit In progress.
3. iPhone: Diese Task in der Inbox auf Waiting setzen → am PC steht die Karte unter Waiting. Back to inbox → wieder „Review“.
4. iPhone: Eine Karte über das Menü nach „Done“ legen, Undo → sie steht wieder in ihrer Spalte.
5. PC: Eine Spalte mit Karten löschen, dann das Board löschen → alle Tasks sind noch im Project.
