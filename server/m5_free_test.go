package main

import (
	"maps"
	"slices"
	"testing"
	"time"

	"github.com/pocketbase/dbx"
)

// Vorgabe M5 (Issue #52): Frei werden (Spec M5, Stories 6 und 7). Wechselt eine offene, verfügbare
// Task außerhalb des Trash von „mindestens ein offener Blocker“ auf „keiner“, setzt der Server inbox_at
// auf jetzt; sonst ändert er an ihr nichts. Ein Blocker ist offen, solange er nicht erledigt ist und
// nicht im Trash liegt; auch ein wartender oder zurückgestellter Blocker hält auf.

// waysToFree sind die Wege, auf denen ein Blocker aufhört aufzuhalten.
var waysToFree = []struct {
	name string
	free func(t *testing.T, env m2Env, blocker string, blockedBy ...string)
}{
	{"Complete des Blockers", func(t *testing.T, env m2Env, blocker string, _ ...string) {
		env.patch(t, blocker, map[string]any{"status": "done"})
	}},
	{"Delete des Blockers", func(t *testing.T, env m2Env, blocker string, _ ...string) {
		env.patch(t, blocker, map[string]any{"deleted_at": appSuppliedTime})
	}},
	{"Complete und Delete in einem", func(t *testing.T, env m2Env, blocker string, _ ...string) {
		env.patch(t, blocker, map[string]any{"status": "done", "deleted_at": appSuppliedTime})
	}},
	{"Verbindung entfernt", func(t *testing.T, env m2Env, _ string, blockedBy ...string) {
		for _, entry := range blockedBy {
			env.unblock(t, entry)
		}
	}},
}

func TestTaskIsFreedWithItsLastOpenBlocker(t *testing.T) {
	for _, c := range waysToFree {
		t.Run(c.name, func(t *testing.T) {
			env := newM2Env(t)
			project := env.newProjectID(t, "Werkstatt einrichten")
			paint := env.newTaskIn(t, project, "Boden streichen")
			shelves := env.newTaskIn(t, project, "Regale aussuchen")
			build := env.newTaskIn(t, project, "Regale aufbauen")
			next := env.newTaskIn(t, project, "Werkbank aufstellen")
			all := []string{paint, shelves, build, next}
			before := env.snapshot(t, all...)

			// Blockieren selbst ändert keine der beiden Tasks.
			byPaint := env.block(t, build, paint)
			byShelves := env.block(t, build, shelves)
			env.block(t, next, build)
			env.assertUntouched(t, "nach dem Blockieren", before, all...)

			// Ein weiterer Blocker ist offen: Es bleibt dabei.
			c.free(t, env, paint, byPaint)
			env.assertUntouched(t, "mit einem weiteren offenen Blocker", before, build, next, shelves)

			// Der letzte ist weg: frei. Die Task dahinter wird weiter von dieser hier aufgehalten.
			c.free(t, env, shelves, byShelves)
			env.assertFreed(t, "nach dem letzten Blocker", before, build)
			env.assertUntouched(t, "eine Stufe weiter", before, next)
		})
	}
}

func TestWaitingOrSnoozedBlockerStillBlocks(t *testing.T) {
	env := newM2Env(t)
	project := env.newProjectID(t, "Werkstatt einrichten")
	promise := env.newTaskIn(t, project, "Zusage vom Elektriker")
	sockets := env.newTaskIn(t, project, "Steckdosen prüfen")
	env.block(t, sockets, promise)
	before := env.snapshot(t, sockets)

	env.patch(t, promise, map[string]any{"availability": "waiting"})
	env.assertUntouched(t, "Blocker auf Waiting", before, sockets)
	env.patch(t, promise, map[string]any{"availability": "snoozed", "snooze_date": "tomorrow"})
	env.assertUntouched(t, "Blocker zurückgestellt", before, sockets)

	// Das gilt auch, wenn daneben ein anderer Blocker wegfällt.
	other := env.newTaskIn(t, project, "Sicherung beschriften")
	env.block(t, sockets, other)
	env.patch(t, other, map[string]any{"status": "done"})
	env.assertUntouched(t, "anderer Blocker erledigt, zurückgestellter noch offen", before, sockets)
	env.patch(t, promise, map[string]any{"availability": "waiting"})
	env.patch(t, other, map[string]any{"status": "open"})
	env.patch(t, other, map[string]any{"status": "done"})
	env.assertUntouched(t, "anderer Blocker erledigt, wartender noch offen", before, sockets)

	env.patch(t, promise, map[string]any{"status": "done"})
	env.assertFreed(t, "wartender Blocker erledigt", before, sockets)
}

// Wartende, zurückgestellte, erledigte und gelöschte Tasks fasst der Server beim Freiwerden nicht an.
// Sonst ginge zum Beispiel das Undo von Waiting ins Leere, weil es inbox_at vergleicht.
func TestFreeingLeavesOtherTasksAlone(t *testing.T) {
	for _, c := range waysToFree {
		t.Run(c.name, func(t *testing.T) {
			env := newM2Env(t)
			project := env.newProjectID(t, "Werkstatt einrichten")
			blocker := env.newTaskIn(t, project, "Grundriss ausmessen")
			control := env.newTaskIn(t, project, "verfügbar")
			blockedBy := []string{env.block(t, control, blocker)}
			var others []string
			for title, state := range map[string]map[string]any{
				"wartet":         {"availability": "waiting"},
				"zurückgestellt": {"availability": "snoozed", "snooze_date": "tomorrow"},
				"erledigt":       {"status": "done"},
				"gelöscht":       {"deleted_at": appSuppliedTime},
			} {
				task := env.newTaskIn(t, project, title)
				blockedBy = append(blockedBy, env.block(t, task, blocker))
				env.patch(t, task, state)
				others = append(others, task)
			}
			// Ganz unbeteiligte Tasks und der Blocker des Blockers.
			outer := env.newTaskIn(t, project, "hält den Blocker auf")
			env.block(t, blocker, outer)
			others = append(others, outer, env.newTaskIn(t, project, "ohne Verbindung"), env.newTaskIn(t, "", "ohne Project"))
			before := env.snapshot(t, append(others, control)...)

			c.free(t, env, blocker, blockedBy...)
			env.assertFreed(t, c.name, before, control)
			env.assertUntouched(t, c.name, before, others...)
		})
	}
}

// Frei wird eine Task nur beim Wechsel. Was an einem Blocker geschieht, der schon nicht mehr aufhält,
// holt sie nicht noch einmal nach oben.
func TestOnlyTheChangeFrees(t *testing.T) {
	env := newM2Env(t)
	project := env.newProjectID(t, "Werkstatt einrichten")
	blocker := env.newTaskIn(t, project, "Grundriss ausmessen")
	blocked := env.newTaskIn(t, project, "Regale aussuchen")
	entry := env.block(t, blocked, blocker)
	env.patch(t, blocker, map[string]any{"status": "done"})
	env.resetInboxAt(t, blocked)
	before := env.snapshot(t, blocked)

	for _, step := range []struct {
		name  string
		patch map[string]any
	}{
		{"zweites Complete", map[string]any{"status": "done"}},
		{"Umbenennen", map[string]any{"title": "Grundriss und Fenster ausmessen"}},
		{"Delete des erledigten Blockers", map[string]any{"deleted_at": appSuppliedTime}},
		{"zweites Delete", map[string]any{"deleted_at": appSuppliedTime}},
		{"Restore des erledigten Blockers", map[string]any{"deleted_at": ""}},
	} {
		env.patch(t, blocker, step.patch)
		env.assertUntouched(t, step.name, before, blocked)
	}
	env.unblock(t, entry)
	env.assertUntouched(t, "Verbindung zum erledigten Blocker entfernt", before, blocked)

	// Umgekehrt: offen in den Trash gibt frei, dort erledigen oder endgültig löschen ändert nichts mehr.
	trashed := env.newTaskIn(t, project, "Boden streichen")
	env.block(t, blocked, trashed)
	env.patch(t, trashed, map[string]any{"deleted_at": appSuppliedTime})
	env.assertFreed(t, "Delete des offenen Blockers", before, blocked)
	env.resetInboxAt(t, blocked)
	before = env.snapshot(t, blocked)
	env.patch(t, trashed, map[string]any{"status": "done"})
	env.assertUntouched(t, "Complete im Trash", before, blocked)
	if n, err := purgeTrash(env.app, time.Now().Add(31*24*time.Hour)); err != nil || n != 1 {
		t.Fatalf("Purge: %d entfernt, Fehler %v; erwartet 1", n, err)
	}
	env.assertUntouched(t, "Purge des Blockers", before, blocked)
}

// Reopen, Restore und Undo eines Blockers blockieren wieder: Die Verbindung steht noch, und beim nächsten
// Erledigen wird die Task erneut frei. Undo sendet dasselbe wie Reopen bzw. Restore.
func TestReturningBlockerBlocksAgain(t *testing.T) {
	for _, c := range []struct {
		name     string
		away     map[string]any
		back     map[string]any
		backName string
	}{
		{"Complete", map[string]any{"status": "done"}, map[string]any{"status": "open"}, "Reopen"},
		{"Delete", map[string]any{"deleted_at": appSuppliedTime}, map[string]any{"deleted_at": ""}, "Restore"},
	} {
		t.Run(c.backName, func(t *testing.T) {
			env := newM2Env(t)
			project := env.newProjectID(t, "Werkstatt einrichten")
			blocker := env.newTaskIn(t, project, "Grundriss ausmessen")
			other := env.newTaskIn(t, project, "Boden streichen")
			blocked := env.newTaskIn(t, project, "Regale aussuchen")
			blockedBy := []string{env.block(t, blocked, blocker), env.block(t, blocked, other)}
			env.patch(t, other, map[string]any{"status": "done"})
			before := env.snapshot(t, blocked)

			for _, round := range []string{"erstes", "zweites"} {
				env.patch(t, blocker, c.away)
				env.assertFreed(t, round+" "+c.name, before, blocked)

				env.resetInboxAt(t, blocked)
				before = env.snapshot(t, blocked)
				env.patch(t, blocker, c.back)
				env.assertBlockedBy(t, "nach "+c.backName, blockedBy...)
				env.assertUntouched(t, c.backName, before, blocked)

				// Wieder blockiert: Der andere Blocker gibt sie jetzt nicht frei.
				env.patch(t, other, map[string]any{"status": "open"})
				env.patch(t, other, map[string]any{"status": "done"})
				env.assertUntouched(t, "anderer Blocker nach "+c.backName, before, blocked)
			}
		})
	}
}

// Today mark, ein vergangenes Due date und die Note überstehen Blockieren und Freiwerden (Spec M5,
// Stories 10 und 12).
func TestFreeingKeepsTodayMarkAndPastDueDate(t *testing.T) {
	avoidBerlinMidnight(t)
	env := newM2Env(t)
	project := env.newProjectID(t, "Werkstatt einrichten")
	blocker := env.newTaskIn(t, project, "Grundriss ausmessen")
	blocked := env.newTaskIn(t, project, "Regale aussuchen")
	env.patch(t, blocked, map[string]any{"today_mark": "today", "note": "Maße im Keller\n"})
	env.force(t, blocked, dbx.Params{"due_date": berlinDay(-3)})
	before := env.snapshot(t, blocked)
	if str(before[blocked], "today_mark") != berlinDay(0) {
		t.Fatalf("Ausgangslage: %v", before[blocked])
	}

	env.block(t, blocked, blocker)
	env.assertUntouched(t, "nach dem Blockieren", before, blocked)
	env.patch(t, blocker, map[string]any{"status": "done"})
	env.assertFreed(t, "Complete des Blockers", before, blocked)
}

// Das Beispielprojekt der Spec von Anfang bis Ende: Nach jedem Complete werden genau die Tasks frei,
// deren letzter offener Blocker das war.
func TestWorkshopExampleFreesStepByStep(t *testing.T) {
	env := newM2Env(t)
	project := env.newProjectID(t, "Werkstatt einrichten")
	steps := map[string]string{}
	var all []string
	for _, title := range []string{
		"Grundriss ausmessen", "Boden streichen", "Inventarliste schreiben", "Zusage vom Elektriker",
		"Regale aussuchen", "Regale aufbauen", "Steckdosen prüfen", "Werkbank aufstellen",
	} {
		steps[title] = env.newTaskIn(t, project, title)
		all = append(all, title)
	}
	env.patch(t, steps["Zusage vom Elektriker"], map[string]any{"availability": "waiting"})
	for _, entry := range [][2]string{
		{"Regale aussuchen", "Grundriss ausmessen"},
		{"Regale aufbauen", "Regale aussuchen"},
		{"Regale aufbauen", "Boden streichen"},
		{"Steckdosen prüfen", "Zusage vom Elektriker"},
		{"Werkbank aufstellen", "Regale aufbauen"},
		{"Werkbank aufstellen", "Steckdosen prüfen"},
	} {
		env.block(t, steps[entry[0]], steps[entry[1]])
	}
	env.assertRefused(t, "Werkbank als Blocker des Grundrisses", env.tokenA,
		env.blockedBy(steps["Grundriss ausmessen"], steps["Werkbank aufstellen"]))

	for _, c := range []struct{ done, freed string }{
		{"Grundriss ausmessen", "Regale aussuchen"},
		{"Inventarliste schreiben", ""},
		{"Regale aussuchen", ""},
		{"Zusage vom Elektriker", "Steckdosen prüfen"},
		{"Boden streichen", "Regale aufbauen"},
		{"Regale aufbauen", ""},
		{"Steckdosen prüfen", "Werkbank aufstellen"},
	} {
		before := env.snapshot(t, slices.Collect(maps.Values(steps))...)
		env.patch(t, steps[c.done], map[string]any{"status": "done"})
		for _, title := range all {
			switch title {
			case c.done:
			case c.freed:
				env.assertFreed(t, c.done+" erledigt", before, steps[title])
			default:
				env.assertUntouched(t, c.done+" erledigt", before, steps[title])
			}
		}
	}
}
