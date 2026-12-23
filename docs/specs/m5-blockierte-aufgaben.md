# Spec M5 · Blockierte Aufgaben

Ergebnis der Befragung vom 23.12.2026. Begriffe siehe `GLOSSARY.md`, Grundsatzentscheidungen ADR 0001–0003
(0003 mit Nachtrag vom 23.12.2026). Gestaltung: `docs/design/DESIGN.md` (Abschnitte 6, 8.1, 8.2, 8.4, 8.5, 9 und 10
sind für M5 ergänzt).

M5 baut auf M4 auf. Branch `m5` zweigt von `m4` ab. Codex-Issues starten erst, wenn M4 in `main` ist und `m5` diesen
Stand hat.

## Problem

Ein größeres Projekt besteht aus Schritten, die aufeinander aufbauen. Heute stehen alle seine Tasks gleichzeitig in
der Inbox, auch die, mit denen man noch gar nicht anfangen kann. Die Inbox zeigt damit nicht mehr, was jetzt geht. Und
die Project view zeigt nur offene Tasks: Was schon geschafft ist und was worauf wartet, sieht man nirgends.

## Lösung

Eine Task kann in ihrem Project durch andere Tasks **blockiert** sein (**Blocked by**). Solange ein **Blocker** offen
ist, steht sie nicht in der Inbox, sondern in der Gruppe **Blocked**. Sind alle Blocker erledigt, kommt sie von selbst
in die Inbox. Die Project view zeigt alle Schritte: machbare, blockierte und erledigte.

**Fertig, wenn:** Das Beispielprojekt unten ist angelegt, und in der Inbox stehen von ihm genau die drei machbaren Tasks.
Nach dem Abhaken von „Grundriss ausmessen“ steht „Regale aussuchen“ von selbst oben in der Inbox. Die Project view
zeigt die ganze Zeit alle acht Schritte. Eine Task ohne Project sieht aus wie in M4.

### Beispielprojekt „Werkstatt einrichten“

Neutrales Beispiel mit mehreren Strängen und einer Zusage von außen. Es gilt für Tests, Beispieldaten und Abnahme.

| Task | Blocked by | nach dem Anlegen |
|---|---|---|
| Grundriss ausmessen | – | Inbox |
| Boden streichen | – | Inbox |
| Inventarliste schreiben | – | Inbox |
| Zusage vom Elektriker | – (von Hand auf Waiting) | Waiting |
| Regale aussuchen | Grundriss ausmessen | Blocked |
| Regale aufbauen | Regale aussuchen, Boden streichen | Blocked |
| Steckdosen prüfen | Zusage vom Elektriker | Blocked |
| Werkbank aufstellen | Regale aufbauen, Steckdosen prüfen | Blocked |

## User Stories

**Blocker festlegen**

1. An einer Task mit Project steht unter **Details** (Inspector, am iPhone Context sheet) die Zeile **Blocked by** mit
   **Add**. Ich wähle andere Tasks desselben Project aus, beliebig viele. An einer Task ohne Project steht die Zeile
   nicht.
2. Die Auswahl hat ein Suchfeld und zeigt die offenen Tasks des Project. Die Task selbst und schon gewählte fehlen.
   Tasks, die einen Kreis schließen würden, sind sichtbar, aber gesperrt, mit dem Hinweis **Would create a loop**.
3. Jeder Blocker steht mit Titel in der Liste, führt mit einem Klick zu seiner Task und lässt sich einzeln entfernen.
   Erledigte Blocker bleiben stehen, durchgestrichen. Blocker im Trash erscheinen nicht.
4. Hält eine Task selbst andere auf, stehen diese darunter unter **Blocks**, nur zum Ansehen und Öffnen. Ohne solche
   Tasks fehlt der Abschnitt.

**Inbox und Gruppe Blocked**

5. Eine Task ist **Blocked**, solange mindestens ein Blocker offen ist und nicht im Trash liegt. Sie steht dann nicht in
   der Inbox, sondern in der aufklappbaren Gruppe **Blocked** in der Sidebar, mit Anzahl, über Waiting. In der Zeile
   steht „Blocked by Grundriss ausmessen“, bei mehreren offenen Blockern „Blocked by Grundriss ausmessen +1“.
6. **Waiting und Snoozed gehen vor.** Eine wartende oder zurückgestellte Task steht in ihrer bisherigen Gruppe, auch wenn
   sie blockiert ist. Holt man sie zurück, bevor die Blocker erledigt sind, steht sie unter Blocked.
7. Ist der letzte offene Blocker erledigt, gelöscht oder entfernt, steht die Task von selbst **oben** in der Inbox. Wird
   ein Blocker zurückgeholt (Reopen, Restore, Undo), ist sie wieder blockiert.
8. **Kein Verbot:** Eine blockierte Task lässt sich öffnen, bearbeiten, verschieben und erledigen, ohne Rückfrage. Ist sie
   erledigt, zeigt sie kein Blocked mehr.
9. Die Statuspille zeigt **Blocked** statt **Open** oder **In progress**. Waiting und Snoozed bleiben stehen. Treffer der
   Search zeigen dieselbe Pille.
10. Ein **Today mark** an einer blockierten Task ist nicht sichtbar und lässt sich nicht setzen. Ein vorhandener bleibt
    gespeichert und ist wieder da, wenn die Task am selben Tag frei wird.
11. Der **Area filter** gilt auch für die Gruppe Blocked.

**Fälligkeit**

12. Eine blockierte Task bleibt auch an ihrem Due date unter Blocked, mit „due today“ bzw. „overdue“ in der Zeile.
13. Jede offene Task, die eine heute fällige Task aufhält, zeigt in ihrer Zeile **blocks 1 due today** (mit Anzahl), bei
    überfälligen **blocks 1 overdue**. Gibt es beides, steht nur „overdue“. Das gilt auch über mehrere Schritte: Hält A
    die Task B auf und B die fällige Task C, steht der Hinweis an A und an B.

**Project view: alle Schritte**

14. Die Project view zeigt alle Tasks des Project außerhalb des Trash: oben die machbaren, darunter Blocked, Waiting und
    Snoozed mit Pille, ganz unten die aufklappbare Gruppe **Done** mit Anzahl. Sie enthält **alle** erledigten Tasks des
    Project, nicht nur die der letzten 7 Tage, neueste zuerst.
15. Blockierte Tasks stehen in sinnvoller Reihenfolge: nie über einer blockierten Task, die sie aufhält. Sonst gilt
    früher angelegt zuerst.
16. Die Anzahl in der Ansicht Projects zählt weiter alle offenen Tasks, auch blockierte.

**Umziehen**

17. Ändere ich über **Move** das Project (oder entferne es) und hängen Verbindungen daran, steht vor dem Umzug ein
    Hinweis: **Removes 2 “Blocked by” links**, mit **Move** und **Cancel**. Gezählt werden beide Richtungen. Ohne
    Verbindungen bleibt Move wie bisher.

**Was gleich bleibt**

18. Complete, Reopen, Delete und Restore ändern keine Verbindung. Erst der Purge einer Task entfernt ihre Verbindungen.
19. Kein loses „gehört zusammen“, keine Links in der Note, keine Karte (Nutzer 23.12.2026).

**Tasks direkt im Project anlegen**

20. In der Project view steht unter den offenen Tasks, über Done, das Feld **Add task**. Enter legt eine Task mit diesem
    Titel direkt in diesem Project an und lässt das Feld offen, damit ich mehrere Schritte hintereinander eintippen kann.
    Die neue Task ist eine normale Task und steht auch in der Inbox. Bei einem Netzfehler bleibt der Text im Feld, erneutes
    Absenden legt keine zweite Task an (ADR 0002). Das Feld gibt es auch in einem leeren Project und am iPhone
    (Nutzer 23.12.2026).

## Entscheidungen zur Umsetzung

- **Tests aus M5.1 sind die verbindliche Vorgabe** für M5.2 und dürfen nicht abgeschwächt werden. Wirkt ein Test
  widersprüchlich: im Issue fragen.
- **Blocked wird nie gespeichert**, sondern aus den Verbindungen abgeleitet (ADR 0003, Nachtrag). Availability behält
  drei Werte.
- **Alle Regeln prüft der Server**, nicht nur die Oberfläche: gleiches Project, gleicher Nutzer, kein Selbstbezug, keine
  doppelte Verbindung, kein Kreis. Der Kreis wird in derselben Transaktion wie das Schreiben geprüft und zählt auch
  Verbindungen über erledigte und gelöschte Tasks mit, weil diese zurückkommen können (Vorbild: `no_cycles` in Builderr).
- **Lieber zu viel zeigen als etwas verstecken:** Lassen sich die Verbindungen nicht laden, stehen alle verfügbaren Tasks
  in der Inbox, dazu ein leiser Fehlersatz mit **Try again**. Solange sie noch laden, zeigt die Inbox den Ladezustand,
  damit keine blockierte Task kurz aufblitzt.

## Datenmodell (Rahmen für M5.1; Einzelheiten legen die Tests fest)

**Neue Collection `blockers`** – eine Zeile je Verbindung: `owner`, `task` (die blockierte Task), `blocker` (die Task, die
aufhält), `created`. Alles Pflicht und unveränderlich, Paar `task`/`blocker` nur einmal. Ändern gibt es nicht, nur Anlegen
und Entfernen. Die App vergibt die `id`; zweimaliges Senden ergibt dasselbe wie einmaliges (ADR 0002).

- Zugriff wie bei Tasks: nur der eigene Nutzer, anonym nichts.
- **Frei werden:** Wechselt eine offene, verfügbare Task außerhalb des Trash von „mindestens ein offener Blocker“ auf
  „keiner“, setzt der Server `inbox_at` auf jetzt, in derselben Transaktion. Wartende, zurückgestellte, erledigte und
  gelöschte Tasks fasst er dabei nicht an.
- **Wechsel des Project:** Der Server entfernt in derselben Transaktion alle Verbindungen der Task, deren andere Seite
  nicht im neuen Project liegt. Der Hinweis davor (Story 17) ist Sache der App.
- Ein Blocker, der nicht im **Workset** liegt, ist erledigt und blockiert nicht: Das Workset enthält alle offenen Tasks.
- Die Migration legt nur die leere Collection an; vorhandene Tasks bleiben unverändert.

## Abnahme-Szenarien (Entwurf)

1. PC: „Werkstatt einrichten“ anlegen, die acht Tasks über **Add task** eintippen, Verbindungen setzen. Inbox, Blocked und Waiting stimmen mit der
   Tabelle überein.
2. iPhone: „Grundriss ausmessen“ abhaken → „Regale aussuchen“ steht oben in der Inbox. Undo → wieder blockiert.
3. PC: „Grundriss ausmessen“ durch „Werkbank aufstellen“ blockieren wollen → gesperrt, „Would create a loop“.
4. PC: „Regale aufbauen“ auf heute fällig setzen → „Boden streichen“ zeigt „blocks 1 due today“.
5. PC: „Regale aufbauen“ in ein anderes Project verschieben → Hinweis auf die Verbindungen, Cancel lässt alles stehen.
