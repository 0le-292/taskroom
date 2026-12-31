package main

import (
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"net/http"
	"time"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/apis"
	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tools/types"
)

var maxShowInInbox = map[string]int{"monthly": 27, "yearly": 364}

func registerRepeatHooks(app core.App) {
	app.OnServe().BindFunc(func(e *core.ServeEvent) error {
		e.Router.POST("/api/taskroom/tasks/{id}/undo-complete", undoComplete).Bind(apis.RequireAuth("users"))
		return e.Next()
	})
	app.OnRecordUpdateExecute("tasks").BindFunc(func(e *core.RecordEvent) error {
		task := e.Record
		if task.Original().GetString("status") == "open" && task.GetString("status") == "done" &&
			task.GetDateTime("deleted_at").IsZero() && task.GetString("repeat") != "" && task.GetString("due_date") != "" {
			if err := createNextTask(e.App, task); err != nil {
				return err
			}
		}
		return e.Next()
	})
}

func applyRepeat(task *core.Record) error {
	old := task.Original()
	task.Set("next_task", old.GetString("next_task"))
	task.Set("next_state", old.GetString("next_state"))
	undo := task.GetBool("undoComplete")
	if task.GetString("status") == "open" && old.GetString("status") == "done" {
		task.Set("next_task", "")
		task.Set("next_state", "")
		if !undo {
			task.Set("repeat", "")
		}
	}
	due, repeat := task.GetString("due_date"), task.GetString("repeat")
	changed := repeat != old.GetString("repeat")
	if due == "" && repeat != "" {
		if changed && !undo {
			return errors.New("repeat needs a due date")
		}
		repeat = ""
		task.Set("repeat", "")
	}
	if repeat == "" {
		task.Set("repeat_day", 0)
		task.Set("show_in_inbox", 0)
		return nil
	}
	if limit, ok := maxShowInInbox[repeat]; ok && task.GetInt("show_in_inbox") > limit {
		return errors.New("show in inbox too early")
	}
	switch {
	case undo:
	case changed || due != old.GetString("due_date"):
		day, _ := time.Parse(time.DateOnly, due)
		task.Set("repeat_day", day.Day())
	default:
		task.Set("repeat_day", old.GetInt("repeat_day"))
	}
	return nil
}

func clampedDay(year int, month time.Month, day int) time.Time {
	first := time.Date(year, month, 1, 0, 0, 0, 0, time.UTC)
	return first.AddDate(0, 0, min(day, first.AddDate(0, 1, -1).Day())-1)
}

func createNextTask(app core.App, task *core.Record) error {
	due, err := time.Parse(time.DateOnly, task.GetString("due_date"))
	if err != nil {
		return err
	}
	day := task.GetInt("repeat_day")
	if clampedDay(due.Year(), due.Month(), day) != due {
		day = due.Day()
	}
	next := clampedDay(due.Year()+1, due.Month(), day)
	if task.GetString("repeat") == "monthly" {
		next = clampedDay(due.Year(), due.Month()+1, day)
	}
	r := core.NewRecord(task.Collection())
	for _, name := range []string{"owner", "title", "note", "area", "project", "repeat", "show_in_inbox"} {
		r.Set(name, task.Get(name))
	}
	r.Set("status", "open")
	r.Set("due_date", next.Format(time.DateOnly))
	r.Set("repeat_day", day)
	r.Set("inbox_at", nowDateTime())
	r.Set("availability", "available")
	show := next.AddDate(0, 0, -task.GetInt("show_in_inbox")).Format(time.DateOnly)
	if show > clock().In(berlin).Format(time.DateOnly) {
		r.Set("availability", "snoozed")
		r.Set("snooze_date", show)
	}
	if err := app.SaveNoValidate(r); err != nil {
		return err
	}
	items, err := checklistOf(app, task.Id)
	if err != nil {
		return err
	}
	for _, item := range items {
		copied := core.NewRecord(item.Collection())
		for _, name := range []string{"owner", "title", "position"} {
			copied.Set(name, item.Get(name))
		}
		copied.Set("task", r.Id)
		if err := app.SaveNoValidate(copied); err != nil {
			return err
		}
	}
	state, err := stateOfNext(app, r)
	if err != nil {
		return err
	}
	task.Set("repeat", "")
	task.Set("repeat_day", 0)
	task.Set("show_in_inbox", 0)
	task.Set("next_task", r.Id)
	task.Set("next_state", state)
	return nil
}

func checklistOf(app core.App, task string) ([]*core.Record, error) {
	var items []*core.Record
	err := app.RecordQuery("checklist_items").Where(dbx.HashExp{"task": task}).OrderBy("position", "id").All(&items)
	return items, err
}

func stateOfNext(app core.App, task *core.Record) (string, error) {
	state := []any{}
	for _, name := range []string{"title", "note", "area", "project", "due_date", "repeat", "repeat_day", "show_in_inbox", "status", "today_mark"} {
		state = append(state, task.GetString(name))
	}
	state = append(state, task.GetDateTime("deleted_at").IsZero())
	place := []string{task.GetString("availability"), task.GetString("snooze_date"), task.GetDateTime("inbox_at").String()}
	if place[0] == "snoozed" {
		place[2] = ""
	} else if due, err := time.Parse(time.DateOnly, task.GetString("due_date")); err == nil && place[0] == "available" {
		show := due.AddDate(0, 0, -task.GetInt("show_in_inbox")).Format(time.DateOnly)
		midnight, _ := time.ParseInLocation(time.DateOnly, show, berlin)
		if task.GetDateTime("inbox_at").Time().Equal(midnight) {
			place = []string{"snoozed", show, ""}
		}
	}
	state = append(state, place)
	items, err := checklistOf(app, task.Id)
	if err != nil {
		return "", err
	}
	for _, item := range items {
		state = append(state, item.Id, item.GetString("title"), item.GetBool("done"), item.GetFloat("position"))
	}
	var extra int
	err = app.DB().NewQuery(`SELECT (SELECT COUNT(*) FROM progress_updates WHERE task = {:id})
		+ (SELECT COUNT(*) FROM blockers WHERE task = {:id} OR blocker = {:id})
		+ (SELECT COUNT(*) FROM cards WHERE task = {:id})`).Bind(dbx.Params{"id": task.Id}).Row(&extra)
	if err != nil {
		return "", err
	}
	raw, err := json.Marshal(append(state, extra))
	sum := sha256.Sum256(raw)
	return hex.EncodeToString(sum[:]), err
}

func takeNextBack(app core.App, task *core.Record) error {
	task.Set("undoComplete", true)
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
	state, err := stateOfNext(app, next)
	if err != nil || state != task.GetString("next_state") {
		return err
	}
	for _, name := range []string{"repeat", "repeat_day", "show_in_inbox"} {
		task.Set(name, next.Get(name))
	}
	return app.Delete(next)
}

func undoComplete(e *core.RequestEvent) error {
	var input struct {
		CompletedAt string `json:"completed_at"`
	}
	if err := e.BindBody(&input); err != nil {
		return e.BadRequestError("Invalid undo request.", err)
	}
	seen, err := types.ParseDateTime(input.CompletedAt)
	if err != nil || seen.IsZero() {
		return e.BadRequestError("Invalid undo request.", err)
	}
	var task *core.Record
	applied := false
	err = e.App.RunInTransaction(func(tx core.App) error {
		var err error
		task, err = owned(tx, "tasks", e.Request.PathValue("id"), e.Auth.Id)
		if errors.Is(err, sql.ErrNoRows) {
			return e.NotFoundError("Task not found.", nil)
		}
		if err != nil {
			return err
		}
		if task.GetString("status") != "done" || !task.GetDateTime("deleted_at").IsZero() || !task.GetDateTime("completed_at").Equal(seen) {
			return nil
		}
		if err := takeNextBack(tx, task); err != nil {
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
