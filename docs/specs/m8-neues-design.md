# Spec M8 · Neues Design

Entscheidungen des Nutzers vom 29.12.2026. **Stand: befragt, Aussehen noch nicht abgenommen.** Der Entwurf ist an die Antworten
angepasst (vierte Fassung). Nach seiner Abnahme kommen Muster, DESIGN.md und Bau-Issues. Begriffe siehe `GLOSSARY.md`.

**Bis dahin gilt unverändert `docs/design/DESIGN.md`.** Nichts aus diesem Dokument vorziehen.

## Problem

Taskroom wirkt dem Nutzer zu verschwommen: dunkle Flächen, die ineinander übergehen, kaum Symbole, kaum Farbe. Er will ein
Aussehen, das klarer ist und in dem jedes Ding sichtbar seinen Platz hat. Es geht um das Design, nicht nur um andere Farben.

## Lösung

Ein neues Aussehen für alle Ansichten am PC und am iPhone. Aufbau und Wege bleiben, wie sie sind.

**Vorlage:** der klickbare Entwurf „Taskroom Neues Design“ (vierte Fassung), privat beim Nutzer:
<https://claude.ai/artifact/BLGbBjnE2zgxWLuNUcYYgU>. Er zeigt alle Ansichten, die Farbstärken, Menüs und Fenster, Lade- und
Fehlerzustände, das Widget und die Meldungen der iPhone-App. Codex kann ihn nicht öffnen. Nach der Abnahme kommt deshalb ein
Muster mit neutralen Beispieldaten auf einen Branch `muster/m8-design`, wie bei M6.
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

### Aus der Befragung (Nutzer, 29.12.2026)

9. **Formen und Schrift:** Balken in Abschnitten statt des Rings vom 22.12.2026, ab 9 Punkten durchgehend. Eckige Kästchen statt
   Kreise. Inter für alles, auch im Widget; Instrument Sans und Literata entfallen.
10. **Appearance:** `Light` (Vorgabe), `Dark` oder `System` (folgt dem Gerät).
11. **Alle Einstellungen gelten je Gerät**, wie heute. Der PC darf hell sein und das iPhone dunkel. Safari und die iPhone-App merken
    sich ihre Auswahl getrennt.
12. **Symbol je Project** aus der ganzen Sammlung Lucide (rund 2.200) und dazu **Firmenlogos**. Ein Suchfeld findet beides, davor
    stehen etwa 45 gängige Symbole. Vorhandene Projects beginnen mit einem Ordner.
13. **Acht Project-Farben:** Blau, Grün und Violett bleiben, Bernstein wird Gelb, Rosé wird Pink, Türkis wird Himmelblau. Neu sind
    Orange und Hellgrün. Freie Farben folgen nach M8.
14. **Areas haben keine Farbe mehr**, nur grauen Text. Farbe heißt immer: Project.
15. **„Overdue“ steht auf einer kleinen roten Fläche**, „Today“ bleibt nur Schrift in Akzentfarbe. Vorher waren Rot und Rostrot
    nebeneinander kaum zu unterscheiden.
16. **Fortschritt am Project** („3 of 7 done“ mit Balken) ist je Project abschaltbar (`Show progress bar`), zu Beginn überall an. Ohne
    ihn steht dort nur „4 open“. Grund: Ein Project wie „Haushalt“ wird nie fertig. Die einzige neue Funktion in M8.
17. **Das Widget zeigt nichts vom Project**, auch keine Farbe („alles andere cluttert“). Hell oder dunkel und Akzentfarbe übernimmt es
    aus der App, bei `System` folgt es dem iPhone. Die Auswahl Today oder Inbox bleibt.

Von Claude im Entwurf gelöst, mit der Abnahme zu bestätigen:

- „In progress“ steht in der Seitenleiste und am iPhone nur als Symbol, in der Project-Liste am PC mit Wort.
- „Rename project“ und „Change color“ werden ein Eintrag `Edit project`: Name, Farbe, Symbol und Balken stehen in einem Fenster.
- Due dates zeigen den Wochentag („Wed 30.12.“).

## Was M8 dafür vorbereitet (Technik)

- **Die Einstellungen bleiben im Browser** (`localStorage`), keine Datenbank. Die Hülle der iPhone-App liest heute schon die
  Anmeldung aus der Seite und legt sie in den gemeinsamen Speicher; das Aussehen nimmt denselben Weg zum Widget und zu den eigenen Meldungen.
- **Symbole und Logos** kommen als Pakete (`lucide-static`, ISC; `simple-icons`, CC0) in den Bau, nicht ins Repo. Der ganze Vorrat lädt erst
  beim Öffnen der Auswahl, sonst nur die benutzten. Die Datenbank speichert nur den Namen. Fehlt ein Name nach einem Update, erscheint
  der Ordner. Logos sind Marken ihrer Firmen und für einzelne gelten eigene Lizenzen: nur zum Kennzeichnen eigener Projects, einfarbig
  und unverändert. In Version 16.42.0 fehlen unter anderem Microsoft, Windows, AWS, LinkedIn und OpenAI. Die Suche ist englisch.
- **Datenbank: ja**, aber nur an `projects`: Symbol, Balken an oder aus, acht statt sechs Farben mit Umstellung der alten Werte.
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

## Offen

Nur die Abnahme des Entwurfs durch den Nutzer, am PC und am echten iPhone.

## Fertig, wenn (Vorschlag)

Alle Ansichten am PC und am iPhone sehen aus wie das abgenommene Muster, jeder Ablauf aus M1 bis M7 funktioniert wie vorher, und ein
Wechsel von Color strength, Hell/Dunkel und Akzentfarbe wirkt sofort und bleibt nach dem Neuladen.

## Nicht in M8

- Freie Farbwahl und weitere Anpassungen (Entscheidung 6). Sie folgen danach als eigener Schritt.
- Neue Funktionen oder andere Wege durch die App, außer Symbol und `Show progress bar` am Project.

## Betroffene Vorgaben

Mit der Abnahme des Musters werden angepasst: `docs/design/DESIGN.md` (Charakter „dunkel“, Farbe nur als Punkt, Schriften, Ring und
Kreis), `GLOSSARY.md` (Color strength, Appearance, Accent color, Project-Symbol) und für das Widget `ios/Shared/Palette.swift`.
