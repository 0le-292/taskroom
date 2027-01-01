package migrations

import (
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
	"github.com/pocketbase/pocketbase/tools/types"
)

func init() {
	m.Register(func(app core.App) error {
		users, err := app.FindCollectionByNameOrId("users")
		if err != nil {
			return err
		}
		c := core.NewBaseCollection("teps")
		c.ListRule = types.Pointer(tasksReadRule)
		c.ViewRule = types.Pointer(tasksReadRule)
		c.DeleteRule = types.Pointer(tasksReadRule)
		c.CreateRule = types.Pointer(tasksCreateRule)
		c.UpdateRule = types.Pointer(tasksUpdateRule)
		c.Fields.Add(&core.RelationField{Name: "owner", CollectionId: users.Id, MaxSelect: 1, Required: true},
			&core.TextField{Name: "title", Required: true, Max: 500},
			&core.JSONField{Name: "days", Required: true},
			&core.BoolField{Name: "paused"},
			&core.JSONField{Name: "rhythms"},
			&core.JSONField{Name: "done"},
			&core.AutodateField{Name: "created", OnCreate: true},
			&core.AutodateField{Name: "updated", OnCreate: true, OnUpdate: true})
		c.AddIndex("idx_teps_owner", false, "owner,created,id", "")
		return app.Save(c)
	}, func(app core.App) error {
		c, err := app.FindCollectionByNameOrId("teps")
		if err != nil {
			return err
		}
		return app.Delete(c)
	})
}
