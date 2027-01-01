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

Von Claude vorgeschlagen, noch offen:
- Keine eigene Art von Eintrag, alles ist eine echte Task. In der Timeline angelegt, ist sie bis zu ihrem Beginn Snoozed.
- Eine Regel: Ist eine Task Snoozed und hat einen Balken, kommt sie zu dessen Beginn in die Inbox, spätestens am Due date. Tasks in der Inbox bleiben dort.
- Erledigte verschwinden aus der Matrix und bleiben blass in der Timeline.

Geprüft nur in Chrome, am PC und im simulierten Handy-Format. Das Board ist am iPhone nicht Teil des Musters.
