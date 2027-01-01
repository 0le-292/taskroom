package migrations

import (
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
)

func init() {
	m.Register(func(app core.App) error {
		c, err := app.FindCollectionByNameOrId("tasks")
		if err != nil {
			return err
		}
		c.Fields.Add(&core.SelectField{Name: "repeat", Values: []string{"monthly", "yearly"}, MaxSelect: 1},
			&core.NumberField{Name: "show_in_inbox", OnlyInt: true},
			&core.NumberField{Name: "repeat_day", OnlyInt: true},
			&core.TextField{Name: "next_task"},
			&core.TextField{Name: "repeat_origin", Hidden: true})
		return app.Save(c)
	}, func(app core.App) error {
		c, err := app.FindCollectionByNameOrId("tasks")
		if err != nil {
			return err
		}
		for _, name := range []string{"repeat", "show_in_inbox", "repeat_day", "next_task", "repeat_origin"} {
			c.Fields.RemoveByName(name)
		}
		return app.Save(c)
	})
}
