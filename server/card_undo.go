package main

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/json"
	"errors"

	"github.com/pocketbase/pocketbase/core"
)

type cardTaskState struct {
	Status, Availability, SnoozeDate, TodayMark, InboxAt, CompletedAt, DeletedAt string
}

func stateOf(task *core.Record) cardTaskState {
	return cardTaskState{
		Status: task.GetString("status"), Availability: task.GetString("availability"),
		SnoozeDate: task.GetString("snooze_date"), TodayMark: task.GetString("today_mark"),
		InboxAt: task.GetDateTime("inbox_at").String(), CompletedAt: task.GetDateTime("completed_at").String(),
		DeletedAt: task.GetDateTime("deleted_at").String(),
	}
}

type cardUndo struct {
	Prior, Expected cardTaskState
	Signature       []byte
}

// Bind both states to this user's card and task, without storing a history.
func newCardUndo(user, card *core.Record, prior, expected cardTaskState) *cardUndo {
	mac := hmac.New(sha256.New, []byte(user.TokenKey()))
	json.NewEncoder(mac).Encode([]any{"card-move", card.Id, card.GetString("task"), card.GetString("board"), prior, expected})
	return &cardUndo{prior, expected, mac.Sum(nil)}
}

func undoCardMove(app core.App, e *core.RequestEvent) (boardResult, error) {
	var input struct{ Undo cardUndo }
	if err := e.BindBody(&input); err != nil {
		return nil, err
	}
	card, task, err := cardAndTask(app, e)
	if err != nil {
		return nil, err
	}
	undo := input.Undo
	signed := newCardUndo(e.Auth, card, undo.Prior, undo.Expected)
	if !hmac.Equal(signed.Signature, undo.Signature) {
		return nil, errors.New("invalid undo")
	}
	applied := stateOf(task) == undo.Expected
	if applied {
		if task.GetString("status") == "done" && undo.Prior.Status == "open" {
			if err := takeNextBack(app, task); err != nil {
				return nil, err
			}
		}
		task.Set("undoCardMove", true)
		task.Set("status", undo.Prior.Status)
		task.Set("availability", undo.Prior.Availability)
		task.Set("snooze_date", undo.Prior.SnoozeDate)
		task.Set("today_mark", undo.Prior.TodayMark)
		if err := app.Save(task); err != nil {
			return nil, err
		}
	}
	return boardResult{"task": task, "applied": applied}, nil
}
