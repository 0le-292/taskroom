# Muster zu M8: Neues Design (Wegwerf-Code)

**Nicht mergen, nicht in die App übernehmen.** Das Muster zeigt das neue Aussehen aller Ansichten nach `docs/specs/m8-neues-design.md`
und `docs/design/DESIGN.md` (beide auf Branch `m8`), mit neutralen Beispieldaten. Vom Nutzer abgenommen am 29.12.2026.

## So benutzt du es

- **`index.html`** im Browser öffnen: Liste aller Ansichten, jede klickbar und mit Bild.
- **`bilder/`**: dieselben Ansichten als PNG, PC 1440 × 900, iPhone 390 × 844. Reicht, wenn kein Browser da ist.
- `pc.html` und `phone.html` nehmen Angaben in der Adresse: `view` (`task`, `projects`, `project`, `alldone`, `trash`, `settings`,
  `login`), `look=Dark`, `accent=blue`, `strength=Subtle|Strong`, `tab=list`, `panel=plan`, `overlay=move|app|new|newproject`.
- `zustaende.html`, `widget.html` und `app-meldungen.html` sind reine Bilder in HTML, ohne Bedienung.

## Was gilt und was nicht

- **Es gilt das Aussehen:** Flächen, Farben, Linien, Ecken, Schrift, Abstände, Anordnung in der Zeile. Zum Messen die Entwicklerwerkzeuge des
  Browsers benutzen. Weichen Muster und DESIGN.md voneinander ab, gilt DESIGN.md.
- **Funktionen und Wege bleiben die der App.** Das Muster kann weniger und manches anders. Es fällt nichts weg, nur weil es hier fehlt. Das
  betrifft vor allem:
  - Tasks mit Area ohne Project (zweite Zeile: Area als grauer Text) und in Move die Einträge nur mit Area
  - den Hinweis „blocks 1 due today“ bzw. „blocks 1 overdue“
  - Bearbeiten von Checklist-Punkten und Progress updates (`…` am Eintrag statt `x`)
  - `New or existing task` in der Spalte, Rückfragen vor dem Löschen, Fehlermeldungen, `Undo` für 10 Sekunden
  - die Taste `N`; nur der Tastenhinweis auf dem Knopf entfällt
- **Logos** sind hier neutrale Platzhalter mit Namen. Die Symbolauswahl enthält 184 statt aller Symbole.
- Animation strength ist wählbar, wirkt im Muster aber nicht. In der App bleibt sie, wie sie ist.

Die Schrift in `schrift/` ist Inter (SIL Open Font License, `OFL-Inter.txt`). Die Symbole stammen aus Lucide (ISC).

Geprüft nur in Chromium, am PC und im simulierten Handy-Format.
