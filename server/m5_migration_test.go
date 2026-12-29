package main

import (
	"encoding/json"
	"testing"

	"github.com/pocketbase/pocketbase/core"
)

// Vorgabe M5 (Issue #52): Der Wechsel auf M5 legt nur die leere Collection blockers an. Tasks samt Note,
// Projects, Checklists und Progress updates aus M3 bleiben in jedem Feld gleich, und Tasks bekommen kein
// neues Feld (ADR 0003, Nachtrag: Blocked wird nie gespeichert).
func TestMigrationPreservesM3Data(t *testing.T) {
	app := core.NewBaseApp(core.BaseAppConfig{DataDir: t.TempDir()})
	if err := app.Bootstrap(); err != nil {
		t.Fatal(err)
	}
	defer app.ResetBootstrapState()
	if err := app.RunSystemMigrations(); err != nil {
		t.Fatal(err)
	}
	var m3 core.MigrationsList
	for i := range 3 {
		m3.Add(core.AppMigrations.Item(i))
	}
	if _, err := core.NewMigrationsRunner(app, m3).Up(); err != nil {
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

	project := plant("projects", map[string]any{"name": "Werkstatt einrichten", "area": "side_projects", "color": "green"})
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
		id := plant("tasks", task)
		plant("checklist_items", map[string]any{"task": id, "title": "Zollstock", "done": true, "position": 1.5})
		plant("progress_updates", map[string]any{"task": id, "text": "angefangen", "written_at": "2026-12-05 07:00:00.000Z"})
	}

	// dump liest jede Zeile mit allen Feldern als Text, ohne die zwei, die M8 an Projects ergänzt.
	collections := []string{"tasks", "projects", "checklist_items", "progress_updates"}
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
	before := dump()
	if len(before) != 1+3*6 {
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
	if n, err := app.CountRecords("blockers"); err != nil || n != 0 {
		t.Errorf("Collection blockers nach Migration: %d Zeilen, Fehler %v; erwartet leer vorhanden", n, err)
	}
}
