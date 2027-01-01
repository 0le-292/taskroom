# Spec M10 · Timeline und Matrix im Project

Ergebnis der Befragung vom 01.01.2027. **Stand: vom Nutzer bestätigt.** Begriffe siehe `GLOSSARY.md`, Grundsatz in ADR 0008, Gestaltung in
`docs/design/DESIGN.md` 8.6, 8.8 und 8.9, Vorlagen in `docs/design/m10/`. Mit **(Claude)** markierte Punkte hat Claude festgelegt, Einspruch ist jederzeit möglich.

## Problem

- Ein Board zeigt, wie weit etwas ist, aber nicht, **wann** etwas passieren soll und was sich überschneidet.
- Bei vielen offenen Tasks fehlt ein Platz, um Wichtiges von Dringendem zu trennen.
- Plant man ein Project Wochen voraus, stehen alle Schritte sofort in der Inbox.
- Aus der Prüfung der Oberfläche vom 01.01.2027 sind sechs Funde offen.

## Lösung

Neben Board gibt es im Project zwei weitere **Project tools**: **Timeline** und **Matrix**. Beide zeigen dieselben Tasks wie Inbox und List. Was in der
Timeline geplant wird, bleibt bis zu seinem Beginn unter Snoozed.

**Fertig, wenn:** Im Project „Werkstatt“ wird in der Timeline „Lampen anbringen“ für den 14. bis 16.01. angelegt. Die Task liegt unter Snoozed, kommt am 14.01. von
selbst in die Inbox, und wird der Balken auf den 18.01. gezogen, erst dann. Auf einer Matrix liegt dieselbe Task unter `Plan` und verschwindet dort, sobald sie irgendwo
abgehakt wird. Wird die Timeline gelöscht, sind alle Tasks noch da.

## User Stories

**Werkzeuge im Project**

1. Neben den Reitern steht statt `New board` nur `+`. Es öffnet ein Menü mit **Board**, **Timeline** und **Matrix**, danach vergebe ich einen Namen.
2. Je Project gibt es höchstens eine Timeline und beliebig viele Boards und Matrizen. Gibt es schon eine Timeline, steht sie nicht im Menü.
3. Die Reiter stehen nach `List` in der Reihenfolge, in der sie angelegt wurden, gleich welcher Art (Claude). Das Project öffnet mit dem zuletzt benutzten Reiter.
4. Timeline und Matrix lassen sich umbenennen und nach Rückfrage löschen, mit `Undo`. **Die Tasks bleiben im Project**, nur Periods bzw. Plätze gehen verloren. Kein
   Trash für Werkzeuge.
5. Ein Klick auf eine Task öffnet sie wie am Board: am PC rechts daneben, am iPhone über den ganzen Bildschirm.

**Timeline**

6. Sie zeigt von selbst alle offenen Tasks des Project. Ohne Period stehen sie unter `Not scheduled yet`. Erledigte mit Period bleiben blass stehen, erledigte ohne Period
   kommen nicht vor.
7. Es gibt drei Ansichten, am PC und am iPhone: **Weeks**, **Calendar** und **Agenda**. Der Umschalter sitzt in der Timeline. Jedes Gerät merkt sich die zuletzt gewählte
   für alle Projects, am Anfang Calendar am PC und Agenda am iPhone (Claude).
8. Am PC plane ich durch Ziehen: eine Task aus `Not scheduled yet` auf die Tage, einen Balken verschieben, seinen Beginn oder sein Ende ziehen. In der Agenda wird nicht
   gezogen (Claude).
9. Am PC lege ich eine neue Task an, indem ich über freie Tage ziehe und den Titel eingebe.
10. In den Details der geöffneten Task stehen `Start` und `End`, wenn das Project eine Timeline hat. Am PC lassen sie sich dort ändern, das ist auch der Weg ohne Maus.
11. **Am iPhone ist die Timeline nur zum Ansehen:** kein Ziehen, kein Anlegen, `Start` und `End` nur als Text.
12. Kein Kästchen zum Abhaken in der Timeline. Erledigt wird in der geöffneten Task.
13. Verschiebe ich eine Task, bewegt sich keine andere mit. Es gibt keine Verbindungslinien. Stattdessen steht eine Warnung da, wenn die Task nach ihrem Due date endet oder
    beginnt, bevor ein offener Blocker mit Period zu Ende ist. Eine Warnung hindert nie am Speichern.
14. Das Due date ändert sich durch die Timeline nie. Es ist als Fähnchen zu sehen.

**Inbox und Snoozed**

15. In der Timeline neu angelegt, ist die Task bis zu ihrem Beginn Snoozed. Beginnt sie heute oder früher, steht sie gleich in der Inbox.
16. Ist eine Task Snoozed und bekommt sie eine Period oder einen anderen Beginn, ist ihr Snooze date danach dieser Beginn, höchstens das Due date. Liegt er heute oder
    früher, kommt sie sofort zurück.
17. **Was in der Inbox steht, bleibt dort,** auch wenn ich es für später plane. Wer es loswerden will, wählt in `Move` unter Snooze zusätzlich `Until it starts`. Das gibt
    es nur, wenn der Beginn nach heute liegt (Claude; im Muster noch ein eigener Knopf).
18. Waiting und erledigte Tasks fasst die Timeline nicht an. Blocked bleibt wie heute: Kommt eine Task zu ihrem Beginn zurück und hat noch einen offenen Blocker, steht sie
    unter Blocked.

**Matrix**

19. Vier feste Felder: `Do first` (Important and urgent), `Plan` (Important, not urgent), `Squeeze in` (Urgent, not important), `Maybe never` (Neither).
20. Bedient wird sie wie das Board: Tasks einzeln je Feld hinzufügen, vorhandene oder neue. Am PC ziehen, auch innerhalb eines Feldes. Am iPhone und mit der Tastatur
    verschiebt das Menü an der Karte.
21. Ein Feld ändert an der Task nichts, weder Due date noch Snooze noch Inbox.
22. Erledigte verschwinden aus der Matrix. Nach Reopen stehen sie wieder in ihrem Feld.
23. Eine Task darf auf mehreren Matrizen liegen, je Matrix einmal. In den Details steht je Matrix „Prioritäten · Plan“, wie beim Board.

**Funde aus der Prüfung der Oberfläche**

24. Im Move-Menü kürzt ein langer Project-Name mit „…“, der Haken bleibt sichtbar, nichts lässt sich seitlich schieben.
25. Ist ein eingefügter Title oder Checklist item zu lang, bleibt der ganze Text stehen, und ein Hinweis nennt die Grenze. Gespeichert wird erst, wenn er passt. Nie wird
    still gekürzt.
26. In der Project-Liste am iPhone stehen Balken und Datum in einer zweiten Zeile, damit der Titel Platz hat.
27. In Listen, auf Karten, in der Timeline und in Meldungen steht das Jahr nur, wenn es **nicht das aktuelle** ist (Nutzer; Karten, Timeline und Meldungen: Claude). Details, Auswahl, All done und Trash zeigen
    weiter das volle Datum.
28. Am iPhone kürzt ein langer Reiter mit „…“, sodass der nächste zu sehen ist.
29. Der Verlauf eines TEP gleitet auf und zu wie die Gruppe Done.

## Nicht in M10

- Eigener Bereich für Werkzeuge außerhalb der Projects, eine Timeline über alle Projects.
- Uhrzeiten, Verbindungslinien, automatisches Nachrücken, Prozentangaben.
- Planen am iPhone. Ziehen durch langes Drücken ist eine Idee (#139).
- Compare. Gehört in eine einzelne Task, Idee (#137).
- Änderungen am Board außer am Reiter und am `+`. `Delete board` bleibt deshalb ohne Undo.
- Änderungen am Widget oder an der iPhone-App, bis auf einen Test.

## Entscheidungen zur Umsetzung

**Grundsätze**

- **Die Task ist die Wahrheit** (ADR 0004 und 0008). Eine Period und ein Platz auf der Matrix sind eigene Datensätze neben der Task. An `tasks` kommt kein Feld dazu.
- **Nur ergänzen:** Neue Collections für Timeline, Period, Matrix und deren Karten. Boards, Columns und Cards bleiben unverändert und werden nicht umgebaut. So läuft das Image
  von M9 auf der neuen Datenbank weiter. Dort sind Timeline und Matrix nicht zu sehen, Snoozed Tasks kommen trotzdem zurück.
- **Alle Regeln prüft der Server,** Zugriff wie bei Tasks. Jeder Aufruf ist eine Transaktion und wiederholbar: zweimal senden ergibt dasselbe wie einmal.

**Period**

- Zwei Kalendertage ohne Uhrzeit, Beginn und Ende zählen mit, das Ende liegt nie vor dem Beginn. Tage in der Vergangenheit sind erlaubt. Höchstens eine je Task, nur für Tasks
  des Project, zu dem die Timeline gehört.
- **Anlegen in der Timeline** schickt Task, Period und Snoozed in einem Aufruf. Scheitert er, gibt es keine halbe Task, und der Titel bleibt im Fenster stehen.
- **Die Regel aus Story 16 greift nur, wenn sich der Beginn ändert** oder eine Period dazukommt. Nur das Ende zu ziehen ändert nichts an Snoozed. Wer danach von Hand ein anderes
  Snooze date wählt oder Back to inbox drückt, behält das, bis sich der Beginn wieder ändert (Claude). Es gilt immer, was zuletzt getan wurde.
- **Period entfernen oder Timeline löschen:** Eine Snoozed Task behält ihr Snooze date, sonst käme sie nie zurück (Claude).
- **Undo** nach jeder Änderung an einer Period stellt Period und Snoozed gemeinsam wieder her. Hat sich die Task inzwischen anders geändert, tut es nichts.

**Was mit Period und Platz passiert**

| Anlass | Period | Platz auf der Matrix |
|---|---|---|
| Complete, Reopen | bleibt | bleibt gemerkt, unsichtbar solange erledigt |
| Trash, Restore | unsichtbar, dann wieder da | unsichtbar, dann wieder da |
| Purge | weg | weg |
| Wechsel des Project | weg, der Hinweis vor dem Umzug nennt es | weg, der Hinweis nennt es |
| Nächste Task einer Wiederholung | wird nicht übernommen | wird nicht übernommen |
| Leeres Project löschen | mit der Timeline weg | mit der Matrix weg |

- Bekommt die nächste Task einer Wiederholung eine Period oder einen Platz, zählt das als Änderung des Nutzers: `Undo` nach Complete löscht sie dann nicht mehr (Spec M9).
- Zieht eine Task um, während das Image von M9 läuft, darf ihre alte Period später nicht in der falschen Timeline auftauchen.

**Werkzeug löschen und Undo**

- `Undo` bringt Werkzeug, Periods und Plätze zurück, auch nach einem verlorenen Netz genau einmal. Plätze von Tasks, die inzwischen umgezogen sind, fehlen dann. Löschen und
  Undo ändern keine Task.
- Hat jemand in den 10 Sekunden eine neue Timeline angelegt, lehnt der Server das Undo ab, und die App sagt es.

**Anzeige**

- Keine fertige Library: Die geprüfte Gantt-Library (`@svar-ui/react-gantt`) hätte die App um gut die Hälfte vergrößert und sieht nicht nach Taskroom aus. Fürs Ziehen den
  vorhandenen Weg vom Board nutzen (`useCardDrag`), so weit er passt.
- Länger als 7 Tage erledigte Tasks liegen nicht im Workset. Für die Timeline müssen die mit Period zusätzlich geladen werden.
- Änderungen von einem anderen Gerät erscheinen wie am Board. Während des Ziehens springt nichts um.
- Heute-Markierung und `This week` kommen aus `BerlinDayContext` und stimmen auch nach Mitternacht.

## Datenmodell

Legt M10.1 mit den Tests fest und trägt es hier ein, wie in der Spec M6 und M9. Verbindlich sind dann die Tests.

## Abnahme-Szenarien

1. PC: Im Project über `+` eine Timeline anlegen → alle Tasks stehen unter `Not scheduled yet`. Eine auf drei Tage ziehen, in allen drei Ansichten ansehen.
2. PC: Über freie Tage in der nächsten Woche ziehen, Titel eingeben → die Task liegt unter Snoozed. Balken verschieben → das Datum bei Snoozed wandert mit. `Undo` → wieder vorher.
3. iPhone: Dieselbe Timeline in allen drei Ansichten ansehen, eine Task öffnen, zurück zur selben Ansicht.
4. PC: Matrix anlegen, Tasks verteilen, eine in der Inbox abhaken → sie verschwindet aus der Matrix und ist in der Timeline blass.
5. PC: Timeline löschen, `Undo`, noch einmal löschen → alle Tasks sind noch im Project.
