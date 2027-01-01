# Muster: Libraries in Taskroom (Wegwerf-Code)

**Nicht mergen, nicht in die App übernehmen.** Branch `muster/libraries`, Stand `main` vom 01.01.2027 (`9a8315b`). Frage: Machen Base UI Drawer,
@dnd-kit/react und Base UI Toast Taskroom spürbar besser? Der Nutzer entscheidet je Versuch.

- **`index.html`** ist die ganze Seite in einer Datei: die echte Oberfläche von Taskroom mit erfundenen Daten im Arbeitsspeicher, ohne Verbindung
  zu einem Server. Oben Versuch und Alt / Neu wählen. Unter `?` stehen Klickliste und Bewertung (Quelle: `web/src/muster/anleitung.ts`).
- Starten: `pnpm -C web muster`. Neu bauen: `pnpm -C web muster:build`.
- **Alt** ist der unveränderte Code der App. **Neu** liegt in `web/src/muster/`; die Umschalter sitzen in `DialogShell`, `TaskChecklist`,
  `BoardView`, `BoardCard`, `toast.ts` und `ToastBar`.
- Ohne das Muster gilt Alt; die Tests der App prüfen deshalb weiter den heutigen Stand. Für „Neu“ gibt es keine Tests.

## Versionen und Größe

| Paket                    | Version         | zusätzlich zu laden (gzip)        |
| ------------------------ | --------------- | --------------------------------- |
| `@base-ui/react`, Drawer | 1.10.0          | 42 kB                             |
| `@base-ui/react`, Toast  | 1.10.0          | 29 kB, nach dem Drawer noch 19 kB |
| `@dnd-kit/react`         | 0.5.4 (vor 1.0) | 43 kB                             |
| alle drei                |                 | 103 kB; die App hat heute 167 kB  |

## Was geprüft wurde und was nicht

Geprüft in Chrome mit nachgestellten Fingerbewegungen (390 × 844) und am PC (1440 × 900): Wischen, Scrollen, langes Drücken, Spaltenwechsel,
Tastatur, Änderungen von einem anderen Gerät während des Ziehens, Zeitablauf der Meldungen. Die Bildschirmtastatur war nur simuliert.

Zusätzlich lief `pruefung/webkit.mjs` auf GitHub in WebKit, der Browser-Familie von Safari: Erfassen, Fokus, drei `Undo`, Ziehen mit Maus und
Tastatur. Fingerbewegungen ließen sich dort nicht nachstellen.

**Nur am echten iPhone zu klären:** Sitzt das Sheet über der echten Tastatur, geht sie beim Öffnen sofort auf, ruckelt etwas, löst langes Drücken
auf einer Karte die Link-Vorschau von Safari aus, und hält das Ziehen, wenn die Karte die Spalte wechselt?

## Befunde für einen echten Einbau

- Drawer: Bei Base UI blendet das Sheet sich selbst aus. Taskroom nimmt es sofort weg (DESIGN.md 5.1), `useLeaveMotion` greift dort nicht.
- Drawer: Schließt bei über 0,5 px/ms im Schnitt oder über halber Höhe, nicht einstellbar.
- Drawer: Wegwischen verwirft den Text in `New task`. Vor einem Einbau entscheiden, ob er stehen bleibt.
- dnd-kit: Ohne eigene Texte liest es interne Kennungen vor. Ohne Ablege-Animation geht der Fokus verloren.
- dnd-kit: Unter einer kurzen Spalte zählt ohne eigene Erkennung die zuletzt überfahrene.
- Toast: `Toast.Root` trägt `role="dialog"`. `AppShell` und `BoardView` sperren `N` und `Esc`, solange ein Dialog offen ist.
- Toast: Nach einer Berührung stehen die Zeiten still, bis man woanders hintippt.
