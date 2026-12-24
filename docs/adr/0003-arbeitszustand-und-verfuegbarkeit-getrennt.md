# 0003 Arbeitszustand und Verfügbarkeit getrennt

Stand: 12.12.2026

Eine Task hat zwei unabhängige Angaben: **Status** (`open`, `done`) und **Availability** (`available`,
`planned`, `waiting`, `snoozed`). Ob sie im **Trash** liegt, ist eine dritte, ebenfalls unabhängige Angabe.
Die **Inbox** ergibt sich daraus: offen, verfügbar, nicht im Trash. Bereich und Projekt haben keinen Einfluss.

## Warum

Die Konzeptdemo hält alles in einem einzigen Statusfeld (`open`, `waiting`, `planned`, `snoozed`, `done`).
Damit geht beim Erledigen verloren, ob eine Aufgabe vorher wartete, und Rückgängig muss den alten Wert erraten
oder den ganzen früheren Zustand zurückspielen. Letzteres löscht Änderungen an anderen Aufgaben. Das bestätigte
Konzept trennt die Begriffe ohnehin („Offen und Erledigt sind die eigentlichen Arbeitszustände“).

## Folgen

- Complete, Reopen, Delete und Restore ändern jeweils genau eine Angabe einer Task. Undo kehrt genau diese eine
  Änderung um.
- Restore braucht kein gemerktes „vorheriger Ort“: Status und Availability sind beim Delete unverändert geblieben.
- „In Bearbeitung“ ist kein Status, sondern wird ab M3 aus der Checklist abgeleitet.

## Nachtrag 13.12.2026

`planned` entfällt (Befragung zu M2): Ohne Datum überschnitt es sich mit `snoozed`, mit Datum mit `waiting`
bzw. einem Termin. Availability hat seither drei Werte: `available`, `waiting`, `snoozed`. Die Trennung von
Status und Availability bleibt unverändert.

## Nachtrag 23.12.2026

**Blocked** (M5) ist kein vierter Wert von Availability, sondern wird aus den Verbindungen „Blocked by“ abgeleitet. Als
gespeicherter Wert müsste ihn jede Änderung an jedem Blocker nachführen (Complete, Reopen, Delete, Restore, Undo), und er
überschriebe ein gleichzeitiges `waiting` oder `snoozed`. Die Inbox ist seither: offen, verfügbar, nicht blockiert, nicht
im Trash. Der Server speichert nur den Zeitpunkt, zu dem eine Task frei wird (`inbox_at`), damit sie oben steht.
