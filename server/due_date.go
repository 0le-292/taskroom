package main

import (
	"errors"
	"time"
)

// Platzhalter aus M3.1 (Issue #27): Die Tests in m3_*_test.go legen das Verhalten fest, M3.2 setzt
// es um. Name und Signatur sind Teil der Vorgabe; m3_due_date_test.go ruft die Funktion direkt auf.

// errDueDateNotImplemented meldet, dass M3.2 diese Stelle noch nicht umgesetzt hat.
var errDueDateNotImplemented = errors.New("noch nicht umgesetzt (M3.2)")

// resolveDueDate wandelt die Wahl beim Due date in den Kalendertag YYYY-MM-DD (Europe/Berlin) um,
// bezogen auf now: "today", "tomorrow", ein Datum YYYY-MM-DD ab heute oder "" (kein Due date,
// Ergebnis ""). Alles andere ist ein Fehler.
func resolveDueDate(choice string, now time.Time) (string, error) {
	_, _ = choice, now
	return "", errDueDateNotImplemented
}
