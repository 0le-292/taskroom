package migrations

import (
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
	"github.com/pocketbase/pocketbase/tools/types"
)

func init() {
	m.Register(addProjects, removeProjects)
}

func addProjects(app core.App) error {
	users, err := app.FindCollectionByNameOrId("users")
	if err != nil {
		return err
	}
	areas := []string{"work", "personal", "side_projects"}
	projects := core.NewBaseCollection("projects")
	projects.ListRule = types.Pointer(tasksReadRule)
	projects.ViewRule = types.Pointer(tasksReadRule)
	projects.CreateRule = types.Pointer(tasksCreateRule)
	projects.UpdateRule = types.Pointer(tasksUpdateRule + ` && @request.body.area:changed = false`)
	// Ob noch eine Task darauf verweist, prüft der Server beim Löschen.
	projects.DeleteRule = types.Pointer(tasksReadRule)
	projects.Fields.Add(
		&core.RelationField{Name: "owner", CollectionId: users.Id, Required: true, MaxSelect: 1},
		&core.TextField{Name: "name", Required: true, Max: 100},
		&core.SelectField{Name: "area", Required: true, MaxSelect: 1, Values: areas},
		&core.SelectField{
			Name:      "color",
			Required:  true,
			MaxSelect: 1,
			Values:    []string{"blue", "green", "violet", "amber", "rose", "teal"},
		},
		&core.AutodateField{Name: "created", OnCreate: true},
		&core.AutodateField{Name: "updated", OnCreate: true, OnUpdate: true},
	)
	if err := app.Save(projects); err != nil {
		return err
	}

	tasks, err := app.FindCollectionByNameOrId("tasks")
	if err != nil {
		return err
	}
	tasks.Fields.GetByName("availability").(*core.SelectField).Values = []string{"available", "waiting", "snoozed"}
	tasks.Fields.Add(
		&core.SelectField{Name: "area", MaxSelect: 1, Values: areas},
		&core.RelationField{Name: "project", CollectionId: projects.Id, MaxSelect: 1},
		&core.TextField{Name: "snooze_date", Max: 10},
		&core.TextField{Name: "today_mark", Max: 10},
		&core.DateField{Name: "inbox_at", Required: true},
	)
	tasks.AddIndex("idx_tasks_project", false, "project", "")
	if err := app.Save(tasks); err != nil {
		return err
	}

	// M1 hatte keinen Rückkehrtag. Alte Tasks ohne bestimmbaren Rückkehrtag
	// werden wieder verfügbar, die bisherige Reihenfolge bleibt erhalten.
	_, err = app.DB().NewQuery(`
		UPDATE tasks SET inbox_at = created,
			availability = CASE WHEN availability IN ('planned', 'snoozed')
				THEN 'available' ELSE availability END
	`).Execute()
	return err
}

func removeProjects(app core.App) error {
	tasks, err := app.FindCollectionByNameOrId("tasks")
	if err != nil {
		return err
	}
	tasks.RemoveIndex("idx_tasks_project")
	for _, name := range []string{"area", "project", "snooze_date", "today_mark", "inbox_at"} {
		tasks.Fields.RemoveByName(name)
	}
	tasks.Fields.GetByName("availability").(*core.SelectField).Values = []string{"available", "planned", "waiting", "snoozed"}
	if err := app.Save(tasks); err != nil {
		return err
	}
	projects, err := app.FindCollectionByNameOrId("projects")
	if err != nil {
		return err
	}
	return app.Delete(projects)
}
