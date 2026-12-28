package main

import (
	"errors"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/core"
)

func moveColumn(app core.App, e *core.RequestEvent) (boardResult, error) {
	var input struct{ Before string }
	if err := e.BindBody(&input); err != nil {
		return nil, err
	}
	column, err := owned(app, "columns", e.Request.PathValue("id"), e.Auth.Id)
	if err != nil {
		return nil, err
	}
	if column.GetString("sets") == "done" {
		return nil, errors.New("cannot move Done")
	}
	if err := placeRecord(app, column, input.Before); err != nil {
		return nil, err
	}
	columns, err := orderedRecords(app, "columns", column.GetString("board"))
	return boardResult{"columns": columns}, err
}

func insertColumn(e *core.RecordRequestEvent) error {
	info, err := e.RequestInfo()
	if err != nil {
		return err
	}
	// Only the three initial columns get server-generated IDs.
	if id, _ := info.Body["id"].(string); id == "" || id != e.Record.Id {
		return e.BadRequestError("Column ID required.", nil)
	}
	board := e.Record.GetString("board")
	if _, err := owned(e.App, "boards", board, e.Record.GetString("owner")); err != nil {
		return e.BadRequestError("Invalid board.", err)
	}
	columns, err := orderedRecords(e.App, "columns", board)
	if err != nil {
		return err
	}
	position, err := positionBefore(e.App, columns, len(columns)-1)
	if err != nil {
		return err
	}
	e.Record.Set("position", position)
	return e.Next()
}

func changeColumn(e *core.RecordRequestEvent) error {
	old := e.Record.Original()
	// A submitted position may already be stale after a concurrent move.
	e.Record.Set("position", old.GetFloat("position"))
	from, to := old.GetString("sets"), e.Record.GetString("sets")
	if from == to {
		return e.Next()
	}
	if from == "done" || to == "done" {
		return e.BadRequestError("Cannot change Done.", nil)
	}
	if from == "waiting" || to == "waiting" {
		// When assigning Waiting there is no other Waiting column, so all
		// open tasks in the remembered column count, including waiting ones.
		condition := "c.column = {:column}"
		if from == "waiting" {
			condition = "t.availability = 'waiting'"
		}
		var visible bool
		err := e.App.DB().NewQuery(`SELECT EXISTS(SELECT 1 FROM cards c JOIN tasks t ON t.id=c.task
			WHERE c.board={:board} AND t.deleted_at='' AND t.status='open' AND ` + condition + ")").
			Bind(dbx.Params{"board": old.GetString("board"), "column": old.Id}).Row(&visible)
		if err != nil {
			return err
		}
		if visible {
			return e.BadRequestError("Column must be empty.", nil)
		}
		if to == "waiting" {
			if err := vacateColumn(e.App, old); err != nil {
				return e.BadRequestError("Cannot change column.", err)
			}
		}
	}
	return e.Next()
}

func deleteBoardRecord(e *core.RecordRequestEvent) error {
	current, err := owned(e.App, e.Collection.Name, e.Record.Id, e.Record.GetString("owner"))
	if err != nil {
		return e.NotFoundError("Record not found.", err)
	}
	e.Record = current
	if e.Collection.Name == "columns" {
		if err := vacateColumn(e.App, current); err != nil {
			return e.BadRequestError("Cannot delete column.", err)
		}
	}
	return e.Next()
}

func takesCards(column *core.Record) bool {
	sets := column.GetString("sets")
	return sets == "" || sets == "in_progress"
}

func vacateColumn(app core.App, column *core.Record) error {
	if column.GetString("sets") == "done" {
		return errors.New("cannot remove Done")
	}
	if !takesCards(column) {
		return nil
	}
	columns, err := orderedRecords(app, "columns", column.GetString("board"))
	if err != nil {
		return err
	}
	at := recordIndex(columns, column.Id)
	for distance := 1; distance < len(columns); distance++ {
		for _, i := range []int{at - distance, at + distance} {
			if i < 0 || i >= len(columns) || !takesCards(columns[i]) {
				continue
			}
			cards, err := app.FindAllRecords("cards", dbx.HashExp{"column": column.Id})
			if err != nil {
				return err
			}
			for _, card := range cards {
				card.Set("column", columns[i].Id)
				if err := app.Save(card); err != nil {
					return err
				}
			}
			return nil
		}
	}
	return errors.New("last column accepting cards")
}
