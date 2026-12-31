package main

import "testing"

// Vorgabe M5 (Issue #52): Der Wechsel auf M5 legt nur die leere Collection blockers an. Tasks samt Note,
// Projects, Checklists und Progress updates aus M3 bleiben in jedem Feld gleich, und Tasks bekommen kein
// neues Feld (ADR 0003, Nachtrag: Blocked wird nie gespeichert).
func TestMigrationPreservesM3Data(t *testing.T) {
	env := newMigrationEnv(t, 3)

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
		env.plant(t, "checklist_items", map[string]any{"task": id, "title": "Zollstock", "done": true, "position": 1.5})
		env.plant(t, "progress_updates", map[string]any{"task": id, "text": "angefangen", "written_at": "2026-12-05 07:00:00.000Z"})
	}

	env.assertMigrationKeeps(t, 4, 1+3*6, nil, "tasks", "projects", "checklist_items", "progress_updates")
	if n, err := env.app.CountRecords("blockers"); err != nil || n != 0 {
		t.Errorf("Collection blockers nach Migration: %d Zeilen, Fehler %v; erwartet leer vorhanden", n, err)
	}
}
