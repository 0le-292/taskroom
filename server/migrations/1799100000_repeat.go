package migrations

import (
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
	"github.com/pocketbase/pocketbase/tools/types"
)

func init() {
	m.Register(func(app core.App) error {
		tasks, err := app.FindCollectionByNameOrId("tasks")
		if err != nil {
			return err
		}
		tasks.Fields.Add(
			&core.SelectField{Name: "repeat", MaxSelect: 1, Values: []string{"monthly", "yearly"}},
			&core.NumberField{Name: "repeat_day", OnlyInt: true, Min: types.Pointer(0.0), Max: types.Pointer(31.0)},
			&core.NumberField{Name: "show_in_inbox", OnlyInt: true, Min: types.Pointer(0.0), Max: types.Pointer(364.0)},
			&core.TextField{Name: "next_task", Max: 15},
			&core.TextField{Name: "next_state", Max: 64, Hidden: true},
		)
		return app.Save(tasks)
	}, func(app core.App) error {
		tasks, err := app.FindCollectionByNameOrId("tasks")
		if err != nil {
			return err
		}
		for _, name := range []string{"repeat", "repeat_day", "show_in_inbox", "next_task", "next_state"} {
			tasks.Fields.RemoveByName(name)
		}
		return app.Save(tasks)
	})
}
