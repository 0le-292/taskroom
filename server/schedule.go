package main

import (
	"errors"
	"time"

	"github.com/pocketbase/pocketbase/core"
)

// Platzhalter aus M2.1 (Issue #7): Die Tests in m2_*_test.go legen das Verhalten fest, M2.2 setzt
// es hier um. Namen und Signaturen sind Teil der Vorgabe; die Tests rufen sie direkt auf.

// errNotImplemented meldet, dass M2.2 diese Stelle noch nicht umgesetzt hat.
var errNotImplemented = errors.New("noch nicht umgesetzt (M2.2)")

// Tagesumschaltung (Spec M2, User Stories 13, 14 und 18): läuft jede Minute und ist wiederholbar.
const (
	dayRolloverJobID    = "dayRollover"
	dayRolloverSchedule = "* * * * *"
)

// resolveSnoozeDate wandelt die Wahl beim Snooze in den Rückkehrtag (YYYY-MM-DD, Kalendertag in
// Europe/Berlin) um, bezogen auf now: "tomorrow", "next_week" (nächster Montag; ist heute Montag,
// der Montag in sieben Tagen) oder ein Datum YYYY-MM-DD ab morgen. Alles andere ist ein Fehler.
func resolveSnoozeDate(choice string, now time.Time) (string, error) {
	_, _ = choice, now
	return "", errNotImplemented
}

// dayRollover holt zurückgestellte Tasks zurück, deren Rückkehrtag in Europe/Berlin erreicht ist
// (availability available, snooze_date leer, inbox_at = 0:00 Uhr des Rückkehrtags), und entfernt
// Today marks von vergangenen Tagen. Mehrfaches Ausführen ändert nichts weiter.
func dayRollover(app core.App, now time.Time) error {
	_, _ = app, now
	return nil
}
