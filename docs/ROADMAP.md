# Roadmap

Stand: 13.12.2026. Begriffe siehe [GLOSSARY.md](../GLOSSARY.md), Grundsatzentscheidungen siehe [docs/adr/](adr/).

## Aktueller Stand

| | |
|---|---|
| Aktueller Meilenstein | **M1 · Eine Aufgabe im Alltag** ([Spec](specs/m1-eine-aufgabe-im-alltag.md)), **abnahmebereit** |
| Funktioniert | Anmelden, Erfassen, Umbenennen, Complete mit Undo, Done list, Reopen, Trash mit Restore, Purge nach 30 Tagen (M1.1, M1.2); volle Kette, Image in der Registry, Stack-Datei, Beispieldaten, Codex-Umgebung nachgestellt (Firefox ja, WebKit ohne root nein) (M1.3) |
| Offen | M1.4: Testversion einspielen ([Betrieb](betrieb.md)) und abnehmen ([Klickliste](abnahme/m1.md)), dann PR `m1` → `main` mergen |
| Nächster Schritt | Nach der Abnahme: M2 schneiden (siehe unten, „Ab M2: Arbeit mit Codex“) |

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
- **Der Nutzer entscheidet über Merge und Produktivsetzung.**

### Ab M2: Arbeit mit Codex

- **Issues so schneiden, dass möglichst viele „Geeignet für: Codex“ tragen:** Oberflächen mit Vorlage aus
  `docs/konzept/`, Funktionen auf einem schon fertigen Datenmodell, klar beschriebene Abläufe mit Klicks und
  Prüfungen.
- **Bei Claude bleiben:** Datenmodell und Migrationen, Zugriffsregeln, Logik, bei der Aufgaben verloren gehen,
  sich verdoppeln oder falsch zugeordnet werden können (test-first), die Abnahme und jedes Review eines
  Codex-PRs (`/code-review`).
- **Je Issue:** „Geeignet für: Codex|Claude“, „Datenbank: ja|nein“, „Branch: m<n>“ und das empfohlene Modell
  (für Codex das zur Zeit empfohlene Codex-Modell, bei kniffliger Logik das stärkste; für Claude Opus).
- Issues mit „Datenbank: ja“ laufen nie parallel; ein Datenmodell-Issue (Claude) kommt vor den Codex-Issues,
  die darauf aufbauen.
- Codex prüft in seiner Umgebung mit `bash scripts/pruefen.sh schnell` und `… browser` (AGENTS.md); die
  volle Kette auf GitHub prüft jeden PR nach `main` zusätzlich.

## MVP

Das MVP besteht aus M1 bis M3. Es ist fertig, wenn M3 abgenommen und die Wiederherstellung mit Testdaten
nachgewiesen ist.

### M1 · Eine Aufgabe im Alltag
Anmelden, nur mit Titel erfassen, wiederfinden, umbenennen, erledigen mit Undo, aus der Done list
zurückholen, löschen in den Trash und wiederherstellen. Graphit-Design, englische Oberfläche.
- **Fertig, wenn:** „Wocheneinkauf erledigen“ am iPhone erfasst, am PC nach Aktualisierung wiedergefunden,
  umbenannt, abgehakt und zurückgeholt; nach erneutem Laden genau eine offene Task.

### M2 · Arbeit und Privat trennen
Bereiche und Projekte, Availability (planned, waiting, snoozed), Suche, Heute-Stern, Zurückstellen bis morgen,
Menüpunkt „Alle erledigten“.
- **Fertig, wenn:** „Angebot prüfen“ einem Arbeitsprojekt zugeordnet, weiter in der Inbox, auf „waiting“ gesetzt
  und zurückgeholt; private und eigene Projekte filtern, suchen, für heute markieren und bis morgen zurückstellen.
- Zu klären beim Start: englische Namen der Bereiche („Eigene Projekte“ kollidiert mit „Projects“),
  Heute-Stern um Mitternacht, Standardbereich beim Erfassen, Geplant mit oder ohne Datum, Inspector einklappbar.

### M3 · Den Faden wiederfinden
Notiz, Checklist, Termin und Zwischenstände an größeren Tasks; „In progress“ abgeleitet.
- **Fertig, wenn:** Auch nach dem letzten Haken der Checklist bleibt die Hauptaufgabe offen; der Wocheneinkauf
  bleibt schlicht. Vor dem echten Einsatz die Wiederherstellung mit Testdaten nachgewiesen.

## Nach dem MVP (ungeordnet)

- Design-Auswahl: zuerst Akzentfarbe und Hervorhebungen, dann ganze Designs (z. B. hell). Vorbereitet ab M1.
- Deutsche Oberfläche als zweite Sprachdatei.
- Endgültiges Löschen von Hand im Trash.
- Offline-Erfassen, falls nötig (ADR 0002).
- Import aus Life OS oder dessen Ablösung (ADR 0001).
