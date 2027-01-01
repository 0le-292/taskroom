package main

import (
	"database/sql"
	"errors"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/core"
)

func matrixResult(app core.App, task *core.Record, matrix string) (boardResult, error) {
	cards, err := app.FindRecordsByFilter("matrix_cards", "matrix={:id} && task.project={:project}", "position", 0, 0, dbx.Params{"id": matrix, "project": task.GetString("project")})
	return boardResult{"task": task, "cards": cards}, err
}

func createMatrixCard(app core.App, e *core.RequestEvent) (boardResult, error) {
	var in struct {
		ID, Task, Matrix, Quadrant, Before string
		RestoreOnly                        bool
	}
	if err := e.BindBody(&in); err != nil {
		return nil, err
	}
	owner := e.Auth.Id
	matrix, err := owned(app, "matrices", in.Matrix, owner)
	if err != nil {
		return nil, err
	}
	task, err := owned(app, "tasks", in.Task, owner)
	if err != nil {
		return nil, err
	}
	project := task.GetString("project")
	if in.ID == "" || !task.GetDateTime("deleted_at").IsZero() || project != "" && project != matrix.GetString("project") {
		return nil, errors.New("invalid matrix card")
	}
	existing, err := app.FindRecordById("matrix_cards", in.ID)
	if err == nil {
		if existing.GetString("task") != task.Id || existing.GetString("matrix") != matrix.Id || project == "" {
			return nil, errors.New("card id in use")
		}
		return matrixResult(app, task, matrix.Id)
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return nil, err
	}
	if in.RestoreOnly && project == "" || !in.RestoreOnly && task.GetString("status") == "done" {
		return nil, errors.New("cannot add task")
	}
	if project == "" {
		task.Set("project", matrix.GetString("project"))
		if err := app.Save(task); err != nil {
			return nil, err
		}
	}
	collection, err := app.FindCollectionByNameOrId("matrix_cards")
	if err != nil {
		return nil, err
	}
	card := core.NewRecord(collection)
	card.Id = in.ID
	card.Set("owner", owner)
	card.Set("task", task.Id)
	card.Set("matrix", matrix.Id)
	card.Set("quadrant", in.Quadrant)
	if err := placeInGroup(app, card, "matrix", "quadrant", in.Before); err != nil {
		return nil, err
	}
	return matrixResult(app, task, matrix.Id)
}

func moveMatrixCard(app core.App, e *core.RequestEvent) (boardResult, error) {
	var in struct {
		Quadrant string
		Before   *string
	}
	if err := e.BindBody(&in); err != nil {
		return nil, err
	}
	card, err := owned(app, "matrix_cards", e.Request.PathValue("id"), e.Auth.Id)
	if err != nil {
		return nil, err
	}
	matrix, err := owned(app, "matrices", card.GetString("matrix"), e.Auth.Id)
	if err != nil {
		return nil, err
	}
	task, err := owned(app, "tasks", card.GetString("task"), e.Auth.Id)
	if err != nil {
		return nil, err
	}
	if task.GetString("project") != matrix.GetString("project") || !task.GetDateTime("deleted_at").IsZero() {
		return nil, errors.New("invalid move")
	}
	if in.Before != nil || card.GetString("quadrant") != in.Quadrant {
		before := ""
		if in.Before != nil {
			before = *in.Before
		}
		card.Set("quadrant", in.Quadrant)
		if err := placeInGroup(app, card, "matrix", "quadrant", before); err != nil {
			return nil, err
		}
	}
	return matrixResult(app, task, matrix.Id)
}
