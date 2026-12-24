package main

import (
	"testing"
)

// Verschwindet ein noch offener Blocker endgültig, ohne vorher im Trash zu liegen, wird die Task
// ebenso frei wie bei Complete oder Delete. In der App geht das nicht, wohl aber beim Entfernen der
// Beispieldaten und in der Verwaltung.
func TestRemovingAnOpenBlockerForGoodFrees(t *testing.T) {
	env := newM2Env(t)
	project := env.newProjectID(t, "Werkstatt einrichten")
	removed := env.newTaskIn(t, project, "Grundriss ausmessen")
	stays := env.newTaskIn(t, project, "Boden streichen")
	freed := env.newTaskIn(t, project, "Regale aussuchen")
	stillBlocked := env.newTaskIn(t, project, "Regale aufbauen")
	waiting := env.newTaskIn(t, project, "Steckdosen prüfen")
	for _, task := range []string{freed, stillBlocked, waiting} {
		env.block(t, task, removed)
	}
	kept := env.block(t, stillBlocked, stays)
	env.patch(t, waiting, map[string]any{"availability": "waiting"})
	before := env.snapshot(t, stays, freed, stillBlocked, waiting)

	record, err := env.app.FindRecordById("tasks", removed)
	if err != nil {
		t.Fatal(err)
	}
	if err := env.app.Delete(record); err != nil {
		t.Fatal(err)
	}

	env.assertBlockedBy(t, "nach dem Entfernen", kept)
	env.assertFreed(t, "offener Blocker endgültig entfernt", before, freed)
	env.assertUntouched(t, "offener Blocker endgültig entfernt", before, stays, stillBlocked, waiting)
}
