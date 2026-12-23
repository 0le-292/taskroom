# Spec M3 · Den Faden wiederfinden

Ergebnis der Befragung vom 16.12.2026. Begriffe siehe `GLOSSARY.md`, Grundsatzentscheidungen ADR 0001–0003.
Gestaltung: `docs/design/DESIGN.md` (Abschnitte 8.3, 8.4, 9 sind für M3 ergänzt). Bildvorlagen:
`docs/konzept/assets/screenshots/taskroom-desktop-inspector.png`, `taskroom-mobile-detail.png`,
`taskroom-mobile-context.png`, `taskroom-desktop-simple-task.png`, `taskroom-mobile-simple-task.png` und die Demo
`docs/konzept/prototype/taskroom-demo.html`. Wo diese Spec vom Konzept abweicht, gilt die Spec.

M3 baut auf M2 auf. Branch `m3` zweigt von `m2` ab. Codex-Issues starten erst, wenn M2 in `main` ist.

## Problem

Größere Aufgaben brauchen mehr als einen Titel: Man vergisst, was schon erledigt ist, wo man stand und bis wann
es fertig sein muss. Gleichzeitig soll eine einfache Aufgabe wie „Wocheneinkauf erledigen“ schlicht bleiben.
Außerdem gibt es noch keine Sicherung: Fällt der Thin Client aus, sind alle Tasks weg.

## Lösung

Eine Task kann optional eine **Note**, eine **Checklist**, **Progress updates** und ein **Due date** bekommen.
**In progress** wird aus der Checklist abgeleitet. Eine leere Task sieht aus wie in M1. Taskroom wird jede Nacht
gesichert, die Sicherung geht mit dem bestehenden Backrest-Plan nach extern, und eine Wiederherstellung wird
mit Testdaten nachgewiesen.

**Fertig, wenn:** „Umzug planen“ bekommt eine Note, eine Checklist mit drei Punkten und ein Due date. Nach dem
ersten Haken zeigt sie **In progress** und in der Zeile „1/3“. Nach dem letzten Haken bleibt sie offen, und ein
Progress update lässt sich anlegen. „Wocheneinkauf erledigen“ sieht genauso schlicht aus wie in M1. Die
Probe-Wiederherstellung aus Backrest ist bestanden.

## User Stories

**Leere Task bleibt leer**

1. Unter dem Titel in der Task view stehen nur zwei leise Links: **+ Note** und **+ Checklist**. Note und Checklist
   erscheinen erst, wenn sie Inhalt haben oder ich sie über den Link öffne. Wird eine geöffnete Note leer
   verlassen, verschwindet sie wieder; ebenso eine Checklist ohne Punkte.

**Note**

2. Die Note ist reiner Text, mehrzeilig, ohne Formatierung. Adressen (`https://…`) sind anklickbar.
3. Sie wird beim Tippen automatisch gespeichert, ohne Speichern-Knopf. Bei einem Netzfehler bleibt der Text im
   Feld (ADR 0002), daneben steht leise **Not saved**; beim nächsten erfolgreichen Speichern verschwindet der
   Hinweis.

**Checklist**

4. Die Checklist ist eine flache Liste ohne Unterpunkte. Ich lege Punkte an (Eingabefeld am Ende, Enter legt an
   und lässt das Feld offen), benenne sie um, hake sie ab, nehme den Haken wieder heraus und lösche sie.
5. Neue Punkte kommen ans Ende. **Umsortieren nur am PC** (Ziehen am Griff). Am iPhone erscheint dieselbe
   Reihenfolge, Umsortieren gibt es dort nicht.
6. Ein Punkt ist keine Task: keine Area, kein Project, nicht in der Inbox, nicht in der Search, nicht umwandelbar.
7. Abhaken und Haken herausnehmen haben kein Undo (man klickt einfach erneut). **Löschen** eines Punkts zeigt den
   Toast mit **Undo** (10 Sekunden); Undo bringt den Punkt mit Text, Haken und Stelle zurück.
8. An jeder offenen Task mit Checklist steht in der Aufgabenzeile klein „2/5“ (erledigte / alle Punkte), in
   Inbox, Gruppen Waiting und Snoozed, Project view und Treffern der Search.

**In progress**

9. Eine offene Task mit mindestens einem abgehakten Punkt zeigt im Inspector bzw. in der Action bar die
   Statuspille **In progress** statt **Open**, dazu den Fortschrittsbalken unter „Checklist“. Es gibt keinen
   Knopf, um eine Task von Hand zu starten. Progress updates und Note zählen nicht.
10. Sind alle Punkte abgehakt, bleibt die Task offen (In progress), bis ich sie selbst erledige.
11. **Complete** geht auch mit offenen Punkten, ohne Rückfrage. Die Punkte bleiben unverändert; **Reopen** bringt
    die Task mit allen Punkten genau so zurück.

**Progress updates**

12. Ein Progress update ist ein kurzer Text mit Datum (deutsch, z. B. „16.12.2026“), neueste oben. Ich lege es an,
    bearbeite es (das Datum bleibt das der Anlage) und lösche es (Toast mit Undo, 10 Sekunden).
13. Am PC stehen sie im Inspector im aufklappbaren Abschnitt **Progress updates** mit Anzahl und Eingabefeld, am
    iPhone im **Context**-Sheet. Sie stehen nicht in der Task view.

**Due date**

14. Unter **Details** im Inspector (am iPhone im Context-Sheet) setze ich ein Due date: **Today**, **Tomorrow**,
    **Pick date** (ab heute) oder **Remove**. Nur ein Tag, keine Uhrzeit, keine Erinnerung. Nicht über Move.
15. An offenen Tasks steht das Due date klein in der Aufgabenzeile: „due 18.12.“ (`--ink-muted`), am Tag selbst
    „due today“ (`--accent-text`), ab dem Tag danach „overdue“ (`--danger`). Das gilt in Inbox, Gruppen,
    Project view und Treffern. Erledigte Tasks zeigen kein Due date in der Zeile. Die Sortierung ändert sich nie.
16. **Due date und Snooze:** Eine zurückgestellte Task kommt **spätestens an ihrem Due date** zurück in die Inbox
    (ab 0:00 Uhr Berlin, oben). Die Gruppe Snoozed zeigt dann diesen früheren Tag („until 18.12.2026“). Wartende
    Tasks bleiben in Waiting, ihr Due date wird nur angezeigt.
    - Stelle ich eine Task zurück, deren Due date heute oder vorbei ist, gilt der gewählte Rückkehrtag (sonst
      käme sie sofort wieder).
    - Setze ich an einer zurückgestellten Task ein Due date auf heute, kommt sie sofort zurück in die Inbox; ein
      späteres Due date vor dem Rückkehrtag zieht den Rückkehrtag vor.

**Was gleich bleibt**

17. Die Search sucht weiter nur im Title.
18. Delete, Restore und Purge einer Task nehmen Note, Checklist, Progress updates und Due date mit; Complete,
    Reopen, Delete und Restore ändern sie nicht (ADR 0003).
19. Das Erfassen bleibt genau ein Feld (nur Title).

**Sicherung und Wiederherstellung**

20. Jede Nacht entsteht ein in sich stimmiger Stand der Taskroom-Daten in einem eigenen Ordner auf der zweiten
    NVMe des Thin Client (nie eine Kopie der laufenden Datenbank). Ältere Stände werden nach einer festen Regel
    aufgeräumt.
21. Der **bestehende** Backrest-Plan bekommt diesen Ordner als zusätzlichen Pfad. Kein zweiter Plan. Der lokale
    Stand entsteht vor dem nächtlichen Backrest-Lauf.
22. **Probe-Wiederherstellung** (Teil der Abnahme): einen Stand aus Backrest in einen Probeordner zurückholen, in
    einem getrennten Probe-Container starten und prüfen, dass genau dieselben Tasks (mit Note, Checklist,
    Progress updates) da sind. Die laufende Taskroom-Version wird dabei nie angefasst. Anleitung in
    `docs/betrieb.md`.

## Abweichungen vom Konzept

- **Due date statt „Termin“**: nur Fälligkeit, ohne Uhrzeit und ohne Erinnerung.
- **Keine Unterpunkte** in der Checklist; Umsortieren nur am PC.
- **In progress nur aus der Checklist**, nicht aus Progress updates.
- **Progress updates** heißen in der Oberfläche „Progress updates“ (nicht „Progress notes“ oder „Zwischenstände“).
- **Due date setzt nicht über Move**, sondern unter Details.

## Entscheidungen zur Umsetzung

- **Datenmodell und Regeln** legt M3.1 als Tests fest; diese Tests sind die verbindliche Vorgabe für M3.2 und
  dürfen nicht abgeschwächt werden. Wirkt ein Test widersprüchlich: im Issue fragen.
- Zeitabhängiges (Due date erreicht, „today“, „overdue“) entscheidet für Rückkehr und Speicherung der Server in
  Europe/Berlin; die Anzeige „due today“/„overdue“ rechnet die App mit dem Berliner Kalendertag.
- Checklist-Punkte und Progress updates gehören immer genau der Task und damit dem einen Nutzer; Zugriffsregeln
  wie bei Tasks. Ein Punkt kann nie zu einer anderen Task wechseln.
- Gleichzeitiges Bearbeiten der Note an zwei Geräten (Nachtrag, Nutzer 23.12.2026, #44; vorher galt der zuletzt
  gespeicherte Text): Beim Öffnen holt die App den neuesten Stand. Wurde die Note seitdem woanders geändert,
  überschreibt der Server nichts. Der eigene Text bleibt im Feld und wird erst gespeichert, wenn der Nutzer eine der
  beiden Fassungen wählt.
- Die Note speichert nach einer kurzen Tipp-Pause, bei langem Tippen zwischendurch und beim Verlassen der Seite sofort.
  Antwortet der Server 15 Sekunden nicht, gilt der Versuch als gescheitert (#44).
- Undo bleibt eine gezielte Gegenaktion auf genau ein Ding (ADR 0003): beim Löschen eines Punkts oder Progress
  updates wird genau dieses wiederhergestellt, nichts anderes zurückgespielt.

## Datenmodell (Vorgabe M3.1, Issue #27)

Verbindlich sind die Tests `server/m3_*_test.go`, `web/src/lib/checklist.test.ts` und `web/src/lib/dueDate.test.ts`.
Namen und Signaturen der Platzhalter (`server/due_date.go`, `web/src/lib/checklist.ts`, `web/src/lib/dueDate.ts`)
gehören zur Vorgabe.

**Neue Felder an `tasks`**

| Feld | Inhalt | Wer setzt |
|---|---|---|
| `note` | Text, 0–20 000 Zeichen, **so gespeichert, wie gesendet** (nicht getrimmt: das Autosave beim Tippen darf kein Leerzeichen am Ende verschlucken). Eine Note nur aus Leerraum gilt in der App als leer (`hasNote`). | App |
| `due_date` | `YYYY-MM-DD` (Berlin) oder leer. App sendet `today`, `tomorrow`, ein Datum ab heute oder `""`. Gilt auch beim Anlegen. Ein unverändert mitgeschickter vergangener Tag bleibt gültig (wie beim Snooze date). | Server |

Neue Tasks haben `note` und `due_date` leer. Bestehende Tasks aus M2 bleiben bei der Migration unverändert.

**Neue Collection `checklist_items`** – `owner` und `task` (Pflicht, unveränderlich; `owner` = Owner der Task), `title`
(1–500 Zeichen, erst getrimmt, dann gezählt), `done` (ja/nein), `position` (Zahl, aufsteigend = Reihenfolge innerhalb der Task),
`created`, `updated`.

- Anlegen ohne `position`: der Server setzt den Punkt hinter den bisher letzten (höchste `position` + 1).
- **Reorder**: die App setzt `position` nur des gezogenen Punkts neu: an den Anfang = erster − 1, ans Ende =
  letzter + 1, sonst die Mitte zwischen den neuen Nachbarn (`positionForReorder`). Bei gleicher `position` gilt der
  früher angelegte zuerst, dann die `id` (`checklistOf`).
- Bei **Undo nach Löschen** legt die App den Punkt mit derselben `id` und unveränderten Werten für `title` und
  `done` wieder an. Ist die alte `position` in dieser Checklist frei, bleibt sie erhalten. Ist sie belegt,
  berechnet die App mit `positionForUndo` die Stelle direkt vor dem ersten Punkt an dieser Position. Wie beim
  Umsortieren gilt am Anfang die erste Position − 1, sonst die Mitte zwischen den Nachbarn. Alle anderen
  Punkte bleiben unverändert.
  - **Testfall für #31** (`web/src/lib/checklistOrder.test.ts`): In der Liste A (1), B (2) den letzten Punkt B
    löschen, C anhängen (2), dann Undo wählen. B steht mit Position 1,5 vor C. Die Reihenfolge ist A, B, C.

**Neue Collection `progress_updates`** – `owner` und `task` (wie oben), `text` (1–2 000 Zeichen, erst getrimmt, dann gezählt),
`written_at` (Anlagedatum), `created`, `updated`.

- Anlegen ohne `written_at`: der Server setzt jetzt; ein Datum in der Zukunft wird abgewiesen.
- Bearbeiten ändert `written_at` nie (ein mitgeschickter Wert wird nicht übernommen). `owner` und `task` zu ändern wird
  abgewiesen. Undo nach Löschen: die App legt es mit derselben `id`, `text` und
  `written_at` wieder an. Sortierung: neueste oben (`written_at`, dann `id` absteigend).

**Regeln**

- Zugriff auf Punkte und Progress updates wie bei Tasks: nur der eigene Nutzer, anonym nichts, nichts an einer
  fremden Task.
- Purge einer Task entfernt ihre Punkte und Progress updates; Complete, Reopen, Delete und Restore ändern weder
  sie noch Note und Due date.
- Snooze: liegt das Due date nach heute, ist `snooze_date` der frühere Tag aus gewähltem Rückkehrtag und Due date;
  sonst gilt der gewählte Rückkehrtag. Das gilt auch beim erneuten Zurückstellen.
- Due date an einer zurückgestellten Task ändern: früher als `snooze_date` und nach heute zieht `snooze_date` vor;
  heute holt die Task sofort in die Inbox (`inbox_at` = jetzt, oben). Nur eine echte Änderung zählt: ein
  unverändert mitgeschicktes Due date (auch als `today`) holt nichts zurück. Ein späteres oder entferntes Due date
  verschiebt nichts nach hinten. Wartende Tasks bleiben in Waiting; ein Due date ändert nie die Stelle in der Inbox.
- Der **Day rollover** bleibt der einzige Weg der automatischen Rückkehr und schaut nur auf `snooze_date`.
- **In progress**, „2/5“ und „due today“/„overdue“ werden nie gespeichert, sondern in der App abgeleitet.
- Search bleibt nur im Title.

## Abnahme-Szenarien (Entwurf)

1. PC: „Umzug planen“ erfassen, Note schreiben, Checklist mit drei Punkten anlegen, einen Punkt nach oben ziehen,
   Due date „Tomorrow“ setzen. In der Inbox: „0/3“ und „due 17.12.“.
2. iPhone: ersten Punkt abhaken → In progress, Zeile „1/3“. Alle Punkte abhaken → Task bleibt offen. Im Context-
   Sheet ein Progress update anlegen.
3. iPhone: „Wocheneinkauf erledigen“ öffnen → nur Titel, „+ Note“, „+ Checklist“, Action bar wie in M2.
4. PC: eine Task mit Due date übermorgen „Next week“ zurückstellen → unter Snoozed „until“ mit dem Due date.
5. Probe-Wiederherstellung aus Backrest nach `docs/betrieb.md`: dieselben Tasks im Probe-Container.
