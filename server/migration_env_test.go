package main

import (
	"encoding/json"
	"slices"
	"strings"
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
	env := migrationEnv{app: app}
	env.migrate(t, migrations)
	env.owner = createUser(t, app, "umstieg@example.com").Id
	return env
}

// migrate wendet die ersten Migrationen an; schon angewendete überspringt PocketBase.
func (env migrationEnv) migrate(t *testing.T, migrations int) {
	t.Helper()

	if have := len(core.AppMigrations.Items()); have < migrations {
		t.Fatalf("%d Migrationen vorhanden, erwartet mindestens %d", have, migrations)
	}
	var list core.MigrationsList
	for i := range migrations {
		list.Add(core.AppMigrations.Item(i))
	}
	if _, err := core.NewMigrationsRunner(env.app, list).Up(); err != nil {
		t.Fatal(err)
	}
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

// fieldNames liest die Namen der sichtbaren Felder je Collection, sortiert. Versteckte (Hidden) sieht keine App.
func (env migrationEnv) fieldNames(t *testing.T, collections ...string) map[string][]string {
	t.Helper()

	out := map[string][]string{}
	for _, name := range collections {
		c, err := env.app.FindCollectionByNameOrId(name)
		if err != nil {
			t.Fatal(err)
		}
		for _, field := range c.Fields {
			if !field.GetHidden() {
				out[name] = append(out[name], field.GetName())
			}
		}
		slices.Sort(out[name])
	}
	return out
}

// dump liest jede Zeile als Text, mit genau den genannten Feldern je Collection.
func (env migrationEnv) dump(t *testing.T, fields map[string][]string) map[string]string {
	t.Helper()

	out := map[string]string{}
	for collection, names := range fields {
		records, err := env.app.FindAllRecords(collection)
		if err != nil {
			t.Fatal(err)
		}
		for _, r := range records {
			row := map[string]any{}
			for _, name := range names {
				row[name] = r.Get(name)
			}
			raw, err := json.Marshal(row)
			if err != nil {
				t.Fatal(err)
			}
			out[collection+"/"+r.Id] = string(raw)
		}
	}
	return out
}

// assertMigrationKeeps wendet die Migrationen bis zur genannten Anzahl an, also bis zum Stand des geprüften
// Meilensteins, und erwartet, dass jede der rows Zeilen danach in jedem bisherigen Feld gleich ist und keine
// dazukommt. Neue Felder stehen in added („Collection.Feld“), andere darf es nicht geben.
func (env migrationEnv) assertMigrationKeeps(t *testing.T, migrations, rows int, added []string, collections ...string) {
	t.Helper()

	fields := env.fieldNames(t, collections...)
	before := env.dump(t, fields)
	if len(before) != rows {
		t.Fatalf("Ausgangslage: %d Zeilen, erwartet %d", len(before), rows)
	}
	env.migrate(t, migrations)

	after := env.dump(t, fields)
	for key, want := range before {
		if after[key] != want {
			t.Errorf("%s nach Migration:\n%s\nvorher\n%s", key, after[key], want)
		}
	}
	if len(after) != len(before) {
		t.Errorf("%d Zeilen nach Migration, vorher %d", len(after), len(before))
	}
	for collection, got := range env.fieldNames(t, collections...) {
		want := fields[collection]
		for _, name := range added {
			if field, ok := strings.CutPrefix(name, collection+"."); ok {
				want = append(want, field)
			}
		}
		if slices.Sort(want); !slices.Equal(got, want) {
			t.Errorf("Felder von %s nach Migration: %v, erwartet %v", collection, got, want)
		}
	}
}
