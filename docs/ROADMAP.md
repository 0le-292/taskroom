# Roadmap

Stand: 13.12.2026. Begriffe siehe [GLOSSARY.md](../GLOSSARY.md), Grundsatzentscheidungen siehe [docs/adr/](adr/).

## Aktueller Stand

| | |
|---|---|
| Aktueller Meilenstein | **M1 · Eine Aufgabe im Alltag** ([Spec](specs/m1-eine-aufgabe-im-alltag.md)), in Arbeit auf Branch `m1` |
| Funktioniert | M1.1 (#1): Anmeldung, App menu, Zugriffsregeln, Schnellprüfung und Browser-Abläufe (WebKit) auf GitHub. M1.2 (#2): Erfassen (New task, Taste N, runder Knopf am iPhone), Umbenennen, Complete mit Undo, Done list (7 Tage), Reopen, Delete in den Trash mit Undo, Trash mit Restore, täglicher Purge nach 30 Tagen; Zeitstempel setzt der Server |
| Offen | Image noch nicht gebaut und gestartet (kommt mit #3). Firefox-Abläufe kommen mit der vollen Kette in #3 |
| Nächster Schritt | M1.3 (#3): Abnahme vorbereiten (volle Kette, Testversion, Klickliste) |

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
