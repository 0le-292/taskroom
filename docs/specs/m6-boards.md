# Spec M6 · Boards

Ergebnis der Befragung vom 23.12.2026, ergänzt am 26.12.2026. **Stand: freigegeben.** Vorlage ist das klickbare Muster
(Branch `muster/m6-boards`, Ordner `docs/muster/m6-boards/`), Gestaltung in `docs/design/DESIGN.md` 8.6 und 9. Das
Datenmodell legt M6.1 mit Tests fest. M6 läuft neben M7 und wartet nicht auf Erfahrungen aus dem Alltag. Begriffe siehe
`GLOSSARY.md`, Grundsatz in ADR 0004.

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
- **Drei neue Collections** (Boards, Columns, Cards), Namen und Regeln legt M6.1 fest. Vorhandene Tasks bekommen kein neues
  Feld. Zugriff wie bei Tasks: nur der eigene Nutzer.
- **Alle Regeln prüft der Server:** höchstens eine Spalte je Zustand, Done immer da und am Ende, mindestens eine Spalte ohne
  Waiting und Done, eine Task je Board nur einmal und nur aus demselben Project.
- Column style ist reines Aussehen und steht nur im Browser, wie die Animation strength. Die Komponenten kennen die Wahl nicht.
- Waiting lässt sich einer Spalte nur geben oder nehmen, solange sie leer ist. Sonst würden viele Tasks auf einmal umgestellt.
- **Aus Builderr:** Vorgehen beim Schnellwechsler (Tasks suchen und hinzufügen) und bei Auswahllisten (umbenennen ohne
  Bezug zu verlieren). Karten ziehen gibt es dort nicht; Grundlage ist das Umsortieren der Checklist in Taskroom.

## Abnahme-Szenarien (Entwurf)

1. PC: Im Project „Werkstatt einrichten“ ein Board anlegen, Spalten „Review“ und „Waiting“ ergänzen, Tasks daraufheben.
2. PC: Eine Karte nach „Doing“, dann nach „Review“ ziehen → Inbox und List zeigen dieselbe Task, in „Doing“ mit In progress.
3. iPhone: Diese Task in der Inbox auf Waiting setzen → am PC steht die Karte unter Waiting. Back to inbox → wieder „Review“.
4. iPhone: Eine Karte über das Menü nach „Done“ legen, Undo → sie steht wieder in ihrer Spalte.
5. PC: Eine Spalte mit Karten löschen, dann das Board löschen → alle Tasks sind noch im Project.
