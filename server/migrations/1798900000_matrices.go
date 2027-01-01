package migrations

import (
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
	"github.com/pocketbase/pocketbase/tools/types"
)

func init() {
	m.Register(addMatrices, func(app core.App) error {
		for _, name := range []string{"deleted_tools", "matrix_cards", "matrices"} {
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

func addMatrices(app core.App) error {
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
	matrices := forOwner("matrices", tasksReadRule)
	matrices.Fields.Add(relation("project", projects), &core.TextField{Name: "name", Required: true, Max: 60})
	matrices.UpdateRule = types.Pointer(tasksUpdateRule + " && @request.body.project:changed = false")
	matrices.AddIndex("idx_matrices_project", false, "project", "")
	if err := app.Save(matrices); err != nil {
		return err
	}
	cards := forOwner("matrix_cards", tasksReadRule+" && task.project = matrix.project")
	cards.DeleteRule = cards.ViewRule
	cards.Fields.Add(relation("matrix", matrices), relation("task", tasks), &core.NumberField{Name: "position"},
		&core.SelectField{Name: "quadrant", Required: true, MaxSelect: 1, Values: []string{"do_first", "plan", "squeeze_in", "maybe_never"}})
	cards.AddIndex("idx_matrix_position", true, "matrix,position", "")
	cards.AddIndex("idx_matrix_task", true, "task,matrix", "")
	if err := app.Save(cards); err != nil {
		return err
	}

	// No API rules: only the server can access undo snapshots.
	deleted := core.NewBaseCollection("deleted_tools")
	deleted.Fields.Add(relation("owner", users), relation("project", projects),
		&core.TextField{Name: "kind", Required: true}, &core.TextField{Name: "tool", Required: true},
		&core.DateField{Name: "deleted_at", Required: true}, &core.JSONField{Name: "snapshot", Required: true, MaxSize: 1 << 30})
	deleted.AddIndex("idx_deleted_tool", true, "kind,tool", "")
	return app.Save(deleted)
}
