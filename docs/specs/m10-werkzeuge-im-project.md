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

## Datenmodell (Vorgabe M10.1, Issue #141)

Verbindlich sind die Tests. Am Server gibt es keine Platzhalter, die Tests sprechen die HTTP-Schnittstelle an. In der App gehören Namen, Signaturen und die Regeln in
den Kommentaren von `matrix.ts`, `projectTools.ts`, `timeline.ts` und `format.ts` (alle in `web/src/lib/`) zur Vorgabe.

| Issue | Diese Tests macht es grün |
|---|---|
| #142 Matrix | `server/m10_matrix_test.go`, `web/src/lib/matrix.test.ts`, `web/src/lib/projectTools.test.ts` |
| #143 Timeline | `server/m10_timeline_test.go`, `server/m10_timeline_snooze_test.go`, `web/src/lib/timeline.test.ts` |
| #144 Funde | `formatShortDate` in `web/src/lib/format.test.ts`, dazu `web/src/lib/dueDate.test.ts` und `web/src/app/dueText.test.ts` |

- Was für beide Werkzeuge gleich ist, prüft `server/m10_tools_env_test.go`, aufgerufen aus den Dateien der Matrix und der Timeline. Nach #142 sind dort nur noch die
  Tests der Timeline rot, mit einer Probe-Umsetzung nachgeprüft.
- **Uhr:** Was vom Tag abhängt, fragt am Server immer `clock` bzw. `nowDateTime()` (`server/clock.go`).
- **Migrationen:** genau eine neue Datei je Issue, erst die für die Matrix, dann die für die Timeline. Sie legen nur neue Collections an. Den Rückweg prüft
  `scripts/ci/image-umstieg.sh` mit dem Image von M9, es ist erst nach #143 grün.

### Was für Matrix und Timeline gleich ist

| `POST /api/taskroom/…` | sendet | antwortet |
|---|---|---|
| `matrices` bzw. `timelines` | `id`, `project`, `name` | `matrix` bzw. `timeline` |
| `matrices/{id}/delete` bzw. `timelines/{id}/delete` | `{}` | `deleted_at` |
| `matrices/{id}/undo-delete` bzw. `timelines/{id}/undo-delete` | `deleted_at`, so wie es kam | `matrix` und `cards` bzw. `timeline` und `periods` |

- Umbenannt wird direkt über die Collection, sonst ändert dort niemand etwas. Name 1 bis 60 Zeichen, getrimmt. `owner` und `project` stehen fest.
- **Löschen heißt wirklich löschen,** mitsamt Inhalt, wie am Board. Nur ausblenden geht nicht: PocketBase schickt dem anderen Gerät keine Nachricht über einen Datensatz,
  den es nicht mehr lesen darf, und dort bliebe das Werkzeug stehen. Für `Undo` hebt der Server den Stand getrennt auf, zum Beispiel in einer eigenen Collection
  ohne Leseregel, die #142 für beide Werkzeuge anlegt.
- Ging die Antwort auf `delete` verloren, liefert der zweite Aufruf denselben Zeitpunkt, und `Undo` lässt sich trotzdem anbieten. Der nächtliche Aufräumjob
  (`purgeTrash`) wirft den aufgehobenen Stand weg, wenn er älter als einen Tag ist. Er hindert das Project nie am Löschen.
- **Undo** holt Werkzeug und Inhalt mit denselben IDs, derselben Reihenfolge und demselben `created` zurück, der Reiter steht also wieder an seinem Platz. Es fehlen
  Tasks, die inzwischen in einem anderen oder keinem Project liegen, und endgültig entfernte. Ist das Werkzeug schon wieder da, ändert ein weiteres Undo nichts.
- **Anderes Gerät:** Jede Änderung an Werkzeug, Platz und Period muss dort als Nachricht ankommen, auch wenn ein Umzug der Task sie entfernt. Also über
  `app.Save` und `app.Delete`, nicht mit eigenem SQL.

| Antwort | Wann |
|---|---|
| 400 | Angabe unlesbar oder nicht erlaubt |
| 401, 404 | nicht angemeldet, oder nichts Eigenes unter dieser ID (auch nach dem Aufräumen) |
| 409 | zweite Timeline im Project, Undo neben einer neuen Timeline, oder das Werkzeug wurde danach noch einmal gelöscht |

- **Nach einem Ausflug auf M9** liegt an einer dort umgezogenen Task noch der alte Platz oder die alte Period. Beides darf keine Liste und kein Aufruf mehr zeigen,
  es darf im neuen Project nicht stören und kommt auch bei der Rückkehr nicht wieder. Am einfachsten steht das in der Leseregel der Collection.

### Matrix

| Collection | Felder | Direkt über die Collection |
|---|---|---|
| `matrices` | `owner`, `project`, `name` | lesen, `name` ändern |
| `matrix_cards` | `owner`, `matrix`, `task`, `quadrant` (`do_first`, `plan`, `squeeze_in`, `maybe_never`), `position` | lesen, löschen (= Remove from matrix) |

| `POST /api/taskroom/…` | sendet | antwortet |
|---|---|---|
| `matrix-cards` | `id`, `task`, `matrix`, `quadrant`, `before`, wahlweise `restoreOnly` | `task`, `cards` |
| `matrix-cards/{id}/move` | `quadrant`, wahlweise `before` | `task`, `cards` |

- `position`, `before` und `cards` bedeuten dasselbe wie am Board (Spec M6). Ohne `before` ändert sich nichts, wenn die Card schon in dem Feld steht, sonst kommt sie
  ans Ende.
- Erledigte und gelöschte Tasks lassen sich nicht hinzufügen. Mit `restoreOnly` (Undo nach Remove from matrix) darf die Task inzwischen erledigt sein, aber nicht in
  ein Project gezogen werden.
- Ein `undo` in der Antwort gibt es nicht, weil sich an der Task nie etwas ändert.

### Timeline

| Collection | Felder | Direkt über die Collection |
|---|---|---|
| `timelines` | `owner`, `project`, `name` | lesen, `name` ändern |
| `periods` | `owner`, `timeline`, `task`, `starts_on`, `ends_on` (`YYYY-MM-DD`) | nur lesen |

| `POST /api/taskroom/…` | sendet | antwortet |
|---|---|---|
| `timelines/{id}/tasks` | `id` und `title` der neuen Task, `starts_on`, `ends_on` | `task`, `period` |
| `tasks/{id}/period` | `timeline`, `starts_on`, `ends_on`; beide leer = entfernen | `task`, `period`, `undo` |
| `tasks/{id}/undo-period` | `undo`, so wie es kam | `task`, `period`, `applied` |

- **Ein Aufruf für alles an der Period:** neu, verschieben, an den Kanten ziehen, entfernen. `period` ist `null`, wenn es keine gibt. Ihre `id` vergibt der Server,
  die App findet sie über `task`.
- `timeline` muss die des Project sein, in dem die Task gerade liegt. So plant ein Gerät mit altem Stand nie in ein anderes Project hinein.
- **Snoozed:** Ändert sich der Beginn einer offenen Snoozed Task, wird er über den vorhandenen Weg (`applyAvailability`) ihr Snooze date. Liegt er heute oder früher,
  wird sie `available`. Alle anderen Tasks speichert der Aufruf gar nicht, auch nicht beim Undo, sonst ginge zum Beispiel ein Stern verloren.
- **`undo`** ist `null`, wenn sich nichts geändert hat. Die App schickt es zurück, ohne den Inhalt zu kennen. Es greift nur (`applied: true`), wenn Period, Status,
  Availability, Snooze date, Trash und Project noch so sind, wie der Aufruf sie hinterlassen hat. Title, Note und Checklist zählen nicht und bleiben, wie sie sind.
  Ist der alte Rückkehrtag inzwischen da, steht die Task danach in der Inbox, mit dessen Mitternacht als Zeitpunkt.
- **Neue Task wiederholt gesendet:** Gibt es die Task schon, ändert der Aufruf nichts und antwortet mit dem, was jetzt gilt. Die App behält dafür bis zum Erfolg
  dieselbe `id`.
- **Until it starts** braucht keinen Aufruf: Es ist das vorhandene Snooze mit dem Beginn als Tag.

### Ableitungen in der App

- `projectTools.ts`: Reiter über alle Arten, was ein Umzug kostet, und was das Menü `+` anbietet. Jede Art lädt für sich.
- `matrix.ts`: die vier Felder, die Zeile in den Details und die Auswahl unter `Add task`.
- `timeline.ts`: was geplant ist und was nicht, Stärke des Balkens, beide Warnungen, wann es `Until it starts` gibt, Wochen mit Nummer, Balken in Weeks und Calendar, Abschnitte der Agenda. Alle
  bekommen den heutigen Tag aus `BerlinDayContext`, damit stimmt um Mitternacht alles ohne neue Daten. Mit Tagen rechnen wie in `teps.ts` (Mitternacht UTC), nie mit
  der Zeitzone des Geräts.
- `format.ts`: `formatShortDate` für einen Tag, `formatDayRange` für zwei, wahlweise mit Wochentag.

### In M10.1 festgelegt, weil die Spec es offen ließ (Einspruch jederzeit möglich)

1. **`Undo` nach einer neu in der Timeline angelegten Task** legt sie in den Trash, über den vorhandenen Weg. So geht nie etwas verloren, was inzwischen in ihr
   steht.
2. **Heute fällig oder überfällig und trotzdem von Hand zurückgestellt:** Dann gilt der Beginn, nicht das Due date, genau wie bei Snooze (Spec M3). Sonst käme sie
   beim Ziehen sofort zurück.
3. **Der letzte Tag des Blockers zählt noch zu ihm:** Beginnt die Task am selben Tag, steht die Warnung da. Bei mehreren nennt sie den, der am spätesten endet.
4. **Agenda:** Eine Task, die in dieser Woche zu Ende ging, bleibt bis Sonntag unter `This week`, erst danach rückt sie unter die Woche ihres Beginns (wie im
   Muster).
5. **Weeks:** Erledigte außerhalb des Ausschnitts haben keine Zeile (wie im Muster). Offene behalten ihre mit dem Knopf am Rand.
6. **Jahr bei zwei Tagen:** nur am Ende, und nur, wenn es nicht das aktuelle ist: `28.12. – 24.01.`. Erst ab einem Jahr Länge steht es auch am Beginn.
7. **Erledigte Tasks** haben in den Details keine Zeile „Prioritäten · Plan“, weil sie auf der Matrix nicht zu sehen sind.
8. **`Undo` nach dem Planen greift auch, wenn inzwischen Title, Note, Checklist oder Due date geändert wurden.** Die Änderung bleibt, wie sonst bei Undo (Glossar). Ein neues
   Due date gilt dabei weiter: Zurück kommt die Task spätestens dann.
9. **`Not scheduled yet`** ist sortiert wie `Add task`: früher angelegt zuerst.
10. **Solange die Timelines nicht geladen sind** oder das Laden scheitert, fehlt der Eintrag Timeline im Menü `+`.

## Abnahme-Szenarien

1. PC: Im Project über `+` eine Timeline anlegen → alle Tasks stehen unter `Not scheduled yet`. Eine auf drei Tage ziehen, in allen drei Ansichten ansehen.
2. PC: Über freie Tage in der nächsten Woche ziehen, Titel eingeben → die Task liegt unter Snoozed. Balken verschieben → das Datum bei Snoozed wandert mit. `Undo` → wieder vorher.
3. iPhone: Dieselbe Timeline in allen drei Ansichten ansehen, eine Task öffnen, zurück zur selben Ansicht.
4. PC: Matrix anlegen, Tasks verteilen, eine in der Inbox abhaken → sie verschwindet aus der Matrix und ist in der Timeline blass.
5. PC: Timeline löschen, `Undo`, noch einmal löschen → alle Tasks sind noch im Project.
