package main

import (
	"database/sql"
	"errors"
	"slices"

	"github.com/pocketbase/pocketbase/core"
)

func cardResult(app core.App, task *core.Record, board string, undo *cardUndo) (boardResult, error) {
	cards, err := orderedRecords(app, "cards", board)
	return boardResult{"cards": cards, "task": task, "undo": undo}, err
}

func setWaiting(task *core.Record) {
	task.Set("status", "open")
	task.Set("availability", "waiting")
}

func createCard(app core.App, e *core.RequestEvent) (boardResult, error) {
	var input struct {
		ID, Task, Column, Before string
		RestoreOnly              bool
	}
	if err := e.BindBody(&input); err != nil {
		return nil, err
	}
	owner := e.Auth.Id
	column, err := owned(app, "columns", input.Column, owner)
	if err != nil {
		return nil, err
	}
	board, err := owned(app, "boards", column.GetString("board"), owner)
	if err != nil {
		return nil, err
	}
	task, err := owned(app, "tasks", input.Task, owner)
	if err != nil {
		return nil, err
	}
	if input.ID == "" || !task.GetDateTime("deleted_at").IsZero() || column.GetString("sets") == "done" {
		return nil, errors.New("invalid card")
	}
	existing, err := app.FindRecordById("cards", input.ID)
	if err == nil {
		if existing.GetString("task") != task.Id || existing.GetString("board") != board.Id {
			return nil, errors.New("card id in use")
		}
		return cardResult(app, task, board.Id, nil)
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return nil, err
	}

	project := task.GetString("project")
	// Undo may only restore the card. Check in the same transaction as the insert:
	// the task may have left the project or the empty column may now set Waiting.
	if input.RestoreOnly && (project == "" || !takesCards(column)) {
		return nil, errors.New("cannot restore card without changing task")
	}
	if project != "" && project != board.GetString("project") {
		return nil, errors.New("different project")
	}
	task.Set("project", board.GetString("project"))
	if column.GetString("sets") == "waiting" {
		setWaiting(task)
		columns, err := orderedRecords(app, "columns", board.Id)
		if err != nil {
			return nil, err
		}
		first := slices.IndexFunc(columns, takesCards)
		if first < 0 {
			return nil, errors.New("no regular column")
		}
		column = columns[first]
	}
	if project == "" || stateOf(task) != stateOf(task.Original()) {
		if err := app.Save(task); err != nil {
			return nil, err
		}
	}
	collection, err := app.FindCollectionByNameOrId("cards")
	if err != nil {
		return nil, err
	}
	card := core.NewRecord(collection)
	card.Id = input.ID
	card.Set("owner", owner)
	card.Set("board", board.Id)
	card.Set("task", task.Id)
	card.Set("column", column.Id)
	if err := placeRecord(app, card, input.Before); err != nil {
		return nil, err
	}
	return cardResult(app, task, board.Id, nil)
}

func cardAndTask(app core.App, e *core.RequestEvent) (*core.Record, *core.Record, error) {
	card, err := owned(app, "cards", e.Request.PathValue("id"), e.Auth.Id)
	if err != nil {
		return nil, nil, err
	}
	task, err := owned(app, "tasks", card.GetString("task"), e.Auth.Id)
	return card, task, err
}

func moveCard(app core.App, e *core.RequestEvent) (boardResult, error) {
	var input struct {
		Column string
		Before *string
	}
	if err := e.BindBody(&input); err != nil {
		return nil, err
	}
	card, task, err := cardAndTask(app, e)
	if err != nil {
		return nil, err
	}
	board := card.GetString("board")
	column, err := owned(app, "columns", input.Column, e.Auth.Id)
	if err != nil {
		return nil, err
	}
	if column.GetString("board") != board || !task.GetDateTime("deleted_at").IsZero() {
		return nil, errors.New("invalid move")
	}

	prior := stateOf(task)
	reorder := false
	switch column.GetString("sets") {
	case "done":
		task.Set("status", "done")
	case "waiting":
		if input.Before != nil {
			if prior.Status != "open" || prior.Availability != "waiting" {
				return nil, errors.New("cannot reorder on entering Waiting")
			}
			reorder = true
		}
		setWaiting(task)
	default:
		task.Set("status", "open")
		if prior.Availability == "waiting" {
			columns, err := orderedRecords(app, "columns", board)
			if err != nil {
				return nil, err
			}
			if slices.ContainsFunc(columns, func(c *core.Record) bool { return c.GetString("sets") == "waiting" }) {
				task.Set("availability", "available")
			}
		}
		reorder = input.Before != nil || card.GetString("column") != column.Id || prior != stateOf(task)
		card.Set("column", column.Id)
	}

	var undo *cardUndo
	if prior != stateOf(task) {
		if err := app.Save(task); err != nil {
			return nil, err
		}
		if !takesCards(column) {
			undo = newCardUndo(e.Auth, card, prior, stateOf(task))
		}
	}
	if reorder {
		before := ""
		if input.Before != nil {
			before = *input.Before
		}
		if err := placeRecord(app, card, before); err != nil {
			return nil, err
		}
	}
	return cardResult(app, task, board, undo)
}
