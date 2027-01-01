package main

import (
	"database/sql"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tools/types"
)

// registerHooks verdrahtet die serverseitigen Pruefungen und den Aufraeumjob. Dieselbe Funktion
// nutzen Binary und Tests.
func registerHooks(app core.App) {
	app.OnRecordUpdateRequest("tasks", "checklist_items", "progress_updates").BindFunc(patchCurrentRecord)
	registerTepHooks(app)
	registerProjectHooks(app)
	registerBlockerHooks(app)
	registerBoardHooks(app)
	registerPeriodHooks(app)
	registerTaskContentHooks(app)
	registerRepeatHooks(app)
	app.OnServe().BindFunc(registerSearch)
	app.OnServe().BindFunc(registerWidget)
	app.OnServe().BindFunc(registerMoveUndo)
	app.Cron().MustAdd(dayRolloverJobID, dayRolloverSchedule, func() {
		if err := dayRollover(app, clock()); err != nil {
			app.Logger().Error("Tagesumschaltung fehlgeschlagen", "error", err)
		}
	})

	// PocketBase ergänzt nicht gesendete Felder aus dem vorhandenen Datensatz.
	// Nur ein ausdrücklich mitgeschickter, unveränderter Zeitpunkt bedeutet Undo.
	app.OnRecordUpdateRequest("tasks").BindFunc(func(e *core.RecordRequestEvent) error {
		info, err := e.RequestInfo()
		if err != nil {
			return err
		}
		_, sent := info.Body["inbox_at"]
		old := e.Record.Original().GetDateTime("inbox_at")
		current := e.Record.GetDateTime("inbox_at")
		e.Record.Set("undoMove", sent && !old.IsZero() && current.Equal(old))
		return e.Next()
	})

	// Laeuft vor der Feldpruefung von PocketBase, bei jedem Speichern einer Task (Schnittstelle,
	// Verwaltung, Code).
	app.OnRecordValidate("tasks").BindFunc(func(e *core.RecordEvent) error {
		// Titel ohne fuehrende und folgende Leerzeichen speichern (GLOSSARY.md, Title), damit ein
		// Titel nur aus Leerzeichen als leer abgewiesen wird.
		e.Record.Set("title", strings.TrimSpace(e.Record.GetString("title")))
		if err := applyProject(e.App, e.Record); err != nil {
			return err
		}
		now := nowDateTime()
		if err := applyAvailability(e.Record, now.Time()); err != nil {
			return err
		}
		applyServerTimestamps(e.Record, now)
		if err := prepareRepeat(e.Record); err != nil {
			return err
		}
		return e.Next()
	})

	app.Cron().MustAdd(purgeJobID, purgeSchedule, func() {
		removed, err := purgeTrash(app, clock())
		if err != nil {
			app.Logger().Error("Purge des Trash fehlgeschlagen", "error", err)
			return
		}
		app.Logger().Info("Purge des Trash", "removed", removed)
	})
}

// PocketBase reads the record before starting the save transaction. Reapply
// only the submitted fields to the latest version so that concurrent edits
// survive and rules such as the due date limit see the current values.
func patchCurrentRecord(e *core.RecordRequestEvent) error {
	info, err := e.RequestInfo()
	if err != nil {
		return err
	}
	app := e.App
	defer func() { e.App = app }()
	return app.RunInTransaction(func(tx core.App) error {
		old := e.Record.Original()
		current, err := tx.FindRecordById(e.Collection, old.Id)
		if errors.Is(err, sql.ErrNoRows) {
			return e.NotFoundError("Record not found.", err)
		}
		if err != nil {
			return err
		}
		// An ID can be reused after deletion. Never carry the previous
		// record's access check over to another owner or task.
		if current.GetString("owner") != old.GetString("owner") || current.GetString("task") != old.GetString("task") {
			return e.NotFoundError("Record not found.", nil)
		}
		for key := range info.Body {
			if e.Collection.Fields.GetByName(key) != nil {
				current.SetRaw(key, e.Record.GetRaw(key))
			}
		}
		e.App = tx
		e.Record = current
		return e.Next()
	})
}

// applyServerTimestamps leitet completed_at und deleted_at aus dem Wechsel von Status bzw. Trash
// ab (Spec M1, Datenmodell: "Zeitstempel setzt der Server, nicht die App"). Ein Zeitwert der App
// zaehlt nie:
//
//   - completed_at: beim Wechsel auf done die Serverzeit, solange done der alte Wert, sonst leer.
//   - deleted_at: Die App legt eine Task in den Trash, indem sie irgendeinen Zeitpunkt sendet,
//     und holt sie zurueck, indem sie ihn leert. Beim Wechsel in den Trash gilt die Serverzeit,
//     im Trash bleibt der alte Wert (ein zweites Delete verschiebt den Purge nicht).
//
// Beides ist damit wiederholbar: zweimal senden ergibt dasselbe wie einmal (ADR 0002). Eine neue
// Task beginnt nie im Trash.
func applyServerTimestamps(record *core.Record, now types.DateTime) {
	original := record.Original()
	isNew := record.IsNew()

	wasDone := !isNew && original.GetString("status") == "done"
	switch {
	case record.GetString("status") != "done":
		record.Set("completed_at", "")
	case wasDone && !original.GetDateTime("completed_at").IsZero():
		record.Set("completed_at", original.GetDateTime("completed_at"))
	default:
		record.Set("completed_at", now)
	}

	wasDeleted := !isNew && !original.GetDateTime("deleted_at").IsZero()
	switch {
	case isNew || record.GetDateTime("deleted_at").IsZero():
		record.Set("deleted_at", "")
	case wasDeleted:
		record.Set("deleted_at", original.GetDateTime("deleted_at"))
	default:
		record.Set("deleted_at", now)
	}
}

// Aufraeumjob (Spec M1): taeglich, entfernt Tasks, die laenger als 30 Tage im Trash liegen.
const (
	purgeJobID     = "purgeTrash"
	purgeSchedule  = "30 3 * * *" // 03:30 UTC, nachts in Berlin
	trashRetention = 30 * 24 * time.Hour
)

// purgeTrash entfernt endgueltig alle Tasks, deren deleted_at vor now minus 30 Tagen liegt, und
// meldet die Anzahl. Tasks ausserhalb des Trash beruehrt die Funktion nie. Dazu raeumt sie den Stand geloeschter
// Werkzeuge weg, den Undo nicht mehr braucht (Spec M10).
func purgeTrash(app core.App, now time.Time) (int, error) {
	if err := purgeDeletedTools(app, now); err != nil {
		return 0, err
	}
	cutoff, err := types.ParseDateTime(now.Add(-trashRetention))
	if err != nil {
		return 0, err
	}
	// Der Stichtag ist ein selbst formatierter Zeitwert, keine Eingabe von aussen.
	filter := fmt.Sprintf("deleted_at != '' && deleted_at < '%s'", cutoff.String())

	records, err := app.FindRecordsByFilter("tasks", filter, "", 0, 0)
	if err != nil {
		return 0, err
	}

	removed := 0
	for _, record := range records {
		if err := app.Delete(record); err != nil {
			return removed, err
		}
		removed++
	}
	return removed, nil
}
