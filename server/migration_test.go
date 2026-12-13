package main

import (
	"testing"

	"github.com/pocketbase/pocketbase/core"
)

// Der normale Testaufbau migriert eine leere Datenbank. Hier stehen beim
// Wechsel auf M2 schon Tasks mit allen vier bisherigen Werten in der Tabelle.
func TestMigrationPreservesM1Tasks(t *testing.T) {
	app := core.NewBaseApp(core.BaseAppConfig{DataDir: t.TempDir()})
	if err := app.Bootstrap(); err != nil {
		t.Fatal(err)
	}
	defer app.ResetBootstrapState()
	if err := app.RunSystemMigrations(); err != nil {
		t.Fatal(err)
	}
	var m1 core.MigrationsList
	m1.Add(core.AppMigrations.Item(0))
	if _, err := core.NewMigrationsRunner(app, m1).Up(); err != nil {
		t.Fatal(err)
	}
	collection, err := app.FindCollectionByNameOrId("tasks")
	if err != nil {
		t.Fatal(err)
	}
	before := map[string]*core.Record{}
	for _, value := range []string{"available", "waiting", "planned", "snoozed"} {
		task := core.NewRecord(collection)
		task.Set("owner", "sampleowner0001")
		task.Set("title", value)
		task.Set("status", "open")
		task.Set("availability", value)
		if err := app.SaveNoValidate(task); err != nil {
			t.Fatal(err)
		}
		before[value] = task
	}

	if err := app.RunAppMigrations(); err != nil {
		t.Fatal(err)
	}
	for value, original := range before {
		task, err := app.FindRecordById("tasks", original.Id)
		if err != nil {
			t.Fatal(err)
		}
		want := "available"
		if value == "waiting" {
			want = "waiting"
		}
		if task.GetString("availability") != want || task.GetString("title") != value ||
			task.GetString("owner") != original.GetString("owner") || task.GetString("status") != "open" ||
			task.GetDateTime("inbox_at").IsZero() || task.GetDateTime("inbox_at").String() != original.GetDateTime("created").String() {
			t.Errorf("M1-Task %s nach Migration: %v", value, task.FieldsData())
		}
	}
}
