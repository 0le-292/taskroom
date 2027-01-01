package main

import (
	"database/sql"
	"errors"

	"github.com/pocketbase/pocketbase/core"
)

func placeMatrixCard(app core.App, r, matrix *core.Record, before string) error {
	list, err := matrixTool.contents(app, matrix)
	if err != nil {
		return err
	}
	at := recordIndex(list, before)
	if at < 0 {
		at = len(list)
	}
	old := recordIndex(list, r.Id)
	if old < 0 || (old != at && old+1 != at) {
		position, err := positionBefore(app, list, at)
		if err != nil {
			return err
		}
		r.Set("position", position)
	} else if r.GetString("quadrant") == r.Original().GetString("quadrant") {
		return nil
	}
	return app.Save(r)
}

func addMatrixCard(app core.App, e *core.RequestEvent) (map[string]any, error) {
	var input struct {
		ID, Task, Matrix, Quadrant, Before string
		RestoreOnly                        bool
	}
	if err := e.BindBody(&input); err != nil {
		return nil, err
	}
	matrix, err := matrixTool.owned(app, input.Matrix, e.Auth.Id)
	if err != nil {
		return nil, err
	}
	task, err := owned(app, "tasks", input.Task, e.Auth.Id)
	if err != nil {
		return nil, err
	}
	result := func() (map[string]any, error) {
		list, err := matrixTool.contents(app, matrix)
		return map[string]any{"task": task, "cards": list}, err
	}
	existing, err := app.FindRecordById("matrix_cards", input.ID)
	if err == nil {
		if existing.GetString("task") != task.Id || existing.GetString("matrix") != matrix.Id {
			return nil, errors.New("id in use")
		}
		return result()
	}
	project := task.GetString("project")
	if !errors.Is(err, sql.ErrNoRows) || input.ID == "" || !task.GetDateTime("deleted_at").IsZero() ||
		(input.RestoreOnly && project == "") || (!input.RestoreOnly && task.GetString("status") == "done") ||
		(project != "" && project != matrix.GetString("project")) {
		return nil, errors.New("invalid card")
	}
	if project == "" {
		task.Set("project", matrix.GetString("project"))
		if err := app.Save(task); err != nil {
			return nil, err
		}
	}
	if err := leaveTools(app, task.Id, matrix.GetString("project")); err != nil {
		return nil, err
	}
	collection, err := app.FindCollectionByNameOrId("matrix_cards")
	if err != nil {
		return nil, err
	}
	card := core.NewRecord(collection)
	card.Id = input.ID
	for key, value := range map[string]any{"owner": e.Auth.Id, "matrix": matrix.Id, "task": task.Id, "quadrant": input.Quadrant} {
		card.Set(key, value)
	}
	if err := placeMatrixCard(app, card, matrix, input.Before); err != nil {
		return nil, err
	}
	return result()
}

func moveMatrixCard(app core.App, e *core.RequestEvent) (map[string]any, error) {
	var input struct {
		Quadrant string
		Before   *string
	}
	if err := e.BindBody(&input); err != nil {
		return nil, err
	}
	card, err := owned(app, "matrix_cards", e.Request.PathValue("id"), e.Auth.Id)
	if err != nil {
		return nil, err
	}
	matrix, err := matrixTool.owned(app, card.GetString("matrix"), e.Auth.Id)
	if err != nil {
		return nil, err
	}
	task, err := owned(app, "tasks", card.GetString("task"), e.Auth.Id)
	if err != nil {
		return nil, err
	}
	if input.Quadrant == "" || !task.GetDateTime("deleted_at").IsZero() || task.GetString("project") != matrix.GetString("project") {
		return nil, errors.New("invalid move")
	}
	if input.Before != nil || card.GetString("quadrant") != input.Quadrant {
		before := ""
		if input.Before != nil {
			before = *input.Before
		}
		card.Set("quadrant", input.Quadrant)
		if err := placeMatrixCard(app, card, matrix, before); err != nil {
			return nil, err
		}
	}
	list, err := matrixTool.contents(app, matrix)
	return map[string]any{"task": task, "cards": list}, err
}
