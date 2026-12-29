package main

import (
	"errors"
	"net/http"
	"slices"
	"strings"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/apis"
	"github.com/pocketbase/pocketbase/core"
)

func registerProjectHooks(app core.App) {
	app.OnServe().BindFunc(func(e *core.ServeEvent) error {
		e.Router.GET("/api/taskroom/project-progress", projectProgress).Bind(apis.RequireAuth("users"))
		return e.Next()
	})

	app.OnRecordCreateRequest("projects").BindFunc(validateProjectDisplay)
	app.OnRecordUpdateRequest("projects").BindFunc(validateProjectDisplay)
	app.OnRecordUpdateRequest("projects").BindFunc(patchCurrentRecord)

	// Zuordnung und Löschen dürfen sich zwischen Prüfung und Schreiben
	// nicht überholen. Das gilt auch für die Vergabe der nächsten Farbe.
	app.OnRecordCreate("projects", "tasks").BindFunc(inTransaction)
	app.OnRecordUpdate("tasks").BindFunc(inTransaction)
	app.OnRecordDelete("projects").BindFunc(inTransaction)

	app.OnRecordValidate("projects").BindFunc(func(e *core.RecordEvent) error {
		p := e.Record
		p.Set("name", strings.TrimSpace(p.GetString("name")))
		if !p.IsNew() {
			old := p.Original()
			if old.GetString("owner") != p.GetString("owner") || old.GetString("area") != p.GetString("area") {
				return errors.New("owner and area cannot change")
			}
		} else if p.GetString("color") == "" {
			color, err := nextProjectColor(e.App, p)
			if err != nil {
				return err
			}
			p.Set("color", color)
		}
		return e.Next()
	})

	app.OnRecordDeleteExecute("projects").BindFunc(func(e *core.RecordEvent) error {
		count, err := e.App.CountRecords("tasks", dbx.HashExp{"project": e.Record.Id})
		if err != nil {
			return err
		}
		if count != 0 {
			return errors.New("project still contains tasks")
		}
		return e.Next()
	})
}

// RequestInfo already contains PocketBase's converted values. Read the original
// input so an invalid value cannot silently clear a symbol or reset the bar.
func validateProjectDisplay(e *core.RecordRequestEvent) error {
	body := map[string]any{}
	if err := e.BindBody(&body); err != nil {
		return e.BadRequestError("Invalid project data.", err)
	}
	if symbol, sent := body["symbol"]; sent {
		if _, ok := symbol.(string); !ok {
			return e.BadRequestError("Invalid symbol.", nil)
		}
	}
	if hidden, sent := body["hide_progress"]; sent {
		if _, ok := hidden.(bool); !ok {
			return e.BadRequestError("Invalid hide_progress.", nil)
		}
	}
	return e.Next()
}

func inTransaction(e *core.RecordEvent) error {
	app := e.App
	defer func() { e.App = app }()
	return app.RunInTransaction(func(tx core.App) error {
		e.App = tx
		return e.Next()
	})
}

func nextProjectColor(app core.App, project *core.Record) (string, error) {
	palette := project.Collection().Fields.GetByName("color").(*core.SelectField).Values
	// Bei gleichem Zeitstempel entscheidet die Reihenfolge der Einfügungen.
	var recent []*core.Record
	err := app.RecordQuery("projects").
		Where(dbx.HashExp{"owner": project.GetString("owner")}).
		OrderBy("created DESC", "rowid DESC").Limit(1).All(&recent)
	if err != nil {
		return "", err
	}
	if len(recent) == 0 {
		return palette[0], nil
	}
	last := slices.Index(palette, recent[0].GetString("color"))
	return palette[(last+1)%len(palette)], nil
}

func applyProject(app core.App, task *core.Record) error {
	id := task.GetString("project")
	if id == "" {
		return nil
	}
	project, err := app.FindRecordById("projects", id)
	if err != nil || project.GetString("owner") != task.GetString("owner") {
		return errors.New("invalid project")
	}
	task.Set("area", project.GetString("area"))
	return nil
}

func projectProgress(e *core.RequestEvent) error {
	const query = `
		SELECT p.id, COUNT(t.id) FILTER (WHERE t.status = 'done') AS done, COUNT(t.id) AS total
		FROM projects p
		LEFT JOIN tasks t ON t.project = p.id AND t.owner = p.owner AND t.deleted_at = ''
		WHERE p.owner = {:owner}
		GROUP BY p.id`

	projects := []struct {
		ID    string `db:"id" json:"id"`
		Done  int    `db:"done" json:"done"`
		Total int    `db:"total" json:"total"`
	}{}
	if err := e.App.DB().NewQuery(query).Bind(dbx.Params{"owner": e.Auth.Id}).All(&projects); err != nil {
		return err
	}
	e.Response.Header().Set("Cache-Control", "no-store")
	return e.JSON(http.StatusOK, map[string]any{"projects": projects})
}
