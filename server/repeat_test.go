package main

import "testing"

func TestUndoKeepsRemovedDueDate(t *testing.T) {
	setBerlinNoon(t, "2027-01-31")
	env := newM2Env(t)
	id := env.repeating(t, "Miete", "2027-01-31", "monthly", 3)
	done, _ := env.mustComplete(t, id)
	env.patch(t, id, map[string]any{"due_date": ""})
	task, applied := env.undoComplete(t, done)
	if !applied || env.count(t, "tasks") != 1 {
		t.Fatal("Undo muss nur das Original behalten")
	}
	assertRepeat(t, "Datum entfernt", task, "", "", 0, 0)
}

func TestUndoKeepsSuccessorAfterRevertedEdit(t *testing.T) {
	setBerlinNoon(t, "2027-01-31")
	env := newM2Env(t)
	done, next := env.mustComplete(t, env.repeating(t, "Miete", "2027-01-31", "monthly", 3))
	id := str(next, "id")
	env.patch(t, id, map[string]any{"note": "Beleg"})
	env.patch(t, id, map[string]any{"note": ""})
	task, applied := env.undoComplete(t, done)
	if !applied || env.count(t, "tasks") != 2 {
		t.Fatal("Folgetask wurde bearbeitet")
	}
	assertRepeat(t, "Original", task, "2027-01-31", "", 0, 0)
	assertRepeat(t, "Folgetask", env.get(t, id), "2027-02-28", "monthly", 31, 3)
}
