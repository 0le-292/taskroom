# Muster zu M10: Werkzeuge in einem Project (Wegwerf-Code)

**Nicht mergen, nicht in die App übernehmen.** `index.html` im Browser öffnen. Erfundene Beispieldaten, nichts wird gespeichert. Oben umschaltbar: PC oder iPhone.

**Frage:** Wie fühlen sich Timeline und Matrix als Reiter neben List und Board an, und hält Snoozed die Inbox sauber?

Vom Nutzer entschieden (01.01.2027):
- Kein eigener Bereich. Werkzeuge liegen als Reiter im Project, `+` öffnet ein Menü mit Board, Timeline und Matrix, danach folgt der Name.
- Höchstens eine Timeline je Project, beliebig viele Matrix und Boards.
- Die Timeline zeigt von selbst alle Tasks des Project. Auf eine Matrix legt man Tasks einzeln, wie auf ein Board.
- Eine Zeile je Task, kein Abhaken in der Zeile. Nichts anderes verschiebt sich mit. Timeline am iPhone nur zum Ansehen.
- Geplantes soll die Inbox nicht füllen, am liebsten einfach gelöst, zum Beispiel mit Snoozed.
- Compare gehört in eine Task (Issue #137, Label Idee).

- Alles ist eine echte Task. In der Timeline angelegt, ist sie bis zu ihrem Beginn Snoozed. Ist eine Task Snoozed und hat einen Zeitraum, kommt sie zu dessen Beginn in die Inbox, spätestens am Due date. Tasks in der Inbox bleiben dort.
- Erledigte verschwinden aus der Matrix und bleiben blass in der Timeline.
- Beim Löschen eines Werkzeugs gehen nur Zeiträume oder Plätze verloren, mit Rückfrage und `Undo`. Kein Trash dafür.

**Zeitansicht, offen:** Die ersten Fassungen hat der Nutzer abgelehnt (Dinge lagen übereinander, Tage unübersichtlich, vor allem im schmalen Fenster). Oben umschaltbar sind jetzt drei Varianten ohne Text auf dem Raster:

- **A Weeks:** links Titel, Datum und Zustand, rechts ein Block je Woche.
- **B Calendar:** Monat mit Balken über die Tage, Titel im Balken. Empfehlung von Claude für den PC.
- **C Agenda:** nach Wochen sortierte Liste. Empfehlung von Claude für das iPhone; dort ersetzt sie auch A.

Geprüft nur in Chrome, bei 1440, 720 und 390 Pixel Breite. Das Board ist am iPhone nicht Teil des Musters.
