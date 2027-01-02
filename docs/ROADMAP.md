# Roadmap

Stand: 02.01.2027. Begriffe siehe [GLOSSARY.md](../GLOSSARY.md), Grundsatzentscheidungen siehe [docs/adr/](adr/).

## Aktueller Stand

| | |
|---|---|
| Aktueller Meilenstein | Keiner. Zwischenpaket **Aufräumen nach M10** (#155, Branch `aufraeumen`) |
| Funktioniert | M1 bis M10 sind in `main`, **das MVP ist fertig**. Die Sicherung ist seit 23.12.2026 eingerichtet, die Probe-Wiederherstellung bestanden (vom Nutzer bestätigt). |
| Zuletzt | **M10 · Timeline und Matrix im Project ist in `main`** (Nutzer 02.01.2027, PR #154). Davor das Paket Bedienung (#138) und M9, beide abgenommen am 01.01.2027. |
| Nächster Schritt | **Der Nutzer** merged den PR `aufraeumen` → `main`. Einspielen ist dafür nicht nötig, es ändert sich nichts Sichtbares. Danach den nächsten Meilenstein festlegen. |

## Arbeitsweise

Nach Vorbild von Builderr, angepasst an Taskroom:

- **Ein Meilenstein liefert einen nutzbaren Ablauf.** Der Branch `m<n>` bündelt die Arbeit; Issues nur dort, wo
  ein eigenständig prüfbares Ergebnis, eine echte Abhängigkeit oder eine Übergabe entsteht.
- **Nach Freigabe arbeitet Claude selbstständig weiter** und meldet sich erst bei einer wesentlichen offenen
  Entscheidung oder zur Abnahme. Codex kann klar beschriebene Teile bauen; Änderungen am selben Datenmodell
  laufen nacheinander.
- **Prüfen:** während der Entwicklung schnelle, betroffene Tests; vor der Abnahme die zusammenhängende Prüfung
  (frischer Build, Abläufe in Firefox und WebKit, Bilder am PC und im Handy-Format mit der Vorlage verglichen).
- **Abnahme durch den Nutzer:** erreichbare Testversion mit Beispieldaten, wenige Screenshots, drei bis fünf
  Alltagsszenarien – etwa fünf Minuten. Am echten iPhone vor allem Tastatur, Einhandbedienung und Rückkehr aus
  dem Hintergrund.
- **Zurzeit Abnahme am Mac (Nutzer 22.12.2026):** höchstens fünf Schritte ohne Beispieldaten, nur für das, was Tests
  und Screenshots nicht zeigen. Das geht dem vorigen Punkt vor. Taskroom läuft im Browser, ein eigener Mac-Build ist nicht nötig. Einen getrennten Test-Server gibt
  es nicht: Die Testversion enthält die echten Daten, deshalb vor jeder Datenumstellung sichern.
- **Der Nutzer entscheidet über Merge und Produktivsetzung.**

### Ab M2: Arbeit mit Codex

- **Issues so schneiden, dass möglichst viele „Geeignet für: Codex“ tragen:** Oberflächen mit Vorlage im
  Muster, Funktionen auf einem schon fertigen Datenmodell, klar beschriebene Abläufe mit Klicks und
  Prüfungen.
- **Bei Claude bleiben:** die **Tests** für Datenmodell, Zugriffsregeln und jede Logik, bei der Aufgaben verloren
  gehen, sich verdoppeln oder falsch zugeordnet werden können. Claude schreibt sie zuerst (sie schlagen bewusst
  fehl); Codex baut, bis sie grün sind, und darf die Tests dabei nicht abschwächen. Außerdem die Abnahme und
  jedes Review eines Codex-PRs (`/code-review`). Seit M2 (Befragung 13.12.2026): Datenmodell und Migrationen
  dürfen an Codex gehen, wenn Claudes Tests vorliegen.
- **Design:** Verbindliche Vorgabe ist `docs/design/DESIGN.md` (seit 13.12.2026). Jedes Oberflächen-Issue
  verweist darauf und auf die passenden Bilder im Muster (Branch `muster/m8-design`).
- **Neue Ansichten ohne Vorlagenbild:** Das Issue beschreibt Aufbau und Verhalten genau und verweist auf
  DESIGN.md und die nächstliegende Ansicht im Muster; dann darf Codex bauen.
- **Je Issue:** „Geeignet für: Codex|Claude“, „Datenbank: ja|nein“, „Branch: m<n>“ und das empfohlene Modell
  (für Codex das zur Zeit empfohlene Codex-Modell, bei kniffliger Logik das stärkste; für Claude Opus).
- **Wenige, größere Issues** (Nutzer 31.12.2026): Datenmodell und Ansicht einer Funktion gehören in ein Issue, wenn derselbe sie baut. Ketten, in denen
  eines auf das andere wartet, kurz halten.
- Issues mit „Datenbank: ja“ laufen nie parallel; ein Datenmodell-Issue (Claude) kommt vor den Codex-Issues,
  die darauf aufbauen.
- Codex prüft in seiner Umgebung mit `bash scripts/pruefen.sh schnell` und `… browser` (AGENTS.md); die
  volle Kette auf GitHub prüft jeden PR nach `main` zusätzlich.

## MVP

Das MVP besteht aus M1 bis M3 und ist seit dem 23.12.2026 fertig: M3 ist abgenommen, die Wiederherstellung mit
Testdaten nachgewiesen.

### M1 · Eine Aufgabe im Alltag
Anmelden, nur mit Titel erfassen, wiederfinden, umbenennen, erledigen mit Undo, aus der Done list
zurückholen, löschen in den Trash und wiederherstellen. Graphit-Design, englische Oberfläche.
- **Fertig, wenn:** „Wocheneinkauf erledigen“ am iPhone erfasst, am PC nach Aktualisierung wiedergefunden,
  umbenannt, abgehakt und zurückgeholt; nach erneutem Laden genau eine offene Task.

### M2 · Arbeit und Privat trennen ([Spec](specs/m2-arbeit-und-privat-trennen.md))
Areas und Projects, Availability (waiting, snoozed), Search, Today mark, Snooze, Menüpunkt „All done“.
- **Fertig, wenn:** „Angebot prüfen“ einem Arbeitsprojekt zugeordnet, weiter in der Inbox, auf „waiting“ gesetzt
  und zurückgeholt; private und eigene Projekte filtern, suchen, für heute markieren und bis morgen zurückstellen.
- Geklärt am 13.12.2026: Work · Personal · Side projects; Stern verschwindet um Mitternacht; neue Tasks ohne
  Area; „Geplant“ entfällt; Inspector erst nach dem MVP einklappbar.

### M3 · Den Faden wiederfinden
Note, Checklist (flach, Umsortieren nur am PC), Progress updates und Due date an größeren Tasks; „In progress“
aus der Checklist abgeleitet; eine zurückgestellte Task kommt spätestens am Due date zurück. Nächtliche Sicherung,
nach extern über den bestehenden Backrest-Plan. [Spec](specs/m3-den-faden-wiederfinden.md)
- **Fertig, wenn:** Auch nach dem letzten Haken der Checklist bleibt die Hauptaufgabe offen; der Wocheneinkauf
  bleibt schlicht. Vor dem echten Einsatz die Wiederherstellung aus Backrest mit Testdaten nachgewiesen.

### M4 · Aufräumen
Befunde aus dem Review von M3, keine neuen Funktionen (Nutzer 23.12.2026).
- **Fertig, wenn:** Eine Note geht nie ohne Hinweis verloren, der Sicherungsstatus sagt, ob Taskroom läuft, und Doku
  und Code sind auf einem Stand.

### M5 · Blockierte Aufgaben ([Spec](specs/m5-blockierte-aufgaben.md))
„Blocked by“ zwischen Tasks eines Project, Gruppe Blocked in der Sidebar, Rückkehr in die Inbox von selbst, Project view
mit allen Schritten.
- **Fertig, wenn:** In einem Project mit mehreren Strängen zeigt die Inbox nur die machbaren Tasks, und nach dem Abhaken
  taucht die nächste von selbst auf.
- Die fünf Szenarien laufen als ein zusammenhängender Browser-Test auf zwei getrennt angemeldeten Geräten im
  PC- und Handy-Format. Die [Klickliste M5](abnahme/m5.md) deckt echte Geräte und die vorhandenen Daten ab.
- Vor dem Einspielen für die Abnahme eine frische Sicherung erstellen und prüfen, weil M5 die echte Datenbank umstellt.

### Zwischenpaket · Bedienungsfeedback (#64)
Taskroom reagiert sichtbar auf jede Bedienung; die Stärke ist in den neuen Settings wählbar (Nutzer 24.12.2026).
Nach M5 und vor M6, damit die Boards die Reaktionen gleich mitbekommen. Branch `feedback`, erst nach dem Merge von M5.
- **Fertig, wenn:** Am iPhone und am PC antwortet jeder Knopf sichtbar auf Druck, das Abhaken fühlt sich an wie Stufe B im
  Muster, und ein Wechsel der Stärke wirkt sofort und bleibt nach dem Neuladen.

### M6 · Boards ([Spec](specs/m6-boards.md))
Beliebig viele Boards je Project mit freien Spalten, die wahlweise einen Zustand setzen. Kein Scrum.
- **Fertig, wenn:** Dasselbe Project läuft auf einem Board mit eigener Spalte „Review“, und Inbox, List und Board sagen
  immer dasselbe.
- Das klickbare Muster ist freigegeben (Nutzer 26.12.2026), gebaut wird auf Branch `m6` neben M7. Das Aussehen der Spalten ist in den
  Settings wählbar.
- Abgenommen am 29.12.2026. Die fünf Szenarien der Spec laufen als zusammenhängender Browsertest über zwei Anmeldungen.
  Die [Klickliste M6](abnahme/m6.md) deckt Wischen am iPhone, Ziehen mit der Maus und die vorhandenen Daten ab.
  Vor dem Einspielen eine frische Sicherung erstellen und prüfen.

### M7 · iPhone-App mit Widget ([Spec](specs/m7-iphone-app.md))
Eine Hülle um das vorhandene Taskroom (ADR 0005) und ein Widget, das nur informiert: Today oder Inbox, je Area, in drei
Größen. Läuft neben M6. Der Prototyp auf dem echten iPhone ist fertig (#68).
- **Fertig, wenn:** Eine am PC erfasste, heute fällige Task erscheint im Widget, sobald Tailscale an ist oder Taskroom geöffnet
  wurde, ein Tipp öffnet genau sie, und ohne Verbindung steht dort der letzte Stand mit Uhrzeit.
- Den Ablauf prüft der iPhone-Simulator gegen einen echten Server, die [Klickliste M7](abnahme/m7.md) deckt Tailscale, SideStore und
  das echte iPhone ab.
- Abgenommen am 28.12.2026.

### M8 · Neues Design ([Spec](specs/m8-neues-design.md))
Ein klareres Aussehen für alle Ansichten, Aufbau und Wege bleiben. Kommt **direkt nach M6** (Nutzer 29.12.2026). Wie bunt Taskroom
ist, wird in den Settings wählbar; in der Vorgabe ist nicht die ganze Task eingefärbt.
- **Fertig, wenn:** Alle Ansichten sehen aus wie das Muster, jeder Ablauf aus M1 bis M7 funktioniert wie vorher, und jede Auswahl in den
  Settings wirkt sofort und bleibt.
- Aussehen befragt und als Entwurf abgenommen am 29.12.2026. Vorlage ist das Muster auf Branch `muster/m8-design`.
- Ein zusammenhängender Browsertest prüft Project, Balken und Settings über zwei Anmeldungen, die Abläufe von M3 bis M6 laufen zusätzlich
  im dunklen Aussehen. Die [Klickliste M8](abnahme/m8.md) deckt Lesbarkeit am iPhone, Widget, App-Symbol und die vorhandenen Projects ab.
  Vor dem Einspielen eine frische Sicherung erstellen und prüfen.
- **Vorbereiten:** Eigene Farben, eigene Akzentfarben und weitere Anpassungen kommen später und dürfen dann keinen Umbau mehr brauchen.

### M9 · TEPs, „Complete“ und wiederkehrende Tasks ([Spec](specs/m9-teps-und-wiederholung.md))
Kleine Versprechen mit Verlauf, ein Haken im Knopf `Complete` und Tasks, die sich monatlich oder jährlich wiederholen. Befragt am 31.12.2026, Branch `m9`, Sammel-Issue #119.
- **Fertig, wenn:** Ein TEP für zwei Wochentage ist nur dann offen, wird grün oder grau und steht im Widget `Inbox + TEPs` oben. `Complete` zeigt den
  Haken, bevor die Ansicht wechselt. Nach dem Abhaken einer monatlichen Task liegt genau eine neue bereit, und `Undo` nimmt sie wieder weg.
- Die Szenarien der Spec laufen als zusammenhängender Browsertest über zwei Anmeldungen, hell und dunkel, die nächsten Tage mit gestellter Uhr. Die
  [Klickliste M9](abnahme/m9.md) deckt das Widget am echten iPhone, die Bewegung in `Complete` und eine echte Nacht ab.
- Vor dem Einspielen eine frische Sicherung erstellen und prüfen, weil M9 die Datenbank erweitert. Die iPhone-App muss neu installiert werden.

### Zwischenpaket · Bedienung (#138)
Sheets am iPhone wegwischen, ein angefangener Titel in `New task` bleibt stehen, bis zu drei `Undo` gleichzeitig. Nach M9 und vor M10, Branch `bedienung`.
Abgenommen und in `main` (Nutzer 01.01.2027, PR #148), auch am echten iPhone: `New task` liegt schon vor dem ersten Buchstaben ganz über der Tastatur.

### M10 · Timeline und Matrix im Project ([Spec](specs/m10-werkzeuge-im-project.md))
Zwei weitere Werkzeuge neben dem Board: wann etwas passiert und was wichtig ist. Geplantes bleibt bis zu seinem Beginn unter Snoozed. Dazu sechs Funde aus der Prüfung der
Oberfläche. Befragt am 01.01.2027, Branch `m10`.
- **Fertig, wenn:** Eine in der Timeline geplante Task kommt an ihrem ersten Tag von selbst in die Inbox, auch nach dem Verschieben. Auf der Matrix und in der Timeline ist es
  immer dieselbe Task, und das Löschen eines Werkzeugs löscht keine.
- Aussehen am klickbaren Muster gewählt (Branch `muster/m10-plans`, Vorlagen in `docs/design/m10/`). Ein eigener Bereich außerhalb der Projects ist verworfen.
- Die Szenarien der Spec laufen als zusammenhängender Browsertest über zwei Anmeldungen, hell und dunkel, der erste Tag mit gestellter Uhr. Die
  [Klickliste M10](abnahme/m10.md) deckt das Ziehen mit der Maus, die Timeline am echten iPhone und eine echte Nacht ab.
- Vor dem Einspielen eine frische Sicherung erstellen und prüfen, weil M10 die Datenbank erweitert.
- In `main` seit 02.01.2027 (PR #154).

### Zwischenpaket · Aufräumen nach M10 (#155)
Board, Matrix und Timeline teilen sich im Code, was gleich ist, und jeder Unterschied steht an einer Stelle. Nach M10, Branch `aufraeumen`.
- **Fertig, wenn:** Alles sieht aus und verhält sich wie vorher, und alle vorhandenen Prüfungen sind unverändert grün.

## Nach dem MVP (ungeordnet)

- **Compare** (Nutzer 01.01.2027): Möglichkeiten in einer einzelnen Task vergleichen, etwa Angebote (#137).
- **Am iPhone durch langes Drücken ziehen**, in Checklist und Board (#139).

- **KI-Zugriff** (Idee des Nutzers, 23.12.2026, frühestens nach M6): Eine KI darf je nach Berechtigung Tasks lesen, anlegen,
  ändern und erledigen, ähnlich wie heute mit GitHub-Issues. Vorbilder: AI Access in Builderr (nur lesend) und die
  Festlegungen zu Hermes für Life OS vom 16.11.2026 (eigener, widerrufbarer Schlüssel mit Ablauf, nichts endgültig
  löschen, Herkunft einer Änderung sichtbar). Keine eigene Ebene „Meilenstein“: Project, Board und Blocked by reichen
  voraussichtlich. Vorbereitung schon jetzt: Regeln prüft immer der Server, nie nur die Oberfläche.
- **Benachrichtigungen in der iPhone-App** für fällige Tasks (Idee aus der Befragung zu M7, 24.12.2026). Das Due date
  erinnert bis dahin nicht.
- **Widget Inbox mit Datum** (Nutzer 28.12.2026): In „Edit Widget“ wählbar, ob die Inbox so aussieht wie Today, mit Wochentag und
  Datum links.
- Widget für ein einzelnes Project (frühestens nach M6) und für den Sperrbildschirm (dann nur die Anzahl, keine Titel).
- Inspector am PC einklappbar.
- Zwei Randfälle aus dem Review von M3, ohne Datenverlust: Undo nach Snooze wird abgelehnt, wenn man in den 10 Sekunden
  danach ein früheres Due date setzt. Haben zwei Checklist-Punkte dieselbe Stelle (PC und iPhone gleichzeitig),
  lässt sich kein Punkt dazwischenziehen.
- Areas umbenennen oder ergänzen.

- **Design frei anpassen** (Nutzer 29.12.2026, nach M8): eigene Farben und Akzentfarben neben hell/dunkel und Rostrot/Blau, dazu
  weitere Anpassungen nach Wunsch. M8 bereitet das vor.
- Fortschrittsbalken wählbar: Abschnitte je Punkt (bis 8 Punkte) oder immer durchgehend. Zusammen mit der ersten Anpassung der Darstellung (Nutzer 22.12.2026).
- Deutsche Oberfläche als zweite Sprachdatei.
- Endgültiges Löschen von Hand im Trash.
- Unterpunkte oder mehrere Checklists je Task, Umsortieren am iPhone, Erinnerung bzw. Uhrzeit am Due date – nur falls im
  Alltag vermisst.
- Suche auch in Note, Checklist und Progress updates.
- Offline-Erfassen, falls nötig (ADR 0002).
- Import aus Life OS oder dessen Ablösung (ADR 0001).
