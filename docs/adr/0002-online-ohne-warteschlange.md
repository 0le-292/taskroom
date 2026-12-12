# 0002 Online-Betrieb ohne Warteschlange

Stand: 12.12.2026

Taskroom speichert jede Änderung direkt auf dem Server. Es gibt keine Warteschlange für Änderungen im Browser.
Geht eine Änderung wegen eines Netzfehlers nicht durch, bleibt der **Draft** im Eingabefeld stehen und der Nutzer
schickt ihn erneut ab.

## Warum

Life OS hatte eine dauerhafte Warteschlange über App-Neustarts hinweg. Sie hat einen großen Teil der Regeln,
Tests und Fehlerfälle erzeugt (Reihenfolge, Wiederholungen, Zeitanker, angehaltene Einträge). Für einen
persönlichen Task-Manager, der fast immer online benutzt wird, steht das in keinem Verhältnis zum Nutzen.

## Folgen

- Schließt der Nutzer die App während eines Netzfehlers, ist ein ungespeicherter Draft weg. Bewusst in Kauf
  genommen, bis Offline-Erfassen wirklich gebraucht wird.
- **Neue Tasks bekommen ihre ID schon in der App.** Ein wiederholtes Absenden nach einem Netzfehler erzeugt
  deshalb nie eine zweite Task. Das hält den Weg zu einer späteren Warteschlange offen.
- Alle übrigen Änderungen sind so gebaut, dass zweimaliges Senden dasselbe Ergebnis hat wie einmaliges.
