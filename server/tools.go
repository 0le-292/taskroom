package main

import (
	"database/sql"
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/apis"
	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tools/router"
	"github.com/pocketbase/pocketbase/tools/types"
)

type projectTool struct{ records, content, key, list, order string }

var (
	matrixTool   = projectTool{"matrices", "matrix_cards", "matrix", "cards", "position"}
	timelineTool = projectTool{"timelines", "periods", "timeline", "periods", "starts_on"}
)

func toolAction(action func(core.App, *core.RequestEvent) (map[string]any, error)) func(*core.RequestEvent) error {
	return func(e *core.RequestEvent) error {
		var result map[string]any
		err := e.App.RunInTransaction(func(tx core.App) error {
			var err error
			result, err = action(tx, e)
			return err
		})
		var api *router.ApiError
		switch {
		case err == nil:
			return e.JSON(http.StatusOK, result)
		case errors.As(err, &api):
			return api
		case errors.Is(err, sql.ErrNoRows):
			return e.NotFoundError("Record not found.", nil)
		default:
			return e.BadRequestError("Change failed.", err)
		}
	}
}

func registerToolHooks(app core.App) {
	app.OnServe().BindFunc(func(e *core.ServeEvent) error {
		post := func(path string, action func(core.App, *core.RequestEvent) (map[string]any, error)) {
			e.Router.POST("/api/taskroom/"+path, toolAction(action)).Bind(apis.RequireAuth("users"))
		}
		for _, tool := range []projectTool{matrixTool, timelineTool} {
			post(tool.records, tool.create)
			post(tool.records+"/{id}/delete", tool.remove)
			post(tool.records+"/{id}/undo-delete", tool.restore)
		}
		post("matrix-cards", addMatrixCard)
		post("matrix-cards/{id}/move", moveMatrixCard)
		post("timelines/{id}/tasks", createPlannedTask)
		post("tasks/{id}/period", setPeriod)
		post("tasks/{id}/undo-period", undoSetPeriod)
		return e.Next()
	})
	app.OnRecordValidate("matrices", "timelines").BindFunc(func(e *core.RecordEvent) error {
		e.Record.Set("name", strings.TrimSpace(e.Record.GetString("name")))
		return e.Next()
	})
	app.OnRecordUpdateRequest("matrices", "timelines").BindFunc(patchCurrentRecord)
	app.OnRecordUpdateExecute("tasks").BindFunc(func(e *core.RecordEvent) error {
		if e.Record.Original().GetString("project") != e.Record.GetString("project") {
			if err := leaveTools(e.App, e.Record.Id, ""); err != nil {
				return err
			}
		}
		return e.Next()
	})
	app.OnRecordCreateExecute("matrix_cards", "periods").BindFunc(protectSuccessor)
	app.OnRecordUpdateExecute("periods").BindFunc(protectSuccessor)
}

// leaveTools removes places and periods outside the given project.
func leaveTools(app core.App, task, project string) error {
	for _, tool := range []projectTool{matrixTool, timelineTool} {
		_, err := app.DB().NewQuery("DELETE FROM " + tool.content + " WHERE task={:task} AND " + tool.key +
			" NOT IN (SELECT id FROM " + tool.records + " WHERE project={:project})").
			Bind(dbx.Params{"task": task, "project": project}).Execute()
		if err != nil {
			return err
		}
	}
	return nil
}

func (tool projectTool) owned(app core.App, id, owner string) (*core.Record, error) {
	r, err := owned(app, tool.records, id, owner)
	if err == nil && r.GetString("deleted_at") != "" {
		return nil, sql.ErrNoRows
	}
	return r, err
}

func (tool projectTool) contents(app core.App, r *core.Record) ([]*core.Record, error) {
	list := []*core.Record{}
	err := app.RecordQuery(tool.content).Where(dbx.HashExp{tool.key: r.Id}).
		AndWhere(dbx.NewExp("task IN (SELECT id FROM tasks WHERE project={:p})", dbx.Params{"p": r.GetString("project")})).
		OrderBy(tool.order).All(&list)
	return list, err
}

func conflict(message string) error { return apis.NewApiError(http.StatusConflict, message, nil) }

func (tool projectTool) exists(app core.App, project string) error {
	if tool.key != "timeline" {
		return nil
	}
	n, err := app.CountRecords(tool.records, dbx.HashExp{"project": project, "deleted_at": ""})
	if err == nil && n > 0 {
		return conflict("The project already has a timeline.")
	}
	return err
}

func (tool projectTool) create(app core.App, e *core.RequestEvent) (map[string]any, error) {
	var input struct{ ID, Project, Name string }
	if err := e.BindBody(&input); err != nil {
		return nil, err
	}
	if input.ID == "" {
		return nil, errors.New("id required")
	}
	if _, err := owned(app, "projects", input.Project, e.Auth.Id); err != nil {
		return nil, err
	}
	r, err := app.FindRecordById(tool.records, input.ID)
	if errors.Is(err, sql.ErrNoRows) {
		if err := tool.exists(app, input.Project); err != nil {
			return nil, err
		}
		r, err = boardRecord(app, tool.records, input.ID, e.Auth.Id, dbx.Params{"project": input.Project, "name": input.Name})
	} else if err == nil && (r.GetString("owner") != e.Auth.Id || r.GetString("project") != input.Project || r.GetString("deleted_at") != "") {
		return nil, errors.New("id in use")
	}
	return map[string]any{tool.key: r}, err
}

func (tool projectTool) remove(app core.App, e *core.RequestEvent) (map[string]any, error) {
	r, err := owned(app, tool.records, e.Request.PathValue("id"), e.Auth.Id)
	if err != nil {
		return nil, err
	}
	if r.GetString("deleted_at") == "" {
		r.Set("deleted_at", nowDateTime().String())
		if err := app.Save(r); err != nil {
			return nil, err
		}
	}
	return map[string]any{"deleted_at": r.GetString("deleted_at")}, nil
}

func (tool projectTool) restore(app core.App, e *core.RequestEvent) (map[string]any, error) {
	var input struct {
		DeletedAt types.DateTime `json:"deleted_at"`
	}
	if err := e.BindBody(&input); err != nil || input.DeletedAt.IsZero() {
		return nil, errors.New("invalid time")
	}
	r, err := owned(app, tool.records, e.Request.PathValue("id"), e.Auth.Id)
	if err != nil {
		return nil, err
	}
	if at := r.GetString("deleted_at"); at != "" {
		if at != input.DeletedAt.String() {
			return nil, conflict("Deleted again since.")
		}
		if err := tool.exists(app, r.GetString("project")); err != nil {
			return nil, err
		}
		r.Set("deleted_at", "")
		if err := app.Save(r); err != nil {
			return nil, err
		}
	}
	list, err := tool.contents(app, r)
	return map[string]any{tool.key: r, tool.list: list}, err
}

func purgeTools(app core.App, now time.Time) error {
	cutoff, err := types.ParseDateTime(now.Add(-24 * time.Hour))
	if err != nil {
		return err
	}
	for _, tool := range []projectTool{matrixTool, timelineTool} {
		list := []*core.Record{}
		err := app.RecordQuery(tool.records).Where(dbx.NewExp("deleted_at != '' AND deleted_at < {:c}", dbx.Params{"c": cutoff.String()})).All(&list)
		if err != nil {
			return err
		}
		for _, r := range list {
			if err := app.Delete(r); err != nil {
				return err
			}
		}
	}
	return nil
}
