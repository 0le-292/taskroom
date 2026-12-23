package main

import (
	"testing"

	"github.com/pocketbase/pocketbase/core"
)

// Vorgabe M3 (Issue #27): Beim Wechsel auf M3 bleiben alle Tasks aus M2 genau so erhalten; Note
// und Due date sind danach leer, Checklist und Progress updates gibt es als eigene Collections.
func TestMigrationPreservesM2Tasks(t *testing.T) {
	app := core.NewBaseApp(core.BaseAppConfig{DataDir: t.TempDir()})
	if err := app.Bootstrap(); err != nil {
		t.Fatal(err)
	}
	defer app.ResetBootstrapState()
	if err := app.RunSystemMigrations(); err != nil {
		t.Fatal(err)
	}
	var m2 core.MigrationsList
	m2.Add(core.AppMigrations.Item(0))
	m2.Add(core.AppMigrations.Item(1))
	if _, err := core.NewMigrationsRunner(app, m2).Up(); err != nil {
		t.Fatal(err)
	}

	owner := createUser(t, app, "umstieg@example.com")
	projects, err := app.FindCollectionByNameOrId("projects")
	if err != nil {
		t.Fatal(err)
	}
	project := core.NewRecord(projects)
	project.Set("owner", owner.Id)
	project.Set("name", "Umzug")
	project.Set("area", "personal")
	project.Set("color", "green")
	if err := app.SaveNoValidate(project); err != nil {
		t.Fatal(err)
	}

	tasks, err := app.FindCollectionByNameOrId("tasks")
	if err != nil {
		t.Fatal(err)
	}
	inboxAt := "2026-12-10 08:00:00.000Z"
	planted := []map[string]any{
		{"title": "zurückgestellt im Project", "availability": "snoozed", "snooze_date": "2026-12-24", "area": "personal", "project": project.Id},
		{"title": "wartet", "availability": "waiting", "area": "work"},
		{"title": "mit Stern", "today_mark": "2026-12-17", "area": "side_projects"},
		{"title": "erledigt", "status": "done", "completed_at": "2026-11-30 09:15:00.000Z"},
		{"title": "im Trash", "deleted_at": "2026-12-01 18:40:00.000Z"},
	}
	texts := []string{"owner", "title", "status", "availability", "area", "project", "snooze_date", "today_mark"}
	dates := []string{"inbox_at", "completed_at", "deleted_at", "created"}
	type snapshot map[string]string
	before := map[string]snapshot{}
	for _, fields := range planted {
		task := core.NewRecord(tasks)
		task.Set("owner", owner.Id)
		task.Set("status", "open")
		task.Set("availability", "available")
		task.Set("inbox_at", inboxAt)
		for k, v := range fields {
			task.Set(k, v)
		}
		if err := app.SaveNoValidate(task); err != nil {
			t.Fatal(err)
		}
		snap := snapshot{}
		for _, k := range texts {
			snap[k] = task.GetString(k)
		}
		for _, k := range dates {
			snap[k] = task.GetDateTime(k).String()
		}
		before[task.Id] = snap
	}

	if err := app.RunAppMigrations(); err != nil {
		t.Fatal(err)
	}

	migrated, err := app.FindCollectionByNameOrId("tasks")
	if err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{"note", "due_date"} {
		if migrated.Fields.GetByName(name) == nil {
			t.Errorf("Feld tasks.%s fehlt nach Migration", name)
		}
	}
	for id, want := range before {
		task, err := app.FindRecordById("tasks", id)
		if err != nil {
			t.Fatalf("Task %q nach Migration nicht gefunden: %v", want["title"], err)
		}
		for _, k := range texts {
			if got := task.GetString(k); got != want[k] {
				t.Errorf("Task %q: %s = %q, erwartet %q", want["title"], k, got, want[k])
			}
		}
		for _, k := range dates {
			if got := task.GetDateTime(k).String(); got != want[k] {
				t.Errorf("Task %q: %s = %q, erwartet %q", want["title"], k, got, want[k])
			}
		}
		if task.GetString("note") != "" || task.GetString("due_date") != "" {
			t.Errorf("Task %q: note %q, due_date %q; erwartet leer", want["title"], task.GetString("note"), task.GetString("due_date"))
		}
	}
	if p, err := app.FindRecordById("projects", project.Id); err != nil || p.GetString("name") != "Umzug" {
		t.Errorf("Project nach Migration: %v", err)
	}
	for _, name := range []string{"checklist_items", "progress_updates"} {
		if _, err := app.FindCollectionByNameOrId(name); err != nil {
			t.Errorf("Collection %s fehlt nach Migration: %v", name, err)
		}
	}
}
