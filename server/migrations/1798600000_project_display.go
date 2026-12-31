package migrations

import (
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
)

func init() {
	m.Register(func(app core.App) error {
		projects, err := app.FindCollectionByNameOrId("projects")
		if err != nil {
			return err
		}
		color := projects.Fields.GetByName("color").(*core.SelectField)
		color.Values = append(color.Values, "orange", "lime")
		projects.Fields.Add(
			&core.TextField{Name: "symbol", Max: 80, Pattern: "^(lucide|logo):[a-z0-9-]+$"},
			&core.BoolField{Name: "hide_progress"},
		)
		return app.Save(projects)
	}, func(app core.App) error {
		projects, err := app.FindCollectionByNameOrId("projects")
		if err != nil {
			return err
		}
		projects.Fields.GetByName("color").(*core.SelectField).Values = []string{"blue", "green", "violet", "amber", "rose", "teal"}
		projects.Fields.RemoveByName("symbol")
		projects.Fields.RemoveByName("hide_progress")
		return app.Save(projects)
	})
}
