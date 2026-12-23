package main

import (
	"database/sql"
	"errors"
	"net/http"
	"slices"
	"strings"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/apis"
	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tools/types"
)

func registerTaskContentHooks(app core.App) {
	app.OnRecordUpdateRequest("tasks").BindFunc(rejectOutdatedNote)

	app.OnServe().BindFunc(func(e *core.ServeEvent) error {
		e.Router.DELETE("/api/taskroom/checklist-items/{id}", deleteForUndo("checklist_items")).Bind(apis.RequireAuth("users"))
		e.Router.DELETE("/api/taskroom/progress-updates/{id}", deleteForUndo("progress_updates")).Bind(apis.RequireAuth("users"))
		return e.Next()
	})

	// Keep the owner check and the choice of the next position in the same
	// transaction as the insert, even when two devices append at once.
	app.OnRecordCreate("checklist_items", "progress_updates").BindFunc(inTransaction)
	app.OnRecordCreateRequest("checklist_items").BindFunc(func(e *core.RecordRequestEvent) error {
		info, err := e.RequestInfo()
		if err != nil {
			return err
		}
		// Zero is a valid position when undoing deletion of the first item.
		_, sent := info.Body["position"]
		e.Record.Set("positionSent", sent)
		return e.Next()
	})

	app.OnRecordCreateRequest("progress_updates").BindFunc(func(e *core.RecordRequestEvent) error {
		info, err := e.RequestInfo()
		if err != nil {
			return err
		}
		// PocketBase parses malformed dates as zero. Only an omitted date
		// should default to now, especially when restoring a deleted update.
		if _, sent := info.Body["written_at"]; sent && e.Record.GetDateTime("written_at").IsZero() {
			return e.BadRequestError("Invalid written_at.", nil)
		}
		return e.Next()
	})

	app.OnRecordValidate("checklist_items", "progress_updates").BindFunc(func(e *core.RecordEvent) error {
		record := e.Record
		owner, taskID := record.GetString("owner"), record.GetString("task")
		if record.IsNew() {
			task, err := e.App.FindRecordById("tasks", taskID)
			if err != nil || task.GetString("owner") != owner {
				return errors.New("invalid task")
			}
		} else {
			old := record.Original()
			if old.GetString("owner") != owner || old.GetString("task") != taskID {
				return errors.New("owner and task cannot change")
			}
		}
		return e.Next()
	})

	app.OnRecordValidate("checklist_items").BindFunc(func(e *core.RecordEvent) error {
		item := e.Record
		item.Set("title", strings.TrimSpace(item.GetString("title")))
		if item.IsNew() && !item.GetBool("positionSent") && item.GetFloat("position") == 0 {
			var position float64
			err := e.App.DB().NewQuery(`
				SELECT COALESCE(MAX(position), 0) + 1 FROM checklist_items WHERE task = {:task}
			`).Bind(dbx.Params{"task": item.GetString("task")}).Row(&position)
			if err != nil {
				return err
			}
			item.Set("position", position)
		}
		return e.Next()
	})

	app.OnRecordValidate("progress_updates").BindFunc(func(e *core.RecordEvent) error {
		update := e.Record
		update.Set("text", strings.TrimSpace(update.GetString("text")))
		now := types.NowDateTime()
		written := update.GetDateTime("written_at")
		switch {
		case !update.IsNew():
			update.Set("written_at", update.Original().GetDateTime("written_at"))
		case written.IsZero():
			update.Set("written_at", now)
		case written.Time().After(now.Time()):
			return errors.New("written_at cannot be in the future")
		}
		return e.Next()
	})
}

// With note_bases the app lists the texts its new note builds on: the saved one it
// started from and its own earlier attempts, any of which may have arrived. If the
// saved note is none of them, another device wrote it: keep that and let the user choose.
// Runs within patchCurrentRecord, so the comparison and the save cannot be split.
func rejectOutdatedNote(e *core.RecordRequestEvent) error {
	info, err := e.RequestInfo()
	if err != nil {
		return err
	}
	value, sent := info.Body["note_bases"]
	bases, _ := value.([]any)
	saved := e.Record.Original().GetString("note")
	// A repeated attempt finds its own text already saved.
	if sent && !slices.Contains(bases, any(saved)) && saved != e.Record.GetString("note") {
		return e.Error(http.StatusConflict, "The note was changed elsewhere.", nil)
	}
	return e.Next()
}

// Return the exact version deleted so Undo can also restore edits from another device.
func deleteForUndo(collection string) func(*core.RequestEvent) error {
	return func(e *core.RequestEvent) error {
		var record *core.Record
		err := e.App.RunInTransaction(func(tx core.App) error {
			var err error
			record, err = tx.FindRecordById(collection, e.Request.PathValue("id"))
			if errors.Is(err, sql.ErrNoRows) || (err == nil && record.GetString("owner") != e.Auth.Id) {
				return e.NotFoundError("Record not found.", nil)
			}
			if err != nil {
				return err
			}
			return tx.Delete(record)
		})
		if err != nil {
			return err
		}
		return e.JSON(http.StatusOK, record)
	}
}
