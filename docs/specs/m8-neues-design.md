# Spec M8 · Neues Design

Entscheidungen des Nutzers vom 29.12.2026. **Stand: Aussehen abgenommen**, vierte Fassung des Entwurfs. Wie es
genau aussieht, steht in `docs/design/DESIGN.md`; hier steht, was entschieden ist und was die Technik leisten muss. Begriffe siehe
`GLOSSARY.md`.

## Problem

Taskroom wirkt dem Nutzer zu verschwommen: dunkle Flächen, die ineinander übergehen, kaum Symbole, kaum Farbe. Er will ein
Aussehen, das klarer ist und in dem jedes Ding sichtbar seinen Platz hat. Es geht um das Design, nicht nur um andere Farben.

## Lösung

Ein neues Aussehen für alle Ansichten am PC und am iPhone. Aufbau und Wege bleiben, wie sie sind.

**Vorlage:** das klickbare Muster auf Branch `muster/m8-design`, Ordner `docs/muster/m8-design/` (`index.html` oder die Bilder unter
`bilder/`, vorher die README lesen). Es entspricht dem Entwurf, den der Nutzer abgenommen hat
(<https://claude.ai/artifact/BLGbBjnE2zgxWLuNUcYYgU>, privat), mit neutralen Beispieldaten.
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
7. **Das Design bis M7 (Graphite) wird abgelöst** und bleibt nicht als Auswahl erhalten: Zwei verschiedene Formen kosten bei jeder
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
13. **Acht Project-Farben:** Blau, Grün und Violett bleiben, Bernstein erscheint als Gelb, Rosé als Pink, Türkis als Himmelblau. Neu sind
    Orange und Hellgrün. Freie Farben folgen nach M8.
14. **Areas haben keine Farbe mehr**, nur grauen Text. Farbe heißt immer: Project.
15. **„Overdue“ steht auf einer kleinen roten Fläche**, „Today“ bleibt nur Schrift in Akzentfarbe. Vorher waren Rot und Rostrot
    nebeneinander kaum zu unterscheiden.
16. **Fortschritt am Project** („3 of 7 done“ mit Balken) ist je Project abschaltbar (`Show progress bar`), zu Beginn überall an. Ohne
    ihn steht dort nur „4 open“. Grund: Ein Project wie „Haushalt“ wird nie fertig. Neben `App icon` (19) die einzige neue Funktion in M8.
17. **Das Widget zeigt nichts vom Project**, auch keine Farbe („alles andere cluttert“). Hell oder dunkel und Akzentfarbe übernimmt es
    aus der App, bei `System` folgt es dem iPhone. Die Auswahl Today oder Inbox bleibt.
18. **App-Symbol** (Nutzer 30.12.2026, ersetzt die Fassung vom 29.12.): drei kräftige Striche ohne Rahmen auf Weiß, der oberste in der
    Accent color (`docs/design/app-symbol-1024.png`, `app-symbol-blue-1024.png`), am iPhone und im Browser-Tab. Die Kennung in der App bekommt dieselbe Form.
    Nach der Abnahme ergänzt (Nutzer 31.12.2026): im Browser-Tab rund, am iPhone eine dunkle Fassung für beide Symbole (DESIGN.md 6).
19. **App-Symbol wählbar** (Nutzer 30.12.2026), nur in der iPhone-App: `App icon` in den Settings mit `Lines` (Vorgabe) und `T`
    (`docs/design/app-symbol-t-1024.png`). Zeigt sich auf dem echten iPhone, dass der Wechsel mit SideStore nicht geht, entfällt die Einstellung und es bleibt
    bei `Lines`. Safari und der Browser zeigen immer `Lines`.
    Nach der Abnahme ergänzt (Nutzer 31.12.2026): `App icon appearance` mit `Automatic` (Vorgabe) und `Always dark`, weil sein Home-Bildschirm
    Symbole nicht dunkel darstellt.

Im Entwurf gelöst und mit abgenommen:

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
- **Datenbank:** siehe „Datenmodell“.
- Jede Auswahl ist unabhängig: Hell/Dunkel, Akzentfarbe und Color strength sind getrennte Attribute am `html`-Element, wie heute
  Animation strength. Die Komponenten kennen die Auswahl nicht.
- **Eine Akzentfarbe ist ein einziger Ausgangswert** (die mitgelieferten: je einer für hell und dunkel, siehe „Bausteine der App“).
  Überfahren, gedrückt, weiche Fläche, Schrift in Akzentfarbe und Schrift auf Akzentfläche werden daraus berechnet, statt wie heute
  sieben Werte von Hand zu setzen. Dasselbe gilt für Project-Farben: aus einer Farbe entstehen Fläche, Linie und Schrift.
- **Lesbarkeit ist Teil der Berechnung.** Auch bei einer sehr hellen oder blassen eigenen Farbe bleibt Schrift lesbar (Kontrast
  mindestens 4,5 zu 1). Ein Test prüft das für viele Farben, nicht nur für die mitgelieferten.
- Form statt nur Farbe: Ecken, Linien, Schrift und Abstände stehen ebenfalls nur in `web/src/styles/tokens.css`. Was sich in seiner
  **Form** ändern soll (Kästchen, Fortschritt), ist ein eigener Baustein an genau einer Stelle.
- Der Wechsel wirkt sofort und ohne Aufblitzen des alten Designs beim Laden.

## Datenmodell (Vorgabe M8.1, Issue #95)

Verbindlich sind die Tests: am Server `server/m8_*_test.go`, dazu die Palette in `server/m2_env_test.go`; in der App die unter „Bausteine der App“. Am
Server gibt es keine Platzhalter, die Tests sprechen nur die HTTP-Schnittstelle an.

Nur `projects` ändert sich, und nur durch **Hinzufügen**. Kein vorhandener Wert wird umgeschrieben, damit ein Rückweg auf das Image von M6
jederzeit möglich bleibt (`scripts/ci/image-umstieg.sh` prüft das).

| Feld | Art | Bedeutung |
|---|---|---|
| `color` | Auswahl, wie bisher | dazu `orange` und `lime`. `amber`, `rose` und `teal` behalten ihren gespeicherten Namen und heißen in der Oberfläche `Yellow`, `Pink` und `Sky` |
| `symbol` | Text, darf leer sein | leer = Ordner. Sonst `lucide:<name>` oder `logo:<name>`, nur Kleinbuchstaben, Ziffern und Bindestrich, zusammen höchstens 80 Zeichen. Alles andere lehnt der Server ab. Er prüft die Form, nicht ob es das Symbol gibt |
| `hide_progress` | Ja/Nein, Vorgabe Nein | Ja = `Show progress bar` ist aus. So herum, damit vorhandene und mit dem alten Image angelegte Projects den Balken haben |

- Die Migration ist eine **neue Datei**. `orange` und `lime` stehen am Ende der Palette: Ohne Angabe vergibt der Server weiter die nächste Farbe,
  nach `teal` kommt also `orange`, nach `lime` wieder `blue`. Nach einem Rückweg auf M6 hat ein solches Project keinen sichtbaren Farbpunkt.
  Daten gehen dabei nicht verloren.
- „3 of 7 done“ zählt die Tasks des Project, die nicht im Trash liegen: erledigte von allen. Dafür braucht die App auch ältere erledigte Tasks, die
  nicht im Workset sind. Der Server liefert deshalb **die Zahl** je Project, nicht die Tasks. Nichts davon wird gespeichert.
- **`GET /api/taskroom/project-progress`** antwortet `{"projects": [{"id", "done", "total"}, …]}`: jedes eigene Project genau einmal, auch leere und solche
  ohne Balken, in beliebiger Reihenfolge. „4 open“ ist `total` minus `done`, Waiting, Snoozed und Blocked zählen also mit. Ohne gültige Anmeldung 401, nie eine
  leere Liste. Die Antwort wird nirgends zwischengespeichert (`no-store`).
- Eigene Farben nach M8 kommen als zusätzliches Feld dazu, `color` bleibt.

### Bausteine der App

**Namen, Signaturen und die Regeln in ihren Kommentaren gehören zur Vorgabe.** Seit M8.6 sind alle umgesetzt.

| Datei | Was sie festlegt | Issue |
|---|---|---|
| `web/src/styles/colorRoles.ts` | Alle Rollen aus einer Grundfarbe, `accentRoles` und `projectRoles`, dazu die Grundfarben der mitgelieferten Farben | M8.3 |
| `web/src/app/colorStrength.ts`, `accentColor.ts`, `appearance.ts` | Lesen, anzeigen, wählen wie `animationStrength.ts`. Attribute `data-color-strength`, `data-accent-color`, `data-appearance` am `html`-Element, gespeichert unter `taskroom.colorStrength`, `taskroom.accentColor`, `taskroom.appearance` | M8.3 |
| `web/src/app/dueText.ts` | `Wed 30.12.`, `Today`, `Overdue 28.12.` | M8.4 |
| `web/src/components/ProgressBar.tsx` | Der Balken für Zeilen, Checklist, Cards und Projects | M8.4 |
| `web/src/lib/projectSymbol.ts` | Welches Symbol zu zeichnen ist, im Zweifel der Ordner | M8.6 |

- **`data-appearance` ist immer `light` oder `dark`**, nie `system`: Die Styles kennen nur diese zwei.
- **Farben:** Die mitgelieferten haben je eine Grundfarbe für hell und dunkel. Aus dem hellen Balken lässt sich der dunkle nicht so berechnen, dass er dem
  abgenommenen Aussehen entspricht (Lime und Pink lägen sichtbar daneben). Eine frei gewählte Farbe nach M8 ist eine einzige und gilt für beide; die Tests prüfen
  jede ihrer mehreren hundert Grundfarben deshalb hell und dunkel.
- **Lesbar heißt:** Eine gut lesbare Grundfarbe bleibt unverändert, eine schlecht lesbare wird nur so weit heller oder dunkler wie nötig. Der Farbton bleibt, Grau
  bleibt grau.
- Der Kontrast eines Balkens zählt nicht für den kurzen Moment, in dem seine Zeile gedrückt ist: Dort verfehlen ihn schon fünf der abgenommenen Farben.
- Die Farbtests kennen die Flächen ohne Farbe aus DESIGN.md 2.2 als feste Werte. M8.3 ergänzt einen Vergleich mit `tokens.css`, damit beide nicht auseinanderlaufen.

## Fertig, wenn

Alle Ansichten am PC und am iPhone sehen aus wie das abgenommene Muster, jeder Ablauf aus M1 bis M7 funktioniert wie vorher, und ein
Wechsel von Color strength, Hell/Dunkel und Akzentfarbe wirkt sofort und bleibt nach dem Neuladen. Das Widget übernimmt Hell/Dunkel und
Akzentfarbe aus der App.

## Nicht in M8

- Freie Farbwahl und weitere Anpassungen (Entscheidung 6). Sie folgen danach als eigener Schritt.
- Neue Funktionen oder andere Wege durch die App, außer Symbol und `Show progress bar` am Project sowie `App icon` in der iPhone-App (Entscheidung 19).
