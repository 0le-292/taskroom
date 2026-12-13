# Gestaltungsrichtung - Builderr Graphite

> **Hinweis (13.12.2026):** Verbindlich ist jetzt [`docs/design/DESIGN.md`](../../design/DESIGN.md). Dieses
> Dokument bleibt als ursprüngliche Richtung im Konzeptpaket; bei Widerspruch gilt DESIGN.md.

## Charakter

Die visuelle Sprache kommt aus dem Builderr-Designsystem: ruhig, präzise, leicht archivarisch. Die Oberfläche tritt zurück; Farbe wird sparsam eingesetzt und soll Bedeutung tragen.

Taskroom übernimmt die Builderr-Graphite-Richtung. Die T3-Code-Referenz betrifft vor allem das tiefe Schwarz, die kompakte Sidebar und die Floating-Bar-Idee. Die konkreten Oberflächen- und Typografieregeln folgen Builderr.

## Farbwerte

| Rolle | Wert | Verwendung |
|---|---|---|
| `surface-sunken` | `#070707` | Sidebar und tiefster Hintergrund |
| `surface` | `#0f0f0f` | Hauptarbeitsfläche |
| `surface-raised` | `#191919` | Eingaben, Menüs, Floating Inspector |
| `surface-hover` | `#202020` | Hover-Fläche |
| `surface-active` | `#282828` | Ausgewählte Zeile / gedrückter Zustand |
| `line` | `#252525` | Dezente Trennlinien |
| `line-strong` | `#3d3d3d` | Deutlichere Rahmen |
| `ink` | `#e8e8e8` | Haupttext |
| `ink-secondary` | `#b7b7b7` | Sekundärtext |
| `ink-muted` | `#929292` | Zähler, Zeitangaben, Hinweise |
| `ink-faint` | `#636363` | Nur deaktivierte Elemente |
| `accent` | `#69a1e8` | Lapis-Blau für primäre Aktion und Fokus |
| `accent-hover` | `#79b1f9` | Hover auf primärer Aktion |
| `accent-soft` | `#132946` | Dezente Akzentfläche |
| `accent-text` | `#8cbaf7` | Akzent auf dunkler Fläche |
| `focus-ring` | `#a8ceff` | Tastaturfokus |
| `danger` | `#df7f78` | Fehler und destruktive Aktionen |

Die Farbwerte stammen aus `design/tokens.json` und `src/renderer/src/styles/tokens.css` im Builderr-Repository.

## Typografie

- **Instrument Sans** für die Oberfläche: Navigation, Buttons, Labels, Metadaten und Listen.
- **Literata** für Aufgabentitel und längere Notizen bzw. persönliche Texte.
- Zahlen und Zähler verwenden tabellarische Ziffern.
- Oberflächentexte bleiben kompakt; längere Inhalte dürfen mehr Zeilenabstand und eine angenehmere Lesebreite erhalten.

Die Schriftdateien liegen im Builderr-Repository unter `src/renderer/src/assets/fonts/`. Dieses Konzeptpaket enthält keine Kopie der Font-Dateien.

## Abstände, Formen und Icons

- Grundraster: 4px.
- Kleine Listenzeilen und kompakte Navigation.
- Buttons und Eingaben etwa 32px hoch; auf Touch-Geräten größere Bedienflächen.
- Kleine Radien um 4px, normale Controls um 6px, Popover um 10px, größere Panels um 12px.
- Lucide-artige Linienicons, etwa 16px und 1.5px Strichstärke.
- Keine Emojis als Produkticons.
- Dezente 100-160ms Rückmeldungen; reduzierte Bewegung respektieren.

## Flächen und Tiefe

Tiefe entsteht vor allem durch leicht unterschiedliche dunkle Flächen und feine Trennlinien. Schatten sind sparsam und vor allem für Popover, Dialoge und den schwebenden Inspector gedacht.

Der Floating Inspector verwendet `surface-raised`, einen feinen Rahmen und einen zurückhaltenden Schatten. Er soll wie ein kompaktes Werkzeug wirken, nicht wie eine grosse Dashboard-Karte.

## Projektfarben

Die Bereiche und Projekte können kleine individuelle Farbmarkierungen verwenden. Beispiele aus der Demo:

- Arbeit: `#79a8ed`
- Privat: `#72bda4`
- Eigene Projekte: `#b49ae5`
- Homelab: `#d8af76`

Diese Farben kennzeichnen ausschließlich Zugehörigkeit. Sie stehen nicht für Dringlichkeit, Priorität oder Bearbeitungsstatus und sollen nicht als grosse farbige Flächen eingesetzt werden.

## Was vermieden werden soll

- Helle, warme Editorial-Themes als Standard.
- Farbverläufe, übertriebener Glassmorphismus oder dekorative Illustrationen.
- Grosse Kennzahlen-Karten und überdimensionierte Inbox-Zähler.
- Farbige Statusleisten am Rand ausgewählter Aufgaben.
- Projektfarben als grosse Hintergrundflächen.
- Doppelte Status- und Aktionsleisten unter dem Titel und im Inspector.
- Pflichtfelder und leere Inhaltsbereiche bei einfachen Aufgaben.

## Referenzen

- Builderr Designsystem: https://github.com/0le-292/builderr/blob/main/design/system/README.md
- Builderr Design-Tokens: https://github.com/0le-292/builderr/blob/main/design/tokens.json
- Builderr CSS-Tokens: https://github.com/0le-292/builderr/blob/main/src/renderer/src/styles/tokens.css
- Builderr Komponentenstile: https://github.com/0le-292/builderr/blob/main/src/renderer/src/styles/components.css
