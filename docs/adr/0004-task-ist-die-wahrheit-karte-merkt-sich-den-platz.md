# 0004 Die Task ist die Wahrheit, die Karte merkt sich nur ihren Platz

Stand: 23.12.2026

Eine Spalte eines Boards kann einen Zustand setzen (In progress, Waiting, Done). Gespeichert wird Status und Availability
trotzdem nur an der **Task**. Eine **Card** merkt sich je Board nur die letzte Spalte ohne Waiting oder Done. Wo sie
erscheint, ergibt sich beim Anzeigen: erledigt → Done, wartend → Waiting-Spalte (falls vorhanden), sonst die gemerkte
Spalte.

## Warum

Naheliegend wäre, die Spalte selbst als Zustand zu speichern und bei jeder Änderung Task und Karten abzugleichen. Eine
Task kann aber auf mehreren Boards liegen und wird auch in der Inbox, am iPhone und später durch eine KI geändert. Jeder
dieser Wege müsste alle Karten mitziehen; einer, der es vergisst, lässt Inbox und Board auseinanderlaufen.

## Folgen

- „Zurück in die vorige Spalte“ nach Reopen oder Back to inbox braucht keine eigene Regel.
- Ein Board braucht immer mindestens eine Spalte, die nicht Waiting oder Done setzt.
- In progress bleibt abgeleitet: aus der Checklist oder aus einer Karte in einer Spalte, die es setzt.
- Eigene Spalten wie „Review“ sind kein Status und ändern nichts an der Inbox.
