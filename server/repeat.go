package main

import (
	"database/sql"
	"errors"
	"net/http"
	"time"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/apis"
	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tools/types"
)

func registerRepeatHooks(app core.App) {
	app.OnServe().BindFunc(func(e *core.ServeEvent) error {
		e.Router.POST("/api/taskroom/tasks/{id}/undo-complete", undoComplete).Bind(apis.RequireAuth("users"))
		return e.Next()
	})
	// All completion paths use the task save transaction, including card moves.
	app.OnRecordUpdateExecute("tasks").BindFunc(func(e *core.RecordEvent) error {
		task := e.Record
		completing := task.GetString("status") == "done" && task.Original().GetString("status") == "open"
		if completing && task.GetString("repeat") != "" && task.GetDateTime("deleted_at").IsZero() {
			if err := createNextTask(e.App, task); err != nil {
				return err
			}
			clearRepeat(task)
		}
		return e.Next()
	})
	// These records can change without saving their task. Once touched, a
	// successor must survive Undo even if the user later removes that change.
	app.OnRecordCreateExecute("checklist_items", "progress_updates", "cards", "matrix_cards", "periods", "blockers").BindFunc(protectSuccessor)
	app.OnRecordUpdateExecute("checklist_items").BindFunc(protectSuccessor)
	app.OnRecordDelete("checklist_items").BindFunc(inTransaction)
	app.OnRecordDeleteExecute("checklist_items").BindFunc(protectSuccessor)
}

func protectSuccessor(e *core.RecordEvent) error {
	if !e.Record.GetBool("generatedRepeat") {
		_, err := e.App.DB().NewQuery(`
            UPDATE tasks SET repeat_origin=''
            WHERE id IN ({:task},{:blocker}) AND repeat_origin!=''
        `).Bind(dbx.Params{
			"task":    e.Record.GetString("task"),
			"blocker": e.Record.GetString("blocker"),
		}).Execute()
		if err != nil {
			return err
		}
	}
	return e.Next()
}

func clearRepeat(task *core.Record) {
	task.Set("repeat", "")
	task.Set("repeat_day", 0)
	task.Set("show_in_inbox", 0)
}

func lastDay(date time.Time) int {
	return time.Date(date.Year(), date.Month()+1, 0, 0, 0, 0, 0, time.UTC).Day()
}

func prepareRepeat(task *core.Record) error {
	old := task.Original()
	generated := task.GetBool("generatedRepeat")
	// Rollover uses SaveNoValidate and deliberately preserves the origin.
	if !generated {
		task.Set("repeat_origin", "")
	}
	task.Set("next_task", "")
	if !task.IsNew() && old.GetString("status") == "done" {
		if task.GetString("status") == "done" {
			task.Set("next_task", old.GetString("next_task"))
		}
		if !task.GetBool("restoreRepeat") {
			clearRepeat(task)
		}
	}
	repeat, due := task.GetString("repeat"), task.GetString("due_date")
	if repeat == "" || (due == "" && old.GetString("repeat") != "") || (task.IsNew() && task.GetString("status") == "done") {
		clearRepeat(task)
		return nil
	}
	date, err := time.Parse(time.DateOnly, due)
	if err != nil {
		return errors.New("repeat requires a due date")
	}
	limit := 27
	if repeat == "yearly" {
		limit = 364
	}
	lead := task.GetFloat("show_in_inbox")
	if lead < 0 || lead > float64(limit) || lead != float64(int(lead)) {
		return errors.New("invalid show in inbox")
	}
	day := old.GetInt("repeat_day")
	if generated || task.GetBool("restoreRepeat") {
		day = task.GetInt("repeat_day")
	} else if repeat != old.GetString("repeat") || due != old.GetString("due_date") {
		day = date.Day()
	}
	if min(day, lastDay(date)) != date.Day() {
		day = date.Day()
	}
	task.Set("repeat_day", day)
	return nil
}

func createNextTask(app core.App, task *core.Record) error {
	due, err := time.Parse(time.DateOnly, task.GetString("due_date"))
	if err != nil {
		return err
	}
	months := 1
	if task.GetString("repeat") == "yearly" {
		months = 12
	}
	first := time.Date(due.Year(), due.Month()+time.Month(months), 1, 0, 0, 0, 0, time.UTC)
	date := first.AddDate(0, 0, min(task.GetInt("repeat_day"), lastDay(first))-1)
	next := core.NewRecord(task.Collection())
	for _, key := range []string{"owner", "title", "note", "area", "project", "repeat", "repeat_day", "show_in_inbox"} {
		next.Set(key, task.Get(key))
	}
	next.Set("generatedRepeat", true)
	next.Set("repeat_origin", task.Id)
	next.Set("due_date", date.Format(time.DateOnly))
	next.Set("status", "open")
	next.Set("availability", "available")
	show := date.AddDate(0, 0, -task.GetInt("show_in_inbox")).Format(time.DateOnly)
	if show > task.GetDateTime("completed_at").Time().In(berlin).Format(time.DateOnly) {
		next.Set("availability", "snoozed")
		next.Set("snooze_date", show)
	}
	if err := app.Save(next); err != nil {
		return err
	}
	task.Set("next_task", next.Id)
	items, err := app.FindRecordsByFilter("checklist_items", "task={:task}", "position,created,id", 0, 0, dbx.Params{"task": task.Id})
	if err != nil {
		return err
	}
	for i, item := range items {
		copyItem := core.NewRecord(item.Collection())
		copyItem.Set("generatedRepeat", true)
		copyItem.Set("task", next.Id)
		copyItem.Set("owner", next.GetString("owner"))
		copyItem.Set("title", item.GetString("title"))
		copyItem.Set("position", i+1)
		if err := app.Save(copyItem); err != nil {
			return err
		}
	}
	return nil
}

func takeBackRepeat(app core.App, task *core.Record) error {
	id := task.GetString("next_task")
	if id == "" {
		return nil
	}
	next, err := app.FindRecordById("tasks", id)
	if errors.Is(err, sql.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	if next.GetString("repeat_origin") != task.Id || next.GetString("owner") != task.GetString("owner") {
		return nil
	}
	// Removing the due date on the completed original also cancels Repeat.
	if task.GetString("due_date") != "" {
		task.Set("restoreRepeat", true)
		for _, key := range []string{"repeat", "repeat_day", "show_in_inbox"} {
			task.Set(key, next.Get(key))
		}
	}
	return app.Delete(next)
}

func undoComplete(e *core.RequestEvent) error {
	var body struct {
		CompletedAt types.DateTime `json:"completed_at"`
	}
	if err := e.BindBody(&body); err != nil || body.CompletedAt.IsZero() {
		return e.BadRequestError("Invalid completion time.", err)
	}
	var task *core.Record
	applied := false
	err := e.App.RunInTransaction(func(tx core.App) error {
		var err error
		task, err = tx.FindRecordById("tasks", e.Request.PathValue("id"))
		if errors.Is(err, sql.ErrNoRows) || (err == nil && task.GetString("owner") != e.Auth.Id) {
			return e.NotFoundError("Task not found.", nil)
		}
		if err != nil {
			return err
		}
		if task.GetString("status") != "done" || !task.GetDateTime("deleted_at").IsZero() || !task.GetDateTime("completed_at").Equal(body.CompletedAt) {
			return nil
		}
		if err := takeBackRepeat(tx, task); err != nil {
			return err
		}
		task.Set("status", "open")
		applied = true
		return tx.Save(task)
	})
	if err != nil {
		return err
	}
	return e.JSON(http.StatusOK, map[string]any{"task": task, "applied": applied})
}
