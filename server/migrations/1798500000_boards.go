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
			if err = app.Delete(c); err != nil {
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

	relation := func(name string, target *core.Collection, cascade bool) *core.RelationField {
		return &core.RelationField{Name: name, CollectionId: target.Id, MaxSelect: 1, Required: true, CascadeDelete: cascade}
	}
	collection := func(name string) *core.Collection {
		c := core.NewBaseCollection(name)
		c.ListRule = types.Pointer(tasksReadRule)
		c.ViewRule = types.Pointer(tasksReadRule)
		c.DeleteRule = types.Pointer(tasksReadRule)
		c.Fields.Add(relation("owner", users, false),
			&core.AutodateField{Name: "created", OnCreate: true},
			&core.AutodateField{Name: "updated", OnCreate: true, OnUpdate: true})
		if name != "cards" {
			c.Fields.Add(&core.TextField{Name: "name", Required: true, Max: 60})
		}
		return c
	}
	boards := collection("boards")
	boards.UpdateRule = types.Pointer(tasksUpdateRule + ` && @request.body.project:changed = false`)
	boards.Fields.Add(relation("project", projects, true))
	boards.AddIndex("idx_boards_project", false, "project", "")
	if err := app.Save(boards); err != nil {
		return err
	}

	ordered := func(name string) *core.Collection {
		c := collection(name)
		c.Fields.Add(relation("board", boards, true), &core.NumberField{Name: "position"})
		c.AddIndex("idx_"+name+"_position", true, "board, position", "")
		return c
	}
	columns := ordered("columns")
	columns.CreateRule = types.Pointer(tasksCreateRule)
	columns.UpdateRule = types.Pointer(tasksUpdateRule + ` && @request.body.board:changed = false && @request.body.position:changed = false`)
	columns.Fields.Add(&core.SelectField{Name: "sets", MaxSelect: 1, Values: []string{"in_progress", "waiting", "done"}})
	columns.AddIndex("idx_columns_sets", true, "board, sets", "sets != ''")
	if err := app.Save(columns); err != nil {
		return err
	}

	cards := ordered("cards")
	cards.Fields.Add(relation("task", tasks, true), relation("column", columns, true))
	cards.AddIndex("idx_cards_task", true, "task, board", "")
	cards.AddIndex("idx_cards_column", false, "column", "")
	return app.Save(cards)
}
