package main

import (
	"errors"
	"slices"
	"strings"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/core"
)

func registerProjectHooks(app core.App) {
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
