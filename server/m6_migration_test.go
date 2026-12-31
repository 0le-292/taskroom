package main

import "testing"

// Vorgabe M6 (Issue #75): Der Wechsel auf M6 legt nur die leeren Collections boards, columns und cards an.
// Tasks, Projects, Checklists, Progress updates und Verbindungen aus M5 bleiben in jedem Feld gleich, und
// Tasks bekommen kein neues Feld (ADR 0004).
func TestMigrationPreservesM5Data(t *testing.T) {
	env := newMigrationEnv(t, 4)

	var tasks []string
	project := env.plant(t, "projects", map[string]any{"name": "Werkstatt einrichten", "area": "side_projects", "color": "green"})
	for _, fields := range []map[string]any{
		{"title": "mit Inhalt", "note": "  Maße im Keller\n", "due_date": "2026-12-01", "today_mark": "2026-12-23"},
		{"title": "wartet", "availability": "waiting"},
		{"title": "zurückgestellt", "availability": "snoozed", "snooze_date": "2027-01-04"},
		{"title": "erledigt", "status": "done", "completed_at": "2026-11-30 09:15:00.000Z"},
		{"title": "im Trash", "deleted_at": "2026-12-01 18:40:00.000Z"},
		{"title": "ohne Project", "project": "", "area": ""},
	} {
		task := map[string]any{
			"status": "open", "availability": "available", "area": "side_projects", "project": project,
			"inbox_at": "2026-12-10 08:00:00.000Z",
		}
		for key, value := range fields {
			task[key] = value
		}
		id := env.plant(t, "tasks", task)
		tasks = append(tasks, id)
		env.plant(t, "checklist_items", map[string]any{"task": id, "title": "Zollstock", "done": true, "position": 1.5})
		env.plant(t, "progress_updates", map[string]any{"task": id, "text": "angefangen", "written_at": "2026-12-05 07:00:00.000Z"})
	}

	env.plant(t, "blockers", map[string]any{"task": tasks[0], "blocker": tasks[1]})

	env.assertMigrationKeeps(t, 5, 1+3*6+1, nil, "tasks", "projects", "checklist_items", "progress_updates", "blockers")
	for _, collection := range []string{"boards", "columns", "cards"} {
		if n, err := env.app.CountRecords(collection); err != nil || n != 0 {
			t.Errorf("Collection %s nach Migration: %d Zeilen, Fehler %v; erwartet leer vorhanden", collection, n, err)
		}
	}
}
