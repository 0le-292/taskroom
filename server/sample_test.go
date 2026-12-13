package main

import (
	"bytes"
	"testing"

	"github.com/pocketbase/pocketbase/core"
)

// Beispieldaten für die Abnahme (Issue M1.3) gegen eine echte, frisch migrierte Testdatenbank.
// Geprüft wird der Befehl so, wie ihn der Betreiber per "docker exec" aufruft.

// runSample führt "taskroom sample <args>" aus und liefert Ausgabe und Fehler.
func runSample(t *testing.T, app core.App, args ...string) (string, error) {
	t.Helper()

	var out bytes.Buffer
	cmd := newSampleCommand(app)
	cmd.SetArgs(args)
	cmd.SetOut(&out)
	cmd.SetErr(&out)
	err := cmd.Execute()
	return out.String(), err
}

// tasksOf liefert alle Tasks eines Nutzers, auch erledigte und solche im Trash.
func tasksOf(t *testing.T, app core.App, owner *core.Record) []*core.Record {
	t.Helper()

	records, err := app.FindAllRecords("tasks")
	if err != nil {
		t.Fatalf("Tasks lesen: %v", err)
	}
	var own []*core.Record
	for _, r := range records {
		if r.GetString("owner") == owner.Id {
			own = append(own, r)
		}
	}
	return own
}

// lists zählt die Tasks eines Nutzers je Ort: Inbox (offen), Done list, Trash.
func lists(records []*core.Record) (open, done, trash int) {
	for _, r := range records {
		switch {
		case !r.GetDateTime("deleted_at").IsZero():
			trash++
		case r.GetString("status") == "done":
			done++
		default:
			open++
		}
	}
	return open, done, trash
}

func TestSampleAddFillsInboxDoneListAndTrash(t *testing.T) {
	app := newMigratedApp(t)
	user := createUser(t, app, "nutzer@example.test")

	if out, err := runSample(t, app, "add", "nutzer@example.test"); err != nil {
		t.Fatalf("sample add: %v (%s)", err, out)
	}

	records := tasksOf(t, app, user)
	open, done, trash := lists(records)
	if open < 3 || done < 1 || trash < 1 {
		t.Fatalf("Inbox %d, Done list %d, Trash %d; erwartet mind. 3, 1, 1", open, done, trash)
	}
	for _, r := range records {
		if r.GetString("status") == "done" && r.GetDateTime("completed_at").IsZero() {
			t.Fatalf("Erledigte Beispiel-Task %q ohne completed_at", r.GetString("title"))
		}
		if r.GetString("availability") != "available" {
			t.Fatalf("Beispiel-Task %q mit availability %q", r.GetString("title"), r.GetString("availability"))
		}
	}
}

func TestSampleAddTwiceCreatesNoDuplicates(t *testing.T) {
	app := newMigratedApp(t)
	user := createUser(t, app, "nutzer@example.test")

	if _, err := runSample(t, app, "add", "nutzer@example.test"); err != nil {
		t.Fatalf("erstes sample add: %v", err)
	}
	first := len(tasksOf(t, app, user))

	if out, err := runSample(t, app, "add", "nutzer@example.test"); err != nil {
		t.Fatalf("zweites sample add: %v (%s)", err, out)
	}
	if again := len(tasksOf(t, app, user)); again != first {
		t.Fatalf("nach zweitem add %d Tasks, vorher %d", again, first)
	}
}

// Das Entfernen trifft nur Beispiel-Tasks: eigene Tasks des Nutzers (auch im Trash und auch
// mit einem Titel, der wie ein Beispiel klingt) und Tasks anderer Nutzer bleiben.
func TestSampleRemoveDeletesOnlySampleTasks(t *testing.T) {
	app := newMigratedApp(t)
	user := createUser(t, app, "nutzer@example.test")
	other := createUser(t, app, "andere@example.test")

	own := createTask(t, app, user, "Wocheneinkauf erledigen")
	ownTrashed := createTask(t, app, user, "Steuer abgeben")
	ownTrashed.Set("deleted_at", "2026-12-01 10:00:00.000Z")
	if err := app.Save(ownTrashed); err != nil {
		t.Fatalf("eigene Task in den Trash: %v", err)
	}
	foreign := createTask(t, app, other, "Fremde Task")

	if _, err := runSample(t, app, "add", "nutzer@example.test"); err != nil {
		t.Fatalf("sample add: %v", err)
	}
	if _, err := runSample(t, app, "add", "andere@example.test"); err != nil {
		t.Fatalf("sample add für andere: %v", err)
	}

	// Der Nutzer benennt eine Beispiel-Task während der Abnahme um: sie bleibt ein Beispiel.
	for _, r := range tasksOf(t, app, user) {
		if r.Id != own.Id && r.Id != ownTrashed.Id {
			r.Set("title", "Umbenannt bei der Abnahme")
			if err := app.Save(r); err != nil {
				t.Fatalf("umbenennen: %v", err)
			}
			break
		}
	}

	if out, err := runSample(t, app, "remove", "nutzer@example.test"); err != nil {
		t.Fatalf("sample remove: %v (%s)", err, out)
	}

	left := tasksOf(t, app, user)
	if len(left) != 2 {
		titles := []string{}
		for _, r := range left {
			titles = append(titles, r.GetString("title"))
		}
		t.Fatalf("nach remove %d Tasks %v, erwartet genau die zwei eigenen", len(left), titles)
	}
	for _, r := range left {
		if r.Id != own.Id && r.Id != ownTrashed.Id {
			t.Fatalf("unerwartete Task %q übrig", r.GetString("title"))
		}
	}

	// Beim anderen Nutzer ist alles noch da: die eigene Task und seine Beispiele.
	otherTasks := tasksOf(t, app, other)
	if len(otherTasks) < 2 {
		t.Fatalf("beim anderen Nutzer nur %d Tasks übrig", len(otherTasks))
	}
	if _, err := app.FindRecordById("tasks", foreign.Id); err != nil {
		t.Fatalf("fremde Task fehlt: %v", err)
	}
}

func TestSampleUnknownEmailChangesNothing(t *testing.T) {
	app := newMigratedApp(t)
	createUser(t, app, "nutzer@example.test")

	for _, action := range []string{"add", "remove"} {
		if _, err := runSample(t, app, action, "falsch@example.test"); err == nil {
			t.Fatalf("sample %s mit unbekannter Adresse ohne Fehler", action)
		}
	}
	if n, _ := app.CountRecords("tasks"); n != 0 {
		t.Fatalf("%d Tasks angelegt, erwartet keine", n)
	}
	if _, err := runSample(t, app, "add"); err == nil {
		t.Fatal("sample add ohne Adresse ohne Fehler")
	}
}
