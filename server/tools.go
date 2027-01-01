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
		list := []*core.Record{}
		err := app.RecordQuery(tool.content).Where(dbx.HashExp{"task": task}).
			AndWhere(dbx.NewExp(tool.key+" NOT IN (SELECT id FROM "+tool.records+" WHERE project={:p})", dbx.Params{"p": project})).All(&list)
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

func (tool projectTool) owned(app core.App, id, owner string) (*core.Record, error) {
	return owned(app, tool.records, id, owner)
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
	n, err := app.CountRecords(tool.records, dbx.HashExp{"project": project})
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
		if _, err := app.FindRecordById("deleted_tools", input.ID); err == nil {
			return nil, errors.New("id in use")
		}
		if err := tool.exists(app, input.Project); err != nil {
			return nil, err
		}
		r, err = boardRecord(app, tool.records, input.ID, e.Auth.Id, dbx.Params{"project": input.Project, "name": input.Name})
	} else if err == nil && (r.GetString("owner") != e.Auth.Id || r.GetString("project") != input.Project) {
		return nil, errors.New("id in use")
	}
	return map[string]any{tool.key: r}, err
}

func (tool projectTool) remove(app core.App, e *core.RequestEvent) (map[string]any, error) {
	id := e.Request.PathValue("id")
	r, err := owned(app, tool.records, id, e.Auth.Id)
	if errors.Is(err, sql.ErrNoRows) {
		kept, err := owned(app, "deleted_tools", id, e.Auth.Id)
		if err != nil {
			return nil, err
		}
		return map[string]any{"deleted_at": kept.GetString("deleted_at")}, nil
	}
	if err != nil {
		return nil, err
	}
	list, err := tool.contents(app, r)
	if err != nil {
		return nil, err
	}
	kept := []map[string]any{r.FieldsData()}
	for _, entry := range list {
		kept = append(kept, entry.FieldsData())
	}
	at := nowDateTime().String()
	if old, err := app.FindRecordById("deleted_tools", id); err == nil {
		if err := app.Delete(old); err != nil {
			return nil, err
		}
	}
	_, err = boardRecord(app, "deleted_tools", id, e.Auth.Id, dbx.Params{"project": r.GetString("project"), "deleted_at": at, "data": kept})
	if err != nil {
		return nil, err
	}
	return map[string]any{"deleted_at": at}, app.Delete(r)
}

func (tool projectTool) revive(app core.App, collection string, data map[string]any) (*core.Record, error) {
	c, err := app.FindCollectionByNameOrId(collection)
	if err != nil {
		return nil, err
	}
	r := core.NewRecord(c)
	for key, value := range data {
		r.Set(key, value)
	}
	created, err := types.ParseDateTime(data["created"])
	if err != nil {
		return nil, err
	}
	r.SetRaw("created", created)
	return r, app.Save(r)
}

func (tool projectTool) restore(app core.App, e *core.RequestEvent) (map[string]any, error) {
	var input struct {
		DeletedAt types.DateTime `json:"deleted_at"`
	}
	if err := e.BindBody(&input); err != nil || input.DeletedAt.IsZero() {
		return nil, errors.New("invalid time")
	}
	id := e.Request.PathValue("id")
	r, err := owned(app, tool.records, id, e.Auth.Id)
	if errors.Is(err, sql.ErrNoRows) {
		var kept *core.Record
		if kept, err = owned(app, "deleted_tools", id, e.Auth.Id); err != nil {
			return nil, err
		}
		if kept.GetString("deleted_at") != input.DeletedAt.String() {
			return nil, conflict("Deleted again since.")
		}
		if err := tool.exists(app, kept.GetString("project")); err != nil {
			return nil, err
		}
		var data []map[string]any
		if err := kept.UnmarshalJSONField("data", &data); err != nil {
			return nil, err
		}
		if r, err = tool.revive(app, tool.records, data[0]); err != nil {
			return nil, err
		}
		for _, entry := range data[1:] {
			task, err := app.FindRecordById("tasks", entry["task"].(string))
			if errors.Is(err, sql.ErrNoRows) || (err == nil && task.GetString("project") != r.GetString("project")) {
				continue
			}
			if err != nil {
				return nil, err
			}
			if _, err := tool.revive(app, tool.content, entry); err != nil {
				return nil, err
			}
		}
	}
	if err != nil {
		return nil, err
	}
	list, err := tool.contents(app, r)
	return map[string]any{tool.key: r, tool.list: list}, err
}

func purgeTools(app core.App, now time.Time) error {
	cutoff, err := types.ParseDateTime(now.Add(-24 * time.Hour))
	if err != nil {
		return err
	}
	_, err = app.DB().NewQuery("DELETE FROM deleted_tools WHERE deleted_at < {:c}").Bind(dbx.Params{"c": cutoff.String()}).Execute()
	return err
}
