package main

import (
	"database/sql"
	"errors"
	"net/http"

	"github.com/pocketbase/pocketbase/apis"
	"github.com/pocketbase/pocketbase/core"
)

func registerMoveUndo(e *core.ServeEvent) error {
	e.Router.POST("/api/taskroom/tasks/{id}/undo-move", undoMove).Bind(apis.RequireAuth("users"))
	return e.Next()
}

func undoMove(e *core.RequestEvent) error {
	var expected struct {
		Availability string `json:"availability"`
		SnoozeDate   string `json:"snooze_date"`
		InboxAt      string `json:"inbox_at"`
		TodayMark    string `json:"today_mark"`
	}
	if err := e.BindBody(&expected); err != nil {
		return e.BadRequestError("Invalid undo request.", err)
	}
	if expected.Availability != "waiting" && expected.Availability != "snoozed" {
		return e.BadRequestError("Expected a Waiting or Snoozed task.", nil)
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
		// Compare and save in the same transaction so another edit cannot slip between them.
		if task.GetString("status") != "open" || !task.GetDateTime("deleted_at").IsZero() ||
			task.GetString("availability") != expected.Availability ||
			task.GetString("snooze_date") != expected.SnoozeDate ||
			task.GetDateTime("inbox_at").String() != expected.InboxAt {
			return nil
		}
		task.Set("undoMove", true)
		task.Set("availability", "available")
		task.Set("today_mark", expected.TodayMark)
		applied = true
		return tx.Save(task)
	})
	if err != nil {
		return err
	}
	return e.JSON(http.StatusOK, map[string]any{"task": task, "applied": applied})
}
