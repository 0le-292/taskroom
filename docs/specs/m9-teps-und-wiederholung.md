# Spec M9 · TEPs, „Complete“ und wiederkehrende Tasks

Ergebnis der Befragung vom 31.12.2026. Begriffe siehe `GLOSSARY.md`, Grundsätze in ADR 0006 und 0007, Gestaltung in
`docs/design/DESIGN.md` Abschnitte 5.2, 8.7 und 9.1, Vorlagen in `docs/design/m9/`. Mit **(Claude)** markierte Punkte hat Claude festgelegt. Die
wichtigsten davon hat der Nutzer in der Zusammenfassung gesehen und bestätigt, die übrigen sind Einzelheiten der Umsetzung.

**Stand 31.12.2026:** gebaut, Abnahme nach der [Klickliste](../abnahme/m9.md).

## Problem

- Kleine Versprechen an sich selbst („10 Minuten lesen“) haben in Taskroom keinen Platz. Als Task angelegt, müsste man sie jeden Tag neu
  schreiben, und sie verstopfen Inbox und All done.
- Drückt man in der geöffneten Task auf `Complete`, springt die Ansicht sofort weiter. Dass etwas geschafft ist, sieht man an der Task selbst nicht.
- Was jeden Monat oder jedes Jahr wiederkommt („Miete überweisen“), muss man jedes Mal neu anlegen.

## Lösung

**TEPs** mit eigener Ansicht und einem Verlauf nach dem Vorbild der Beitragsübersicht von GitHub, ein Haken im Knopf `Complete` und **Repeat** an Tasks mit
Due date.

**Fertig, wenn:** Ein TEP für Montag und Donnerstag ist nur an diesen Tagen offen, wird abgehakt grün und verfehlt grau. Im Widget
`Inbox + TEPs` steht er oben und verschwindet nach dem Abhaken. `Complete` zeigt den Haken, bevor die Ansicht wechselt. Wird die monatliche
„Miete überweisen“ abgehakt, liegt genau eine neue für den nächsten Monat bereit, und `Undo` nimmt sie wieder weg.

## User Stories

**TEPs**

1. Ich lege einen TEP mit Titel und Rhythmus an: **Every day** oder an gewählten Wochentagen. Mehr hat ein TEP nicht: keine Note, keine Area, kein
   Project, keine Checklist, kein Board.
2. **TEPs** steht in der Sidebar unter Projects, dahinter die Zahl der heute noch offenen. Ist keiner offen, steht dort keine Zahl. In die Inbox kommen
   TEPs nie, die Search findet sie nicht.
3. In der Ansicht **TEPs** hake ich den heutigen Tag ab und nehme den Haken bis Mitternacht auch wieder weg.
4. Je TEP sehe ich die letzten sieben **fälligen** Tage: grün geschafft, grau nicht geschafft, heute umrandet. Tage, an denen er nicht fällig war,
   kommen nicht vor (Nutzer: „viel zu viele Punkte“).
5. Ein Klick auf den Titel klappt den Verlauf der letzten zwölf Wochen auf, eine Reihe je Wochentag, an dem er
   in dieser Zeit fällig war.
6. Um Mitternacht deutscher Zeit ist der Tag vorbei. Nachtragen geht nicht, auch nicht für gestern (Nutzer).
7. Ich kann Titel und Rhythmus ändern. Vergangene Tage bleiben, wie sie waren; die Änderung gilt ab heute.
8. **Pause** nimmt einen TEP aus dem Tag, bis ich **Resume** wähle. Pausierte Tage zählen als nicht fällig.
9. **Delete** löscht nach einer Rückfrage endgültig, samt Verlauf. Kein Trash, kein Undo.
10. Der Verlauf beginnt am Tag des Anlegens. Davor ist nichts grau.

**Widget**

11. In **Edit Widget** gibt es als dritten Inhalt **Inbox + TEPs**. **Today** und **Inbox** bleiben unverändert.
12. Heute offene TEPs stehen oben und sehen aus wie eine Task. Sie belegen höchstens die Hälfte der Zeilen; bleiben Zeilen frei, rücken weitere nach
    (Claude). Abgehakte verschwinden, die Tasks rücken auf.
13. Das Widget ändert weiterhin nichts. Ein Tipp auf einen TEP öffnet die Ansicht TEPs.
14. Eine eingestellte Area engt nur die Tasks ein, TEPs bleiben sichtbar.
15. Nach Mitternacht stimmen die TEPs auch ohne Verbindung: Fällig ist, was am neuen Tag dran ist.

**Complete**

16. Drücke ich in der geöffneten Task `Complete`, wird die Beschriftung zum Haken. Der Knopf behält Platz und Größe. Danach kommt dieselbe
    Ansicht wie bisher: am PC die nächste Task, am iPhone der Startbildschirm, aus einem Project geöffnet das Project.
17. Gespeichert wird sofort, auch der Toast mit `Undo` kommt sofort. Wer während der Bewegung woanders hinklickt, landet dort. `Undo` in dieser Zeit lässt
    die Task offen stehen.
18. Animation strength und „weniger Bewegung“ gelten auch hier. An allen anderen Stellen ändert M9 keine Bewegung (Nutzer).

**Wiederkehrende Tasks**

19. An einer Task mit Due date wähle ich unter **Repeat** `Never`, `Monthly` oder `Yearly`. Ohne Due date gibt es kein Repeat; wer das Due date entfernt,
    entfernt auch Repeat.
20. Unter **Show in inbox** wähle ich, wann die nächste auftaucht: `On the due date` (Vorgabe), `3 days before`, `1 week before` oder eine eigene Zahl von
    Tagen, monatlich höchstens 27, jährlich höchstens 364.
21. Hake ich sie ab, entsteht sofort **genau eine** nächste Task, einen Monat bzw. ein Jahr nach dem bisherigen Due date. Sie übernimmt Title, Note, Area,
    Project, Checklist (alle Punkte offen) und Repeat. Nicht übernommen werden Today mark, Progress updates, Blocker in beiden Richtungen und Cards.
22. Bis zu ihrem Tag liegt sie unter Snoozed und kommt dann von selbst in die Inbox. Der Toast nennt das neue Datum: `Completed · next 01.02.2027`.
23. Am 29., 30. oder 31. gilt in kürzeren Monaten der letzte Tag, danach wieder der ursprüngliche. Aus dem 31.01. wird der 28.02., dann der 31.03.
24. Es wird nichts übersprungen: Wer die Januar-Miete am 5. Februar abhakt, hat sofort die vom 1. Februar überfällig in der Inbox (Nutzer).
25. **Undo** nach dem Abhaken nimmt die neue Task wieder weg und stellt Repeat wieder her. Wurde die neue inzwischen geändert, bleibt sie, und die
    zurückgeholte ist eine normale Task (Claude).
26. **Reopen** an einer erledigten Task, also später, holt sie als normale Task ohne Repeat zurück. So läuft nie etwas doppelt.
27. Liegt eine wiederkehrende Task im Trash, entsteht keine neue. **Restore** setzt die Wiederholung fort.

## Nicht in M9

- Erinnerungen und Benachrichtigungen, Uhrzeiten an TEPs.
- Serienzahl, Meilensteine, Statistik über TEPs. Der Verlauf reicht (Nutzer).
- Wöchentliche Tasks: Wöchentliches ist ein TEP. „Alle zwei Wochen“ und „erster Montag im Monat“ gibt es nicht.
- TEPs in der Inbox, in Today oder im Widget-Inhalt Inbox.
- Neue Bewegungen in Listen, auf Boards oder an der Checklist.

## Entscheidungen zur Umsetzung

**TEPs**

- **Der Server bestimmt den Tag** (Berlin, wie beim Today mark). Die App schickt beim Abhaken den Tag mit, den sie zeigt. Ist er vorbei, lehnt der Server
  ab, und die App lädt neu. So hakt ein über Nacht offenes Fenster weder gestern noch versehentlich heute ab.
- **Gespeichert wird nur, was geschafft ist,** höchstens einmal je TEP und Tag, und ab welchem Tag welcher Rhythmus oder eine Pause gilt. „Nicht
  geschafft“ wird daraus abgeleitet (ADR 0006). Kein nächtlicher Lauf legt etwas an; eine Pause des Servers verfälscht den Verlauf nicht.
- Ein geschaffter Tag bleibt grün, auch wenn man den TEP am selben Tag pausiert oder den Rhythmus ändert.
- Zweimal senden ergibt dasselbe wie einmal, beim Anlegen (ID aus der App wie bei Tasks), beim Abhaken und beim Zurücknehmen.
- Titel 1 bis 500 Zeichen, getrimmt. Mindestens ein Wochentag. Alle sieben sind **Every day**.

**Widget**

- `GET /api/taskroom/widget` liefert zusätzlich `teps`, `inbox` bleibt Feld für Feld gleich. Eine ältere App ignoriert das neue Feld, eine neue App kommt
  ohne es aus. Je TEP reicht, woraus das Widget für heute und die nächsten Tage selbst rechnen kann, ob er offen ist.
- Klein: wie Inbox, unter der Anzahl zusätzlich „2 TEPs open“. Mittel höchstens zwei, groß höchstens fünf TEPs, solange Tasks da sind.

**Complete**

- Die Daten ändern sich sofort, nur der Wechsel der Ansicht wartet auf die Bewegung. Eine andere Navigation bricht das Warten ab. Bricht das Speichern ab, steht
  wieder `Complete` da, mit derselben Meldung wie heute.
- Zeiten und Kurven als Design-Werte je Stufe (DESIGN.md 5.2). Der Knopf ist ein Baustein für Inspector, Action bar und die Task neben dem Board.

**Wiederkehrende Tasks**

- **Die nächste entsteht beim Abhaken, nicht nach Kalender** (ADR 0007). Es gibt deshalb immer höchstens eine offene je Wiederholung.
- **Der Server legt sie an,** in derselben Transaktion wie das Abhaken, und zwar auf jedem Weg: Kästchen, Knopf, Card nach Done. Erledigt bleibt erledigt:
  Ein zweites Abhaken, auch gleichzeitig von zwei Geräten, erzeugt nichts.
- **Repeat wandert mit:** Danach trägt es nur noch die neue Task, die erledigte ist eine normale.
- **Undo ist etwas anderes als Reopen** und braucht einen eigenen Aufruf, der die neue Task wegnimmt und Repeat zurückstellt, beides oder nichts.
- Der ursprüngliche Tag (31.) wird gemerkt. Ein von Hand geändertes Due date setzt ihn neu.
- Show in inbox gilt ab der nächsten Task. Es benutzt das vorhandene Snooze; ist der Tag schon da, liegt sie gleich in der Inbox.

**Rückweg auf M8**

- Die Datenbank wird nur ergänzt. Mit dem Image von M8 laufen Tasks normal weiter, aber TEPs sind nicht zu sehen, und beim Abhaken einer wiederkehrenden
  Task entsteht keine neue. Das steht auch in der Betriebsanleitung.

## Datenmodell (Vorgabe M9.1, Issue #120)

Verbindlich sind die Tests. Am Server gibt es keine Platzhalter, die Tests sprechen die HTTP-Schnittstelle an. In der App gehören Namen, Signaturen und die
Regeln in den Kommentaren von `web/src/lib/teps.ts` und `web/src/lib/repeat.ts` zur Vorgabe.

| Issue | Diese Tests macht es grün |
|---|---|
| #121 TEPs | `server/m9_teps_test.go`, `server/m9_teps_widget_test.go`, `web/src/lib/teps.test.ts` |
| #126 Repeat | `server/m9_repeat_test.go`, `server/m9_repeat_undo_test.go`, `web/src/lib/repeat.test.ts` |

- **Uhr:** Regeln, die vom Tag oder von der Uhrzeit abhängen, fragen am Server immer `clock` bzw. `nowDateTime()` (`server/clock.go`), nie `time.Now`. Nur so können
  die Tests Mitternacht, Zeitumstellung und Jahreswechsel stellen.
- **Migrationen:** genau eine neue Datei je Issue, erst die für TEPs, dann die für Repeat. Sie ergänzen nur. Den Rückweg prüft `scripts/ci/image-umstieg.sh` mit
  dem Image von M8, es ist erst nach #126 grün.

### TEPs

Collection `teps`, ein Datensatz je TEP. Die App liest, legt an, ändert `title`, `days` und `paused` und löscht direkt über die Collection.

| Feld | Bedeutung |
|---|---|
| `id`, `owner` | wie bei Tasks, die ID vergibt die App |
| `title` | 1 bis 500 Zeichen, getrimmt |
| `days` | der Rhythm, der jetzt gilt: Liste aus `mon` bis `sun`, mindestens einer. Der Server speichert sie ab Montag geordnet und ohne Doppelte |
| `paused` | Pause oder nicht. Ein neuer TEP läuft immer |
| `rhythms` | ab wann was galt: `{from, days, paused}`, ältester zuerst, der erste ab dem Tag des Anlegens. Setzt nur der Server |
| `done` | die geschafften Tage `YYYY-MM-DD`, aufsteigend, jeder einmal. Setzt nur der Server |

- `rhythms` hat je Tag höchstens einen Eintrag, und zwei benachbarte unterscheiden sich immer. Mehrere Änderungen an einem Tag ergeben eine; wer sie am selben Tag
  zurücknimmt, hinterlässt keine Spur. Der letzte Eintrag entspricht `days` und `paused`.
- **`POST /api/taskroom/teps/{id}/check`** mit `{"day", "done": true|false}` hakt ab oder nimmt den Haken weg und antwortet `{"tep"}`. `day` ist der Tag, den die App
  zeigt. Zweimal senden ergibt dasselbe wie einmal.

| Antwort | Wann | Die App |
|---|---|---|
| 400 | `day` ist kein Kalendertag, oder `done` fehlt | – |
| 401, 404 | nicht angemeldet, oder kein eigener TEP | wie sonst |
| 409 | `day` ist nicht heute, oder der TEP ist heute nicht fällig (auch in der Pause) | lädt neu, die Anzeige war veraltet |

- Den Haken von **heute** wegzunehmen geht immer, auch nach einer Pause oder Änderung am selben Tag.
- **`GET /api/taskroom/widget`** liefert zusätzlich `teps`: jeden nicht pausierten TEP, früher angelegte zuerst, mit genau `id`, `title`, `days` und `last_done` (letzter
  geschaffter Tag oder leer). Offen ist er an einem Tag, wenn dessen Wochentag in `days` steht und `last_done` nicht dieser Tag ist.
- `web/src/lib/teps.ts` leitet ab: heute fällig, Zahl für die Sidebar, die drei Gruppen, die letzten sieben fälligen Tage und die zwölf Wochen (diese und die elf davor,
  ab Montag). Alle bekommen den heutigen Tag aus `BerlinDayContext`, damit stimmt um Mitternacht alles ohne neue Daten.

### Repeat

Vier Felder an `tasks`. Weitere darf #126 nur versteckt (`Hidden`) anlegen, etwa um eine Änderung an der nächsten Task zu erkennen.

| Feld | Bedeutung |
|---|---|
| `repeat` | leer (Never), `monthly` oder `yearly`. Ohne Due date lehnt der Server es ab (400). Wer das Due date entfernt, leert es mit |
| `show_in_inbox` | ganze Tage vor dem Due date, 0 = `On the due date`. Monatlich bis 27, jährlich bis 364, sonst 400. Ohne Repeat immer 0 |
| `repeat_day` | der gemerkte Kalendertag, 1 bis 31, sonst 0. Setzt nur der Server |
| `next_task` | an einer erledigten Task die ID der dabei entstandenen, sonst leer. Setzt nur der Server |

- **Erledigen** (`status` auf `done`, auf jedem Weg) legt in derselben Transaktion die nächste an und leert an der alten die ersten drei Felder. Die Antwort enthält
  `next_task`. Eine Task im Trash erzeugt nichts. Eine Änderung in derselben Anfrage gilt schon für die nächste.
- **Die nächste** steht oben in der Inbox, wenn ihr Tag schon erreicht ist, sonst unter Snoozed, auch wenn die alte gewartet hat. Ihr Due date darf in der
  Vergangenheit liegen, die Regel „ab heute“ gilt nur für die Eingabe.
- **`POST /api/taskroom/tasks/{id}/undo-complete`** mit `{"completed_at"}` aus der Antwort auf das Erledigen, antwortet `{"task", "applied"}` wie `undo-move`. Steht die Task
  nicht mehr so da, tut er nichts (`applied: false`). Er gilt für jede erledigte Task, auch ohne Repeat. Die App lädt danach die Listen neu, weil eine Task verschwunden sein kann.
- **Undo nach einer Card nach Done** (`cards/{id}/undo-move`) nimmt die nächste genauso zurück.
- **Reopen** ist `status: open` über die Collection. Es fasst die nächste nie an und leert `next_task`. **Das `Undo` im Toast darf deshalb nicht mehr Reopen senden:**
  Sonst stünden zwei Tasks da.
- `web/src/lib/repeat.ts` rechnet das Due date der nächsten für den Toast, die Grenzen und die Eingabe unter `Custom`.

### In M9.1 festgelegt, weil die Spec es offen ließ (Einspruch jederzeit möglich)

1. **Geschafft und dann den Rhythm geändert:** Der TEP behält sein Kästchen bis Mitternacht, auch wenn er heute nicht mehr fällig wäre. Sonst ließe sich der Haken nicht
   mehr wegnehmen. In der Pause gibt es kein Kästchen.
2. **Zwölf Wochen** sind Kalenderwochen ab Montag, diese eingerechnet. Kommende Tage bleiben leer.
3. **Als Änderung der nächsten Task zählt alles, was der Nutzer an ihr tut:** Felder, Checklist, Progress update, Blocker in beiden Richtungen, Card, Snooze, Back to inbox,
   Stern, Erledigen, Löschen. Dass sie um Mitternacht von selbst in die Inbox kommt, zählt nicht.
4. **Was am erledigten Original geändert wurde,** bleibt nach Undo stehen und hindert es nicht.
5. **Von Monthly auf Yearly gewechselt,** gilt der Tag, der gerade als Due date dasteht. Beim Wechsel von Yearly auf Monthly kürzt die App einen zu langen Vorlauf auf 27 Tage.
6. **Nach einem Ausflug auf M8** kann das Due date nicht mehr zum gemerkten Tag passen. Dann zählt das Due date.

## Abnahme-Szenarien

1. PC: TEP „Dehnen“ für Mon und Thu anlegen, abhaken → grün, die Zahl in der Sidebar sinkt, am iPhone nach dem Laden dasselbe.
2. iPhone: Widget auf `Inbox + TEPs` stellen → der offene TEP steht oben. Tipp darauf öffnet TEPs. Nach dem Abhaken verschwindet er.
3. PC und iPhone: Task öffnen, `Complete` → Haken im Knopf, dann die nächste Task bzw. der Startbildschirm. `Undo` holt sie zurück.
4. „Miete überweisen“, Due date heute, `Monthly`, abhaken → Toast mit dem nächsten Datum, eine neue Task unter Snoozed. `Undo` → wieder genau eine.
5. TEP pausieren, am nächsten Tag ansehen → kein graues Kästchen dazugekommen.
