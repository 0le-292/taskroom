# Spec M2 · Arbeit und Privat trennen

Ergebnis der Befragung vom 13.12.2026. Begriffe siehe `GLOSSARY.md`, Grundsatzentscheidungen ADR 0001–0003
(mit Nachtrag zu ADR 0003: `planned` entfällt). Gestaltungsvorlage: `docs/konzept/assets/screenshots/`
(vor allem `taskroom-overview.png`, `taskroom-desktop-inspector.png`, `taskroom-mobile-inbox.png`,
`taskroom-mobile-context.png`) und die Demo `docs/konzept/prototype/taskroom-demo.html`. Wo diese Spec vom
Konzept abweicht, gilt die Spec (Abschnitt „Abweichungen vom Konzept“).

## Problem

Arbeit, Privates und eigene Vorhaben stehen in M1 in einer Liste. Was gerade nicht machbar ist (wartet auf
jemanden, erst nächste Woche), verstopft die Inbox. Ältere erledigte Aufgaben und bestimmte Titel findet man
nicht wieder.

## Lösung

Tasks lassen sich einer Area und optional einem Project zuordnen, auf Waiting setzen oder zurückstellen, für
heute markieren und suchen. Die Inbox bleibt eine flache Liste aller Dinge, die gerade machbar sind.

**Fertig, wenn:** „Angebot prüfen“ wird dem Project „Kunde Meier“ (Work) zugeordnet und steht weiter in der
Inbox. Auf Waiting gesetzt verschwindet sie aus der Inbox, steht in der Gruppe Waiting und in der Project view,
und lässt sich zurückholen. Mit dem Area filter Personal und Side projects sieht man nur die jeweiligen Tasks.
Eine Task wird über die Search gefunden, für heute markiert und bis morgen zurückgestellt (der Stern
verschwindet dabei). Eine vor mehr als 7 Tagen erledigte Task steht unter All done.

## User Stories

**Areas und Projects**

1. Es gibt drei feste Areas: Work, Personal, Side projects. Umbenennen oder neue Areas gibt es in M2 nicht.
2. Eine neu erfasste Task hat keine Area und kein Project. Das Erfassen bleibt genau ein Feld.
3. Über **Move** ordne ich einer Task eine Area oder ein Project zu oder entferne die Zuordnung.
4. Wähle ich ein Project, übernimmt die Task dessen Area. Eine Task kann nie in einer anderen Area stehen als ihr
   Project. Entferne ich nur das Project, behält sie die Area.
5. Unter **Projects** in der Sidebar (mit Anzahl, wie in `taskroom-overview.png`) sehe ich alle Projects nach Area,
   lege ein Project an (Name und Area), benenne es um und lösche ein Project, in dem keine Task mehr liegt. Ein
   Project mit Tasks bietet kein Löschen an.
6. Ein neues Project bekommt automatisch die nächste Farbe aus einer festen Palette (Design-Werte); ich kann sie
   ändern.
7. Ein Project öffnet die **Project view** mit allen offenen Tasks des Project, auch Waiting und Snoozed
   (erkennbar markiert).
8. In der Inbox steht an jeder Task mit Project ein kleiner Farbpunkt mit dem Project-Namen.

**Area filter**

9. Oben in der Sidebar wähle ich **All · Work · Personal · Side projects**. Der Filter engt Inbox und die Gruppen
   Waiting, Snoozed und Done list ein. Tasks ohne Area erscheinen nur unter All.
10. Der Filter bleibt auf dem Gerät gemerkt, bis ich ihn ändere. Die Inbox bleibt flach, ohne Überschriften nach
    Area oder Project.

**Waiting und Snooze**

11. Über **Move** setze ich eine Task auf **Waiting**. Sie verlässt die Inbox und steht in der aufklappbaren
    Gruppe **Waiting** unter der Inbox. Von dort hole ich sie mit einem Klick zurück (**Back to inbox**).
12. Über **Move** stelle ich eine Task zurück: **Tomorrow**, **Next week** (nächster Montag; ist heute Montag, der
    Montag in sieben Tagen) oder **Pick date** (nur Tage ab morgen). Keine Uhrzeit.
13. Eine zurückgestellte Task steht in der aufklappbaren Gruppe **Snoozed** mit ihrem Rückkehrtag
    („until 15.12.2026“). Am Rückkehrtag ab 0:00 Uhr (Europe/Berlin) steht sie von selbst wieder in der Inbox.
    Ich kann sie auch vorher von Hand zurückholen.
14. Kommt eine Task in die Inbox zurück (von Hand oder von selbst), steht sie **oben**. Die Inbox ist nach „zuletzt
    in die Inbox gekommen“ sortiert, neu Erfasstes ebenso.
15. Complete und Delete gehen auch bei wartenden und zurückgestellten Tasks. Restore bringt sie dorthin zurück,
    wo sie vorher war (ADR 0003). Reopen einer erledigten Task, die vorher wartete, bringt sie zurück zu Waiting.
16. Waiting und Snooze haben wie Complete ein **Undo** (10 Sekunden), das genau diese eine Änderung zurücknimmt.

**Today mark**

17. Ich markiere eine offene Task in der Inbox mit dem Stern an der Zeile oder im Inspector bzw. in der Action
    bar. Dabei verschiebt sich nichts; es gibt keine Today-Ansicht und keine Today-Gruppe.
18. Um Mitternacht (Europe/Berlin) verschwinden alle Sterne von selbst.
19. Setze ich eine markierte Task auf Waiting oder stelle sie zurück, verschwindet ihr Stern. Erledigte Tasks
    zeigen keinen Stern.

**Search und All done**

20. Das Suchfeld steht oben in der Sidebar. Es sucht im Title über offene (auch Waiting und Snoozed) und alle
    erledigten Tasks, nicht im Trash, unabhängig vom Area filter. Treffer zeigen Status bzw. Availability.
21. Im **App menu** steht **All done**: alle erledigten Tasks, neueste zuerst, jede mit **Reopen**. Keine eigene
    Suche darin.

**Move**

22. Im Inspector (PC) und in der Action bar (iPhone) gibt es einen Knopf **Move**. Er öffnet eine Auswahl mit
    Area/Project, Waiting und Snooze. Daneben bleiben Stern und Complete.

## Abweichungen vom Konzept

- **Keine Today-Ansicht und keine Today-Gruppe**: der Stern ist nur eine Markierung an der Zeile.
- **Kein Geplant**: Availability hat nur `available`, `waiting`, `snoozed`.
- **Inbox flach**, nicht nach Area und Project gruppiert (anders als `taskroom-overview.png`).
- **Area-Namen englisch**: Work, Personal, Side projects (statt Arbeit, Privat, Eigene Projekte).
- **Inspector nicht einklappbar** (nach dem MVP).

## Entscheidungen zur Umsetzung

- **Datenmodell und Regeln** legt M2.1 als Tests fest; diese Tests sind die verbindliche Vorgabe für M2.2.
- Zeitabhängiges (Rückkehrtag, Mitternacht) entscheidet der Server in Europe/Berlin, nicht die Uhr des Geräts.
- Alle Projects, Areas und Zuordnungen gehören genau dem einen Nutzer; Zugriffsregeln wie bei Tasks.
- Undo bleibt eine gezielte Gegenaktion auf genau eine Task (ADR 0003).

## Abnahme-Szenarien (Entwurf)

1. PC: Project „Kunde Meier“ in Work anlegen, „Angebot prüfen“ erfassen und zuordnen. Sie steht weiter in der
   Inbox, mit Farbpunkt.
2. PC: „Angebot prüfen“ auf Waiting, in der Gruppe Waiting und in der Project view wiederfinden, zurückholen:
   steht oben in der Inbox.
3. iPhone: Area filter Personal und Side projects durchschalten; nur die jeweiligen Tasks erscheinen.
4. iPhone: eine Task suchen, mit Stern markieren, Tomorrow zurückstellen: Stern weg, Task unter Snoozed.
5. PC: unter All done eine alte erledigte Task finden und zurückholen.

## Nicht in M2

Notiz, Checklist, Zwischenstände, Termine (M3); Areas umbenennen oder ergänzen; Erinnerungen mit Uhrzeit;
Inspector einklappbar; endgültiges Löschen von Hand; Offline-Erfassen; deutsche Oberfläche; Design-Auswahl.
