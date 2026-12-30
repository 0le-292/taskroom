# Taskroom - Produktkonzept

Dieses Paket überträgt die bisher entwickelte Idee von Taskroom: Produktgedanke, Bedienprinzipien, Informationsstruktur und visuelle Richtung. Es ist bewusst **keine technische Planung und keine Anleitung für eine bestimmte Person, ein bestimmtes Modell oder ein bestimmtes Entwicklungstool**.

Wer Taskroom später baut und wie die Umsetzung aussieht, bleibt offen. Die Unterlagen sollen die Idee so vermitteln, dass eine spätere Umsetzung eigenständig geplant werden kann.

## Einstieg

1. `prototype/taskroom-demo.html` im Browser öffnen. Die Demo ist eine einzelne HTML-Datei und benötigt keinen Server.
2. `docs/PRODUKTKONZEPT.md` beschreibt Zweck und Grundprinzipien.
3. `docs/NAVIGATION-UND-INBOX.md` beschreibt Sidebar, Bereiche, Projekte und Inbox Zero.
4. `docs/AUFGABENANSICHT-UND-INSPECTOR.md` beschreibt die Aufgabenansicht sowie den schwebenden Kontextbereich rechts.
5. `docs/GESTALTUNG.md` beschreibt das frühere Design „Graphite“. Ab M8 gilt [DESIGN.md](../design/DESIGN.md).
6. `docs/ENTSCHEIDUNGSSTAND.md` trennt bestätigte Entscheidungen von vorläufigen Annahmen und offenen Fragen.

## Inhalt

- `prototype/` - interaktive Konzeptdemo.
- `docs/` - Produktidee und UX-/Designkonzept in normaler Sprache.
- `assets/screenshots/` - Screenshots der aktuellen Desktop- und Mobilansichten.
- `assets/reference/` - die T3-Code-Referenz und das visuelle Konzept des Floating Inspectors.

## Wichtige Einordnung

- Taskroom ist als persönlicher Task-Manager gedacht, nicht als umfassendes Life OS.
- Die Demo zeigt einen möglichen aktuellen Stand des Konzepts. Sie ist keine technische Architekturvorgabe.
- Beispieldaten und Änderungen leben nur während der Sitzung. Beim Neuladen wird die Demo zurückgesetzt.
- Einige Detailfragen sind noch offen und werden in `docs/ENTSCHEIDUNGSSTAND.md` ausdrücklich als offen markiert.

## Visuelle Referenzen

Das visuelle System orientiert sich am Builderr-Repository:

- https://github.com/0le-292/builderr/blob/main/design/system/README.md
- https://github.com/0le-292/builderr/blob/main/design/tokens.json
- https://github.com/0le-292/builderr/blob/main/src/renderer/src/styles/tokens.css
- https://github.com/0le-292/builderr/blob/main/src/renderer/src/styles/components.css

Builderr ist hier ausschließlich Designreferenz. Dieses Konzeptpaket setzt keine Änderung an Builderr voraus.

## Aktueller visueller Eindruck

![Taskroom Desktop und Mobile](assets/screenshots/taskroom-overview.png)
