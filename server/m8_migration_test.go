package main

import (
	"maps"
	"slices"
	"testing"
)

// Vorgabe M8 (Issue #95): Der Wechsel auf M8 ergänzt an projects nur symbol (leer) und hide_progress (nein). Kein
// vorhandener Wert wird umgeschrieben, auch updated nicht: Sonst wäre der Rückweg auf das Image von M6 verbaut
// (scripts/ci/image-umstieg.sh prüft ihn mit den echten Images).
func TestMigrationPreservesM6Data(t *testing.T) {
	env := newMigrationEnv(t, 5)

	// Ein Project in jeder Farbe von M6, jedes mit Tasks und Board.
	colors := map[string]string{}
	for i, color := range []string{"blue", "green", "violet", "amber", "rose", "teal"} {
		area := []string{"work", "personal", "side_projects"}[i%3]
		project := env.plant(t, "projects", map[string]any{"name": "In " + color, "area": area, "color": color})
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
			tasks = append(tasks, env.plant(t, "tasks", task))
		}
		env.plant(t, "checklist_items", map[string]any{"task": tasks[0], "title": "Zollstock", "done": true, "position": 1.5})
		env.plant(t, "progress_updates", map[string]any{"task": tasks[0], "text": "angefangen", "written_at": longAgo})
		env.plant(t, "blockers", map[string]any{"task": tasks[0], "blocker": tasks[1]})
		board := env.plant(t, "boards", map[string]any{"project": project, "name": "Umbau"})
		column := env.plant(t, "columns", map[string]any{"board": board, "name": "To do", "position": 1})
		env.plant(t, "columns", map[string]any{"board": board, "name": "Done", "sets": "done", "position": 2})
		env.plant(t, "cards", map[string]any{"board": board, "task": tasks[0], "column": column, "position": 1})
	}

	collections := []string{
		"tasks", "projects", "checklist_items", "progress_updates", "blockers", "boards", "columns", "cards",
	}
	fieldNames := func() map[string][]string {
		t.Helper()
		out := map[string][]string{}
		for _, name := range collections {
			c, err := env.app.FindCollectionByNameOrId(name)
			if err != nil {
				t.Fatal(err)
			}
			out[name] = slices.Sorted(slices.Values(c.Fields.FieldNames()))
		}
		return out
	}
	fieldsBefore := fieldNames()
	env.assertMigrationKeeps(t, 6*11, collections...)
	fieldsBefore["projects"] = slices.Sorted(slices.Values(append(fieldsBefore["projects"], "symbol", "hide_progress")))
	for name, got := range fieldNames() {
		if want := fieldsBefore[name]; !slices.Equal(got, want) {
			t.Errorf("Felder von %s nach Migration: %v, erwartet %v", name, got, want)
		}
	}

	for id, color := range colors {
		project, err := env.app.FindRecordById("projects", id)
		if err != nil {
			t.Fatal(err)
		}
		if project.GetString("symbol") != "" || project.GetBool("hide_progress") {
			t.Errorf("Project %s: symbol %q, hide_progress %v; erwartet leer und nein", color, project.GetString("symbol"), project.GetBool("hide_progress"))
		}
		// Der alte Wert gilt weiter: Das Project lässt sich speichern, ohne die Farbe zu ändern.
		project.Set("name", "Umbenannt")
		if err := env.app.Save(project); err != nil || project.GetString("color") != color {
			t.Errorf("Project %s speichern: %q, Fehler %v", color, project.GetString("color"), err)
		}
	}
}
