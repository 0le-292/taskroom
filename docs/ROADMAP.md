# Roadmap

Stand: 23.12.2026. Begriffe siehe [GLOSSARY.md](../GLOSSARY.md), Grundsatzentscheidungen siehe [docs/adr/](adr/).

## Aktueller Stand

| | |
|---|---|
| Aktueller Meilenstein | **M4 · Aufräumen** (Branch `m4`), Befunde aus dem Review von M3 |
| Funktioniert | M1 bis M3 sind abgenommen und in `main`, **das MVP ist fertig**. M3 am 23.12.2026: Sicherung eingerichtet, `:m3` eingespielt, Klickliste und Probe-Wiederherstellung bestanden (vom Nutzer bestätigt). |
| Erledigt in M4 | M4.1 (#44): Note sicher speichern. M4.2 (#45): Sicherungsstatus berichtigt, Doku angeglichen. |
| In Arbeit | M4.3 (#46): doppelten Code zusammenführen, Eingabefelder vereinheitlichen; Pull Request nach `m4`. |
| Offen | Abschluss von M4: kurze Klickliste und der PR `m4` → `main`. |
| Nächster Schritt | Der Nutzer merged den Pull Request zu #46 nach `m4`. Falls noch nicht geschehen, führt er den Block aus [betrieb.md 7.2](betrieb.md#72-einrichten-nach-freigabe) auf dem Thin Client noch einmal aus (#45). Danach der Abschluss von M4. |
| Geplant | **M5 · Blockierte Aufgaben** (Branch `m5`, Issues angelegt), danach M6 · Boards (Spec als Entwurf). Befragung am 23.12.2026. |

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

- **Issues so schneiden, dass möglichst viele „Geeignet für: Codex“ tragen:** Oberflächen mit Vorlage aus
  `docs/konzept/`, Funktionen auf einem schon fertigen Datenmodell, klar beschriebene Abläufe mit Klicks und
  Prüfungen.
- **Bei Claude bleiben:** die **Tests** für Datenmodell, Zugriffsregeln und jede Logik, bei der Aufgaben verloren
  gehen, sich verdoppeln oder falsch zugeordnet werden können. Claude schreibt sie zuerst (sie schlagen bewusst
  fehl); Codex baut, bis sie grün sind, und darf die Tests dabei nicht abschwächen. Außerdem die Abnahme und
  jedes Review eines Codex-PRs (`/code-review`). Seit M2 (Befragung 13.12.2026): Datenmodell und Migrationen
  dürfen an Codex gehen, wenn Claudes Tests vorliegen.
- **Design:** Verbindliche Vorgabe ist `docs/design/DESIGN.md` (seit 13.12.2026). Jedes Oberflächen-Issue
  verweist darauf und auf das passende Vorlagenbild.
- **Neue Ansichten ohne Vorlagenbild:** Das Issue beschreibt Aufbau und Verhalten genau und verweist auf
  DESIGN.md und die nächstliegende Vorlage (Bild oder Demo); dann darf Codex bauen.
- **Je Issue:** „Geeignet für: Codex|Claude“, „Datenbank: ja|nein“, „Branch: m<n>“ und das empfohlene Modell
  (für Codex das zur Zeit empfohlene Codex-Modell, bei kniffliger Logik das stärkste; für Claude Opus).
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
- Codex beginnt, sobald M4 in `main` ist und `m5` diesen Stand hat.
- Erledigt: M5.1 (#52), die Tests als Vorgabe. Sie sind auf `m5` bewusst rot, bis M5.2 (#53) sie umsetzt; eine
  Wegwerf-Umsetzung hat gezeigt, dass sie erfüllbar sind.

### M6 · Boards ([Spec, Entwurf](specs/m6-boards.md))
Beliebig viele Boards je Project mit freien Spalten, die wahlweise einen Zustand setzen. Kein Scrum.
- **Fertig, wenn:** Dasselbe Project läuft auf einem Board mit eigener Spalte „Review“, und Inbox, List und Board sagen
  immer dasselbe.
- Issues erst nach M5, mit Erfahrungen aus dem Alltag und einem freigegebenen Entwurf.

## Nach dem MVP (ungeordnet)

- **KI-Zugriff** (Idee des Nutzers, 23.12.2026, frühestens nach M6): Eine KI darf je nach Berechtigung Tasks lesen, anlegen,
  ändern und erledigen, ähnlich wie heute mit GitHub-Issues. Vorbilder: AI Access in Builderr (nur lesend) und die
  Festlegungen zu Hermes für Life OS vom 16.11.2026 (eigener, widerrufbarer Schlüssel mit Ablauf, nichts endgültig
  löschen, Herkunft einer Änderung sichtbar). Keine eigene Ebene „Meilenstein“: Project, Board und Blocked by reichen
  voraussichtlich. Vorbereitung schon jetzt: Regeln prüft immer der Server, nie nur die Oberfläche.
- Inspector am PC einklappbar.
- Zwei Randfälle aus dem Review von M3, ohne Datenverlust: Undo nach Snooze wird abgelehnt, wenn man in den 10 Sekunden
  danach ein früheres Due date setzt. Haben zwei Checklist-Punkte dieselbe Stelle (PC und iPhone gleichzeitig),
  lässt sich kein Punkt dazwischenziehen.
- Areas umbenennen oder ergänzen.

- Design-Auswahl: zuerst Akzentfarbe und Hervorhebungen, dann ganze Designs (z. B. hell). Vorbereitet ab M1.
- Fortschrittsring wählbar: Abschnitte je Punkt (heute bis 8 Punkte) oder immer ein durchgehender Bogen
  (`ProgressRing`). Zusammen mit der ersten Anpassung der Darstellung (Nutzer 22.12.2026).
- Deutsche Oberfläche als zweite Sprachdatei.
- Endgültiges Löschen von Hand im Trash.
- Unterpunkte oder mehrere Checklists je Task, Umsortieren am iPhone, Erinnerung bzw. Uhrzeit am Due date – nur falls im
  Alltag vermisst.
- Suche auch in Note, Checklist und Progress updates.
- Offline-Erfassen, falls nötig (ADR 0002).
- Import aus Life OS oder dessen Ablösung (ADR 0001).
