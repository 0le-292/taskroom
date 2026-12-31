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
		teps := core.NewBaseCollection("teps")
		teps.ListRule = types.Pointer(tasksReadRule)
		teps.ViewRule = types.Pointer(tasksReadRule)
		teps.CreateRule = types.Pointer(tasksCreateRule)
		teps.UpdateRule = types.Pointer(tasksUpdateRule)
		teps.DeleteRule = types.Pointer(tasksReadRule)
		teps.Fields.Add(
			&core.RelationField{Name: "owner", CollectionId: users.Id, Required: true, MaxSelect: 1},
			&core.TextField{Name: "title", Required: true, Max: 500},
			&core.SelectField{Name: "days", Required: true, MaxSelect: 7, Values: []string{"mon", "tue", "wed", "thu", "fri", "sat", "sun"}},
			&core.BoolField{Name: "paused"},
			&core.JSONField{Name: "rhythms"},
			&core.JSONField{Name: "done"},
			&core.AutodateField{Name: "created", OnCreate: true},
			&core.AutodateField{Name: "updated", OnCreate: true, OnUpdate: true},
		)
		return app.Save(teps)
	}, func(app core.App) error {
		teps, err := app.FindCollectionByNameOrId("teps")
		if err != nil {
			return err
		}
		return app.Delete(teps)
	})
}
