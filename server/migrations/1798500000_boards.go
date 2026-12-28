package migrations

import (
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
	"github.com/pocketbase/pocketbase/tools/types"
)

func init() {
	m.Register(addBoards, func(app core.App) error {
		for _, name := range []string{"cards", "columns", "boards"} {
			c, err := app.FindCollectionByNameOrId(name)
			if err != nil {
				return err
			}
			if err := app.Delete(c); err != nil {
				return err
			}
		}
		return nil
	})
}

func addBoards(app core.App) error {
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
	collection := func(name string, fields ...core.Field) *core.Collection {
		c := core.NewBaseCollection(name)
		c.ListRule = types.Pointer(tasksReadRule)
		c.ViewRule = types.Pointer(tasksReadRule)
		c.DeleteRule = types.Pointer(tasksReadRule)
		c.Fields.Add(&core.RelationField{Name: "owner", CollectionId: users.Id, Required: true, MaxSelect: 1})
		c.Fields.Add(fields...)
		c.Fields.Add(
			&core.AutodateField{Name: "created", OnCreate: true},
			&core.AutodateField{Name: "updated", OnCreate: true, OnUpdate: true},
		)
		return c
	}

	boards := collection("boards",
		&core.RelationField{Name: "project", CollectionId: projects.Id, Required: true, MaxSelect: 1, CascadeDelete: true},
		&core.TextField{Name: "name", Required: true, Max: 60},
	)
	boards.UpdateRule = types.Pointer(tasksUpdateRule + ` && @request.body.project:changed = false`)
	boards.AddIndex("idx_boards_project", false, "project", "")
	if err := app.Save(boards); err != nil {
		return err
	}

	columns := collection("columns",
		&core.RelationField{Name: "board", CollectionId: boards.Id, Required: true, MaxSelect: 1, CascadeDelete: true},
		&core.TextField{Name: "name", Required: true, Max: 60},
		&core.SelectField{Name: "sets", MaxSelect: 1, Values: []string{"in_progress", "waiting", "done"}},
		&core.NumberField{Name: "position"},
	)
	columns.CreateRule = types.Pointer(tasksCreateRule)
	columns.UpdateRule = types.Pointer(tasksUpdateRule + ` && @request.body.board:changed = false && @request.body.position:changed = false`)
	columns.AddIndex("idx_columns_state", true, "`board`, `sets`", "`sets` != ''")
	columns.AddIndex("idx_columns_board", false, "`board`, `position`", "")
	if err := app.Save(columns); err != nil {
		return err
	}

	cards := collection("cards",
		&core.RelationField{Name: "board", CollectionId: boards.Id, Required: true, MaxSelect: 1, CascadeDelete: true},
		&core.RelationField{Name: "task", CollectionId: tasks.Id, Required: true, MaxSelect: 1, CascadeDelete: true},
		&core.RelationField{Name: "column", CollectionId: columns.Id, Required: true, MaxSelect: 1, CascadeDelete: true},
		&core.NumberField{Name: "position"},
	)
	cards.AddIndex("idx_cards_board_task", true, "`board`, `task`", "")
	cards.AddIndex("idx_cards_task", false, "`task`", "")
	cards.AddIndex("idx_cards_column", false, "`column`", "")
	return app.Save(cards)
}
