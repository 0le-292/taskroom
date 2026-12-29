# Spec M8 · Neues Design

Entscheidungen des Nutzers vom 29.12.2026. **Stand: Vorstufe.** Richtung und Reihenfolge stehen fest, das Aussehen ist noch
nicht abgenommen. Vor dem Bau kommt eine kurze Befragung zu den offenen Punkten unten, erst danach entstehen Bau-Issues.
Begriffe siehe `GLOSSARY.md`.

**Bis dahin gilt für alles, auch für M6, unverändert `docs/design/DESIGN.md`.** Nichts aus diesem Dokument vorziehen.

## Problem

Taskroom wirkt dem Nutzer zu verschwommen: dunkle Flächen, die ineinander übergehen, kaum Symbole, kaum Farbe. Er will ein
Aussehen, das klarer ist und in dem jedes Ding sichtbar seinen Platz hat. Es geht um das Design, nicht nur um andere Farben.

## Lösung

Ein neues Aussehen für alle Ansichten am PC und am iPhone. Aufbau und Wege bleiben, wie sie sind.

**Vorlage:** der klickbare Entwurf „Taskroom Neues Design“ (dritte Fassung), privat beim Nutzer:
<https://claude.ai/artifact/BLGbBjnE2zgxWLuNUcYYgU>. Er zeigt alle Ansichten, die Farbstärken, Menüs und Fenster. Codex kann ihn
nicht öffnen. Nach der Abnahme kommt deshalb ein Muster mit neutralen Beispieldaten auf einen Branch `muster/m8-design`, wie bei M6.
Anregung für das Aussehen waren Bilder des Obsidian-Plugins „Praxis“. Übernommen wird daraus kein Code.

## Entschieden (Nutzer, 29.12.2026)

1. **M8 kommt direkt nach M6.** M6 wird noch im heutigen Design fertig und abgenommen.
2. **Die Richtung des dritten Entwurfs stimmt** („passt deutlich besser“). Der erste Entwurf war ihm zu weit weg
   von den Bildern, der zweite zu bunt.
3. **Die Wege von Taskroom bleiben:** Die Inbox steht am PC links in der Seitenleiste. Eine Task öffnet sich richtig, groß in der
   Mitte mit Context rechts, vom Board aus daneben, am iPhone als eigene Seite.
4. **Projects als farbiger Block** mit Symbol und weißer Karte gefallen ihm.
5. **Wie bunt es ist, ist wählbar** (`Color strength` in den Settings). In der Vorgabe ist **nicht die ganze Task** eingefärbt.

   | Stufe | Aufgabenzeile |
   |---|---|
   | `Subtle` | nur das Symbol des Project ist farbig |
   | `Normal` (Vorgabe) | Symbol, Project-Name und Kästchen farbig, Fläche nur an der geöffneten Task |
   | `Strong` | die ganze Zeile in der Project-Farbe |

6. **Später frei wählbar:** Neben hell und dunkel und neben den beiden Akzentfarben Rostrot und Blau soll er **eigene Farben und
   eigene Akzentfarben** wählen und das **Design an seine Wünsche anpassen** können. Das ist nicht Teil von M8, M8 muss es aber
   vorbereiten.
7. **Das heutige Design (Graphite) wird abgelöst** und bleibt nicht als Auswahl erhalten: Zwei verschiedene Formen kosten bei jeder
   neuen Ansicht doppelte Arbeit. Dunkel gibt es weiterhin, in der neuen Form.
8. **Das iPhone-Widget bekommt das neue Design in M8 mit**, als letzter Teil. Seine Farben stecken fest in der App, deshalb
   installiert der Nutzer sie dafür einmal neu.

## Was M8 dafür vorbereitet (Technik)

- Jede Auswahl ist unabhängig: Hell/Dunkel, Akzentfarbe und Color strength sind getrennte Attribute am `html`-Element, wie heute
  Animation strength. Die Komponenten kennen die Auswahl nicht.
- **Eine Akzentfarbe ist ein einziger Ausgangswert.** Überfahren, gedrückt, weiche Fläche, Schrift in Akzentfarbe und Schrift auf
  Akzentfläche werden daraus berechnet, statt wie heute sieben Werte von Hand zu setzen. Dasselbe gilt für Project-Farben: aus
  einer Farbe entstehen Fläche, Linie und Schrift für hell und dunkel.
- **Lesbarkeit ist Teil der Berechnung.** Auch bei einer sehr hellen oder blassen eigenen Farbe bleibt Schrift lesbar (Kontrast
  mindestens 4,5 zu 1). Ein Test prüft das für viele Farben, nicht nur für die mitgelieferten.
- Form statt nur Farbe: Ecken, Linien, Schrift und Abstände stehen ebenfalls nur in `web/src/styles/tokens.css`. Was sich in seiner
  **Form** ändern soll (Kästchen, Fortschritt), ist ein eigener Baustein an genau einer Stelle.
- Der Wechsel wirkt sofort und ohne Aufblitzen des alten Designs beim Laden.

## Offen: vor dem Bau mit dem Nutzer klären

Dafür reicht **eine kurze Fragerunde**, keine große Befragung: Wege und Funktionen bleiben, es geht nur um das Aussehen. Der Entwurf weicht hier vom heutigen Taskroom ab. Der Nutzer hat die Punkte gesehen, aber noch nicht einzeln entschieden.

| Frage | Im Entwurf | Empfehlung |
|---|---|---|
| Fortschritt als Balken in Abschnitten oder als Ring (gewählt am 22.12.2026)? | Balken | Balken, passt zu den Projects |
| Eckige Kästchen oder Kreise? | eckig | eckig |
| Hell oder dunkel als Vorgabe? | hell | hell, dunkel wählbar |
| Schrift Inter statt Instrument Sans und Literata? | Inter | Inter für alles, auch im Widget |
| Symbol je Project und acht statt sechs Farben? | ja | ja, bestehende Projects bekommen ein neutrales Symbol. Datenbank: ja |
| Gilt die Auswahl je Gerät (wie heute) oder überall? | – | überall, weil auch das Widget sie sonst nie erfährt. Datenbank: ja |

Im Entwurf fehlen außerdem Fehler- und Ladezustände, das Umsortieren der Checklist und die Meldungen der iPhone-App. Auf einem
echten iPhone wurde er noch nicht getestet.

## Fertig, wenn (Vorschlag)

Alle Ansichten am PC und am iPhone sehen aus wie das abgenommene Muster, jeder Ablauf aus M1 bis M7 funktioniert wie vorher, und ein
Wechsel von Color strength, Hell/Dunkel und Akzentfarbe wirkt sofort und bleibt nach dem Neuladen.

## Nicht in M8

- Freie Farbwahl und weitere Anpassungen (Entscheidung 6). Sie folgen danach als eigener Schritt.
- Neue Funktionen oder andere Wege durch die App.

## Betroffene Vorgaben

Mit der Abnahme des Musters werden angepasst: `docs/design/DESIGN.md` (Charakter „dunkel“, Farbe nur als Punkt, Schriften, Ring und
Kreis), `GLOSSARY.md` (Color strength, Appearance, Accent color, Project-Symbol) und für das Widget `ios/Shared/Palette.swift`.
