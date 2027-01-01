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
)

func registerBoardHooks(app core.App) {
	app.OnServe().BindFunc(func(e *core.ServeEvent) error {
		for path, action := range map[string]boardAction{
			"boards":                     createBoard,
			"matrices":                   matrixTool.create,
			"matrices/{id}/delete":       matrixTool.remove,
			"matrices/{id}/undo-delete":  matrixTool.restore,
			"matrix-cards":               createMatrixCard,
			"matrix-cards/{id}/move":     moveMatrixCard,
			"timelines":                  timelineTool.create,
			"timelines/{id}/delete":      timelineTool.remove,
			"timelines/{id}/undo-delete": timelineTool.restore,
			"timelines/{id}/tasks":       createPlannedTask,
			"tasks/{id}/period":          changePeriod,
			"tasks/{id}/undo-period":     undoPeriodChange,
			"columns/{id}/move":          moveColumn,
			"cards":                      createCard,
			"cards/{id}/move":            moveCard,
			"cards/{id}/undo-move":       undoCardMove,
		} {
			e.Router.POST("/api/taskroom/"+path, action.handle).Bind(apis.RequireAuth("users"))
		}
		return e.Next()
	})
	app.OnRecordValidate("boards", "columns", "matrices", "timelines").BindFunc(func(e *core.RecordEvent) error {
		e.Record.Set("name", strings.TrimSpace(e.Record.GetString("name")))
		return e.Next()
	})
	app.OnRecordUpdateRequest("boards", "columns", "matrices", "timelines").BindFunc(patchCurrentRecord)
	app.OnRecordCreateRequest("columns").BindFunc(boardTransaction(insertColumn))
	app.OnRecordUpdateRequest("columns").BindFunc(changeColumn)
	app.OnRecordDeleteRequest("columns", "boards", "cards").BindFunc(boardTransaction(deleteBoardRecord))

	// Project changes already run in the task's transaction.
	app.OnRecordUpdateExecute("tasks").BindFunc(func(e *core.RecordEvent) error {
		if e.Record.Original().GetString("project") != e.Record.GetString("project") {
			for _, collection := range []string{"cards", "matrix_cards", "periods"} {
				if err := deleteOfTask(e.App, collection, e.Record.Id); err != nil {
					return err
				}
			}
		}
		return e.Next()
	})
}

func deleteOfTask(app core.App, collection, task string) error {
	records, err := app.FindAllRecords(collection, dbx.HashExp{"task": task})
	if err != nil {
		return err
	}
	for _, record := range records {
		if err := app.Delete(record); err != nil {
			return err
		}
	}
	return nil
}

// Include the collection write performed by e.Next in the same transaction.
func boardTransaction(action func(*core.RecordRequestEvent) error) func(*core.RecordRequestEvent) error {
	return func(e *core.RecordRequestEvent) error {
		app := e.App
		defer func() { e.App = app }()
		return app.RunInTransaction(func(tx core.App) error {
			e.App = tx
			return action(e)
		})
	}
}

type boardResult map[string]any
type boardAction func(core.App, *core.RequestEvent) (boardResult, error)

func (action boardAction) handle(e *core.RequestEvent) error {
	var result boardResult
	err := e.App.RunInTransaction(func(tx core.App) error {
		var err error
		result, err = action(tx, e)
		return err
	})
	if errors.Is(err, sql.ErrNoRows) {
		return e.NotFoundError("Record not found.", nil)
	}
	if err != nil {
		if errors.Is(err, errToolConflict) {
			return e.Error(http.StatusConflict, err.Error(), nil)
		}
		return e.BadRequestError("Project tool change failed.", err)
	}
	return e.JSON(http.StatusOK, result)
}

func owned(app core.App, collection, id, owner string) (*core.Record, error) {
	r, err := app.FindRecordById(collection, id)
	if err == nil && r.GetString("owner") != owner {
		return nil, sql.ErrNoRows
	}
	return r, err
}

func boardRecord(app core.App, collection, id, owner string, fields dbx.Params) (*core.Record, error) {
	c, err := app.FindCollectionByNameOrId(collection)
	if err != nil {
		return nil, err
	}
	r := core.NewRecord(c)
	r.Id = id
	r.Set("owner", owner)
	for key, value := range fields {
		r.Set(key, value)
	}
	return r, app.Save(r)
}

func orderedRecords(app core.App, collection, board string) ([]*core.Record, error) {
	return orderedByParent(app, collection, "board", board)
}

func orderedByParent(app core.App, collection, parent, id string) ([]*core.Record, error) {
	var records []*core.Record
	err := app.RecordQuery(collection).Where(dbx.HashExp{parent: id}).OrderBy("position").All(&records)
	return records, err
}

func createBoard(app core.App, e *core.RequestEvent) (boardResult, error) {
	var input struct {
		ID, Project, Name string
		Columns           []string
	}
	if err := e.BindBody(&input); err != nil {
		return nil, err
	}
	if input.ID == "" || len(input.Columns) != 3 {
		return nil, errors.New("invalid board")
	}
	if _, err := owned(app, "projects", input.Project, e.Auth.Id); err != nil {
		return nil, err
	}
	board, err := app.FindRecordById("boards", input.ID)
	switch {
	case errors.Is(err, sql.ErrNoRows):
		board, err = boardRecord(app, "boards", input.ID, e.Auth.Id, dbx.Params{"project": input.Project, "name": input.Name})
		if err != nil {
			return nil, err
		}
		for i, sets := range []string{"", "in_progress", "done"} {
			_, err = boardRecord(app, "columns", core.GenerateDefaultRandomId(), e.Auth.Id, dbx.Params{
				"board": board.Id, "name": input.Columns[i], "sets": sets, "position": i + 1,
			})
			if err != nil {
				return nil, err
			}
		}
	case err != nil:
		return nil, err
	case board.GetString("owner") != e.Auth.Id || board.GetString("project") != input.Project:
		return nil, errors.New("board id in use")
	}
	columns, err := orderedRecords(app, "columns", board.Id)
	return boardResult{"board": board, "columns": columns}, err
}

func recordIndex(records []*core.Record, id string) int {
	return slices.IndexFunc(records, func(r *core.Record) bool { return r.Id == id })
}

// Use the gap between neighbours. Only when floating point precision runs
// out, spread the rows above the old maximum to keep the unique index valid.
func positionBefore(app core.App, records []*core.Record, index int) (float64, error) {
	if len(records) == 0 {
		return 1, nil
	}
	if index == 0 {
		return records[0].GetFloat("position") - 1, nil
	}
	left := records[index-1].GetFloat("position")
	if index == len(records) {
		return left + 1, nil
	}
	right := records[index].GetFloat("position")
	if mid := (left + right) / 2; mid > left && mid < right {
		return mid, nil
	}
	base := records[len(records)-1].GetFloat("position") + 1
	for i, r := range records {
		r.Set("position", base+float64(i))
		if err := app.Save(r); err != nil {
			return 0, err
		}
	}
	return base + float64(index) - 0.5, nil
}

func placeRecord(app core.App, r *core.Record, before string) error {
	return placeInGroup(app, r, "board", "column", before)
}

func placeInGroup(app core.App, r *core.Record, parent, group, before string) error {
	collection := r.Collection().Name
	records, err := orderedByParent(app, collection, parent, r.GetString(parent))
	if err != nil {
		return err
	}
	at := recordIndex(records, before)
	if at < 0 {
		at = len(records)
		if collection == "columns" {
			at--
		}
	}
	old := recordIndex(records, r.Id)
	if old < 0 || (old != at && old+1 != at) {
		position, err := positionBefore(app, records, at)
		if err != nil {
			return err
		}
		r.Set("position", position)
	} else if r.GetString(group) == r.Original().GetString(group) {
		return nil
	}
	return app.Save(r)
}
