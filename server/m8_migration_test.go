package main

import (
	"encoding/json"
	"maps"
	"slices"
	"testing"

	"github.com/pocketbase/pocketbase/core"
)

// Vorgabe M8 (Issue #95): Der Wechsel auf M8 ergänzt an projects nur symbol (leer) und hide_progress (nein). Kein
// vorhandener Wert wird umgeschrieben, auch updated nicht: Sonst wäre der Rückweg auf das Image von M6 verbaut
// (scripts/ci/image-umstieg.sh prüft ihn mit den echten Images).
func TestMigrationPreservesM6Data(t *testing.T) {
	app := core.NewBaseApp(core.BaseAppConfig{DataDir: t.TempDir()})
	if err := app.Bootstrap(); err != nil {
		t.Fatal(err)
	}
	defer app.ResetBootstrapState()
	if err := app.RunSystemMigrations(); err != nil {
		t.Fatal(err)
	}
	var m6 core.MigrationsList
	for i := range 5 {
		m6.Add(core.AppMigrations.Item(i))
	}
	if _, err := core.NewMigrationsRunner(app, m6).Up(); err != nil {
		t.Fatal(err)
	}

	owner := createUser(t, app, "umstieg@example.com")
	plant := func(collection string, fields map[string]any) string {
		t.Helper()
		c, err := app.FindCollectionByNameOrId(collection)
		if err != nil {
			t.Fatal(err)
		}
		r := core.NewRecord(c)
		r.Set("owner", owner.Id)
		for key, value := range fields {
			r.Set(key, value)
		}
		if err := app.SaveNoValidate(r); err != nil {
			t.Fatalf("%s pflanzen %v: %v", collection, fields, err)
		}
		return r.Id
	}

	// Ein Project in jeder Farbe von M6, jedes mit Tasks und Board.
	colors := map[string]string{}
	for i, color := range []string{"blue", "green", "violet", "amber", "rose", "teal"} {
		area := []string{"work", "personal", "side_projects"}[i%3]
		project := plant("projects", map[string]any{"name": "In " + color, "area": area, "color": color})
		colors[project] = color
		var tasks []string
		for _, fields := range []map[string]any{
			{"title": "offen", "note": "  Maße im Keller\n", "due_date": "2026-12-01"},
			{"title": "erledigt", "status": "done", "completed_at": "2026-11-30 09:15:00.000Z"},
			{"title": "im Trash", "deleted_at": "2026-12-01 18:40:00.000Z"},
		} {
			task := map[string]any{
				"status": "open", "availability": "available", "area": area, "project": project,
				"inbox_at": longAgo,
			}
			maps.Copy(task, fields)
			tasks = append(tasks, plant("tasks", task))
		}
		plant("checklist_items", map[string]any{"task": tasks[0], "title": "Zollstock", "done": true, "position": 1.5})
		plant("progress_updates", map[string]any{"task": tasks[0], "text": "angefangen", "written_at": longAgo})
		plant("blockers", map[string]any{"task": tasks[0], "blocker": tasks[1]})
		board := plant("boards", map[string]any{"project": project, "name": "Umbau"})
		column := plant("columns", map[string]any{"board": board, "name": "To do", "position": 1})
		plant("columns", map[string]any{"board": board, "name": "Done", "sets": "done", "position": 2})
		plant("cards", map[string]any{"board": board, "task": tasks[0], "column": column, "position": 1})
	}

	collections := []string{
		"tasks", "projects", "checklist_items", "progress_updates", "blockers", "boards", "columns", "cards",
	}
	dump := func() map[string]string {
		t.Helper()
		out := map[string]string{}
		for _, collection := range collections {
			records, err := app.FindAllRecords(collection)
			if err != nil {
				t.Fatal(err)
			}
			for _, r := range records {
				raw, err := json.Marshal(fieldsBeforeM8(r))
				if err != nil {
					t.Fatal(err)
				}
				out[collection+"/"+r.Id] = string(raw)
			}
		}
		return out
	}
	fieldNames := func() map[string][]string {
		t.Helper()
		out := map[string][]string{}
		for _, name := range collections {
			c, err := app.FindCollectionByNameOrId(name)
			if err != nil {
				t.Fatal(err)
			}
			out[name] = slices.Sorted(slices.Values(c.Fields.FieldNames()))
		}
		return out
	}
	before, fieldsBefore := dump(), fieldNames()
	if len(before) != 6*11 {
		t.Fatalf("Ausgangslage: %d Zeilen", len(before))
	}

	if err := app.RunAppMigrations(); err != nil {
		t.Fatal(err)
	}

	after := dump()
	for key, want := range before {
		if after[key] != want {
			t.Errorf("%s nach Migration:\n%s\nvorher\n%s", key, after[key], want)
		}
	}
	if len(after) != len(before) {
		t.Errorf("%d Zeilen nach Migration, vorher %d", len(after), len(before))
	}
	fieldsBefore["projects"] = slices.Sorted(slices.Values(append(fieldsBefore["projects"], "symbol", "hide_progress")))
	for name, got := range fieldNames() {
		if want := fieldsBefore[name]; !slices.Equal(got, want) {
			t.Errorf("Felder von %s nach Migration: %v, erwartet %v", name, got, want)
		}
	}

	for id, color := range colors {
		project, err := app.FindRecordById("projects", id)
		if err != nil {
			t.Fatal(err)
		}
		if project.GetString("symbol") != "" || project.GetBool("hide_progress") {
			t.Errorf("Project %s: symbol %q, hide_progress %v; erwartet leer und nein", color, project.GetString("symbol"), project.GetBool("hide_progress"))
		}
		// Der alte Wert gilt weiter: Das Project lässt sich speichern, ohne die Farbe zu ändern.
		project.Set("name", "Umbenannt")
		if err := app.Save(project); err != nil || project.GetString("color") != color {
			t.Errorf("Project %s speichern: %q, Fehler %v", color, project.GetString("color"), err)
		}
	}
}
