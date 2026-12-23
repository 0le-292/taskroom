package main

import (
	"net/http"
	"testing"

	"github.com/pocketbase/dbx"
)

// Vorgabe M5 (Issue #52): Umziehen (Spec M5, Story 17). Wechselt oder entfällt das Project einer Task,
// entfernt der Server in derselben Transaktion ihre Verbindungen, deren andere Seite nicht im neuen
// Project liegt. Wird dadurch eine Task frei, gilt dasselbe wie in m5_free_test.go.

func TestChangingProjectRemovesItsBlockers(t *testing.T) {
	for _, target := range []string{"anderes Project", "kein Project"} {
		t.Run(target, func(t *testing.T) {
			env := newM2Env(t)
			workshop := env.newProjectID(t, "Werkstatt einrichten")
			destination := ""
			if target == "anderes Project" {
				destination = env.newProjectID(t, "Homelab")
			}

			// openBlocker und doneBlocker halten moved auf; moved hält after, stillBlocked und waiting auf.
			openBlocker := env.newTaskIn(t, workshop, "offener Blocker")
			doneBlocker := env.newTaskIn(t, workshop, "erledigter Blocker")
			trashedBlocker := env.newTaskIn(t, workshop, "Blocker im Trash")
			moved := env.newTaskIn(t, workshop, "zieht um")
			after := env.newTaskIn(t, workshop, "danach")
			stillBlocked := env.newTaskIn(t, workshop, "hat noch einen Blocker")
			waiting := env.newTaskIn(t, workshop, "wartet")
			for _, blocker := range []string{openBlocker, doneBlocker, trashedBlocker} {
				env.block(t, moved, blocker)
			}
			for _, blocked := range []string{after, stillBlocked, waiting} {
				env.block(t, blocked, moved)
			}
			// Diese hängen nicht an moved und bleiben.
			kept := []string{env.block(t, stillBlocked, openBlocker), env.block(t, after, doneBlocker)}
			env.patch(t, doneBlocker, map[string]any{"status": "done"})
			env.patch(t, trashedBlocker, map[string]any{"deleted_at": appSuppliedTime})
			env.patch(t, waiting, map[string]any{"availability": "waiting"})
			rest := []string{openBlocker, doneBlocker, trashedBlocker, stillBlocked, waiting}
			before := env.snapshot(t, append(rest, moved, after)...)

			answer := env.patch(t, moved, map[string]any{"project": destination})

			env.assertBlockedBy(t, "nach dem Umzug", kept...)
			env.assertFreed(t, "Umzug des letzten Blockers", before, after)
			env.assertUntouched(t, "Umzug", before, rest...)

			// Auch die umgezogene Task ist jetzt frei, an ihrem neuen Ort.
			before[moved]["project"] = destination
			env.assertFreed(t, "Umzug der blockierten Task", before, moved)
			// Die App übernimmt die Antwort: Sie enthält schon das neue inbox_at.
			if stored := env.get(t, moved); str(answer, "inbox_at") != str(stored, "inbox_at") {
				t.Fatalf("Antwort auf den Umzug: inbox_at %s, gespeichert %s", str(answer, "inbox_at"), str(stored, "inbox_at"))
			}
		})
	}
}

// Auch beim Umzug zählt nur der Wechsel von blockiert auf frei. Sonst rückten Tasks nach oben, an denen
// sich nichts geändert hat.
func TestChangingProjectFreesOnlyBlockedTasks(t *testing.T) {
	env := newM2Env(t)
	workshop := env.newProjectID(t, "Werkstatt einrichten")
	homelab := env.newProjectID(t, "Homelab")
	open := env.newTaskIn(t, workshop, "offener Blocker")
	done := env.newTaskIn(t, workshop, "erledigter Blocker")
	waiting := env.newTaskIn(t, workshop, "wartet, blockiert")
	free := env.newTaskIn(t, workshop, "hat nur einen erledigten Blocker")
	alsoFree := env.newTaskIn(t, workshop, "wie eben, bleibt aber im Project")
	env.block(t, waiting, open)
	env.block(t, free, done)
	kept := env.block(t, alsoFree, done)
	env.patch(t, waiting, map[string]any{"availability": "waiting"})
	env.patch(t, done, map[string]any{"status": "done"})
	env.resetInboxAt(t, free, alsoFree)
	before := env.snapshot(t, alsoFree)

	for _, task := range []string{waiting, free} {
		env.patch(t, task, map[string]any{"project": homelab})
		if got := env.get(t, task); str(got, "inbox_at") != longAgo {
			t.Fatalf("Umzug holte %q nach oben: %v", str(got, "title"), got)
		}
	}
	env.assertBlockedBy(t, "nach dem Umzug der blockierten Seite", kept)

	// Zieht ein schon erledigter Blocker um, geht die Verbindung, aber die andere Seite war schon frei.
	env.patch(t, done, map[string]any{"project": homelab})
	env.assertBlockedBy(t, "nach dem Umzug des erledigten Blockers")
	env.assertUntouched(t, "Umzug des erledigten Blockers", before, alsoFree)
}

// Liegt die andere Seite schon im neuen Project, bleibt die Verbindung. Über die Oberfläche zieht immer
// nur eine Task um; den Zwischenstand stellt der Test direkt in der Datenbank her.
func TestChangingProjectKeepsBlockersOfTheNewProject(t *testing.T) {
	env := newM2Env(t)
	workshop := env.newProjectID(t, "Werkstatt einrichten")
	homelab := env.newProjectID(t, "Homelab")
	ahead := env.newTaskIn(t, workshop, "schon umgezogen")
	aheadToo := env.newTaskIn(t, workshop, "auch schon umgezogen")
	stays := env.newTaskIn(t, workshop, "bleibt")
	moved := env.newTaskIn(t, workshop, "zieht um")
	kept := []string{env.block(t, moved, ahead), env.block(t, aheadToo, moved)}
	env.block(t, moved, stays)
	for _, task := range []string{ahead, aheadToo} {
		env.force(t, task, dbx.Params{"project": homelab})
	}
	before := env.snapshot(t, moved, aheadToo)

	got := env.patch(t, moved, map[string]any{"project": homelab})
	env.assertBlockedBy(t, "nach dem Umzug", kept...)
	// ahead ist offen: moved bleibt blockiert und rückt nicht nach oben.
	if str(got, "inbox_at") != str(before[moved], "inbox_at") {
		t.Fatalf("noch blockierte Task rückte beim Umzug nach oben: %v", got)
	}
	env.assertUntouched(t, "Umzug des Blockers ins selbe Project", before, aheadToo)
}

func TestOtherChangesKeepBlockers(t *testing.T) {
	env := newM2Env(t)
	project := env.newProjectID(t, "Werkstatt einrichten")
	foreign := str(env.newProject(t, env.tokenB, env.userB, "Fremd", "work"), "id")
	blocker := env.newTaskIn(t, project, "Grundriss ausmessen")
	task := env.newTaskIn(t, project, "Regale aussuchen")
	blocked := env.newTaskIn(t, project, "Regale aufbauen")
	blockedBy := []string{env.block(t, task, blocker), env.block(t, blocked, task)}
	before := env.snapshot(t, blocker, blocked)

	for _, change := range []map[string]any{
		{"title": "Regale vergleichen"},
		{"note": "Traglast beachten"},
		{"due_date": "tomorrow"},
		{"due_date": ""},
		{"today_mark": "today"},
		{"project": project},
		// Mit Project gilt immer dessen Area (Spec M2); das ist kein Umzug.
		{"area": "work"},
		{"project": project, "title": "Regale aussuchen"},
	} {
		env.patch(t, task, change)
		env.assertBlockedBy(t, "nach einer anderen Änderung", blockedBy...)
		env.assertUntouched(t, "andere Änderung", before, blocker, blocked)
	}

	// Ein abgewiesener Umzug ändert nichts.
	for _, target := range []string{foreign, "gibtesnicht0000"} {
		if status, _ := env.call(t, http.MethodPatch, tasksURL+"/"+task, env.tokenA, map[string]any{"project": target}); isSuccess(status) {
			t.Fatalf("Umzug nach %q gelang", target)
		}
		env.assertBlockedBy(t, "nach abgewiesenem Umzug", blockedBy...)
		env.assertUntouched(t, "abgewiesener Umzug", before, blocker, blocked)
	}
}
