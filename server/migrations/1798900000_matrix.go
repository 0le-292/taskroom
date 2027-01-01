package migrations

import (
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
	"github.com/pocketbase/pocketbase/tools/types"
)

func init() {
	m.Register(func(app core.App) error { return addTool(app, "matrices", "matrix_cards", "matrix") },
		func(app core.App) error { return dropCollections(app, "matrix_cards", "matrices") })
}

func dropCollections(app core.App, names ...string) error {
	for _, name := range names {
		c, err := app.FindCollectionByNameOrId(name)
		if err != nil {
			return err
		}
		if err := app.Delete(c); err != nil {
			return err
		}
	}
	return nil
}

func addTool(app core.App, tools, content, parent string) error {
	target := map[string]string{}
	for _, name := range []string{"users", "projects", "tasks"} {
		c, err := app.FindCollectionByNameOrId(name)
		if err != nil {
			return err
		}
		target[name] = c.Id
	}
	relation := func(name, id string, cascade bool) *core.RelationField {
		return &core.RelationField{Name: name, CollectionId: id, MaxSelect: 1, Required: true, CascadeDelete: cascade}
	}
	dates := []core.Field{&core.AutodateField{Name: "created", OnCreate: true}, &core.AutodateField{Name: "updated", OnCreate: true, OnUpdate: true}}

	c := core.NewBaseCollection(tools)
	read := tasksReadRule + ` && deleted_at = ""`
	c.ListRule, c.ViewRule = types.Pointer(read), types.Pointer(read)
	c.UpdateRule = types.Pointer(tasksUpdateRule + ` && deleted_at = "" && @request.body.project:changed = false && @request.body.deleted_at:changed = false`)
	c.Fields.Add(relation("owner", target["users"], false), relation("project", target["projects"], true),
		&core.TextField{Name: "name", Required: true, Max: 60}, &core.TextField{Name: "deleted_at", Hidden: true})
	c.Fields.Add(dates...)
	c.AddIndex("idx_"+tools+"_project", parent == "timeline", "project", "deleted_at = ''")
	if err := app.Save(c); err != nil {
		return err
	}

	k := core.NewBaseCollection(content)
	read = tasksReadRule + ` && ` + parent + `.deleted_at = "" && task.project = ` + parent + `.project`
	k.ListRule, k.ViewRule = types.Pointer(read), types.Pointer(read)
	k.Fields.Add(relation("owner", target["users"], false), relation(parent, c.Id, true), relation("task", target["tasks"], true))
	if parent == "matrix" {
		k.DeleteRule = types.Pointer(read)
		k.Fields.Add(&core.SelectField{Name: "quadrant", Required: true, MaxSelect: 1, Values: []string{"do_first", "plan", "squeeze_in", "maybe_never"}},
			&core.NumberField{Name: "position"})
		k.AddIndex("idx_"+content+"_position", true, "matrix, position", "")
	} else {
		k.Fields.Add(&core.TextField{Name: "starts_on", Required: true}, &core.TextField{Name: "ends_on", Required: true})
	}
	k.Fields.Add(dates...)
	k.AddIndex("idx_"+content+"_task", true, "task, "+parent, "")
	return app.Save(k)
}
