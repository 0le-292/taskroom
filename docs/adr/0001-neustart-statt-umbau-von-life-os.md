# 0001 Neustart statt Umbau von Life OS

Stand: 12.12.2026

Taskroom entsteht als eigenes Repo mit eigener Datenbank. Life OS (`0le-292/life-os`, Stand `b9da192`) läuft
unverändert weiter und dient nur als **schreibgeschützte Quelle**.

## Warum

In Life OS hängt „steht in der Inbox“ an der Einordnung: eine Aufgabe ist in der Inbox, in Quarantäne oder
eingeordnet. Ordnet man „Angebot prüfen“ einem Projekt zu, verlässt sie die Inbox. In Taskroom muss sie dort
bleiben, solange man sie jetzt angehen kann (ADR 0003). An der alten Regel hängen Erfassen, Triage,
Triage-Rückgängig, Zähler, Heute und One Thing; außerdem müsste jede bereits eingeordnete Aufgabe in den echten
Daten neu bewertet werden. Dazu kamen Regelwerk und Abläufe, die für einen schlanken Task-Manager zu schwer sind
(Spezifikation mit Befehlskatalog, Tageswechsel um 04 Uhr, One Thing, TEP, Budget, 18 Phasen, lange Testketten).

## Folgen

- Kosten: eine zweite Build- und Betriebsumgebung (eigener Container, eigenes Volume, eigene Adresse).
- Übernommen werden nur einzelne, geprüfte Bausteine (Liste in `docs/specs/m1-eine-aufgabe-im-alltag.md`),
  keine Migrationen.
- Nicht übernommen: Triage, Quarantäne, Tagesbudget, One Thing, TEP, Tageswechsel um 04 Uhr, die
  Schreibwarteschlange, der Befehlskatalog. TEPs kommen mit M9 in kleiner Form zurück (ADR 0006).
- Import echter Aufgaben aus Life OS oder dessen Ablösung ist eine eigene, spätere Entscheidung.
