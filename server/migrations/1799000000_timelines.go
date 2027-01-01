package migrations

import (
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
	"github.com/pocketbase/pocketbase/tools/types"
)

func init() {
	m.Register(addTimelines, func(app core.App) error {
		for _, name := range []string{"periods", "timelines"} {
			c, err := app.FindCollectionByNameOrId(name)
			if err != nil {
				return err
			}
			if err = app.Delete(c); err != nil {
				return err
			}
		}
		return nil
	})
}

// A period is a record of its own next to the task (ADR 0008).
func addTimelines(app core.App) error {
	users, err := app.FindCollectionByNameOrId("users")
	if err != nil {
		return err
	}
	projects, err := app.FindCollectionByNameOrId("projects")
	if err != nil {
		return err
	}
	tasks, err := app.FindCollectionByNameOrId("tasks")
	if err != nil {
		return err
	}
	relation := func(name string, target *core.Collection) *core.RelationField {
		return &core.RelationField{Name: name, CollectionId: target.Id, MaxSelect: 1, Required: true, CascadeDelete: true}
	}
	forOwner := func(name, rule string) *core.Collection {
		c := core.NewBaseCollection(name)
		c.ListRule = types.Pointer(rule)
		c.ViewRule = types.Pointer(rule)
		c.Fields.Add(relation("owner", users), &core.AutodateField{Name: "created", OnCreate: true}, &core.AutodateField{Name: "updated", OnCreate: true, OnUpdate: true})
		return c
	}
	timelines := forOwner("timelines", tasksReadRule)
	timelines.Fields.Add(relation("project", projects), &core.TextField{Name: "name", Required: true, Max: 60})
	timelines.UpdateRule = types.Pointer(tasksUpdateRule + " && @request.body.project:changed = false")
	timelines.AddIndex("idx_timelines_project", true, "project", "")
	if err := app.Save(timelines); err != nil {
		return err
	}
	day := func(name string) *core.TextField {
		return &core.TextField{Name: name, Required: true, Pattern: `^\d{4}-\d{2}-\d{2}$`}
	}
	// Periods change only through the server's calls, which keep Snoozed in step.
	periods := forOwner("periods", tasksReadRule+" && task.project = timeline.project")
	periods.Fields.Add(relation("timeline", timelines), relation("task", tasks), day("starts_on"), day("ends_on"))
	periods.AddIndex("idx_periods_task", true, "task", "")
	periods.AddIndex("idx_periods_timeline", false, "timeline", "")
	return app.Save(periods)
}
