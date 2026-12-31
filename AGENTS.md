# Hinweise für Codex

**Lies zuerst [CLAUDE.md](CLAUDE.md) und halte dich an alles dort.** Die Regeln gelten für jeden
Coding-Agenten. Für Aufgaben in der Codex-Cloud gilt zusätzlich:

## Zu Beginn jeder Aufgabe

1. Arbeite auf dem Branch aus dem Issue (Zeile **„Branch:“**), ohne Vorgabe auf `m<n>` des aktuellen
   Meilensteins. Die Codex-Umgebung startet mit einem zwischengespeicherten, oft veralteten Stand:
   Bringe den Checkout zuerst per Fast-Forward auf den neuesten Stand dieses Branches auf GitHub. Geht
   das nicht per Fast-Forward, aufhören und Bescheid sagen. Danach diese Datei neu lesen, falls sie sich
   geändert hat.
2. Die Einrichtung (`scripts/codex-setup.sh`) lief beim Veröffentlichen der Codex-Umgebung, mit Internet.
   Neue Aufgaben starten mit diesem eingefrorenen Stand. Das Skript während der Aufgabe nicht selbst starten.
   - **Fehlen nur Web-Pakete** (etwa „Cannot find module“ beim Build oder Typecheck): kein Grund anzuhalten
     und keine Rückfrage nötig. `bash scripts/pruefen.sh …` lädt sie zu Beginn genau nach
     `web/pnpm-lock.yaml` nach. Ohne Prüfskript:
     `source scripts/codex-env.sh && corepack pnpm -C web install --frozen-lockfile --store-dir "$TOOLS/pnpm-store"`.
     `web/package.json` und `web/pnpm-lock.yaml` bleiben dabei unverändert.
   - **Fehlt etwas anderes** (`.tools/`, Go, Go-Module, ein Browser) oder scheitert das Nachladen: nichts
     nachbauen, sondern mit der genauen Meldung Bescheid sagen; der Nutzer veröffentlicht die Umgebung neu.
3. Ist das Issue mit **„Geeignet für: Claude“** markiert, sag das zuerst und frag nach, statt
   loszulegen. **„Datenbank: nein“** heißt: `server/migrations/` bleibt unberührt. Muss es doch sein,
   aufhören und Bescheid sagen.

## Was in der Codex-Umgebung anders ist

- Go, pnpm, Firefox und WebKit liegen unter `.tools/` im Repo-Ordner, nicht im System (kein root).
  Die Prüfungen deshalb immer über `bash scripts/pruefen.sh …` starten; das Skript lädt die Umgebung
  aus `scripts/codex-env.sh`. Für eigene Go- oder pnpm-Befehle vorher
  `source scripts/codex-env.sh`.
- Für GitHub die verbundenen Werkzeuge oder `gh api` (REST). Fehlt der Zugriff auf ein Issue, mit dem
  Text aus dem Auftrag arbeiten.
- Neue Pakete nur, wenn das Issue es verlangt, und dann im Ergebnis erwähnen.

## Prüfen, bevor du fertig bist

```
bash scripts/pruefen.sh schnell
bash scripts/pruefen.sh browser
```

- `schnell` entspricht der Schnellprüfung auf GitHub: Typecheck, Lint, Format, Vitest; Go-Build,
  vet, gofmt und Go-Tests gegen eine echte Testdatenbank.
- `browser` baut Web-App und Server und lässt alle Abläufe in Firefox und WebKit laufen, je am PC
  (1280 × 800) und im Handy-Format (390 × 844). **WebKit startet in der Codex-Umgebung ohne root
  nicht** (von `codex-setup.sh` vermerkt); dann läuft nur Firefox. Schreib im PR, dass WebKit nicht
  geprüft ist; das übernehmen die volle Kette auf GitHub und das Claude-Review. Screenshots landen unter
  `web/test-results/screenshots/`.
- Eine rote Prüfung nie still wiederholen: Ursache klären, beheben, im PR nennen.

**Bei Oberflächen-Issues:**

1. **Vor dem Bauen [docs/design/DESIGN.md](docs/design/DESIGN.md) ganz lesen.** Es ist die verbindliche
   Gestaltungsvorgabe (Farben, Schrift, Abstände, Aufbau PC und iPhone, Bausteine). Bei Widerspruch gilt:
   Spec/Glossar/ADR → DESIGN.md → Muster.
2. Danach die im Issue genannten Bilder aus dem Muster ansehen. Es liegt auf dem Branch `muster/m8-design`; ohne Wechsel des
   Branch: `git fetch origin muster/m8-design` und `git archive origin/muster/m8-design docs/muster | tar -x -C /tmp`. Die README dort lesen.
   Das Muster bestimmt nur das Aussehen: Funktionen, die dort fehlen, bleiben in der App.
3. Am Ende die eigenen Screenshots (hell und dunkel) mit dem Muster und der Prüfliste in DESIGN.md Abschnitt 11 vergleichen und
   das Ergebnis im PR nennen. Fehlt in DESIGN.md etwas, das du zum Bauen brauchst: im Issue fragen, nicht
   erfinden.

Neue Abläufe bekommen ihre Klicks und Prüfungen in `web/tests/`.

## Commits

Das Repo ist öffentlich. Commits immer als `Codex <codex@users.noreply.github.com>` (setzt
`scripts/codex-setup.sh`). Vor dem ersten Commit `git config user.email` prüfen; steht dort etwas
anderes, mit `git config user.name "Codex"` und `git config user.email "codex@users.noreply.github.com"`
setzen. Keine E-Mail-Adressen, Namen echter Personen, Zugangsdaten oder Pfade mit Benutzernamen in
Dateien, Commits oder PR-Texten.

## Pull Requests

- **Öffne den Pull Request selbst**, sobald die Aufgabe fertig ist: Commits auf einen eigenen
  PR-Branch, Basis ist der Branch aus dem Issue. Den Merge macht der Nutzer; Claude prüft vorher mit
  `/code-review`.
- Beschreibe die Änderung **auf Deutsch**, ohne Fachbegriff-Ballast. Nenne das Issue (`Teil von #<nr>`)
  und die **tatsächlich ausgeführten Prüfungen mit Ergebnis** (Befehl, grün/rot, welche Browser).
- Bei sichtbaren Änderungen die geprüften Screenshots unter `docs/screenshots/<issue>/` committen und
  in die PR-Beschreibung einbetten (`https://github.com/0le-292/taskroom/raw/<Commit>/<Pfad>`).
- Bewusste Abweichungen von der Vorlage oder von DESIGN.md unter **„Abweichungen von der Vorlage“** mit
  Grund nennen, neue Muster unter **„Neue Muster“**. Steht dort nichts, heißt das: Es sieht aus wie Vorlage
  und DESIGN.md.
- Review-Korrekturen auf denselben PR-Branch, betroffene Prüfungen erneut, Ergebnis im PR ergänzen.

## Am Ende

Fass auf Deutsch zusammen, was gebaut wurde, was du nicht prüfen konntest und welche Entscheidungen der
Nutzer prüfen sollte. Wie in CLAUDE.md endet jede Aufgabe mit einer Empfehlung, was als Nächstes ansteht.
