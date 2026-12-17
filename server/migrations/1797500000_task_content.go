package migrations

import (
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
	"github.com/pocketbase/pocketbase/tools/types"
)

func init() {
	m.Register(addTaskContent, removeTaskContent)
}

func addTaskContent(app core.App) error {
	tasks, err := app.FindCollectionByNameOrId("tasks")
	if err != nil {
		return err
	}
	tasks.Fields.Add(
		&core.TextField{Name: "note", Max: 20000},
		&core.TextField{Name: "due_date", Max: 10},
	)
	if err := app.Save(tasks); err != nil {
		return err
	}

	users, err := app.FindCollectionByNameOrId("users")
	if err != nil {
		return err
	}
	// Nur das endgültige Löschen der Task entfernt auch ihren Inhalt.
	content := func(name string) *core.Collection {
		c := core.NewBaseCollection(name)
		c.ListRule = types.Pointer(tasksReadRule)
		c.ViewRule = types.Pointer(tasksReadRule)
		c.CreateRule = types.Pointer(tasksCreateRule)
		c.UpdateRule = types.Pointer(tasksUpdateRule + ` && @request.body.task:changed = false`)
		c.DeleteRule = types.Pointer(tasksReadRule)
		c.Fields.Add(
			&core.RelationField{Name: "owner", CollectionId: users.Id, Required: true, MaxSelect: 1},
			&core.RelationField{Name: "task", CollectionId: tasks.Id, Required: true, MaxSelect: 1, CascadeDelete: true},
			&core.AutodateField{Name: "created", OnCreate: true},
			&core.AutodateField{Name: "updated", OnCreate: true, OnUpdate: true},
		)
		return c
	}

	items := content("checklist_items")
	items.Fields.Add(
		&core.TextField{Name: "title", Required: true, Max: 500},
		&core.BoolField{Name: "done"},
		&core.NumberField{Name: "position"},
	)
	items.AddIndex("idx_checklist_items_task_position", false, "task, position", "")
	if err := app.Save(items); err != nil {
		return err
	}

	updates := content("progress_updates")
	updates.Fields.Add(
		&core.TextField{Name: "text", Required: true, Max: 2000},
		&core.DateField{Name: "written_at", Required: true},
	)
	updates.AddIndex("idx_progress_updates_task_written_at", false, "task, written_at", "")
	return app.Save(updates)
}

func removeTaskContent(app core.App) error {
	for _, name := range []string{"progress_updates", "checklist_items"} {
		c, err := app.FindCollectionByNameOrId(name)
		if err != nil {
			return err
		}
		if err := app.Delete(c); err != nil {
			return err
		}
	}
	tasks, err := app.FindCollectionByNameOrId("tasks")
	if err != nil {
		return err
	}
	tasks.Fields.RemoveByName("note")
	tasks.Fields.RemoveByName("due_date")
	return app.Save(tasks)
}
