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
			openBlocker := env.newStep(t, workshop, "offener Blocker")
			doneBlocker := env.newStep(t, workshop, "erledigter Blocker")
			trashedBlocker := env.newStep(t, workshop, "Blocker im Trash")
			moved := env.newStep(t, workshop, "zieht um")
			after := env.newStep(t, workshop, "danach")
			stillBlocked := env.newStep(t, workshop, "hat noch einen Blocker")
			waiting := env.newStep(t, workshop, "wartet")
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

			env.assertLinks(t, "nach dem Umzug", kept...)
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

// Liegt die andere Seite schon im neuen Project, bleibt die Verbindung. Über die Oberfläche zieht immer
// nur eine Task um; den Zwischenstand stellt der Test direkt in der Datenbank her.
func TestChangingProjectKeepsBlockersOfTheNewProject(t *testing.T) {
	env := newM2Env(t)
	workshop := env.newProjectID(t, "Werkstatt einrichten")
	homelab := env.newProjectID(t, "Homelab")
	ahead := env.newStep(t, workshop, "schon umgezogen")
	aheadToo := env.newStep(t, workshop, "auch schon umgezogen")
	stays := env.newStep(t, workshop, "bleibt")
	moved := env.newStep(t, workshop, "zieht um")
	kept := []string{env.block(t, moved, ahead), env.block(t, aheadToo, moved)}
	env.block(t, moved, stays)
	for _, task := range []string{ahead, aheadToo} {
		env.force(t, task, dbx.Params{"project": homelab})
	}
	before := env.snapshot(t, moved, aheadToo)

	got := env.patch(t, moved, map[string]any{"project": homelab})
	env.assertLinks(t, "nach dem Umzug", kept...)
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
	blocker := env.newStep(t, project, "Grundriss ausmessen")
	task := env.newStep(t, project, "Regale aussuchen")
	blocked := env.newStep(t, project, "Regale aufbauen")
	links := []string{env.block(t, task, blocker), env.block(t, blocked, task)}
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
		env.assertLinks(t, "nach einer anderen Änderung", links...)
		env.assertUntouched(t, "andere Änderung", before, blocker, blocked)
	}

	// Ein abgewiesener Umzug ändert nichts.
	for _, target := range []string{foreign, "gibtesnicht0000"} {
		if status, _ := env.call(t, http.MethodPatch, tasksURL+"/"+task, env.tokenA, map[string]any{"project": target}); isSuccess(status) {
			t.Fatalf("Umzug nach %q gelang", target)
		}
		env.assertLinks(t, "nach abgewiesenem Umzug", links...)
		env.assertUntouched(t, "abgewiesener Umzug", before, blocker, blocked)
	}
}
