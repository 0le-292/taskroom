package migrations

import (
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
	"github.com/pocketbase/pocketbase/tools/types"
)

func init() {
	m.Register(addBlockers, func(app core.App) error {
		blockers, err := app.FindCollectionByNameOrId("blockers")
		if err != nil {
			return err
		}
		return app.Delete(blockers)
	})
}

func addBlockers(app core.App) error {
	users, err := app.FindCollectionByNameOrId("users")
	if err != nil {
		return err
	}
	tasks, err := app.FindCollectionByNameOrId("tasks")
	if err != nil {
		return err
	}

	blockers := core.NewBaseCollection("blockers")
	blockers.ListRule = types.Pointer(tasksReadRule)
	blockers.ViewRule = types.Pointer(tasksReadRule)
	blockers.CreateRule = types.Pointer(tasksCreateRule)
	blockers.UpdateRule = nil
	blockers.DeleteRule = types.Pointer(tasksReadRule)
	blockers.Fields.Add(
		&core.RelationField{Name: "owner", CollectionId: users.Id, Required: true, MaxSelect: 1},
		&core.RelationField{Name: "task", CollectionId: tasks.Id, Required: true, MaxSelect: 1, CascadeDelete: true},
		&core.RelationField{Name: "blocker", CollectionId: tasks.Id, Required: true, MaxSelect: 1, CascadeDelete: true},
		&core.AutodateField{Name: "created", OnCreate: true},
	)
	blockers.AddIndex("idx_blockers_pair", true, "task, blocker", "")
	blockers.AddIndex("idx_blockers_blocker", false, "blocker", "")
	return app.Save(blockers)
}
