package main

import (
	"errors"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tools/types"
)

func registerBlockerHooks(app core.App) {
	app.OnRecordCreate("blockers").BindFunc(inTransaction)
	app.OnRecordValidate("blockers").BindFunc(validateBlockedBy)
	app.OnRecordUpdate("blockers").BindFunc(func(e *core.RecordEvent) error {
		return errors.New("blocked by cannot change")
	})

	app.OnRecordDelete("blockers").BindFunc(inTransaction)
	app.OnRecordDeleteExecute("blockers").BindFunc(func(e *core.RecordEvent) error {
		return releaseTasks(e, "b.id = {:id}")
	})

	// Task updates already run in a transaction (registerProjectHooks).
	app.OnRecordUpdateExecute("tasks").BindFunc(func(e *core.RecordEvent) error {
		task := e.Record
		old := task.Original()
		if old.GetString("project") != task.GetString("project") {
			return releaseTasks(e, "b.task = {:id} OR b.blocker = {:id}")
		}
		if openBlocker(old) && !openBlocker(task) {
			return releaseTasks(e, "b.blocker = {:id}")
		}
		return e.Next()
	})
}

func validateBlockedBy(e *core.RecordEvent) error {
	owner := e.Record.GetString("owner")
	task, err := e.App.FindRecordById("tasks", e.Record.GetString("task"))
	if err != nil || task.GetString("owner") != owner || task.GetString("project") == "" {
		return errors.New("invalid task")
	}
	blocker, err := e.App.FindRecordById("tasks", e.Record.GetString("blocker"))
	if err != nil || blocker.GetString("owner") != owner || blocker.GetString("project") != task.GetString("project") {
		return errors.New("invalid blocker")
	}

	// Follow every pair, even through Done and Trash. The starting point
	// covers self-reference, and UNION visits a shared step just once.
	var loop bool
	err = e.App.DB().NewQuery(`
		WITH RECURSIVE reach(id) AS (
			SELECT {:blocker}
			UNION
			SELECT b.blocker FROM blockers b JOIN reach ON b.task = reach.id
		)
		SELECT EXISTS (SELECT 1 FROM reach WHERE id = {:task})
	`).Bind(dbx.Params{"blocker": blocker.Id, "task": task.Id}).Row(&loop)
	if err != nil {
		return err
	}
	if loop {
		return errors.New("would create a loop")
	}
	return e.Next()
}

func openBlocker(task *core.Record) bool {
	return task.GetString("status") == "open" && task.GetDateTime("deleted_at").IsZero()
}

const openBlockers = `
	FROM blockers b JOIN tasks source ON source.id = b.blocker
	WHERE source.status = 'open' AND source.deleted_at = ''
`

// Capture only tasks held up by an affected pair before the change. After
// the write, only those without any open blocker have just become free.
func releaseTasks(e *core.RecordEvent, affected string) error {
	query := "SELECT DISTINCT b.task " + openBlockers + " AND (" + affected + ")"
	var ids []any
	err := e.App.DB().NewQuery(query).Bind(dbx.Params{"id": e.Record.Id}).Column(&ids)
	if err != nil {
		return err
	}

	if e.Record.Collection().Name == "tasks" && e.Record.GetString("project") != e.Record.Original().GetString("project") {
		if err := removeOutsideProject(e.App, e.Record); err != nil {
			return err
		}
	}
	if err := e.Next(); err != nil || len(ids) == 0 {
		return err
	}

	var freed []*core.Record
	err = e.App.RecordQuery("tasks").
		Where(dbx.In("id", ids...)).
		AndWhere(dbx.HashExp{"status": "open", "availability": "available", "deleted_at": ""}).
		AndWhere(dbx.NewExp("NOT EXISTS (SELECT 1 " + openBlockers + " AND b.task = tasks.id)")).
		All(&freed)
	if err != nil {
		return err
	}
	now := types.NowDateTime()
	for _, task := range freed {
		task.Set("inbox_at", now)
		// Normal validation protects inbox_at against client edits and
		// would restore its old value. No other task fields need changing.
		if err := e.App.SaveNoValidate(task); err != nil {
			return err
		}
		if e.Record.Collection().Name == "tasks" && task.Id == e.Record.Id {
			// The Move response must include the new position as well.
			e.Record.Set("inbox_at", now)
			e.Record.Set("updated", task.GetDateTime("updated"))
		}
	}
	return nil
}

// Remove both directions as one change. releaseTasks handles the whole
// transition, including a Move combined with Complete or Delete.
func removeOutsideProject(app core.App, task *core.Record) error {
	_, err := app.DB().NewQuery(`
		WITH destination AS (SELECT id FROM tasks WHERE project = {:project} AND project != '')
		DELETE FROM blockers
		WHERE (task = {:id} AND blocker NOT IN destination)
		   OR (blocker = {:id} AND task NOT IN destination)
	`).Bind(dbx.Params{"id": task.Id, "project": task.GetString("project")}).Execute()
	return err
}
