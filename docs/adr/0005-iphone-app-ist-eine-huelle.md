# 0005 Die iPhone-App ist eine Hülle um Taskroom

Stand: 24.12.2026

Die iPhone-App zeigt das Taskroom vom Server an. Eigens für iOS gebaut wird nur, was eine Web-App nicht kann: das
**Widget**, die Meldung bei fehlender Verbindung und der Hinweis auf den Ablauf der Signatur.

## Warum

Eine eigene iOS-Oberfläche fühlte sich etwas mehr nach iPhone an, jede Funktion müsste aber zweimal gebaut, gestaltet und
geprüft werden, und die Regeln könnten auseinanderlaufen. Nur ein Widget über eine fremde App (Scriptable) wäre schneller
fertig, bräuchte aber einen eigenen Zugangsschlüssel in einem Skript und öffnete voraussichtlich keine bestimmte Task.

## Folgen

- Änderungen an Taskroom erscheinen in der App ohne neue Installation. Neu installiert wird nur für Widget und Hülle.
- Ohne Verbindung zeigt die App nichts an (ADR 0002). Nur das Widget hat einen gespeicherten Stand.
- Regeln wie Blocked oder die Reihenfolge der Inbox bleiben am Server oder im Web, nie zusätzlich in Swift.
- Das Repo bekommt eine zweite Bauumgebung (Mac auf GitHub), die Codex nicht erreicht.
