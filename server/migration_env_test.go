package main

import (
	"encoding/json"
	"testing"

	"github.com/pocketbase/pocketbase/core"
)

// migrationEnv ist eine Datenbank auf dem Stand eines früheren Meilensteins, für die Tests der Datenumstellung.
type migrationEnv struct {
	app   core.App
	owner string
}

// newMigrationEnv wendet nur die ersten Migrationen an, so viele, wie der frühere Stand hatte.
func newMigrationEnv(t *testing.T, migrations int) migrationEnv {
	t.Helper()

	app := core.NewBaseApp(core.BaseAppConfig{DataDir: t.TempDir()})
	if err := app.Bootstrap(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = app.ResetBootstrapState() })
	if err := app.RunSystemMigrations(); err != nil {
		t.Fatal(err)
	}
	var list core.MigrationsList
	for i := range migrations {
		list.Add(core.AppMigrations.Item(i))
	}
	if _, err := core.NewMigrationsRunner(app, list).Up(); err != nil {
		t.Fatal(err)
	}
	return migrationEnv{app: app, owner: createUser(t, app, "umstieg@example.com").Id}
}

// plant legt einen Datensatz ohne Prüfungen an und meldet seine ID.
func (env migrationEnv) plant(t *testing.T, collection string, fields map[string]any) string {
	t.Helper()

	c, err := env.app.FindCollectionByNameOrId(collection)
	if err != nil {
		t.Fatal(err)
	}
	r := core.NewRecord(c)
	r.Set("owner", env.owner)
	for key, value := range fields {
		r.Set(key, value)
	}
	if err := env.app.SaveNoValidate(r); err != nil {
		t.Fatalf("%s pflanzen %v: %v", collection, fields, err)
	}
	return r.Id
}

// dump liest jede Zeile mit allen Feldern als Text, ohne die zwei, die M8 an projects ergänzt.
func (env migrationEnv) dump(t *testing.T, collections ...string) map[string]string {
	t.Helper()

	out := map[string]string{}
	for _, collection := range collections {
		records, err := env.app.FindAllRecords(collection)
		if err != nil {
			t.Fatal(err)
		}
		for _, r := range records {
			fields := r.FieldsData()
			if collection == "projects" {
				delete(fields, "symbol")
				delete(fields, "hide_progress")
			}
			raw, err := json.Marshal(fields)
			if err != nil {
				t.Fatal(err)
			}
			out[collection+"/"+r.Id] = string(raw)
		}
	}
	return out
}

// assertMigrationKeeps wendet alle übrigen Migrationen an und erwartet, dass jede der rows Zeilen danach in jedem
// Feld gleich ist und keine dazukommt.
func (env migrationEnv) assertMigrationKeeps(t *testing.T, rows int, collections ...string) {
	t.Helper()

	before := env.dump(t, collections...)
	if len(before) != rows {
		t.Fatalf("Ausgangslage: %d Zeilen, erwartet %d", len(before), rows)
	}
	if err := env.app.RunAppMigrations(); err != nil {
		t.Fatal(err)
	}
	after := env.dump(t, collections...)
	for key, want := range before {
		if after[key] != want {
			t.Errorf("%s nach Migration:\n%s\nvorher\n%s", key, after[key], want)
		}
	}
	if len(after) != len(before) {
		t.Errorf("%d Zeilen nach Migration, vorher %d", len(after), len(before))
	}
}
