# Design von Taskroom (Vorgabe für Codex und Claude)

Stand: 29.12.2026, gilt ab M8. Dieses Dokument sagt, **wie Taskroom aussieht und sich anfühlt**. Wer eine Oberfläche baut, liest es
vorher ganz. Bis M7 galt das dunkle Design „Graphite“; es ist abgelöst ([Spec M8](../specs/m8-neues-design.md)). Aufbau und Wege durch
die App sind geblieben.

**Vorlage ist das klickbare Muster:** Branch `muster/m8-design`, Ordner `docs/muster/m8-design/`. `index.html` im Browser öffnen oder die Bilder
unter `bilder/` ansehen, vorher die README lesen. Vom Nutzer abgenommen am 29.12.2026. Der Code dort ist Wegwerf-Code: ansehen und messen,
nicht übernehmen.

## 0 · Was gilt, wenn sich etwas widerspricht

1. Spec des Meilensteins (`docs/specs/`), `GLOSSARY.md`, ADRs – **was** gebaut wird.
2. **Dieses Dokument** – **wie** es aussieht.
3. Das Muster zu M8 – Maße, Abstände, Gefühl.
4. Die App selbst – **was sie kann**. Das Muster zeigt nicht jede Funktion. Es fällt nichts weg, nur weil es dort fehlt.

Die Bilder und die Demo in `docs/konzept/` sowie das Muster zu M6 zeigen das alte Aussehen und sind nur noch Geschichte. Fehlt hier etwas, das man
zum Bauen braucht: **im Issue fragen, nicht erfinden.**

## 1 · Charakter

Klar, hell, aufgeräumt. Jedes Ding hat sichtbar seinen Platz: weiße Flächen, feine Linien, runde Ecken, kräftige Schrift. Farbe gehört den
Projects und sagt immer, **wozu** etwas gehört. Der Akzent sagt, **was man tun kann**.

Leitfrage bei jeder Entscheidung: **Wird es dadurch leichter, eine Aufgabe zu erfassen, wiederzufinden oder abzuhaken?** Wenn nicht, weglassen.

Fünf Regeln, die immer gelten:

- **Kein fester Wert im Code.** Farben, Abstände, Radien, Größen, Schriften, Schatten und Ebenen nur über die Design-Werte in
  `web/src/styles/tokens.css` (`var(--…)`); Akzent und Project-Farben berechnet `colorRoles.ts` (2.5). Fehlt ein Wert: neuen Design-Wert anlegen (sprechender Name, im PR erwähnt), nie eine Zahl in die
  Komponente.
- **Kein Text im Code.** Alles aus `web/src/i18n/en.ts`.
- **Keine toten Knöpfe.** Was im Meilenstein nicht funktioniert, ist nicht zu sehen.
- **Wenig auf einmal.** Eine einfache Aufgabe zeigt fast nur ihren Titel. Leere Felder und Abschnitte gibt es nicht.
- **Austauschbar bleiben.** Komponenten kennen weder hell noch dunkel, weder die Akzentfarbe noch die Color strength. Sie benutzen Rollen
  (`--accent`, `--project-surface` …); was dahinter steht, entscheiden nur die Styles.

## 2 · Farbe

### 2.1 Was der Nutzer wählt

Alles steht in den **Settings**, gilt **je Gerät**, wirkt sofort und bleibt nach dem Neuladen. Jede Wahl ist ein eigenes Attribut am
`html`-Element, wie Animation strength. Beim Laden blitzt nie ein anderes Aussehen auf.

| Einstellung | Werte | Vorgabe |
|---|---|---|
| **Color strength** | `Subtle`, `Normal`, `Strong` | `Normal` |
| **Appearance** | `Light`, `Dark`, `System` (folgt dem Gerät, auch wenn es sich im Betrieb ändert) | `Light` |
| **Accent color** | `Rust`, `Blue` | `Rust` |
| **Column style** (nur am PC) | `Panels`, `Lines` | `Panels` |
| **Animation strength** | `Subtle`, `Normal`, `Strong` | `Normal` |
| **App icon** (nur in der iPhone-App) | `Lines`, `T` | `Lines` |
| **App icon appearance** (nur in der iPhone-App) | `Automatic`, `Always dark` | `Automatic` |

**App icon** und **App icon appearance** sind die Ausnahme von „eigenes Attribut“: Das Symbol setzt iOS, die App fragt es dort ab. Seine Farbe folgt der Accent color; die Vorschau in den Settings ist deshalb die einzige Stelle, an der eine Komponente die Accent color kennt. Im Browser und am PC gibt es die Einstellung nicht.

### 2.2 Flächen, Linien, Text

| Design-Wert | Hell | Dunkel | Wofür |
|---|---|---|---|
| `--surface-sunken`, `--surface` | `#FFFFFF` | `#161616` | Seitenleiste und Hauptfläche. Zwischen ihnen trennt nur die Linie `--line` |
| `--surface-raised` | `#FFFFFF` | `#212121` | Inspector, Menüs, Sheets, Dialoge, Toast, weiße Karte in farbigen Blöcken, Kästchen |
| `--surface-hover` | `#F7F5F3` | `#1E1D1C` | Knopf oder Zeile unter dem Mauszeiger, neutraler Block bei `Subtle` |
| `--surface-active` | `#F1EFEC` | `#2A2927` | Gewählte Zeile ohne Project, Anzahl hinter Überschriften |
| `--surface-pressed` | `#E8E5E1` | `#353331` | Gedrückt |
| `--line` | `#EBEAE8` | `#2B2A29` | Trennlinien |
| `--line-strong` | `#DAD8D5` | `#403E3C` | Rahmen von Knöpfen, Feldern, Inspector, Menüs, Pillen |
| `--ink` | `#1F1F1F` | `#EEEDEB` | Titel, Werte, Navigation |
| `--ink-secondary` | `#575757` | `#B9B6B2` | Beschriftungen, Anzahlen, Datum, Hinweise |
| `--ink-muted` | `#686868` | `#A09D99` | Platzhalter, leere Sterne, leise Symbole |
| `--ink-faint` | `#9A9793` | `#6B6865` | **nur** Deaktiviertes |
| `--scrim` | `rgb(24 20 18 / 38%)` | `rgb(0 0 0 / 60%)` | Abdunklung hinter Dialog und Sheet |
| `--danger` | `#BC2F38` | `#F2898E` | Löschen, Fehler, Overdue |
| `--danger-soft` | `#FBE4E4` | `#472529` | Fläche hinter Overdue und am bestätigenden Löschknopf |

**Schatten nur** an dem, was über etwas anderem liegt: Menü, Toast, Action bar, runder Knopf, Dialog, gezogene Karte. Der Inspector hat nur einen Rahmen.
Keine Verläufe, kein Glas, keine Unschärfe.

### 2.3 Akzent

| Design-Wert | Rust hell | Rust dunkel | Blue hell | Blue dunkel | Wofür |
|---|---|---|---|---|---|
| `--accent` | `#B4522B` | `#DD7E53` | `#2A5FCB` | `#82A8F5` | Hauptknopf, runder Knopf, gesetzter Haken und Stern, Kennung, Feld mit Fokus |
| `--accent-soft` | `#F6E7DF` | `#3A2820` | `#E3EAFB` | `#222E48` | Gewählt in Navigation, Area filter, Reitern und Settings; gesperrter Hauptknopf |
| `--accent-text` | `#9A421F` | `#F0A57F` | `#254FAE` | `#A9C3FA` | „Today“, `Undo`, `Try again` im Toast, Schrift auf `--accent-soft` |
| `--on-accent` | `#FFFFFF` | `#1D0F08` | `#FFFFFF` | `#0B1730` | Schrift und Haken auf `--accent` |

- Höchstens **ein** Hauptknopf je Fläche. `New task` in der Seitenleiste zählt als eigene Fläche.
- **Overdue und Today nie verwechselbar:** „Overdue“ steht immer auf der Fläche `--danger-soft`, „Today“ ist nur Schrift in `--accent-text`. So bleibt
  der Unterschied auch bei jeder späteren Akzentfarbe.

### 2.4 Project-Farben

Acht Farben. Jede hat drei Rollen. Der Name im Code und in der Datenbank steht links, in Klammern die Beschriftung, wo sie abweicht: `teal`, `amber` und
`rose` gab es schon vor M8, ihre gespeicherten Namen bleiben.

| Farbe | Fläche hell / dunkel | Schrift hell / dunkel | Balken hell / dunkel |
|---|---|---|---|
| `blue` | `#E3EAFB` / `#222D47` | `#254FAE` / `#AEC5FA` | `#2F62D3` / `#6F98F2` |
| `violet` | `#EFE7FD` / `#2F2845` | `#6A3DBC` / `#D0BBF9` | `#7F50D2` / `#A680EC` |
| `teal` (Sky) | `#E7F4FD` / `#1C3341` | `#1B6795` / `#A0D3F2` | `#3591D0` / `#5FB1E2` |
| `green` | `#DFF6E8` / `#1C3729` | `#1A7045` / `#98E0B6` | `#269C5F` / `#3DB978` |
| `lime` | `#EAF8E3` / `#293822` | `#43711C` / `#BBE19D` | `#5F9B39` / `#87C760` |
| `amber` (Yellow) | `#FBF4DA` / `#38311A` | `#785A00` / `#E8CC6C` | `#A9870F` / `#D3A913` |
| `orange` | `#FCEBDC` / `#402C1C` | `#97490C` / `#F5BC88` | `#C8711D` / `#E28D3D` |
| `rose` (Pink) | `#FBE6EF` / `#3E2531` | `#A53465` / `#F4AECA` | `#CB4682` / `#DD6099` |

- `--project-surface`: Block um Checklist, Projects und Spalten, geöffnete Zeile. `--project-text`: Symbol, Project-Name, Rand des Kästchens.
  `--project-bar`: Fortschrittsbalken, Ring um das Symbol, Rand der geöffneten Karte, Farbpunkt in der Auswahl.
- Ein Element bekommt seine Project-Farbe über **ein** Attribut; alles darin benutzt nur die drei Rollen. Ohne Project gelten neutrale Werte
  (`--surface-active`, `--ink-secondary`, `--ink-muted`).
- Sie zeigen **nur Zugehörigkeit**, nie Dringlichkeit oder Zustand.
- **Areas haben keine Farbe.** Sie stehen als Text in `--ink-secondary`.

**Color strength** ändert nur, wie weit die Farbe reicht:

| Stufe | Aufgabenzeile | Blöcke (Checklist, Projects, Spalten) |
|---|---|---|
| `Subtle` | nur das Symbol farbig; geöffnete Zeile `--surface-active` | `--surface-hover`; Symbol und Balken bleiben farbig |
| `Normal` | Symbol, Name und Rand des Kästchens farbig; nur die geöffnete Zeile hat Fläche | `--project-surface` |
| `Strong` | jede Zeile auf `--project-surface`; geöffnet zusätzlich Rand 1,5 px in `--project-bar` | wie `Normal` |

### 2.5 Eine Farbe, alle Töne

Akzent und Project-Farben werden **aus je einer Grundfarbe berechnet** (dem Wert unter `--accent` bzw. Balken), getrennt für hell und dunkel. Die Tabellen
oben sind das Ziel der Rechnung für die mitgelieferten Farben; Abweichungen dürfen mit bloßem Auge nicht auffallen. Damit braucht die freie Farbwahl
nach M8 keinen Umbau.

Die Rechnung und die Grundfarben stehen in `web/src/styles/colorRoles.ts`, neben `tokens.css` die einzige Stelle mit Farbwerten. Mitgelieferte Farben haben je eine
Grundfarbe für hell und dunkel. Zum Akzent gehören auch die Töne für überfahren und gedrückt; sie stehen in keiner Tabelle, müssen aber zu sehen sein.

**Lesbarkeit ist Teil der Rechnung,** auch für sehr helle, blasse oder dunkle Grundfarben: Schrift gegen jede Fläche, auf der sie stehen kann,
mindestens 4,5 zu 1; Balken, Ringe und Ränder von Bedienelementen mindestens 3 zu 1. Einzige Ausnahme: der kurze
Moment, in dem eine Zeile gedrückt ist (`--surface-pressed`). Dort lägen fünf der hellen Balken oben knapp unter 3 zu 1; Schrift bleibt auch dann lesbar.
Die Prüfungen dazu dürfen nicht abgeschwächt werden.

## 3 · Schrift

**Inter** (`--font-sans`) für alles, auch im Widget. Selbst ausgeliefert, nie von fremden Servern. Instrument Sans und Literata entfallen.

| Stufe | PC | iPhone | Gewicht | Wofür |
|---|---|---|---|---|
| task-title | 28/36 | 26/36 | 600 | Titel in der Task view (neben dem Board 22/36) |
| title | 24/32 | 24/32 | 600 | Überschrift einer Ansicht, Project-Name in der Project view |
| section | 16/24 | 17/24 | 600 | Area-Überschrift in Projects, Name auf dem Project-Block (Checklist und Context 15/22) |
| ui | 14/20 | 16/22 | 400, Titel und Knöpfe 500 | Zeilen, Knöpfe, Menüs, Eingaben, Werte |
| note | 15/23 | 16/24 | 400 | Note |
| meta | 13/18 | 14/20 | 400 | zweite Zeile, Datum, Pillen, Reiter, Beschriftungen in Dialogen |

- Zahlen, Anzahlen und Datumsangaben mit `font-variant-numeric: tabular-nums`.
- Keine Großbuchstaben-Überschriften, keine Kursive zur Betonung.
- Eingabefelder am iPhone mindestens `--text-input-touch-size` (16), sonst zoomt iOS hinein.

## 4 · Abstände, Größen, Ecken

Maße aus dem Muster. Wo sie nicht im 4-px-Raster liegen, gilt das Muster.

| Was | PC | iPhone |
|---|---|---|
| Aufgabenzeile | 54 mit zweiter Zeile, Ecken 10, Abstand zur nächsten 2 | 64, Ecken 12 |
| Zeile in der Project-Liste | mindestens 40 | mindestens 48 |
| Kästchen | 17, Ecken 5, Rand 1,5 | 20, Ecken 5, Rand 1,5 |
| Hauptknopf, zweitrangiger Knopf | 36, Ecken 8 | 48 bis 52, Ecken 14 (in Listen 44) |
| Suchfeld, Navigation | 36, Ecken 8 | 44 bzw. 48, Ecken 10 |
| Feld im Dialog | 46, Ecken 10 | 52, Ecken 10 |
| Reiter, Area filter, Auswahl in Settings | 28, ganz rund | 34 sichtbar, Trefferfläche 44 |
| Symbol-Knopf | 32, Ecken 8 | 44, Ecken 8 |
| Farbiger Block | Ecken 18, Rand innen 8, weiße Karte darin Ecken 10 | gleich |
| Fortschrittsbalken | 3 hoch, Abstand der Abschnitte 3 | gleich |
| Kreis mit Symbol (Project) | 44 auf dem Block, 52 in der Project view, Ring 1,5 | gleich |
| Karte auf dem Board | Ecken 10 | gleich |
| Menü / Dialog / Inspector | Ecken 12 / 16 / 16 | Sheet: oben Ecken 20 |

- **Breiten:** Seitenleiste 328, Inspector 304, Text der Task view höchstens 680, Task neben dem Board 372, Spalte 224 bis 320 (füllt den Platz), Listen höchstens 720,
  Werkzeug-Ansichten höchstens 640, Menü 220, Dialog 480.
- Am iPhone (unter 900 px) hat jede antippbare Fläche mindestens 44 px.
- Verschachtelt gilt: innen kleinere Ecken als außen.

## 5 · Zustände und Bewegung

| Zustand | Aussehen |
|---|---|
| Überfahren | Fläche `--surface-hover`, Text wird `--ink` |
| Zeile überfahren | statt der Fläche ein Rahmen 1 px in `--line-strong`, damit die Project-Farbe bleibt |
| Gewählt in Navigation, Area filter, Reitern, Settings | Fläche `--accent-soft`, Schrift `--ink`, Gewicht 500; das Symbol der Navigation in `--accent` |
| Geöffnete Task in einer Liste | nach Color strength (2.4). **Kein** farbiger Balken am Rand |
| Tastatur-Fokus | Umriss `--focus-ring-width` in `--focus-ring` (= `--accent`), 1 bis 2 px Abstand, an allem, was man anklicken kann |
| Deaktiviert | `--ink-faint`, Rahmen `--line`, kein Überfahren (möglichst gar nicht zeigen, s. „keine toten Knöpfe“) |
| Erledigt (in Listen) | Kästchen gefüllt in `--accent` mit Haken in `--on-accent`, Titel `--ink-secondary` und durchgestrichen |

Bewegung nur als Rückmeldung: Farbwechsel in `--duration-fast`, Menüs und Sheets kurz ein-/ausblenden, Drücken
darf leicht verkleinern. Nichts pulsiert, nichts springt. Bei „weniger Bewegung“ im System keine Übergänge.

### 5.1 Rückmeldung beim Bedienen (seit #64)

**M8 ändert daran nichts.** Der Haken zeichnet sich jetzt im Kästchen statt im Kreis.

Entschieden vom Nutzer am 24.12.2026 am klickbaren Muster (Branch `muster/64-bedienungsfeedback`, Ordner
`docs/muster/64-bedienungsfeedback/`): Stufe B. Die Stärke ist in den **Settings** wählbar.

| Stufe | Im Muster | Verhalten |
|---|---|---|
| `Subtle` | A | Gedrücktes leuchtet auf, Menüs, Sheets, Toast und Zeilen blenden ein und aus. Nichts bewegt sich |
| `Normal` (Vorgabe) | B | dazu geben Knöpfe nach, der Haken zeichnet sich in `--accent`, die Zeile klappt zu, Sheets und Toast gleiten |
| `Strong` | C | alles federt nach. Nur hier darf etwas springen |

- **Jede Stufe hat einen Gedrückt-Zustand**, am iPhone wie am PC. Eine Stufe „aus“ gibt es nicht. Beim Scrollen
  blitzt nichts auf, und am iPhone bleibt der Zustand „überfahren“ nach dem Antippen nicht stehen.
- **Die Aktion wartet nie auf die Bewegung.** Speichern, Zähler und Toast kommen sofort; mehrere Tasks direkt
  nacheinander abhaken und `Undo` mitten in der Bewegung gehen in jeder Stufe.
- Bewegung nur als Antwort auf eine eigene Aktion, nie beim Laden oder bei Änderungen von einem anderen Gerät.
- „Weniger Bewegung“ im System geht jeder Stufe vor: dann bleibt nur der Farbwechsel.
- Dauern, Kurven und Verkleinerung je Stufe als Design-Werte in `tokens.css`. Die Komponenten kennen die Stufen nicht.
  Richtwerte sind die des Musters; bei `Normal` dauert das Erledigen einer Zeile zusammen höchstens 0,6 Sekunden.

**So bekommt ein neues Element seine Rückmeldung** (ab M6 für Boards):

- **Drücken** gilt von selbst für jeden Knopf und Link (`data-pressed`, `web/src/app/pressFeedback.ts`). Breite Elemente
  kommen in `app.css` in die Liste mit `--press-scale-row`, sonst geben sie zu stark nach.
- **Überfahren** immer in `@media (hover: hover)`, sonst bleibt es am iPhone hängen.
- **Listen von Tasks** über `TaskList`: Zeilen bewegen sich nur bei eigenen Aktionen, jede Task hat höchstens eine Zeile.
- **Aufgehendes und Zugehendes** (Menü, Sheet, Dialog) über `Menu` bzw. `DialogShell`; Neues mit `useLeaveMotion`.
  Beim Schließen ist es für die App sofort weg, nur ein unbedienbares Bild blendet noch aus.
  Beim Wegwischen eines Sheets (#138) beginnt dieses Bild dort, wo der Finger loslässt. Das Sheet folgt
  dem Finger in jeder Stufe. Bei zu kurzem Ziehen kehrt es zurück, bei „weniger Bewegung“ sofort.
  Bei `Subtle` blendet das weggewischte Sheet an der Stelle des Loslassens aus.
- **Meldungen übereinander** (Toast, #138) über `useStackMotion`: Jede geht an ihrem Platz hinaus, die darüber gleiten nach unten, bei einer neuen
  nach oben. Bei `Subtle` blenden sie nur, die übrigen stehen sofort an ihrem neuen Platz.
- Eine neue Bewegung braucht Design-Werte für alle drei Stufen; „weniger Bewegung“ schaltet sie von selbst ab.

### 5.2 Knopf `Complete` in der geöffneten Task (ab M9)

Vorlage: `docs/design/m9/complete.html`, Einzelbilder in `complete.png`. Vom Nutzer gewählt am 31.12.2026: Aus dem Knopf wird ein Haken. Vorlage in dieser Fassung
am selben Tag freigegeben.

- **Der Knopf behält Platz, Größe und Farbe.** Er schrumpft nicht zum Kreis: Neben `Move` und `Context` entstünde ein Loch.
- **Ablauf bei `Normal`:** Die Beschriftung blendet nach oben aus (110 ms). Der Haken zeichnet sich ab 90 ms in 240 ms, federt ab 300 ms einmal leicht nach und
  steht bis 640 ms. Erst dann wechselt die Ansicht. Der Knopf ist nie leer, und zwischen zwei Tasks ist nie alles leer.
- **Haken genau in der Mitte,** in `--on-accent`, 22 groß, Strich 2,75. Mit einem Bild in dreifacher Größe nachmessen, nicht schätzen.
- **`Subtle`:** Der Haken blendet ein, nichts bewegt sich. **`Strong`:** federt deutlicher nach. „Weniger Bewegung“: Der Haken steht sofort da. Die Ansicht
  wechselt in jeder Stufe spätestens nach 0,8 Sekunden.
- Gilt für Inspector, Action bar und die Task neben dem Board. **Nicht** für das Kästchen in Listen, Cards und die Checklist: Dort bleibt es bei 5.1.

**Settings:** Ansicht aus dem App menu, aufgebaut wie Trash. Oben der Satz `These settings apply to this device`. Je Einstellung ein Abschnitt
zwischen Linien: Name (15/22, 600), darunter die Wahl als Schaltflächen in einer Reihe. Reihenfolge wie in 2.1. Unter Color strength steht
`How much of a task shows its project color`, am iPhone dazu zwei Beispielzeilen, die sofort mitgehen.
Bei App icon zeigt jede Schaltfläche das kleine Symbol vor dem Namen.

## 6 · Symbole

- Linien-Symbole im Lucide-Stil, `--size-icon` (16), Strich `--size-icon-stroke` (1,7), Farbe aus der Textrolle.
  Neue Symbole kommen in `web/src/components/Icon.tsx` (Lucide-Zeichnung übernehmen, ISC-Lizenz).
- Abweichende Größen, je ein Design-Wert: `…` 18, Stern 16 (iPhone 18), Navigation und Menüs am iPhone 18, Zurück am iPhone 22, `plus` im runden Knopf 24, in der
  Symbolauswahl 20 (iPhone 22), Haken im Kästchen 11 (iPhone 14), in der Statuspille 13, kleine Pfeile an `Move` und Due date 14.
- `Restore` und Progress updates haben kein Symbol, wie im Muster.
- Keine Emojis.

| Bedeutung | Symbol (Lucide-Name) |
|---|---|
| Inbox | `inbox` |
| Projects | `folder` |
| TEPs (ab M9) | `calendar-check` |
| List · Board · Timeline · Matrix (Reiter, ab M10) | `list` · `square-kanban` · `chart-gantt` · `grid-2x2` |
| Due date in der Timeline (ab M10) | `flag` |
| Search | `search` |
| Today mark | `star` (Umriss) / gefüllt in `--accent` |
| Kästchen offen / erledigt | eigener Baustein, kein Symbol (8.2) |
| Zustand Open / In progress / Done | `circle` / Kreis mit halb gefüllter Mitte / `circle-check` |
| Move | Text + `chevron-down` |
| Waiting | `hourglass` |
| Blocked (ab M5) | `ban` |
| Snoozed | `clock` |
| Back to inbox | `undo-2` |
| Mehr | `ellipsis` |
| Zurück (iPhone) | `chevron-left` |
| Trash | `trash-2` |

**Zeichen von Taskroom** (Nutzer 30.12.2026, ersetzt den Rahmen mit drei Strichen): drei kräftige, gefüllte Striche ohne Rahmen, der unterste kürzer,
der oberste farbig. Form in `docs/design/app-symbol.svg`.

- **App-Symbol** (Home-Bildschirm, Browser): auf Weiß, der oberste Strich in der **Accent color** (Nutzer 30.12.2026), im hellen Ton: `Rust` `#B4522B`,
  `Blue` `#2A5FCB`. Die anderen `#1F1F1F`. Unabhängig von Appearance. Vorlagen: `docs/design/app-symbol-1024.png` und `docs/design/app-symbol-blue-1024.png`.
  - In der iPhone-App wechselt das Symbol mit der Accent color. iOS bestätigt jeden Wechsel mit einem eigenen Hinweis.
  - **Dunkle Fassung** (Nutzer 31.12.2026), nur in der iPhone-App: Stellt der Home-Bildschirm Symbole dunkel dar, sind die Striche weiß und der
    oberste behält die Accent color im dunklen Ton: `Rust` `#DD7E53`, `Blue` `#82A8F5`. Der Hintergrund der Datei ist durchsichtig, iOS legt denselben
    fast schwarzen Grund darunter wie bei anderen Apps. Gilt genauso für das „T“. Vorlagen: `docs/design/app-symbol*-dark-1024.png`. Unabhängig
    von Appearance.
  - **`App icon appearance`** (Nutzer 31.12.2026), nur in der iPhone-App, unter `App icon`: `Automatic` (Vorgabe) überlässt hell oder dunkel dem
    Home-Bildschirm, `Always dark` zeigt immer die dunkle Fassung. Dafür liegt der dunkle Grund als Verlauf `#1F1F1F` bis `#0E0E0E` im Symbol. Die Vorschau bei
    `App icon` ist bei `Always dark` dunkel, sonst hell.
  - Im Browser wechselt das Symbol im Tab. Dort steht es auf einem **weißen Kreis** statt auf einem Quadrat (Nutzer 31.12.2026), Rest durchsichtig.
    Vorlagen: `docs/design/tab-symbol.svg` und `docs/design/tab-symbol-blue.svg`. Ein Lesezeichen auf dem Home-Bildschirm und eine aus dem Browser installierte App bleiben rostrot, weil deren
    Symbol beim Anlegen feststeht.
- **Kennung** in der App: dieselbe Form, oberster Strich `--accent`, die anderen `--ink`, Größe 20.
- **Zweites App-Symbol „T“**, nur in der iPhone-App wählbar (2.1): ein Kästchen und ein Balken bilden ein T, dieselben Farben auf Weiß, das
  Kästchen in der Accent color. Vorlagen `docs/design/app-symbol-t-1024.png` und `docs/design/app-symbol-t-blue-1024.png`. Die Kennung in der App ändert sich dadurch nicht.

### 6.1 Symbole der Projects (ab M8)

- Vorrat: die ganze Sammlung **Lucide** und die Firmenlogos aus **Simple Icons**. Ohne Wahl gilt `folder`.
- Farbe immer aus `--project-text`, Logos einfarbig und unverändert in der Form. Größen: 14 in der zweiten Zeile, 16 in Menüs und Breadcrumb, 19 im
  Kreis auf dem Block, 23 im Kreis der Project view.
- **Auswahl** im Fenster `New project` / `Edit project`: Suchfeld `Search symbols and logos`, darunter ein Raster (34 am PC, 48 am iPhone) mit etwa 45
  gängigen Symbolen, das gewählte zuerst. Beim Suchen stehen die Treffer in zwei Gruppen: Symbole ohne Überschrift, dann `Logos` mit Namen
  daneben. Treffer im Namen stehen vor Treffern in den Stichwörtern. Nichts gefunden: `No symbols found`. Gewählt = `--project-surface` mit
  `--project-text`. Das Raster scrollt für sich, das Fenster ändert seine Höhe nicht.
- Der ganze Vorrat lädt erst beim Öffnen des Fensters. Solange er lädt oder nicht lädt, bleiben die gängigen Symbole wählbar. Die Suche sagt dann `Loading…` bzw.
  `Couldn't load all symbols` mit `Try again`, nie `No symbols found`.

## 7 · Sprache in der Oberfläche

- Englisch, Satzanfang groß, sonst klein („Back to inbox“, nie „Back To Inbox“).
- Knöpfe sind Verben und sagen, was passiert. Dieselbe Aktion heißt überall gleich – genau wie im Glossar.
- Keine Ausrufezeichen, kein Punkt am Ende kurzer Texte. Fehlermeldungen sagen, was zu tun ist.
- Datum deutsch: `15.12.2026`, Uhrzeit 24 Stunden, Woche ab Montag. In Listen kurz mit englischem Wochentag: `Wed 30.12.`,
  in Details und Auswahl voll: `30.12.2026`.
- **Jahr nur, wenn es nicht das aktuelle ist** (ab M10, Nutzer 01.01.2027): `Sat 01.01.2028`, `Overdue 27.11.2025`, `until 15.03.`. Gilt für Listen, Karten, Timeline und
  Meldungen. Details, Auswahl, All done und Trash zeigen immer das volle Datum. Bei zwei Tagen steht es nur am Ende:
  `28.12. – 24.01.`, `28.12. – 24.01.2027`. Erst ab einem Jahr Länge auch am Beginn.

Übersetzung der Vorlagenbilder (links Vorlage, rechts was gebaut wird):

| Vorlage (deutsch) | Taskroom |
|---|---|
| Neue Aufgabe | New task |
| Aufgaben suchen | Search tasks |
| Inbox · Projekte | Inbox · Projects |
| Alle · Arbeit · Privat · Eigene | All · Work · Personal · Side projects |
| Kontext | Context |
| Offen · In Bearbeitung | Open · In progress |
| Heute (Stern) | Today mark – Knopf beschriftet `Today` |
| Erledigen | Complete |
| Verschieben | Move |
| Wartet · Zurückgestellt · Erledigt | Waiting · Snoozed · Done |
| Notiz · Unteraufgaben | Note · Checklist (Links „+ Note“, „+ Checklist“) |
| Zwischenstände | Progress updates |
| Details · Termin | Details · Due date (`Today` · `Tomorrow` · `Pick date` · `Remove`) |
| fällig / überfällig | Wed 30.12. · Today · Overdue 28.12. |

## 8 · Aufbau am PC (ab 900 px Breite)

Zwei Spalten: Seitenleiste links (`--width-sidebar`), rechts die Hauptfläche, dazwischen nur die Linie `--line`. Bilder: `pc-01` bis `pc-23`.

### 8.1 Seitenleiste – Reihenfolge von oben nach unten

1. **Kopf:** Kennung (Abschnitt 6) + „Taskroom“ (16, 600) + `chevron-down`; ein Klick öffnet das **App menu** (All done, Trash,
   Settings, Sign out).
2. **New task**: Hauptknopf über die ganze Breite mit `plus`. Die Taste `N` gilt weiter, ein Tastenhinweis steht nicht mehr da.
3. **Search tasks**: Feld über die ganze Breite, Symbol `search` links, Rahmen `--line-strong`, beim Tippen rechts `x`.
4. **Navigation:** `Inbox`, `Projects` und `TEPs` (ab M9), je eine Zeile mit Symbol, Name und Anzahl rechts. Bei `TEPs` ist es die Zahl der heute noch
   offenen, bei 0 steht keine.
5. **Area filter:** `All · Work · Personal · Side projects` in einer Reihe, ohne Farbpunkt.
6. **Inbox-Liste:** flach, ohne Überschriften nach Area oder Project (Spec M2). Oben, was zuletzt in die Inbox kam.
7. **Gruppen** unter einer Trennlinie, zu Beginn zugeklappt: `Blocked`, `Waiting`, `Snoozed`, `Done` – je Pfeil, Name, Anzahl rechts. Aufgeklappt zeigen
   sie Zeilen wie die Inbox. Leere Gruppen fehlen.

Solange etwas im Suchfeld steht, **ersetzt die Trefferliste** die Punkte 6 und 7. `Esc` oder ein leeres Feld bringt sie zurück.

### 8.2 Aufgabenzeile

**In der Seitenleiste** (Inbox, Gruppen, Treffer) zwei Zeilen, damit der Titel die ganze Breite hat:

```
[ ]  Titel der Aufgabe ……………………………………………………………  [☆]
     ⌂ Project-Name  ▬▬▭▭  ◐ ………………  Wed 30.12.
```

- **Kästchen links** (`TaskCheck`, ein Baustein an einer Stelle): Rand in `--project-text`, bei `Subtle` `--ink-muted`, ohne Project `--ink-secondary`; innen
  `--surface-raised`. Ein Klick erledigt die ganze Task. Eigene Trefferfläche, öffnet nicht die Task.
- **Titel:** eine Zeile, abgeschnitten mit „…“, `--ink`, 500.
- **Zweite Zeile** (meta), von links, nur was es gibt; ohne Inhalt entfällt sie:
  1. Symbol und Name des Project. Nur Area ohne Project: der Name der Area als Text in `--ink-secondary`, ohne Symbol. Im Platz wird **nur dieser Name**
     gekürzt, alles andere nie.
  2. **Fortschritt der Checklist** (`ProgressBar`, ein Baustein an einer Stelle): bis 8 Punkte ein Abschnitt je Punkt, 10 breit; ab 9 ein durchgehender
     Balken, 46 breit. Erledigt `--project-bar`, offen dieselbe Farbe mit 28 % Deckkraft, ohne Project `--ink-muted`. Die Zahl steht hier nicht, aber
     Vorleseprogramme bekommen „2 of 4“.
  3. **In progress** als Symbol (Kreis mit halb gefüllter Mitte, `--ink-secondary`, mit `aria-label`), nur wenn allein die Spalte eines Board es setzt.
     Ein abgehakter Punkt ist schon am Balken zu sehen.
  4. Rechtsbündig die Fälligkeit: `Wed 30.12.` (`--ink-secondary`), `Today` (`--accent-text`, 500), `Overdue 28.12.` (`--danger`, 500, auf
     `--danger-soft`, Ecken 6). Danach der Hinweis „blocks 1 due today“ (`--accent-text`) bzw. „blocks 1 overdue“ (wie Overdue).
- **Dritte Zeile** nur bei Bedarf: „Blocked by Grundriss zeichnen“, bei mehreren offenen Blockern mit „+1“ (der Titel wird gekürzt, das „+1“ nie), oder
  „until 15.12.“ bei Snoozed (Jahr wie in 7).
- In Treffern steht rechts in der zweiten Zeile `Waiting` oder `Done`, wenn keine Fälligkeit da ist.
- **Stern rechts außen** nur an offenen, verfügbaren Tasks: gesetzt gefüllt in `--accent`, sonst Umriss in `--ink-muted`, am PC nur beim Überfahren und
  bei Fokus, am iPhone immer. Eigene Trefferfläche, verschiebt nichts.
- **Back to inbox** (`undo-2`, nur Symbol mit `aria-label`) in Waiting und Snoozed an der Stelle des Sterns, immer sichtbar.
- Ganze Zeile klickbar → öffnet die Task view.

**In der Project-Liste** eine Zeile: Kästchen, Titel, daneben der Balken (Abschnitt 16 breit, am iPhone 10) mit „2 of 4“ oder Symbol und Wort `In progress`, rechts die
Fälligkeit bzw. `Waiting`, `Snoozed`, `Done`, dann der Stern. „Blocked by …“ steht unter dem Titel. Der Project-Name fehlt, er steht oben.
**Am iPhone zwei Zeilen** (ab M10): oben nur der Titel und der Stern, darunter in meta der Balken bzw. das Symbol für In progress und rechts die Fälligkeit bzw. der Zustand. Ohne
solche Angaben bleibt es eine Zeile. Ohne „2 of 4“ und ohne das Wort `In progress`.

### 8.3 Task view (Hauptfläche)

1. **Kopfzeile** ohne Linie: `Work / ⌂ Kunde Meier`. Area in `--ink-secondary`, Symbol und Name in `--project-text`, 500; der Project-Name führt zur
   Project view. Ohne Zuordnung bleibt sie leer.
2. **Titel** (task-title), direkt bearbeitbar, höchstens `--width-task-body` breit.
3. Darunter, gleiche linke Kante:
   - Ohne Inhalt nur zwei leise Links nebeneinander: `+ Note`, `+ Checklist`.
   - **Note:** Beschriftung `Note` (meta, `--ink-secondary`), darunter der Text ohne Rahmen; wächst mit. Bei Netzfehler rechts darunter `Not saved` in
     `--danger`. Wurde sie inzwischen woanders geändert, steht darunter ein Kasten (`--surface-hover`, Rahmen `--line-strong`, Ecken 12) mit einem Satz, der
     anderen Fassung unter `Other version` und zwei zweitrangigen Knöpfen `Use other version` und `Keep my text`. Kein Dialog, der eigene Text bleibt
     darüber bearbeitbar.
   - **Checklist:** farbiger Block. Oben `Checklist` und rechts „2 of 4“, darunter der Balken über die ganze Breite. Darin die weiße Karte mit den Punkten:
     Kästchen, Text direkt bearbeitbar, abgehakt `--ink-secondary` und durchgestrichen, Löschen-Symbol beim Überfahren (am iPhone immer). Am PC links ein
     Griff (`grip-vertical`, nur beim Überfahren). Am Ende das Feld `Add item`.
   - **Umsortieren:** Der gezogene Punkt schwebt mit Schatten, am Ziel steht ein gestrichelter Platz in `--project-bar`.

### 8.4 Inspector („Context“) – rechts neben der Task

Karte auf `--surface-raised` mit Rahmen `--line-strong`, ohne Schatten. Kompakt, kein Dashboard, nie ein zweiter Aufgabeninhalt. Reihenfolge:

1. Kopf: `Context` (15, 600) + Knopf `…` (More actions: Delete).
2. Zeile: Statuspille links, Stern-Knopf `Today` rechts (Stern immer in `--accent`, gesetzt gefüllt).
3. Zeile: `Complete` (Hauptknopf) und `Move` (zweitrangig, mit `chevron-down`), gleich breit.
4. **Details** (aufklappbar), je Zeile links die Beschriftung in `--ink-secondary`, rechts der Wert (500): `Area` (ohne Area `No area`), `Project` (Symbol in Project-Farbe, führt
   zur Project view), je Board eine Zeile `Board` mit „Umsetzung, Doing“, `Due date` mit Menü `Today` · `Tomorrow` · `Pick date` · `Remove` (ab heute).
   Ab M9 darunter `Repeat` (`Never` · `Monthly` · `Yearly`), nur mit Due date, und bei gewählter Wiederholung `Show in inbox` (`On the due date` ·
   `3 days before` · `1 week before` · `Custom` mit einem Zahlenfeld für Tage).
   Nur an Tasks mit Project: `Blocked by` mit leisem Knopf `Add`, darunter je Blocker eine Zeile mit Kreis (nur Anzeige: `circle` bzw. `circle-check`),
   Titel und `x`; darunter `Blocks` mit denselben Zeilen ohne `x`, nur wenn es welche gibt.
5. **Progress updates** (aufklappbar) mit Anzahl; darin das Eingabefeld und die Einträge, neueste oben, je Datum (meta, `--ink-secondary`) und Text;
   bearbeiten und löschen über `…` am Eintrag.

**Statuspille:** Rahmen `--line-strong`, ganz rund, meta, `--ink-secondary`, Symbol des Zustands. `In progress` ersetzt nur `Open`; `Blocked` ersetzt `Open` und
`In progress`; `Waiting` und `Snoozed` bleiben stehen (Nutzer 22.12.2026). Der Fortschrittsring entfällt. Der Fortschritt der Checklist steht am PC nur
noch an der Checklist selbst, nicht mehr im Inspector.

### 8.5 Projects und Project view

- **Projects:** Überschrift `Projects`, rechts zweitrangiger Knopf `New project`. Je Area eine Überschrift (section) mit Anzahl auf `--surface-active`,
  darunter die Projects als farbige Blöcke in einem Raster, je mindestens 312 breit, so viele nebeneinander wie passen, Abstand 12.
- **Block eines Project:** Kreis mit Symbol, Name (section), darunter „4 open“ in `--project-text` und „3 of 7 done“ in `--ink-secondary`, rechts `…`. Darunter der
  Balken (Bausteinregeln wie 8.2, über die ganze Breite). Darin die weiße Karte mit den ersten **zwei** Tasks aus der Project-Liste (am iPhone **einer**):
  Kästchen, Titel, rechts Fälligkeit oder Zustand; darunter „2 more“ (nur PC). Keine offene Task: `No open tasks`. Kopf und „2 more“ öffnen das Project,
  eine Zeile öffnet die Task, das Kästchen hakt ab.
- **Balken abgeschaltet** (`Show progress bar` aus) oder noch keine Task: Es fehlen Balken und „3 of 7 done“, es bleibt „4 open“.
- **`…` am Project:** `Edit project` und, nur bei leerem Project, `Delete project`.
- **Fenster `New project` / `Edit project`:** Name, `Area` (nur beim Anlegen, sie steht danach fest; deshalb ohne Vorauswahl, `Save` erst nach der Wahl), `Color` als acht Farbpunkte (28, gewählt mit Ring), `Symbol`
  (6.1), `Show progress bar` mit Kästchen, dann `Cancel` und `Save`.
- **Project view:** Kreis mit Symbol auf `--project-surface`, daneben Name (title), „4 open“ und „3 of 7 done“, darunter der Balken, höchstens 320 breit; rechts `…`. Dann die Reiter
  (8.6) und die Liste.
- **Liste** ohne Zwischenüberschriften in dieser Reihenfolge: machbare Tasks, Blocked, Waiting, Snoozed. Am Ende das Feld `Add task`, auch wenn das Project leer
  ist. Darunter mit Trennlinie die aufklappbare Gruppe `Done` mit Anzahl, zu Beginn zugeklappt. Ist nichts erledigt, gibt es sie nicht.

### 8.6 Board (ab M6)

Verhalten vom Nutzer gewählt am 26.12.2026, Aussehen seit M8 wie im Muster zu M8 (`pc-05`, `pc-06`, `pc-21`).

- **Reiter** unter dem Project-Namen (ab M10): `List` (`list`), je Project tool einer mit Symbol davor (Board `square-kanban`, Timeline `chart-gantt`, Matrix
  `grid-2x2`), `…` direkt hinter dem offenen Reiter, am Ende `+` ohne Text, `aria-label` `Add a tool`. Gewählt = `--accent-soft` wie beim Area filter. Ohne Werkzeug steht
  dort nur das `+`. Am iPhone ist ein Reiter höchstens so breit, dass der nächste angeschnitten zu sehen ist, sein Name kürzt mit „…“.
- **Menü `+`:** `Board` „Steps from to do to done“, `Timeline` „What happens when“, `Matrix` „What matters and what can wait“, je mit Symbol und der Erklärung in meta
  darunter. Gibt es schon eine Timeline, fehlt sie hier. Danach ein Fenster mit dem Namen, bei Timeline und Matrix mit `Timeline` bzw. `Matrix` vorausgefüllt und markiert.
  Bild: `docs/design/m10/plus-menu-pc.png`.
- **Menü des Board:** `New column`, Trennlinie, `Rename board`, `Delete board`, am PC und am iPhone (Nutzer 29.12.2026, statt eines
  Knopfs neben der letzten Spalte). Die neue Spalte steht vor Done und rückt ins Bild.
- **Spalte:** füllt den Platz, mindestens 224, höchstens 320. Kopf (15/22, 600, `--ink`): Symbol des Zustands, Name, Anzahl
  (`--ink-secondary`, 400), rechts `…`. Spalten ohne Zustand haben kein Symbol. In progress ist ein Kreis mit halb gefüllter Mitte,
  Waiting `hourglass`, Done `circle-check`. Leer steht dort `No tasks`. Passen nicht alle Spalten nebeneinander, scrollt das Board
  waagerecht, lange Spalten scrollen für sich.
- **Column style:** `Panels` (Vorgabe): Spalte als farbiger Block nach 2.4, so hoch wie ihr Inhalt, Karten ohne Rahmen. `Lines`: keine
  Fläche, zwischen den Spalten eine Linie `--line` über die ganze Höhe; Karten bekommen dafür einen Rahmen `--line-strong`. Die Wahl hängt nur am
  Attribut am `html`-Element, wie die Animation strength.
- **Karte:** `--surface-raised`, Ecken 10; überfahren Rahmen `--line-strong`; geöffnet Rand 1,5 px in `--project-bar`. Titel höchstens drei Zeilen. Darunter in meta, nur was es gibt: Balken mit „2 of 4“, Fälligkeit wie in 8.2, „Blocked by …“ mit „+1“,
  „Snoozed until 21.01.“ (Jahr wie in 7), `Waiting`
  nur auf Boards ohne Waiting-Spalte. In Done `--ink-secondary` und durchgestrichen. Kein Kästchen, kein Stern, kein Project-Name.
- **`…` an der Karte** (überfahren, Fokus, geöffnet): `Move to` mit allen Spalten, die jetzige mit Haken, darunter
  `Remove from board`. Das Menü kann alles, was Ziehen zwischen Spalten kann, auch mit der Tastatur.
- **Ziehen:** Die Karte hängt am Mauszeiger mit `--shadow-popover`, am Ziel steht ein gestrichelter Platz. `Esc` bricht ab. In Done
  landet sie immer oben. Losgelassen bleibt die Karte an ihrem neuen Platz, bis der Server geantwortet hat, und springt nicht
  kurz zurück.
- **`Add task`** am Ende jeder Spalte außer Done: ein Feld `New or existing task`, darunter Treffer wie in der Auswahl der
  Blocker; Tasks ohne Project tragen `No project`. Enter legt eine neue Task an und lässt das Feld offen. Scheitert das Speichern,
  bleibt der Text stehen, darunter `Try again`; eine Korrektur am Titel gilt derselben Task.
- **Menü der Spalte:** `Rename`, `Move left`, `Move right`, dann `Tasks in this column become` mit `Unchanged`, `In progress`,
  `Waiting`, zuletzt `Delete column`. Gesperrte Einträge nennen den Grund, z. B. `Set by Doing` oder `Only while empty`. Bei
  Done nur `Rename`. Rücken beim Löschen Karten weiter, sagt ein Toast wohin: `Tasks moved to Doing`.
- **Task neben dem Board:** rechts, Breite `--width-board-task` (372), Trennlinie `--line`, oben Breadcrumb wie 8.3, `…` und `x`, `Esc` schließt. Inhalt und
  Reihenfolge: Titel (22/36, 600), Statuspille und Stern, `Complete` und `Move`, Note, Checklist, danach Details und
  Progress updates wie im Inspector. Kein schwebender Inspector daneben.
- **In den Details** steht `Board` mit einer Zeile je Board: „Umbau · Review“.

### 8.7 TEPs (ab M9)

Vorlage: `docs/design/m9/teps.html`, Bilder `teps-pc.png` und `teps-iphone.png`. Verhalten und Verlauf vom Nutzer gewählt am 31.12.2026. Seitenaufbau wie
Projects: Überschrift `TEPs`, rechts zweitrangiger Knopf `New TEP`. Symbol in der Navigation: `calendar-check`.

- **Zeile:** links das Kästchen (`TaskCheck`) für heute, daneben Titel (500) und darunter in meta der Rhythm: `Every day` oder `Mon, Thu`. Rechts der
  Verlauf, dann `…`. Heute nicht fällig und nicht schon geschafft: kein Kästchen, der Platz bleibt frei, hinter dem Rhythm steht `not today`.
- **Verlauf zugeklappt:** die letzten sieben fälligen Tage, ältester links, Kästchen 13, Abstand 4, Ecken 3. Geschafft `--tep-done`, nicht geschafft
  `--tep-missed` (beide neue Design-Werte, hell und dunkel), heute mit Ring 1,5 in `--ink-secondary`. Weniger als sieben: rechtsbündig, nichts auffüllen.
- **Aufgeklappt** (Klick auf Titel oder Verlauf; gleitet ab M10 auf und zu wie die Gruppe Done): zwölf Wochen, eine Reihe je Wochentag, an dem er in dieser Zeit fällig war, mit `Mon`, `Thu` davor. **Nie Punkte oder Kästchen für
  Tage, an denen er nicht fällig war:** Nach einer Pause oder einer Änderung des Rhythm bleibt die Stelle leer.
- Grün steht nur hier. Es heißt „geschafft“ und folgt weder Accent color noch Color strength.
- **Reihenfolge:** heute fällige, dann `not today`, je in der Reihenfolge des Anlegens. Abhaken verschiebt nichts. Darunter mit Trennlinie die zugeklappte
  Gruppe `Paused`.
- **`…`:** `Edit`, `Pause` bzw. `Resume`, `Delete` mit Rückfrage `Delete “Dehnen” and its history?`.
- **Fenster `New TEP` / `Edit TEP`:** Titel, darunter `Every day` und sieben Wochentage als Schaltflächen ab Montag, mehrere wählbar. Alle sieben gewählt ist
  dasselbe wie `Every day`. Dann `Cancel` und `Save`.
- **Leer:** `No TEPs yet`, darunter in `--ink-secondary` `Small promises for every day or fixed weekdays`.
- **Am iPhone** steht der Verlauf unter dem Titel, linksbündig mit ihm. `New TEP` ist wie bei Projects oben rechts.
- **Vorleseprogramme** bekommen den Verlauf als Satz („5 of the last 7 done“), nicht als Farben.

### 8.8 Timeline (ab M10)

Vorlage: `docs/design/m10/project-tools.html` (im Browser öffnen, oben PC oder iPhone), Bilder `timeline-*.png`. Vom Nutzer gewählt am 01.01.2027. Die Datei ist
Wegwerf-Code: ansehen und messen, nicht übernehmen. Die schwarze Leiste oben gehört nicht zu Taskroom, und `Start`/`End` benutzen in der App `PickDateInput` mit deutschem Datum.

**Wichtigste Regel: Auf dem Raster liegt kein Text.** Titel, Datum und Zustand stehen daneben oder darüber, nur im Calendar steht der Titel im Balken selbst. Zwei frühere Fassungen
hat der Nutzer abgelehnt, weil Dinge übereinander lagen und die Tage unübersichtlich waren. Immer bei 1440, 720 und 390 Pixel Breite ansehen, auch mit geöffneter Task daneben.

- **Kopf:** Auswahl `Weeks` · `Calendar` · `Agenda`, daneben der gezeigte Zeitraum (`28.12. – 24.01.`, `January 2027`), rechts zurück, `Today`, vor. Zurück, `Today` und vor
  brechen nur gemeinsam um. In der Agenda fehlen Zeitraum und Blättern. Am iPhone ist die Auswahl so breit wie der Bildschirm.
- **Balken:** aus `--project-bar`, auf die Fläche gemischt: machbar und Waiting kräftig, Snoozed und Blocked deutlich heller, erledigt neutral grau (im Calendar durchgestrichen). Bei
  `Subtle` alle neutral, in denselben Abstufungen. Text im Balken in `--ink`. Mischungen als Design-Werte. Ragt er aus dem Bild, ist die Kante dort gerade. Überfahren und geöffnet: Ring 2 in `--project-bar`.
- **Heute:** der Tag auf `--accent`, seine Spalte leicht getönt. Wochenende ohne 500, in `--ink-muted`.
- **Zweite Zeile je Task** (meta): `14.01. – 16.01.`, dann, was es gibt: `Due 08.01.`, `After “Boden streichen”` (offener Blocker), `Snoozed`, `Done`. **Warnungen** in
  `--danger` statt des betroffenen Teils: `Ends after due date 08.01.`, `Starts before “Regale aussuchen” ends`. Gekürzt wird der Titel des Blockers, nie das Datum.
- **Weeks:** links Titel und zweite Zeile (300, unter 760 Platz 224), rechts ein heller Block je Woche, Abstand 8, darüber `This week`, `Next week`, sonst `Week 2` mit `11.01. – 17.01.` und
  den Tagen. Zeile 54, Balken 30, Ecken 8. Auswahl `2 weeks` · `4 weeks` · `3 months`, Vorgabe nach Platz 4 oder 2. Liegt die Period außerhalb, steht am Rand ein kleiner Knopf
  `13.01. ›`, der dorthin springt. Das Due date ist ein Fähnchen (`flag`) an seinem Tag. Sortiert nach Beginn, dann Ende. Unten `New task` mit `Drag across the days`, darunter `Not scheduled yet`.
- **Weeks am iPhone:** zwei Wochen ohne Spalte links. Titel und zweite Zeile stehen über dem Streifen, der Balken darunter. Die Tage oben sitzen genau über den Balken.
- **Calendar:** fünf Wochen ab Montag, Balken 26 mit Titel, mehrere am selben Tag untereinander, die Woche wächst mit. Darüber `Not scheduled yet` mit den Tasks als kleine Flächen.
- **Agenda:** Überschrift je Woche, je Task Titel, zweite Zeile mit Wochentag und `3 days`, rechts sieben Kästchen Mo bis So, heute mit Ring in `--accent`. Höchstens 820 breit. Nur offene
  Tasks; jede einmal, in der Woche ihres Beginns. Läuft sie schon oder endete sie in
  dieser Woche, steht sie unter `This week`; endete sie davor und ist noch offen, oben unter ihrer alten Woche.
- **Ziehen** (nur PC): Am Mauszeiger steht, was entsteht: `Thu 14.01. – Sat 16.01., 3 days`. Zeilen behalten dabei ihre Reihenfolge und sortieren sich erst nach dem Loslassen. Beginn und Ende
  lassen sich an den Kanten ziehen. `Esc` bricht ab. Nach dem Loslassen springt nichts kurz zurück.
  Im Calendar behalten die anderen Balken dabei ihre Zeile, der gezogene nimmt die oberste freie. Der Griff an den Kanten ist 8 breit. Ein Klick auf einen freien Tag
  plant eine neue Task für genau diesen Tag (Claude).
- **Meldungen**, immer mit `Undo`: `Snoozed until Thu 14.01.` (neu angelegt), `Comes to your Inbox on Thu 14.01.`, `Back in your Inbox`, sonst `Moved to 14.01. – 16.01.`. Dazu `Added to your Inbox` (neu angelegt,
  beginnt heute oder früher) und `Removed from timeline`.
- **Fenster beim Anlegen:** `New task`, darunter die Tage und `Stays out of your Inbox until it starts` bzw. `Goes straight to your Inbox`, Feld für den Titel, `Cancel`, `Save`.
- **Task daneben** wie am Board (8.6). In den Details `Start` und `End`, darunter `Remove from timeline`; ohne Period `No dates yet` und `Add`. Am iPhone nur der Text. Die beiden Warnungen stehen auch dort, denn der
  Calendar zeigt sie nur beim Überfahren. Dort mit vollem Datum (7).
- **Menü der Timeline:** `Rename timeline`, `Delete timeline` mit Rückfrage `Its tasks stay in the project. Only their bars are lost.`
- **Umschalter** (`.segments`: Ansicht, Zeitraum): eine gemeinsame Fläche in `--surface-active`, das Gewählte darauf in `--surface-raised` mit `--shadow-segment`. Nur für
  Ansichten desselben Inhalts, Reiter und Settings bleiben wie in 5. Trefferfläche am iPhone 44.
- **Kleinste Schrift:** Wochentage über den Balken und in der Agenda sowie Titel im Calendar am iPhone 12, sonst nirgends.
- **Leer** (keine offene Task): `No tasks yet`. **Vorleseprogramme** bekommen Titel, Period und Zustand als Text, der Balken selbst ist für sie unsichtbar.

### 8.9 Matrix (ab M10)

Vorlage wie 8.8, Bilder `matrix-pc.png` und `matrix-iphone.png`.

- **Am PC** zwei mal zwei gleich große Felder, zusammen so hoch wie der freie Platz, Abstand 10; volle Felder scrollen für sich. Reihenfolge: `Do first`, `Plan`, darunter `Squeeze in`, `Maybe never`.
  Feld als farbiger Block (2.4), Kopf mit Name (15/22, 600) und Erklärung in meta: `Important and urgent`, `Important, not urgent`, `Urgent, not important`, `Neither`.
- **Am iPhone** stehen die vier untereinander. `…` an jeder Karte ist sichtbar und öffnet ein Sheet, kein Ziehen.
- **Karte, `…`, Ziehen und `Add task`** wie am Board (8.6), dieselben Bausteine. Statt der Spalten stehen unter `Move to` die vier Felder, zuletzt `Remove from matrix`.
- **Menü der Matrix:** `Rename matrix`, `Delete matrix` mit Rückfrage `Its tasks stay in the project. Only their places here are lost.`
- **Column style** gilt hier nicht.

## 9 · Aufbau am iPhone (unter 900 px)

Ein Bildschirm nach dem anderen. Bilder: `iphone-01` bis `iphone-19`. Alle Trefferflächen 44 px, sichere Ränder (`env(safe-area-inset-*)`) oben und unten
beachten.

- **Startbildschirm** = Seitenleiste in voller Breite, gleiche Reihenfolge wie 8.1, aber **ohne** den Knopf `New task` oben: Erfassen ist der **runde Knopf**
  unten rechts (`--size-fab`, Akzent, `plus`, Schatten), über dem sicheren Rand. Die Liste darf unter ihm nicht unbedienbar werden (Abstand unten frei halten).
- **Task view:** Kopfzeile mit `chevron-left` (Back), Breadcrumb, rechts `…`. Titel, Note und Checklist wie 8.3. Kein Griff, kein Umsortieren.
- **Action bar** statt Inspector: schwebend unten, `--surface-raised`, Rahmen `--line-strong`, Schatten, seitlich 12 Abstand, über dem sicheren Rand.
  - Zeile 1: Statuspille links, `Today`-Stern rechts.
  - Zeile 2: `Context`, `Move` (beide zweitrangig) und `Complete` (Hauptknopf, breiter). `Context` öffnet das **Context sheet** mit Details und Progress
    updates wie 8.4 und zuletzt `Checklist` mit Balken und „2 of 4“; ein Tipp darauf springt zur Checklist.
- **Menüs werden Sheets:** Was am PC ein Menü ist (Move, App menu, `…`), kommt am iPhone als Blatt von unten: `--surface-raised`, oben Ecken 20, Titel und `x`,
  Abdunklung `--scrim` dahinter, Einträge 48 hoch, über dem sicheren Rand. Auch Fenster wie `New task` und `New project` kommen von unten; ihre zwei Knöpfe
  sind gleich breit.
- **Wegwischen (#138):** Ohne Griff nach unten ziehen. In langen Listen wie `Move` scrollt zuerst die Liste.
  Erst am oberen Rand bewegt sich das Sheet mit. Während des Speicherns ist Wischen gesperrt.
  Eine Liste mit eigenem Scrollbereich im Sheet (Symbole in `New project`) zieht es nie mit.
  Auf einer Unterseite von `Context` schließt Wischen das ganze Sheet. `x`, `Esc` und Tippen daneben gehen eine Seite zurück.
  Die Höhe richtet sich weiter nach dem sichtbaren Bereich über der Tastatur.
- **New task** merkt sich einen angefangenen Titel nach Wegwischen, Tippen daneben oder `Esc` auch am PC bis zum Neuladen.
  `Cancel` verwirft ihn, erfolgreiches Speichern leert das Feld. Scheitert ein bereits abgeschickter Versuch nach
  dem Schließen, kommt der Titel beim nächsten Öffnen zurück. Mehrere Entwürfe erscheinen nacheinander.
- **New project, New TEP, New board, New matrix, New timeline und New column** merken sich ebenso das ganze angefangene Fenster (#147), auch
  Area, Farbe, Symbol, Fortschrittsbalken und Wochentage. Erst ein Name macht einen Entwurf, die Vorschläge `Matrix` und `Timeline` allein noch nicht. Board und
  Matrix merken ihn je Project, Column je Board. `New task` in der Timeline merkt sich je Timeline den Titel, die Tage gelten immer neu. Nach einem gescheiterten Speichern steht beim nächsten Öffnen auch `Not saved …` wieder da.
  Umbenennen und Bearbeiten verwerfen beim Schließen. Neue Fenster zum Anlegen nehmen dafür `useCreationDraft`.
- **Projects:** ein Block je Zeile, darin eine Task. **Project view** und Liste wie 8.5.
- **Board:** unter den Reitern die Namen aller Spalten mit Anzahl in einer Reihe, die aktuelle mit 600 und einer Linie in `--accent` darunter, rechts `…` für
  diese Spalte. Eine Spalte füllt den Bildschirm; gewechselt wird durch Wischen oder Antippen des Namens. `…` an der Karte ist immer sichtbar und öffnet ein
  Sheet. Kein Ziehen. Eine Karte öffnet die gewohnte Task view, zurück führt zur selben Spalte.

### 9.1 Widget auf dem Home-Bildschirm

Aufbau vom Nutzer abgenommen am 26.12.2026 (Build 14), Aussehen seit M8 wie `widget.html` im Muster. Das Widget zeigt nur an: **keine Knöpfe, kein Plus.** Die
Kästchen haken nicht ab: Ein Tipp auf die Zeile öffnet die Task.

- **Aussehen aus der App:** Appearance und Accent color übernimmt das Widget von der iPhone-App, bei `System` folgt es dem iPhone. Solange die App noch nichts
  weitergegeben hat, gilt die Vorgabe.
- **Nichts vom Project** (Nutzer 29.12.2026): kein Name, kein Symbol, keine Farbe. Color strength wirkt hier nicht.
- **Fläche:** durchgehend `--surface` ohne Verlauf, feiner Rahmen `--line-strong`. Ausnahme sind die durchsichtigen und eingefärbten Darstellungen von iOS:
  Dort färbt iOS Fläche und Schrift gleich, deshalb steht „Overdue“ in einem Rahmen statt auf einer Fläche.
- **Schrift:** Inter in eigenen Schnitten (`ios/werkzeug/schrift.py`), Titel 14 in 500.
- **Zeile:** Kästchen (16, Rand `--ink-muted`), Titel, eine Zeile, abgeschnitten mit „…“. Rechts `Overdue` auf `--danger-soft`, `Today` in `--accent-text`, der
  gefüllte Stern in `--accent` oder der Checklist-Zähler „0/3“. Beim Today mark steht der Stern nur, wenn keine Fälligkeit dasteht.
- **Abstände** stehen gesammelt in `WidgetStyle` (`ios/Shared/WidgetViews.swift`).
- **Today, mittel und groß:** links eine schmale Spalte mit Wochentag (`--accent-text`) und großer Tageszahl, rechts die Tasks.
- **Inbox, mittel und groß:** oben „Inbox“ mit Anzahl, größer und kräftiger als die Titel und mit Abstand abgesetzt, darunter die Tasks.
- **Inbox + TEPs** (ab M9): wie Inbox. Offene TEPs stehen als erste Zeilen da, mit Kästchen und Titel wie eine Task und ohne Angabe rechts; höchstens die
  Hälfte der Zeilen, solange Tasks da sind. Die Anzahl neben „Inbox“ zählt nur Tasks. Passt nicht alles hinein, steht rechts oben leise „+3 more“, darin
  zählen TEPs und Tasks; sonst fiele ein TEP ohne Hinweis weg. Klein: unter der Anzahl „2 TEPs open“.
- **Klein:** Today mit Wochentag, Tageszahl, der ersten Task und „+2 more today“. Inbox mit „Inbox“ und großer Anzahl.
- **Groß** ist mittel mit mehr Zeilen, kein eigener Aufbau.
- **Letzter Stand:** „as of 14:05“ in 12, `--ink-secondary`, unauffällig am Rand und nur in den Fällen aus der Spec M7.

### 9.2 Meldungen der iPhone-App

Bild: `app-meldungen`. Die Hülle zeigt selbst nur Meldungen, im Aussehen wie das Widget (hell oder dunkel, Akzentfarbe). Taskroom beginnt unter der Uhr, darüber
liegt `--surface`; so gerät beim Scrollen nichts unter Uhr oder Kamera. Uhr und Akku sind auf hellem Grund dunkel, auf dunklem hell.

- **Keine Verbindung:** ganzer Bildschirm in `--surface`, mittig „Can’t reach Taskroom“ (18, 600), darunter ein Hinweis (`--ink-secondary`), dann `Try again` als
  Hauptknopf und `Open Tailscale` als zweitrangiger Knopf, gleich breit (240), 44 hoch. Während eines Versuchs heißt der Hauptknopf `Trying…` und ist gesperrt.
- **Laden:** dauert es länger als eine Sekunde, steht mittig leise „Loading…“.

## 10 · Wiederkehrende Bausteine

Bild: `zustaende` (hell und dunkel).

| Baustein | Aussehen |
|---|---|
| Hauptknopf | `--accent`, Schrift `--on-accent`, 500. Höchstens einer je Fläche |
| Gesperrter Hauptknopf | `--accent-soft`, Schrift `--accent-text` (`Signing in…`, `Trying…`) |
| Zweitrangiger Knopf | `--surface-raised`, Rahmen `--line-strong`, Schrift `--ink`, 500; überfahren `--surface-hover` |
| Leiser Knopf | ohne Fläche, Schrift `--ink-secondary`; überfahren `--surface-hover` |
| Symbol-Knopf | quadratisch, leise; immer mit `aria-label` |
| Eingabefeld | Rahmen `--line-strong`; im Dialog Fokus 1,5 px in `--accent`; Fehler 1,5 px in `--danger`, darunter der Satz in `--danger`; Platzhalter `--ink-muted`. Zu langer Text wird nie gekürzt, sondern bleibt stehen, mit `Use 500 characters or fewer` darunter |
| Farbiger Block | `--project-surface`, Ecken 18, innen 8 Rand, darin die weiße Karte auf `--surface-raised`, Ecken 10. Ein Baustein für Checklist, Projects und Spalten |
| Menü (PC) | am auslösenden Knopf verankert, `--surface-raised`, Rahmen `--line-strong`, Schatten, Innenabstand 6; Einträge 36 hoch, Gruppennamen in meta, Trennlinie `--line`; Haken in `--accent` am gewählten Eintrag; Löschen in `--danger` |
| Move-Auswahl | Am PC ein Menü am Knopf „Move“ (keine Abdunklung, kein „Close“, schließt mit `Esc` oder Klick daneben), am iPhone ein Sheet. Kein Auswahlfeld des Browsers (`<select>`). Drei Teile: Area/Project (nach Area gruppiert, Projects mit Symbol in ihrer Farbe, „No area“ zum Entfernen), `Waiting`, `Snooze` → `Tomorrow` · `Next week` · `Until it starts` mit Datum (ab M10, nur wenn die Task in der Timeline nach heute beginnt) · `Pick date` (Datum deutsch, nur ab morgen). Lange Project-Namen kürzen mit „…“, der Haken bleibt immer im Bild |
| Auswahl der Blocker | wie die Move-Auswahl: am PC Menü am Knopf `Add`, am iPhone Sheet. Oben ein Suchfeld `Search tasks`, darunter die offenen Tasks des Project als einfache Zeilen (nur Titel). Gesperrte Zeilen wie gesperrte Menüeinträge, darunter meta `Would create a loop`. Eine Wahl fügt hinzu und schließt die Auswahl |
| Hinweis vor dem Umzug | in der Move-Auswahl selbst, kein eigener Dialog: Satz `Removes 2 “Blocked by” links`, darunter `Cancel` (zweitrangig) und `Move` (Hauptknopf) |
| Dialog | über `DialogShell`: `--surface-raised`, Ecken 16, `--shadow-dialog`, Abdunklung `--scrim`; Titel 18/24, 600; Knöpfe rechts, Hauptaktion ganz rechts. Bestätigender Löschknopf: `--danger-soft`, Schrift `--danger`, 600 |
| Toast | unten, `--surface-raised`, Rahmen `--line-strong`, Schatten, 500; `Undo` bzw. `Dismiss` in `--accent-text`, 600. Am PC unten in der Hauptfläche, am iPhone über der Action bar bzw. dem runden Knopf. Jede Meldung bleibt 10 Sekunden und hat ihre eigene Aktion. Bis zu drei übereinander, die neueste unten. Eine vierte verdrängt die älteste. Am PC so breit wie ihr Inhalt, höchstens `--width-toast` (560), am iPhone über die ganze Breite mit dem Knopf ganz rechts. Scheitert `Undo` an einer Task, nennt auch `Not saved …` ihren Titel. Im Context sheet wächst das Blatt mit den Meldungen (#138). Hinter der Meldung steht der Titel, um den es geht, bei einem gelöschten Progress update der Anfang des Textes: `--ink-secondary`, eine Zeile, zu langes gekürzt. Lässt die Meldung am iPhone dafür keinen Platz (`Completed · next …`, `Progress update deleted`, `Checklist item deleted`, `Not saved …`), bekommt der Titel dort eine zweite Zeile (Nutzer 01.01.2027) |
| All done, Trash | Zeilen zwischen Linien: Kästchen bzw. Symbol des Project, Titel, darunter Project-Name in seiner Farbe und Datum, rechts zweitrangiger Knopf (32) `Reopen` bzw. `Restore` |
| Anmeldung | schmale Spalte in der Mitte: Kennung, `Sign in to Taskroom` (title), zwei Felder, Hauptknopf |
| Leerer Zustand | ein kurzer Satz, `--ink-secondary`, keine Bilder („Inbox zero“, „No tasks found“) |
| Laden / Fehler | leiser Satz an der Stelle der Liste; Fehler mit zweitrangigem Knopf `Try again`; nie ein Dialog |

## 11 · So baust und prüfst du eine Oberfläche

1. Issue, Spec, Glossar und **dieses Dokument** lesen.
2. Im Muster zu M8 die passende Ansicht öffnen oder ihr Bild ansehen. Gibt es keins, die nächstliegende Ansicht und Abschnitt 10.
3. Bauen – nur mit Design-Werten, Texten aus `en.ts` und vorhandenen Bausteinen. Ein neuer Baustein nur, wenn keiner passt; dann im PR unter
   **„Neue Muster“** erklären.
4. Screenshots am PC (1440 × 900) und im Handy-Format (390 × 844) aufnehmen und **ansehen**, hell und dunkel. Mit Muster und diesem Dokument vergleichen:
   - [ ] Reihenfolge und Anordnung wie 8 bzw. 9
   - [ ] keine Funktion verloren, keine toten Knöpfe, nichts aus Abschnitt 12
   - [ ] Akzent nur an den Stellen aus 2.3, höchstens ein Hauptknopf je Fläche
   - [ ] Project-Farben nur über die drei Rollen, Areas ohne Farbe
   - [ ] `Subtle`, `Normal` und `Strong` stimmen, Accent `Blue` auch
   - [ ] „Overdue“ und „Today“ sofort zu unterscheiden
   - [ ] nur Inter, Maße wie in Abschnitt 4
   - [ ] lange Titel und lange Project-Namen: Datum und „+1“ nie abgeschnitten
   - [ ] am iPhone alles mindestens 44 px, nichts unter Action bar, rundem Knopf oder sicherem Rand
   - [ ] Fokus mit Tastatur sichtbar, jeder Symbol-Knopf hat einen Namen
   - [ ] Datum deutsch, Texte englisch wie im Glossar
5. Im PR: Screenshots einbetten, **„Abweichungen von der Vorlage“** mit Grund. Steht dort nichts, heißt das: sieht aus wie das Muster und dieses Dokument.

## 12 · Was die alten Vorlagenbilder zeigen, aber nicht gebaut wird

| In der Vorlage | Warum nicht |
|---|---|
| Nav-Eintrag „Heute“, Gruppe „Geplant“ | Keine Today-Ansicht, `planned` entfällt (Spec M2) |
| Inbox nach Area/Project gruppiert, Überschrift „Aktive Aufgaben“ | Inbox ist flach (Spec M2) |
| „Prototype“, „Reset“, „Übersicht“, „Angepinnt“ | Funktionen der Demo |
| Fußzeile „Projekt anlegen“ | steht als `New project` in der Projects-Ansicht |
| Nadel-Symbol an der Zeile | Demo |
| Unterpunkte in der Checklist, Umsortieren am iPhone | nicht im MVP (Spec M3) |
| Uhrzeit oder Erinnerung am Termin | nicht im MVP; nur Due date als Tag (Spec M3) |
| Inspector einklappen | nach dem MVP |

## Quellen

- Muster zu M8 (Branch `muster/m8-design`), abgenommen am 29.12.2026. Anregung waren Bilder des Obsidian-Plugins „Praxis“; Code oder Grafiken daraus sind
  nicht übernommen.
- Sprache, Zustände und Bewegung stammen aus Builderr, Design „Graphite“, und aus dem Muster zu #64.
