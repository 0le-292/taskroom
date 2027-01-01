# Taskroom – Hinweise für Coding-Agenten

Persönlicher Task-Manager für genau einen Nutzer, selbst betrieben, online. Kernversprechen: Aufgabe in
Sekunden erfassen, wiederfinden und abhaken, ohne einen Tagesplan pflegen zu müssen. Taskroom ist ein
Neustart von Life OS (ADR 0001), kein Umbau.

## Zuerst lesen

1. [docs/ROADMAP.md](docs/ROADMAP.md): Stand, aktueller Meilenstein, Arbeitsweise.
2. [GLOSSARY.md](GLOSSARY.md): verbindliche Begriffe. Im Code genau diese englischen Begriffe benutzen.
3. [docs/adr/](docs/adr/): Grundsatzentscheidungen. Nicht still davon abweichen.
4. Die Spec des Meilensteins unter `docs/specs/` und das Issue samt Kommentaren:
   `gh api 'repos/0le-292/taskroom/issues?milestone=<nr>&state=open'`.

**Gestaltung:** [docs/design/DESIGN.md](docs/design/DESIGN.md) ist die verbindliche Designvorgabe. Vor jeder Oberflächenarbeit lesen. Vorlage ist das
Muster auf Branch `muster/m8-design` (`docs/muster/m8-design/`). `docs/konzept/` ist das ursprüngliche Konzeptpaket und zeigt das alte Aussehen.
Rangfolge bei Widerspruch: Spec, Glossar, ADRs → DESIGN.md → Muster. Das Muster bestimmt nur das Aussehen, nie, was die App kann. Neue
Gestaltungsentscheidungen des Nutzers kommen in DESIGN.md.

## Der Nutzer

- Fachinformatiker Systemintegration, kein Programmierhintergrund, liest keinen Code. Erkläre einfach, ohne
  Fachbegriff-Ballast, auf Deutsch.
- Will kritisch hinterfragt werden und sichtbaren Fortschritt, keine Mini-Schritte zum Testen.
- Testet nur am Ende eines Meilensteins (Klickliste), merged PRs und gibt das Einspielen frei.

## Regeln

- **Oberfläche Englisch, Doku und Tickets Deutsch, Code Englisch.** Kein sichtbarer Text fest im Code: alles
  aus der Sprachdatei (`web/src/i18n/en.ts`, in der iPhone-App `ios/Shared/Texts.swift`). Deutsch kommt nach dem MVP
  als zweite Sprachdatei. Nur die Auswahl in „Edit Widget“ steht im Widget selbst, weil Xcode sie beim Bauen liest.
  Ausnahme: Die Betriebs- und Prüfskripte unter `deploy/`, `scripts/` und `ios/` sind deutsch (Namen, Meldungen, Kommentare). Sie
  gehören zum Betrieb und zu den Prüfungen, nicht zur App; die Ausgaben unter `deploy/` liest der Nutzer selbst.
- **Datum und Zahlen im deutschen Format** (`13.12.2026`, 24 Stunden, Woche ab Montag), Zeitzone
  Europe/Berlin – auch bei englischer Oberfläche.
- **Keine Farben, Abstände, Radien oder Schriften fest im Code**, nur Design-Werte (CSS-Variablen aus
  `web/src/styles/tokens.css`, ab M8 dazu die berechneten Farben aus `colorRoles.ts`; in der iPhone-App `Palette`, `WidgetStyle` und `MessageStyle`). Das hält spätere Designs und Akzentfarben austauschbar. Welche Werte wofür,
  steht in `docs/design/DESIGN.md`.
- **Keine toten Knöpfe.** Was im Meilenstein noch nicht funktioniert, wird nicht angezeigt.
- Neue Begriffe sofort in `GLOSSARY.md`. ADRs nur, wenn eine Entscheidung schwer umkehrbar, ohne Kontext
  überraschend und das Ergebnis einer echten Abwägung ist.
- **Anhalten statt raten:** Braucht es eine Entscheidung zu Produktverhalten oder sichtbarer Gestaltung, im
  Issue fragen.

## Arbeitsweise

- **Claude baut und prüft in der Cloud, nie auf dem PC des Nutzers.**
- **Ein Meilenstein = ein Branch** (`m1`, `m2`, …). Darauf kleine Commits. Am Ende ein PR nach `main`.
  **Merge und Einspielen macht nur der Nutzer.** Nie auf `main` committen, kein Force-Push.
- Issues nur dort, wo ein eigenständig prüfbares Ergebnis, eine echte Abhängigkeit oder eine Übergabe
  entsteht. Issues mit „Datenbank: ja“ laufen nie parallel.
- **Codex** darf Issues mit „Geeignet für: Codex“ bauen; Claude prüft jeden Codex-PR mit `/code-review`.
- **Test-first** bei allem, was Aufgaben verlieren, verdoppeln oder falsch zuordnen kann.
- **Eine rote Prüfung wird nie still wiederholt.** Ursache klären, beheben, im PR nennen.
- **Ende eines Meilensteins:** Klickliste `docs/abnahme/<meilenstein>.md` mit wenigen Screenshots und drei bis
  fünf Alltagsszenarien; offen sagen, was nur im Browser geprüft wurde. `docs/ROADMAP.md` aktualisieren.
- **Jede Sitzung endet mit einer Empfehlung**, was als Nächstes kommt und was der Nutzer konkret tun soll.
  Wird der Kontext knapp: Stand als Issue-Kommentar und in der ROADMAP festhalten, neue Sitzung empfehlen.

## Technik

- `server/`: Go mit PocketBase (gepinnt in `go.mod`), Migrationen, Regeln, Hooks, Aufräumjob.
- `web/`: React, TypeScript strict, Vite, TanStack Router und Query. Build nach `server/pb_public`.
- `ios/`: Hülle und Widget in Swift (ADR 0005), Anleitung `ios/README.md`. Bauen und prüfen geht nur auf dem Mac-Runner
  von GitHub (`iphone-app.yml`, 25 bis 50 Minuten, startet bei jeder Änderung unter `ios/`).
- Ein Docker-Image, ein Volume `pb_data`. Betrieb auf dem Thin Client hinter einem eigenen Tailscale-Knoten,
  ohne Reverse Proxy. Keine Secrets in Image oder Repo.
- Online-Betrieb ohne Warteschlange (ADR 0002). Aufgabe = Arbeitszustand + Verfügbarkeit (ADR 0003).

## Git und GitHub aus der Cloud

- `gh` nur über die REST-API (`gh api ...`), GraphQL ist gesperrt. Tags lassen sich nicht pushen.
- Nie versionieren: `.env*`, `*.pem`, `*.key`, `server/pb_data/**`, Abhängigkeiten, Testartefakte,
  `.claude/settings*.json`. LF-Zeilenenden.

## Agent skills

### Issue tracker

GitHub-Issues in `0le-292/taskroom`, mit Meilensteinen, nur über `gh api` (REST). See `docs/agents/issue-tracker.md`.

### Triage labels

Die fünf Standard-Labels (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See
`docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` plus `docs/adr/`. See `docs/agents/domain.md`.
