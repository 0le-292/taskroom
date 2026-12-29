# Design von Taskroom (Vorgabe für Codex und Claude)

Stand: 23.12.2026, gilt ab M2. Dieses Dokument sagt, **wie Taskroom aussieht und sich anfühlt**. Wer eine
Oberfläche baut, liest es vorher ganz. Es fasst zusammen, was in `docs/konzept/` (Screenshots, Demo), im
Builderr-Designsystem (Graphite) und in der T3-Code-Referenz steckt, und passt es an die Entscheidungen bis M2 an.

**Ausblick:** Direkt nach M6 kommt ein neues Design ([Spec M8](../specs/m8-neues-design.md), Nutzer 29.12.2026). Bis dessen Muster
abgenommen ist, gilt dieses Dokument unverändert, auch für M6.

## 0 · Was gilt, wenn sich etwas widerspricht

1. Spec des Meilensteins (`docs/specs/`), `GLOSSARY.md`, ADRs – **was** gebaut wird.
2. **Dieses Dokument** – **wie** es aussieht.
3. Die Vorlagenbilder in `docs/konzept/assets/screenshots/` – Anordnung und Gefühl.
4. Die Demo `docs/konzept/prototype/taskroom-demo.html` – nur für Einzelheiten, die sonst nirgends stehen.

Die Vorlagenbilder sind deutsch und zeigen Dinge, die es nicht (mehr) gibt (Abschnitt 12). Dann gilt dieses
Dokument. Fehlt hier etwas, das man zum Bauen braucht: **im Issue fragen, nicht erfinden.**

**Vom Nutzer bestätigt am 13.12.2026:** Reihenfolge der Seitenleiste (8.1), „Back to inbox“ als Symbol an der
Zeile (8.2), Kopfzeile mit Breadcrumb (8.3), Project-Name in Literata (8.5), kein „Context“-Knopf am iPhone in
M2 (9).

## 1 · Charakter

Ruhig, präzise, dunkel. Die Oberfläche tritt zurück, die Aufgaben stehen vorn. Farbe ist selten und hat immer
eine Bedeutung. Vorbild sind Builderr „Graphite“ (Flächen, Schrift, Zustände) und T3 Code (tiefes Schwarz,
kompakte Seitenleiste, schwebende Leiste rechts).

Leitfrage bei jeder Entscheidung: **Wird es dadurch leichter, eine Aufgabe zu erfassen, wiederzufinden oder
abzuhaken?** Wenn nicht, weglassen.

Fünf Regeln, die immer gelten:

- **Kein fester Wert im Code.** Farben, Abstände, Radien, Größen, Schriften, Schatten und Ebenen nur über die
  Design-Werte in `web/src/styles/tokens.css` (`var(--…)`). Fehlt ein Wert: neuen Design-Wert in `tokens.css`
  anlegen (sprechender Name, im PR erwähnt), nie eine Zahl in die Komponente.
- **Kein Text im Code.** Alles aus `web/src/i18n/en.ts`.
- **Keine toten Knöpfe.** Was im Meilenstein nicht funktioniert, ist nicht zu sehen.
- **Wenig auf einmal.** Eine einfache Aufgabe zeigt fast nur ihren Titel. Leere Felder und Abschnitte gibt es nicht.
- **Austauschbar bleiben.** Spätere Designs ersetzen nur den Block `[data-theme=…]`, die Akzentfarbe hängt nur an
  `--accent*`. Wer einen Farbwert in eine Komponente schreibt, macht das kaputt.

## 2 · Farbe

### Flächen (von hinten nach vorn)

| Design-Wert | Wofür |
|---|---|
| `--surface-sunken` | Seitenleiste, tiefster Hintergrund |
| `--surface` | Hauptfläche (Task view, Project view, Trash …) |
| `--surface-raised` | Schwebendes: Inspector, Action bar, Menüs, Sheets, Dialoge, Toast, Eingabefelder |
| `--surface-hover` | Zeile oder Knopf unter dem Mauszeiger |
| `--surface-active` | Gewählte Zeile, aktiver Eintrag, gedrückter Filter |

Tiefe entsteht durch diese Stufen und feine Linien (`--line` für Trennlinien, `--line-strong` für Rahmen von
Schwebendem und Knöpfen). **Schatten nur** an Schwebendem: `--shadow-popover` (Inspector, Menü, Sheet, Toast),
`--shadow-dialog` (Dialog). Kein Glas, keine Unschärfe, keine Verläufe.

### Text

| Design-Wert | Wofür |
|---|---|
| `--ink` | Aufgabentitel, Werte, gewählte und überfahrene Einträge |
| `--ink-secondary` | Seitenleiste im Ruhezustand, Beschriftungen, Dialogtext |
| `--ink-muted` | Zähler, Datumsangaben, Projektname unter dem Titel, Platzhalter, Hinweise |
| `--ink-faint` | **nur** Deaktiviertes |

### Akzent (Lapis-Blau) – selten

Erlaubt nur für: den **einen** Hauptknopf einer Fläche (`New task`, `Complete`), den runden Erfassen-Knopf am
iPhone, den **gesetzten** Stern, den Fortschrittsbalken und den Fortschrittsring (ab M3), „due today“ an der Aufgabenzeile (`--accent-text`, ab M3), `Undo` im Toast (`--accent-text`) und den
Tastatur-Fokus (`--focus-ring`). Schrift auf Akzentfläche: `--on-accent`. Sonst nirgends: keine blauen
Überschriften, keine blauen Rahmen um gewählte Zeilen, kein blauer Rand am Inspector.

### Gefahr

`--danger` nur für Löschen, Fehlermeldungen und „overdue“ an der Aufgabenzeile (ab M3, nur Schrift). Als Fläche (`--danger-soft` / `--danger`) nur am
bestätigenden Knopf eines Lösch-Dialogs.

### Area- und Project-Farben

- Areas: `--area-work`, `--area-personal`, `--area-side-projects`. Projects: Palette `--project-blue`,
  `-green`, `-violet`, `-amber`, `-rose`, `-teal` (Spec M2).
- Sie zeigen **nur Zugehörigkeit**, nie Dringlichkeit oder Zustand.
- Erscheinen **nur als Punkt** (`--size-color-dot`, rund) vor einem Namen. Nie als Fläche, Rahmen, Schriftfarbe
  oder Balken am Zeilenrand.
- Hat eine Task ein Project, gilt der Punkt in der Project-Farbe; ohne Project, aber mit Area, in der Area-Farbe.

## 3 · Schrift

| Schrift | Wofür |
|---|---|
| **Instrument Sans** (`--font-sans`) | Die ganze Oberfläche: Navigation, Listen, Knöpfe, Beschriftungen, Menüs, Zeilentitel in Listen |
| **Literata** (`--font-prose`) | Nur was der Nutzer selbst „schreibt“ und groß liest: Titel in der Task view, Name in der Project view, gespeicherte Progress updates. Die Note nicht (8.3) |

Größen nur über die Design-Werte:

| Stufe | Werte | Wofür |
|---|---|---|
| caption | `--text-caption-*` (12) | Projektname unter Zeilentitel, „until 15.12.2026“, Tastenhinweis |
| label | `--text-label-*` (13) | Gruppenüberschriften, Statuspille, Area filter, Breadcrumb |
| ui | `--text-ui-*` (14) | Zeilen, Knöpfe, Menüeinträge, Eingaben am PC |
| title | `--text-title-*` (18) | Überschrift einer Werkzeug-Ansicht (Trash, All done, Projects) |
| task-title | `--text-task-title-*` (34 PC / 28 iPhone) | Titel in Task view und Project view (Literata) |

- Gewichte: `--weight-regular` normal, `--weight-medium` für Knöpfe und aktive Einträge, `--weight-semibold`
  nur für Literata-Titel und den Kopf „Context“.
- Zahlen, Zähler und Datumsangaben mit `font-variant-numeric: tabular-nums`.
- Keine Großbuchstaben-Überschriften, keine Kursive zur Betonung.
- Eingabefelder am iPhone mindestens `--text-input-touch-size` (sonst zoomt iOS hinein).

## 4 · Abstände, Größen, Ecken

- **4-px-Raster**: nur `--space-1` (4) bis `--space-16` (64). Innerhalb einer Gruppe kleiner als zwischen Gruppen.
- **Höhen:** Zeilen `--size-row` (32), Knöpfe und Felder `--size-control` (32). Am iPhone (unter 900 px)
  `--size-row-touch` und `--size-control-touch` (44) – jede antippbare Fläche mindestens 44 px.
- **Breiten:** Seitenleiste `--width-sidebar`, Inspector `--width-inspector`, Text der Task view höchstens
  `--width-task-body`, Menü `--width-popover`, Dialog `--width-dialog`.
- **Ecken:** `--radius-sm` Tasten/kleine Marken, `--radius-md` Knöpfe, Felder, Zeilen, `--radius-lg` Menüs und
  Sheets, `--radius-xl` Inspector, Action bar, Dialog, `--radius-round` Pillen, Punkte, runde Knöpfe.
  Verschachtelt: innen kleiner als außen.

## 5 · Zustände und Bewegung

| Zustand | Aussehen |
|---|---|
| Überfahren | Fläche `--surface-hover`, Text wird `--ink` |
| Gewählt / aktiv | Fläche `--surface-active`, Text `--ink`. **Kein** farbiger Balken am Rand |
| Tastatur-Fokus | Umriss `--focus-ring-width` in `--focus-ring`, 2 px Abstand, an allem, was man anklicken kann |
| Deaktiviert | `--ink-faint`, Rahmen `--line`, kein Überfahren (möglichst gar nicht zeigen, s. „keine toten Knöpfe“) |
| Erledigt (in Listen) | Kreis gefüllt mit Haken, Titel `--ink-muted` und durchgestrichen |

Bewegung nur als Rückmeldung: Farbwechsel in `--duration-fast`, Menüs und Sheets kurz ein-/ausblenden, Drücken
darf leicht verkleinern. Nichts pulsiert, nichts springt. Bei „weniger Bewegung“ im System keine Übergänge.

### 5.1 Rückmeldung beim Bedienen (seit #64)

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
- Eine neue Bewegung braucht Design-Werte für alle drei Stufen; „weniger Bewegung“ schaltet sie von selbst ab.

**Settings:** Ansicht aus dem App menu, aufgebaut wie Trash. Je Einstellung eine Beschriftung (label, `--ink-secondary`) und
darunter die Wahl als Schaltflächen in einer Reihe, gewählt = `--surface-active` wie beim Area filter.

## 6 · Symbole

- Linien-Symbole im Lucide-Stil, `--size-icon` (16), Strich `--size-icon-stroke` (1,5), Farbe aus der Textrolle.
  Neue Symbole kommen in `web/src/components/Icon.tsx` (Lucide-Zeichnung übernehmen, ISC-Lizenz).
- Keine Emojis.

| Bedeutung | Symbol (Lucide-Name) |
|---|---|
| Inbox | `inbox` |
| Projects | `folder` |
| Search | `search` |
| Today mark | `star` (Umriss) / gefüllt in `--accent` |
| Complete / offen / erledigt | `check` / `circle` / `circle-check` |
| Move | Text + `chevron-down` |
| Waiting | `hourglass` |
| Blocked (ab M5) | `ban` |
| Snoozed | `clock` |
| Back to inbox | `undo-2` |
| Mehr | `ellipsis` |
| Zurück (iPhone) | `chevron-left` |
| Trash / Restore | `trash-2` / `rotate-ccw` |
| Checklist | `list` |
| Progress updates | `flag` |

## 7 · Sprache in der Oberfläche

- Englisch, Satzanfang groß, sonst klein („Back to inbox“, nie „Back To Inbox“).
- Knöpfe sind Verben und sagen, was passiert. Dieselbe Aktion heißt überall gleich – genau wie im Glossar.
- Keine Ausrufezeichen, kein Punkt am Ende kurzer Texte. Fehlermeldungen sagen, was zu tun ist.
- Datum deutsch: `15.12.2026`, Uhrzeit 24 Stunden, Woche ab Montag.

Übersetzung der Vorlagenbilder (links Vorlage, rechts was gebaut wird):

| Vorlage (deutsch) | Taskroom |
|---|---|
| Neue Aufgabe | New task |
| Aufgaben suchen | Search tasks |
| Inbox · Projekte | Inbox · Projects |
| Alle · Arbeit · Privat · Eigene | All · Work · Personal · Side projects |
| Kontext | Context |
| Offen · In Bearbeitung | Open · In progress (ab M3) |
| Heute (Stern) | Today mark – Knopf beschriftet `Today` |
| Erledigen | Complete |
| Verschieben | Move |
| Wartet · Zurückgestellt · Erledigt | Waiting · Snoozed · Done |
| Notiz · Unteraufgaben | Note · Checklist (Links „+ Note“, „+ Checklist“) |
| Zwischenstände | Progress updates |
| Details · Termin | Details · Due date (`Today` · `Tomorrow` · `Pick date` · `Remove`) |
| fällig / überfällig | due 18.12. · due today · overdue |

## 8 · Aufbau am PC (ab 900 px Breite)

Zwei Spalten: Seitenleiste links (`--width-sidebar`, `--surface-sunken`), rechts die Hauptfläche (`--surface`,
Trennlinie `--line` links). Vorlage: `taskroom-desktop-inspector.png`, `taskroom-overview.png`.

### 8.1 Seitenleiste – Reihenfolge von oben nach unten

1. **Kopf:** Symbol + „Taskroom“; ein Klick öffnet das **App menu** (All done, Trash, Settings, Sign out).
   Kein „Prototype“-Hinweis.
2. **New task**: Hauptknopf über die ganze Breite, Akzent, mit Tastenhinweis `N` als kleine Taste.
3. **Search tasks**: Eingabefeld über die ganze Breite, Symbol `search` links, `--surface-raised`, Rahmen `--line`.
4. **Navigation:** `Inbox` und `Projects`, je eine Zeile mit Symbol, Name und Anzahl rechts (`--ink-muted`).
   Der aktive Eintrag hat `--surface-active`.
5. **Area filter:** `All · Work · Personal · Side projects` als kleine Schaltflächen in einer Reihe, Areas mit Punkt.
   Gewählt = `--surface-active`, sonst ohne Fläche.
6. **Inbox-Liste:** flach, ohne Überschriften nach Area oder Project (Spec M2). Oben, was zuletzt in die Inbox kam.
7. **Gruppen** unter einer Trennlinie, zu Beginn zugeklappt: `Blocked` (ab M5), `Waiting`, `Snoozed`, `Done` – je Pfeil,
   Name, Anzahl rechts. Aufgeklappt zeigen sie Zeilen wie die Inbox.

Kein Fußbereich: „Projekt anlegen“ steht in der Projects-Ansicht, „Reset“ gibt es nicht.

Solange etwas im Suchfeld steht, **ersetzt die Trefferliste** die Punkte 6 und 7 (Issue #13). `Esc` oder ein
leeres Feld bringt sie zurück.

### 8.2 Aufgabenzeile (Inbox, Gruppen, Treffer, Project view)

Höhe mindestens `--size-row`, Innenabstand waagerecht `--space-2`, Ecken `--radius-md`.

```
[○]  Titel der Aufgabe ……………………………  [Zusatz]  [☆]
     • Kunde Meier                               (nur wenn Project)
```

- **Kreis links**: hakt mit einem Klick ab (Complete). Eigene Trefferfläche, öffnet nicht die Task.
- **Fortschrittsring** (ab M3, Nutzer 22.12.2026): An offenen Tasks mit Checklist ist der Kreis ein Ring mit einem
  Abschnitt je Punkt, erledigte in `--accent`, offene in `--progress-ring-track`. Ab 9 Punkten ein durchgehender
  Bogen, weil einzelne Abschnitte dann verschwimmen. Sind alle Punkte abgehakt, ist der Ring ganz blau, aber innen
  leer; der Haken kommt erst mit Complete. Der Zähler „2/5“ bleibt daneben stehen. Ein Klick erledigt die ganze Task.
- **Titel**: eine Zeile, abgeschnitten mit „…“, Instrument Sans, `--ink-secondary` (überfahren/gewählt `--ink`).
- **Zweite Zeile** nur bei Project: Punkt in Project-Farbe + Name, caption, `--ink-muted`.
- **Zusatz rechts** (caption, `--ink-muted`, tabellarische Ziffern): in Snoozed „until 15.12.2026“; in Treffern
  und Project view `Waiting`, `Snoozed` oder `Done` als kleine Pille wie die Statuspille.
- **Ab M3, nur an offenen Tasks, vor dem Zusatz:** Checklist-Zähler „2/5“ (`--ink-muted`) und Due date „due
  18.12.“ (`--ink-muted`), „due today“ (`--accent-text`) bzw. „overdue“ (`--danger`). In der Seitenleiste stehen
  sie rechtsbündig untereinander, der Zähler oben, damit der Titel Platz behält; in der Project view nebeneinander.
  Fehlt beides, bleibt die Zeile wie in M2.
- **Ab M6, `In progress` als Pille** nur, wenn allein die Spalte eines Board es setzt. Ein abgehakter Punkt ist schon am Ring zu
  sehen und bekommt keine Pille.
- **Ab M5, Blocked:** In der Gruppe `Blocked` und in der Project view steht unter dem Titel (in der Gruppe unter der
  Project-Zeile) „Blocked by Grundriss ausmessen“, bei mehreren offenen Blockern mit „+1“: caption, `--ink-muted`, eine
  Zeile, der Titel des Blockers wird mit „…“ gekürzt, das „+1“ nie. Pille `Blocked` in Treffern und Project view wie
  `Waiting`. Kein Stern und kein `Back to inbox`, der Platz bleibt frei.
- **Ab M5, Hinweis auf aufgehaltene Fälligkeit:** „blocks 1 due today“ (`--accent-text`) bzw. „blocks 1 overdue“
  (`--danger`), caption, an der Stelle und in der Reihe des Due date. Hat die Task selbst eines, steht der Hinweis danach.
- **Stern rechts außen** nur an offenen, verfügbaren Tasks: Umriss in `--ink-muted`, gesetzt gefüllt in
  `--accent`. Eigene Trefferfläche, verschiebt nichts.
- **Back to inbox** (`undo-2`, nur Symbol mit `aria-label`) in Waiting und Snoozed an der Stelle des Sterns.
  Am PC sichtbar beim Überfahren, bei Fokus und an der gewählten Zeile; am iPhone immer.
- Ganze Zeile klickbar → öffnet die Task view. Gewählte Task: `--surface-active`.

### 8.3 Task view (Hauptfläche)

1. **Kopfzeile** oben, Höhe `--space-12`, Linie `--line` unten. Links die Zuordnung als Breadcrumb: Punkt +
   `Work / Kunde Meier` (label, `--ink-secondary`); der Project-Name führt zur Project view. Ohne Zuordnung
   bleibt die Kopfzeile leer. Rechts nichts („Übersicht“, „Angepinnt“ der Vorlage gibt es nicht).
2. **Titel** in Literata, task-title-Größe, direkt bearbeitbar, höchstens `--width-task-body` breit, links mit
   großem Abstand (`--space-16`) wie in der Vorlage.
3. **Ab M3** darunter, gleiche linke Kante wie der Titel:
   - Ohne Inhalt nur zwei leise Links nebeneinander: `+ Note`, `+ Checklist` (caption, `--ink-muted`, überfahren
     `--ink-secondary`). Eine einfache Task sieht damit fast aus wie in M2.
   - **Note:** mehrzeiliges Textfeld ohne Rahmen im Ruhezustand (Fokus wie Eingabefeld), Instrument Sans,
     `--ink-secondary`; wächst mit dem Text. Rechts darunter bei Netzfehler leise `Not saved`.
     Wurde sie inzwischen woanders geändert, steht darunter ein Kasten (`--surface-raised`, Rahmen `--line-strong`,
     `--radius-md`) mit einem Satz, der anderen Fassung unter `Other version` und zwei zweitrangigen Knöpfen
     `Use other version` und `Keep my text`. Kein Dialog, der eigene Text bleibt darüber bearbeitbar.
   - **Checklist:** Überschrift `Checklist` (label, `--ink-muted`) mit Zähler „2/5“, darunter Punkte als Zeilen
     (Kreis zum Abhaken wie 8.2, Text direkt bearbeitbar, abgehakt `--ink-muted` und durchgestrichen, `…` bzw.
     Löschen-Symbol beim Überfahren). Am PC links ein Griff (`grip-vertical`, nur beim Überfahren) zum
     Umsortieren. Am Ende ein Eingabefeld `Add item`. Vorlage: Hauptfläche in `taskroom-desktop-inspector.png`.

### 8.4 Inspector („Context“) – schwebend rechts

Vorlage: rechte Karte in `taskroom-desktop-inspector.png`, Idee aus der T3-Code-Referenz.
`--surface-raised`, Rahmen `--line-strong`, `--radius-xl`, `--shadow-popover`, Breite `--width-inspector`,
Abstand `--space-8` zu oben und rechts. Kompakt, kein Dashboard, nie ein zweiter Aufgabeninhalt.

Reihenfolge in M2:

1. Kopf: `Context` + Knopf `…` (More actions: Delete).
2. Zeile: Statuspille (`Open`) links, Stern-Knopf `Today` rechts (Umriss bzw. gefüllt in `--accent`).
3. Zeile: `Complete` (Hauptknopf, Akzent) und `Move` (zweitrangig, mit `chevron-down`), gleich breit nebeneinander.
4. Nur wenn zugeordnet, unter einer Linie: Zuordnungszeile – Punkt, Project-Name (`--ink`), darunter die Area
   (caption, `--ink-muted`), rechts `chevron-right`; führt zur Project view. Nur Area: Punkt + Area, ohne Pfeil.

Ab M3: Statuspille zeigt `In progress` mit dem Fortschrittsring (8.2), sobald ein Checklist item abgehakt ist. Sie
ersetzt nur `Open`; `Waiting` und `Snoozed` bleiben stehen (Nutzer 22.12.2026). Unter der Zuordnungszeile folgen,
je durch eine Linie getrennt und wie in der Vorlage:

5. **Details** (aufklappbar): Area und Project (nur Anzeige, ändern über Move) und `Due date` mit Menü
   `Today` · `Tomorrow` · `Pick date` · `Remove` (Datum deutsch, ab heute).
   **Ab M5**, nur an Tasks mit Project: `Blocked by` mit leisem Knopf `Add`; darunter je Blocker eine Zeile mit Kreis
   (nur Anzeige: `circle` bzw. `circle-check`), Titel (erledigt `--ink-muted` und durchgestrichen) und Symbol-Knopf `x`.
   Darunter `Blocks` mit denselben Zeilen ohne `x`, nur wenn es welche gibt. Ein Klick auf den Titel öffnet die Task.
   Statuspille: `Blocked` ersetzt `Open` und `In progress`; `Waiting` und `Snoozed` bleiben stehen.
6. **Progress updates** (aufklappbar) mit Anzahl; darin Eingabefeld und Einträge, neueste oben, je Datum
   (caption, `--ink-muted`) und Text; bearbeiten und löschen über `…` am Eintrag.
7. **Checklist** nur wenn vorhanden: Zähler „2/5“ und Fortschrittsbalken (`--accent`); Klick springt zur Checklist
   in der Task view. Die Punkte selbst stehen nie im Inspector.

### 8.5 Projects und Project view (Issue #12)

Kein eigenes Vorlagenbild. Aufbau wie die Trash-Ansicht aus M1, gleiche Abstände:

- **Projects:** Überschrift `Projects` (title), daneben zweitrangiger Knopf `New project`. Darunter je Area eine
  Gruppenüberschrift (label, `--ink-muted`) und Zeilen: Punkt in Project-Farbe, Name, Anzahl offener Tasks
  rechts. Umbenennen, Farbe, Delete über `…` an der Zeile (Delete nur bei leerem Project, sonst nicht da).
- **Project view:** Kopfzeile wie Task view (Punkt + Area), Titel = Project-Name in Literata, darunter die
  offenen Tasks als Aufgabenzeilen (8.2), Waiting und Snoozed mit Pille.
- **Project view ab M5:** eine Liste ohne Zwischenüberschriften in dieser Reihenfolge: machbare Tasks, Blocked, Waiting,
  Snoozed. Am Ende dieser Liste das Eingabefeld `Add task`, gebaut wie `Add item` der Checklist (8.3), auch wenn das
  Project leer ist. Darunter mit Trennlinie die aufklappbare Gruppe `Done` mit Anzahl, zu Beginn zugeklappt, Baustein wie in der
  Seitenleiste. Ist im Project nichts erledigt, gibt es die Gruppe nicht (Nutzer 24.12.2026).

### 8.6 Board (ab M6)

Vorlage ist das klickbare Muster (Branch `muster/m6-boards`, Ordner `docs/muster/m6-boards/`, `index.html` öffnen), Aussehen A
vom Nutzer gewählt am 26.12.2026. Der Code dort ist Wegwerf-Code, die Maße und Abstände gelten.

- **Reiter** unter dem Project-Namen: `List`, je Board einer, dahinter `…` für das offene Board und leise
  `New board` mit `plus`. Gewählt = `--surface-active` wie beim Area filter. Ohne Board gibt es nur das leise `New board`.
- **Menü des Board:** `New column`, Trennlinie, `Rename board`, `Delete board`, am PC und am iPhone (Nutzer 29.12.2026, statt eines
  Knopfs neben der letzten Spalte). Die neue Spalte steht vor Done und rückt ins Bild.
- **Spalte:** Breite `--width-board-column` (240). Kopf (label, `--ink-secondary`): Symbol des Zustands, Name, Anzahl
  (`--ink-muted`), rechts `…`. Spalten ohne Zustand haben kein Symbol. In progress ist ein Kreis mit halb gefüllter Mitte,
  Waiting `hourglass`, Done `circle-check`. Leer steht dort `No tasks`. Passen nicht alle Spalten nebeneinander, scrollt das Board
  waagerecht, lange Spalten scrollen für sich.
- **Column style:** `Panels` (Vorgabe): Spalte auf `--surface-sunken`, `--radius-xl`, so hoch wie ihr Inhalt. `Lines`: keine
  Fläche, zwischen den Spalten eine Linie `--line` über die ganze Höhe. Karten sehen in beiden gleich aus. Die Wahl hängt nur am
  Attribut am `html`-Element, wie die Animation strength.
- **Karte:** `--surface-raised`, Rahmen `--line`, `--radius-md`; überfahren Rahmen `--line-strong`; geöffnet `--surface-active` mit
  Rahmen `--line-strong`. Titel höchstens drei Zeilen. Darunter in caption, nur was es gibt: `ban` und „Blocked by …“ mit „+1“
  (Titel der Karte dann `--ink-secondary`), Checklist-Zähler, Due date in den Farben aus 8.2, „Snoozed until 01.01.“, `Waiting`
  nur auf Boards ohne Waiting-Spalte. In Done `--ink-muted` und durchgestrichen. Kein Kreis, kein Stern, kein Project-Name.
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
- **Task neben dem Board:** rechts, Breite `--width-board-task` (384), Trennlinie `--line`, oben `x`, `Esc` schließt. Inhalt und
  Reihenfolge: Titel (`--text-task-title-touch-*`), Statuspille und Stern, `Complete` und `Move`, Note, Checklist, danach Details und
  Progress updates wie im Inspector. Kein schwebender Inspector daneben.
- **In den Details** steht `Board` mit einer Zeile je Board: „Umbau · Review“.

## 9 · Aufbau am iPhone (unter 900 px)

Ein Bildschirm nach dem anderen. Vorlage: `taskroom-mobile-inbox.png`, `taskroom-mobile-simple-task.png`,
`taskroom-mobile-detail.png`, `taskroom-mobile-context.png`. Alle Trefferflächen 44 px, sichere Ränder
(`env(safe-area-inset-*)`) oben und unten beachten.

- **Startbildschirm** = Seitenleiste in voller Breite, gleiche Reihenfolge wie 8.1, aber **ohne** den Knopf
  `New task` oben: Erfassen ist der **runde Knopf** unten rechts (`--size-fab`, Akzent, `plus`), über dem
  sicheren Rand. Die Liste darf unter ihm nicht unbedienbar werden (Abstand unten frei halten).
- **Task view:** Kopfzeile mit `chevron-left` (Back), Breadcrumb, rechts `…`. Titel in Literata
  (`--text-task-title-touch-*`).
- **Action bar** statt Inspector: schwebend unten, `--surface-raised`, Rahmen `--line-strong`, `--radius-xl`,
  seitlich `--space-3` Abstand, über dem sicheren Rand.
  - Zeile 1: Statuspille links, `Today`-Stern rechts.
  - Zeile 2: `Move` (zweitrangig) und `Complete` (Hauptknopf, breiter). Ab M3 kommt `Context` als dritter Knopf
    dazu (zweitrangig); er öffnet das **Context sheet** wie in `taskroom-mobile-context.png` mit Details,
    Progress updates und Fortschritt der Checklist (gleicher Inhalt wie Inspector 5–7, ab M5 mit `Blocked by` und
    `Blocks`).
- **Task view am iPhone ab M3:** Note und Checklist wie 8.3, Vorlage `taskroom-mobile-detail.png`. Kein Griff,
  kein Umsortieren.
- **Menüs werden Sheets:** Was am PC ein Menü ist (Move, App menu, `…`), kommt am iPhone als Blatt von unten:
  `--surface-raised`, oben `--radius-lg`, Abdunklung `--scrim` dahinter, Einträge 44 px hoch, über dem sicheren Rand.

- **Board ab M6** (Muster wie 8.6, Handy-Format): unter den Reitern die Namen aller Spalten mit Anzahl in einer Reihe, die
  aktuelle mit Linie in `--ink-secondary` darunter, rechts `…` für diese Spalte. Eine Spalte füllt den Bildschirm; gewechselt wird
  durch Wischen oder Antippen des Namens. `…` an der Karte ist immer sichtbar und öffnet ein Sheet. Kein Ziehen. Eine Karte öffnet
  die gewohnte Task view, zurück führt zur selben Spalte.

### 9.1 Widget auf dem Home-Bildschirm (ab M7)

Richtung vom Nutzer bestätigt am 24.12.2026, genauer am 26.12.2026. Das Widget zeigt nur an: **keine Knöpfe, kein Plus.** Die
Kreise stehen da wie in 8.2, haken hier aber nicht ab: Ein Tipp auf die Zeile öffnet die Task.

- **Fläche:** durchgehend `--surface` ohne Verlauf, feiner Rahmen `--line-strong`. Ausnahme sind die durchsichtigen und
  eingefärbten Darstellungen von iOS. Titel `--ink`, Nebentext `--ink-muted`.
- **Schrift:** eigene Schnitte von Instrument Sans (`ios/werkzeug/schrift.py`), etwas kräftiger und weiter als im Web.
- **Zeile:** Kreis (`--ink-muted`), Titel, eine Zeile, abgeschnitten mit „…“. Rechts wie in 8.2 „due today“ (`--accent-text`),
  „overdue“ (`--danger`), der Stern oder der Checklist-Zähler. Beim Today mark steht der Stern nur, wenn keine Fälligkeit
  dasteht. Er ist hier anders als in Abschnitt 6 ein Umriss in `--accent-text`: Er zeigt nur an, einen leeren Stern gibt
  es im Widget nicht (abgenommen mit Build 14).
- **Abstände:** am abgenommenen Entwurf gemessen und deshalb nicht alle im 4-px-Raster. Sie stehen gesammelt in `WidgetStyle`
  (`ios/Shared/WidgetViews.swift`).
- **Today, mittel und groß:** links eine schmale Spalte mit Wochentag (`--accent-text`) und großer Tageszahl, rechts die Tasks.
- **Inbox, mittel und groß:** oben „Inbox“ mit Anzahl, größer und deutlich kräftiger als die Titel und mit Abstand abgesetzt,
  darunter die Tasks.
- **Klein:** Today mit Wochentag, Tageszahl, der ersten Task und „+3 more“. Inbox mit „Inbox“ und großer Anzahl.
- **Groß** ist mittel mit mehr Zeilen, kein eigener Aufbau.
- **Letzter Stand:** „as of 14:05“ in caption, `--ink-muted`, unauffällig am Rand und nur in den Fällen aus der Spec.

### 9.2 Meldungen der iPhone-App (ab M7)

Die Hülle zeigt selbst nur Meldungen, mit den Farben von oben und den Schriftschnitten des Widgets. Taskroom beginnt unter
der Uhr, darüber liegt `--surface-sunken`; so gerät beim Scrollen nichts unter Uhr oder Kamera.

- **Keine Verbindung:** ganzer Bildschirm in `--surface-sunken`, mittig „Can’t reach Taskroom“ (`--ink`), darunter ein Hinweis
  (`--ink-muted`), dann `Try again` als Hauptknopf und `Open Tailscale` als zweitrangiger Knopf, gleich breit, 44 px hoch.
  Während eines Versuchs heißt der Hauptknopf `Trying…` und ist gesperrt, mit den Farben des gesperrten Hauptknopfs im Web
  (`--accent-soft`, `--accent-text`). Die Überschrift hat Größe title, alles Übrige ui.
- **Laden:** dauert es länger als eine Sekunde, steht mittig leise „Loading…“ (`--ink-muted`).

## 10 · Wiederkehrende Bausteine

| Baustein | Aussehen |
|---|---|
| Hauptknopf | `--accent`, Schrift `--on-accent`, `--radius-md`, Höhe `--size-control`; überfahren `--accent-hover`. Höchstens einer je Fläche |
| Zweitrangiger Knopf | `--surface-raised`, Rahmen `--line`, Schrift `--ink`; überfahren Rahmen `--line-strong`, Fläche `--surface-hover` |
| Leiser Knopf | ohne Fläche, Schrift `--ink-secondary`; überfahren `--surface-hover` |
| Symbol-Knopf | quadratisch `--size-control`, leise; immer mit `aria-label` |
| Eingabefeld | `--surface-raised`, Rahmen `--line`, überfahren `--line-strong`, Fokus Rahmen `--accent`; Platzhalter `--ink-muted` |
| Statuspille | Rahmen `--line-strong`, `--radius-round`, label-Größe, `--ink-secondary`, kleines Symbol links |
| Tastenhinweis | kleine Taste: Rahmen `--line-strong`, `--radius-sm`, caption |
| Menü (PC) | am auslösenden Knopf verankert, `--surface-raised`, Rahmen `--line-strong`, `--radius-lg`, `--shadow-popover`, Breite `--width-popover`, Innenabstand `--space-1`; Einträge wie Zeilen, Trennlinie `--line` zwischen Gruppen; Haken `check` am gewählten Eintrag |
| Move-Auswahl | Am PC ein Menü am Knopf „Move“ (keine Abdunklung, kein „Close“, schließt mit `Esc` oder Klick daneben), am iPhone ein Sheet. Kein Auswahlfeld des Browsers (`<select>`). Drei Teile: Area/Project (nach Area gruppiert, mit Punkten, „No area“ zum Entfernen), `Waiting`, `Snooze` → `Tomorrow` · `Next week` · `Pick date` (Datum deutsch, nur ab morgen) |
| Auswahl der Blocker (ab M5) | wie die Move-Auswahl: am PC Menü am Knopf `Add`, am iPhone Sheet. Oben ein Suchfeld `Search tasks`, darunter die offenen Tasks des Project als einfache Zeilen (nur Titel). Gesperrte Zeilen wie gesperrte Menüeinträge, darunter caption `Would create a loop`. Eine Wahl fügt hinzu und schließt die Auswahl |
| Hinweis vor dem Umzug (ab M5) | in der Move-Auswahl selbst, kein eigener Dialog: Satz `Removes 2 “Blocked by” links`, darunter `Cancel` (zweitrangig) und `Move` (Hauptknopf) |
| Dialog | über `DialogShell`: `--surface-raised`, `--radius-xl`, `--shadow-dialog`, Breite `--width-dialog`, Abdunklung `--scrim`; Knöpfe rechts, Hauptaktion ganz rechts |
| Toast mit Undo | unten, `--surface-raised`, Rahmen `--line-strong`, `--shadow-popover`; Text `--ink`, `Undo` in `--accent-text`. Am PC unten in der Hauptfläche, am iPhone über der Action bar bzw. dem runden Knopf. 10 Sekunden |
| Leerer Zustand | ein kurzer Satz, `--ink-muted`, keine Bilder („Inbox zero“, „No tasks found“) |
| Laden / Fehler | leiser Satz an der Stelle der Liste; Fehler mit Knopf `Try again`; nie ein Dialog |

## 11 · So baust und prüfst du eine Oberfläche

1. Issue, Spec, Glossar und **dieses Dokument** lesen.
2. Das Vorlagenbild aus dem Issue ansehen; gibt es keins, die nächstliegende Ansicht im heutigen Stand
   (`docs/abnahme/`, `docs/screenshots/`) und Abschnitt 8.5 bzw. 10.
3. Bauen – nur mit Design-Werten, Texten aus `en.ts` und vorhandenen Bausteinen. Ein neues Muster nur, wenn
   keins passt; dann im PR unter **„Neue Muster“** erklären.
4. Screenshots am PC (1280 × 800) und im Handy-Format (390 × 844) aufnehmen und **ansehen**. Mit Vorlage und
   diesem Dokument vergleichen:
   - [ ] Reihenfolge und Anordnung wie 8 bzw. 9
   - [ ] nur erlaubte Elemente, nichts aus Abschnitt 12, keine toten Knöpfe
   - [ ] Akzent nur an den Stellen aus 2, höchstens ein Hauptknopf je Fläche
   - [ ] Area-/Project-Farben nur als Punkt
   - [ ] Literata nur für Task- und Project-Titel und Progress updates
   - [ ] Abstände auf dem 4-px-Raster, gleiche Abstände wie benachbarte Ansichten
   - [ ] am iPhone alles mindestens 44 px, nichts unter Action bar, rundem Knopf oder sicherem Rand
   - [ ] Fokus mit Tastatur sichtbar, jeder Symbol-Knopf hat einen Namen
   - [ ] Datum deutsch, Texte englisch wie im Glossar
5. Im PR: Screenshots einbetten, **„Abweichungen von der Vorlage“** mit Grund. Steht dort nichts, heißt das:
   sieht aus wie Vorlage und dieses Dokument.

## 12 · Was die Vorlagenbilder zeigen, aber nicht gebaut wird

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

## 13 · Unterschiede zum heutigen Stand (beim nächsten passenden Issue angleichen)

Stand 23.12.2026: Suchfeld, `Projects`, die Reihenfolge der Seitenleiste (8.1), der Breadcrumb (8.3) und die
Symbole aus Abschnitt 6 sind gebaut. Weicht die App ab, kommt es hierher.

- **Gesperrter Hauptknopf** (`Sign in`, `Snooze` bei `Pick date`): blass blau (`--accent-soft`,
  `--accent-text`) statt `--ink-faint` ohne Akzent (Abschnitte 2 und 5). Ob er grau werden soll, entscheidet der
  Nutzer.

## Quellen

- Konzeptpaket `docs/konzept/` (Screenshots, Demo, `docs/GESTALTUNG.md`).
- Builderr, Design „Graphite“ (`design/system/README.md`, `design/tokens.json`, Stand 06.12.2026) – Regeln für
  Flächen, Text, Akzent, Zustände, Bewegung und Sprache hier übernommen, damit sie ohne Zugriff auf Builderr
  lesbar sind.
- T3-Code-Screenshot `docs/konzept/assets/reference/t3-code-floating-inspector-reference.png` – schwebende
  Leiste rechts, kompakte Seitenleiste, tiefes Schwarz.
