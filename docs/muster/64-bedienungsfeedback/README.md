# Muster zu #64: Bedienungsfeedback (Wegwerf-Code)

**Nicht mergen, nicht in die App übernehmen.** Das Muster zeigt nur, wie sich die Stufen anfühlen. Es enthält Beispieldaten.

- `index.html` im Browser öffnen, oben die Stufe wählen. `Heute` = Stand vom 24.12.2026.
- A = `Subtle`, B = `Normal` (Vorgabe, vom Nutzer gewählt am 24.12.2026), C = `Strong`.
- Werte zum Ablesen: Drücken in `proto.css` (`--k`, `--kr`, `--t`, `--e` je `data-fx`), alles andere in `proto.js`. In den Listen
  bei `play(...)` steht je Stufe ein Eintrag: Heute, A, B, C.
- `python3 build.py` baut `index.html` neu aus dem echten CSS der App und den Dateien hier.

Geprüft nur in Chrome am PC und im simulierten Handy-Format.
