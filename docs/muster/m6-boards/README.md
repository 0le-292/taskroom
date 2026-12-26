# Muster zu M6: Boards (Wegwerf-Code)

**Nicht mergen, nicht in die App übernehmen.** Das Muster zeigt Aufbau und Bedienung der Boards nach `docs/specs/m6-boards.md`,
mit Beispieldaten und dem echten CSS der App. Vom Nutzer freigegeben am 26.12.2026: Aussehen A, B ist später in den Settings wählbar.

- `index.html` im Browser öffnen. Oben `PC` oder `iPhone`, dazu zwei Aussehen am PC: A Spalten als Flächen, B durch Linien
  getrennt. Am Handy erscheint von selbst das Handy-Format.
- `python3 build.py` baut `index.html` und `phone.html` neu.
- Neue Maße: `--width-board-column` (240), `--width-board-task` (384), beide oben in `board.css`.

## Was im Muster entschieden wurde, weil die Spec es offen lässt

- Reiter wie der Area filter: gewählt = `--surface-active`. `…` hinter den Reitern gehört zum offenen Board.
- Eine Spalte, die einen Zustand setzt, trägt dessen Symbol. Spalten ohne Symbol sind nur ein Platz.
- Zeile im Menü einer Spalte: „Tasks in this column become“ `Unchanged` · `In progress` · `Waiting`.
- Karten haben keinen Kreis zum Abhaken. Erledigt wird durch Ziehen nach Done, über das Menü an der Karte oder in der Task.
- `Add task` in jeder Spalte außer Done: ein Feld für neue und vorhandene Tasks zugleich.
- iPhone: Namen aller Spalten mit Anzahl über den Karten, antippen oder wischen.

Geprüft nur in Chrome am PC und im simulierten Handy-Format. Tastatur-Bedienung beim Ziehen fehlt; das Menü an der Karte
kann dasselbe.
