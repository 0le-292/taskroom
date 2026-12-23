package migrations

import (
	"os"

	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
	"github.com/pocketbase/pocketbase/tools/types"
)

func init() { m.Register(addBlockers, removeBlockers) }

func addBlockers(app core.App) error {
	mutant := os.Getenv("MUTANT")
	users, err := app.FindCollectionByNameOrId("users")
	if err != nil {
		return err
	}
	tasks, err := app.FindCollectionByNameOrId("tasks")
	if err != nil {
		return err
	}
	c := core.NewBaseCollection("blockers")
	c.ListRule = types.Pointer(tasksReadRule)
	c.ViewRule = types.Pointer(tasksReadRule)
	c.CreateRule = types.Pointer(tasksCreateRule)
	c.DeleteRule = types.Pointer(tasksReadRule)
	if mutant == "update-allowed" {
		c.UpdateRule = types.Pointer(tasksReadRule)
	}
	if mutant == "read-all" {
		c.ViewRule = types.Pointer("")
	}
	c.Fields.Add(
		&core.RelationField{Name: "owner", CollectionId: users.Id, Required: true, MaxSelect: 1},
		&core.RelationField{Name: "task", CollectionId: tasks.Id, Required: true, MaxSelect: 1, CascadeDelete: true},
		&core.RelationField{Name: "blocker", CollectionId: tasks.Id, Required: true, MaxSelect: 1, CascadeDelete: mutant != "no-cascade"},
		&core.AutodateField{Name: "created", OnCreate: true},
	)
	if mutant != "duplicates" {
		c.AddIndex("idx_blockers_pair", true, "task, blocker", "")
	}
	c.AddIndex("idx_blockers_blocker", false, "blocker", "")
	if err := app.Save(c); err != nil {
		return err
	}
	if mutant == "migration-touches" {
		_, err = app.DB().NewQuery("UPDATE tasks SET today_mark = ''").Execute()
	}
	return err
}

func removeBlockers(app core.App) error {
	c, err := app.FindCollectionByNameOrId("blockers")
	if err != nil {
		return err
	}
	return app.Delete(c)
}
