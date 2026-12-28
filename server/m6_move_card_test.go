package main

import (
	"fmt"
	"maps"
	"net/http"
	"reflect"
	"slices"
	"testing"

	"github.com/pocketbase/dbx"
)

// Vorgabe M6 (Issue #75): Karten verschieben (Spec M6, Stories 13 bis 18). Ein Aufruf ändert Platz und
// Zustand in einer Transaktion, und zwar nur so viel, dass die Karte danach in der gewählten Spalte steht:
//
//   - nach Done:    Status done. Der gemerkte Platz bleibt.
//   - nach Waiting: Status open, Availability waiting. Der gemerkte Platz bleibt.
//   - sonst:        Status open; aus der Waiting-Spalte heraus Availability available. Neuer Platz.
//
// Mit before kommt die Karte an einen bestimmten Platz, ohne before ändert sich nichts, wenn sie schon dort
// steht. So ergibt zweimal senden immer dasselbe wie einmal (ADR 0002).
//
// Gleicher Zustand heißt: genau dasselbe Ergebnis wie Complete, Waiting, Back to inbox und Reopen an
// anderer Stelle.

// assertSameState vergleicht zwei Tasks in allem, was nicht nur ihre Herkunft betrifft.
func assertSameState(t *testing.T, when string, got, want map[string]any) {
	t.Helper()

	for _, m := range []map[string]any{got, want} {
		if str(m, "completed_at") != "" {
			assertRecent(t, "completed_at", m["completed_at"])
		}
		if str(m, "inbox_at") != longAgo {
			assertRecent(t, "inbox_at", m["inbox_at"])
		}
	}
	reduce := func(m map[string]any) map[string]any {
		m = maps.Clone(m)
		for _, key := range []string{"id", "title", "created", "updated"} {
			delete(m, key)
		}
		m["completed_at"] = str(m, "completed_at") != ""
		m["inbox_at"] = str(m, "inbox_at") == longAgo
		return m
	}
	if g, w := reduce(got), reduce(want); !reflect.DeepEqual(g, w) {
		t.Fatalf("%s: Task\n%v\nerwartet wie\n%v", when, g, w)
	}
}

// taskStates sind die Zustände, aus denen heraus eine Karte verschoben wird.
var taskStates = []struct {
	name    string
	patches []map[string]any
}{
	{"verfügbar", nil},
	{"verfügbar mit Stern", []map[string]any{{"today_mark": "today"}}},
	{"wartend", []map[string]any{{"availability": "waiting"}}},
	{"zurückgestellt", []map[string]any{{"availability": "snoozed", "snooze_date": "tomorrow"}}},
	{"erledigt", []map[string]any{{"status": "done"}}},
	{"erledigt mit Stern", []map[string]any{{"today_mark": "today"}, {"status": "done"}}},
	{"wartend erledigt", []map[string]any{{"availability": "waiting"}, {"status": "done"}}},
	{"zurückgestellt erledigt", []map[string]any{{"availability": "snoozed", "snooze_date": "tomorrow"}, {"status": "done"}}},
}

func TestMovingACardEqualsTheSameActionElsewhere(t *testing.T) {
	avoidBerlinMidnight(t)

	// elsewhere: was der Nutzer ohne Board tun würde, um eine Task aus diesem Zustand dorthin zu bringen.
	reopen := func(state string) map[string]any {
		if state == "wartend" || state == "wartend erledigt" {
			return map[string]any{"status": "open", "availability": "available"}
		}
		return map[string]any{"status": "open"}
	}
	elsewhere := map[string]func(state string) map[string]any{
		"Done": func(string) map[string]any { return map[string]any{"status": "done"} },
		"Waiting": func(string) map[string]any {
			return map[string]any{"status": "open", "availability": "waiting"}
		},
		"Doing": reopen,
		// Die gemerkte Spalte selbst: Steht die Karte gerade unter Done oder Waiting, kommt sie auch dorthin zurück.
		"Review": reopen,
	}
	for _, state := range taskStates {
		for target, action := range elsewhere {
			t.Run(state.name+" nach "+target, func(t *testing.T) {
				env := newM2Env(t)
				project := env.newProjectID(t, "Werkstatt einrichten")
				board, other := env.newWorkshopBoard(t, project), env.newBoard(t, project, "Einkauf")
				env.newCard(t, board, "Doing", "liegt schon da")
				env.newCard(t, board, "Review", "davor")
				task, _ := env.newCard(t, board, "Review", "Regale aussuchen")
				bystander, _ := env.newCard(t, board, "Review", "danach")
				env.addCard(t, other, task, "To do")
				twin := env.newTaskIn(t, project, "ohne Karte")
				for _, patch := range state.patches {
					env.patch(t, task, patch)
					env.patch(t, twin, patch)
				}
				env.resetInboxAt(t, task, twin)
				before := env.snapshot(t, task, bystander)
				otherCards := env.cardsOf(t, other)

				env.moveCard(t, board, task, target)
				env.patch(t, twin, action(state.name))

				assertSameState(t, "nach dem Verschieben", env.get(t, task), env.get(t, twin))
				env.assertUntouched(t, "nach dem Verschieben", before, bystander)
				want := places{"Doing": {"liegt schon da"}, "Review": {"davor", "Regale aussuchen", "danach"}}
				switch {
				case target == "Doing":
					want = places{"Doing": {"liegt schon da", "Regale aussuchen"}, "Review": {"davor", "danach"}}
				case target == "Review" && (str(before[task], "status") == "done" || str(before[task], "availability") == "waiting"):
					want = places{"Doing": {"liegt schon da"}, "Review": {"davor", "danach", "Regale aussuchen"}}
				}
				env.assertPlaces(t, "nach dem Verschieben", board, want)
				if got := env.cardsOf(t, other); !reflect.DeepEqual(got, otherCards) {
					t.Fatalf("Karte auf dem anderen Board geändert: %v, vorher %v", got, otherCards)
				}

				// Zweimal gesendet ändert nichts mehr (ADR 0002).
				once, saved := env.get(t, task), env.boardState(t)
				env.moveCard(t, board, task, target)
				twice := env.get(t, task)
				for _, m := range []map[string]any{once, twice} {
					delete(m, "updated")
				}
				if !reflect.DeepEqual(twice, once) {
					t.Fatalf("zweites Verschieben änderte die Task:\n%v\nvorher\n%v", twice, once)
				}
				env.assertBoardsUnchanged(t, "nach zweimal Verschieben", saved)
			})
		}
	}
}

// Spalten wie „Review“ sind nur ein Platz (ADR 0004): Zwischen ihnen verschoben, ändert sich an der Task
// nichts, auch nicht an einer blockierten oder zurückgestellten (Story 17).
func TestMovingBetweenPlainColumnsNeverTouchesTheTask(t *testing.T) {
	avoidBerlinMidnight(t)
	env := newM2Env(t)
	project := env.newProjectID(t, "Werkstatt einrichten")
	board := env.newWorkshopBoard(t, project)
	marked, _ := env.newCard(t, board, "To do", "mit Stern")
	snoozed, _ := env.newCard(t, board, "To do", "zurückgestellt")
	blocked, _ := env.newCard(t, board, "To do", "blockiert")
	env.patch(t, marked, map[string]any{"today_mark": "today"})
	env.patch(t, snoozed, map[string]any{"availability": "snoozed", "snooze_date": "tomorrow"})
	env.block(t, blocked, marked)
	tasks := []string{marked, snoozed, blocked}
	before := env.snapshot(t, tasks...)

	for _, target := range []string{"Doing", "Review", "Review", "To do"} {
		for _, task := range tasks {
			env.moveCard(t, board, task, target)
		}
		env.assertUntouched(t, "nach "+target, before, tasks...)
		env.assertPlaces(t, "nach "+target, board, places{target: {"mit Stern", "zurückgestellt", "blockiert"}})
	}
}

// Ohne Waiting-Spalte liegt eine wartende Karte in ihrer Spalte und zeigt die Pille (Story 14). Sie von dort
// woandershin zu legen heißt nicht, dass sie nicht mehr wartet.
func TestMovingAWaitingCardWithoutAWaitingColumn(t *testing.T) {
	env := newM2Env(t)
	project := env.newProjectID(t, "Werkstatt einrichten")
	board := env.newBoard(t, project, "Umbau")
	task, _ := env.newCard(t, board, "To do", "Zusage vom Elektriker")
	env.patch(t, task, map[string]any{"availability": "waiting"})
	before := env.snapshot(t, task)

	env.moveCard(t, board, task, "Doing")
	env.assertUntouched(t, "nach Doing", before, task)

	env.moveCard(t, board, task, "Done")
	env.moveCard(t, board, task, "To do")
	if got := env.get(t, task); str(got, "status") != "open" || str(got, "availability") != "waiting" {
		t.Fatalf("aus Done geholt: %v, erwartet offen und wartend", got)
	}
	env.assertPlaces(t, "aus Done geholt", board, places{"To do": {"Zusage vom Elektriker"}})
}

func TestMovingACardToAPlace(t *testing.T) {
	env := newM2Env(t)
	project := env.newProjectID(t, "Werkstatt einrichten")
	board := env.newWorkshopBoard(t, project)
	tasks, cards := map[string]string{}, map[string]string{"": ""}
	for _, title := range []string{"A", "B", "C"} {
		tasks[title], cards[title] = env.newCard(t, board, "To do", title)
	}
	for _, title := range []string{"X", "Y"} {
		tasks[title], cards[title] = env.newCard(t, board, "Review", title)
	}

	for _, step := range []struct {
		task, column, before string
		todo, review         []string
	}{
		{"C", "To do", "A", []string{"C", "A", "B"}, []string{"X", "Y"}},
		{"C", "To do", "B", []string{"A", "C", "B"}, []string{"X", "Y"}},
		{"A", "To do", "", []string{"C", "B", "A"}, []string{"X", "Y"}},
		{"B", "Review", "Y", []string{"C", "A"}, []string{"X", "B", "Y"}},
		{"B", "Review", "Y", []string{"C", "A"}, []string{"X", "B", "Y"}},
		{"C", "Review", "X", []string{"A"}, []string{"C", "X", "B", "Y"}},
		{"Y", "To do", "A", []string{"Y", "A"}, []string{"C", "X", "B"}},
		{"C", "To do", "", []string{"Y", "A", "C"}, []string{"X", "B"}},
	} {
		env.moveCard(t, board, tasks[step.task], step.column, cards[step.before])
		env.assertPlaces(t, fmt.Sprintf("nach %v", step), board, places{"To do": step.todo, "Review": step.review})
	}

	// Aus Done und aus Waiting heraus an einen bestimmten Platz, nicht an den gemerkten.
	env.moveCard(t, board, tasks["A"], "Done")
	env.moveCard(t, board, tasks["A"], "Review", cards["B"])
	env.moveCard(t, board, tasks["C"], "Waiting")
	env.moveCard(t, board, tasks["C"], "Review", cards["X"])
	env.assertPlaces(t, "aus Done und Waiting", board, places{"To do": {"Y"}, "Review": {"C", "X", "A", "B"}})
	for _, title := range []string{"A", "C"} {
		if got := env.get(t, tasks[title]); str(got, "status") != "open" || str(got, "availability") != "available" {
			t.Fatalf("Task %s: %v, erwartet offen und verfügbar", title, got)
		}
	}

	// Die Nachbarin ist inzwischen vom Board verschwunden: Die Karte kommt ans Ende, sie geht nicht verloren.
	env.mustCall(t, http.MethodDelete, cardsURL+"/"+cards["X"], env.tokenA, nil)
	env.moveCard(t, board, tasks["C"], "Review", cards["X"])
	env.assertPlaces(t, "Nachbarin fehlt", board, places{"To do": {"Y"}, "Review": {"A", "B", "C"}})

	// Beliebig oft an dieselbe Stelle: Zwischen zwei Karten geht der Platz nie aus.
	pair := []string{"B", "A"}
	for range 60 {
		slices.Reverse(pair)
		env.moveCard(t, board, tasks[pair[0]], "Review", cards[pair[1]])
	}
	env.assertPlaces(t, "nach vielen Wechseln", board, places{"To do": {"Y"}, "Review": {pair[0], pair[1], "C"}})
}

// Nach Done und nach Waiting behält eine Karte ihren gemerkten Platz. In Done zählt before nie. In Waiting
// sortiert es nur Karten um, die dort schon stehen (Story 18); die gemerkte Spalte bleibt auch dabei. Mit before
// hinein lehnt der Server ab: Dieselbe Anfrage ein zweites Mal würde sonst umsortieren.
func TestPlacesInDoneAndWaiting(t *testing.T) {
	env := newM2Env(t)
	project := env.newProjectID(t, "Werkstatt einrichten")
	board := env.newWorkshopBoard(t, project)
	tasks, cards := map[string]string{}, map[string]string{}
	for _, title := range []string{"A", "B", "C"} {
		tasks[title], cards[title] = env.newCard(t, board, "To do", title)
	}
	tasks["X"], cards["X"] = env.newCard(t, board, "Review", "X")
	state := env.boardState(t)

	for _, title := range []string{"C", "X", "A"} {
		for range 2 {
			env.moveCard(t, board, tasks[title], "Done", cards["B"])
			env.assertBoardsUnchanged(t, title+" nach Done", state)
		}
	}
	for _, title := range []string{"C", "X", "A"} {
		url := cardCallURL + "/" + cards[title] + "/move"
		for _, before := range []string{cards["B"], ""} {
			env.assertRejected(t, title+" mit before nach Waiting", http.MethodPost, url, env.tokenA,
				map[string]any{"column": board.columns["Waiting"], "before": before}, tasks[title])
		}
		env.moveCard(t, board, tasks[title], "Waiting")
		env.assertBoardsUnchanged(t, title+" nach Waiting", state)
	}

	// A, C und X warten. X vor A, dann A ans Ende.
	before := env.snapshot(t, tasks["A"], tasks["C"], tasks["X"])
	waiting := func(want ...string) {
		t.Helper()
		var got []string
		for _, card := range env.cardsOf(t, board) {
			if task := env.reload(t, str(card, "task")); task.GetString("availability") == "waiting" {
				got = append(got, task.GetString("title"))
			}
		}
		if !slices.Equal(got, want) {
			t.Fatalf("Reihenfolge in Waiting: %v, erwartet %v", got, want)
		}
	}
	waiting("A", "C", "X")
	env.moveCard(t, board, tasks["X"], "Waiting", cards["A"])
	waiting("X", "A", "C")
	env.moveCard(t, board, tasks["A"], "Waiting", "")
	waiting("X", "C", "A")
	env.assertUntouched(t, "nach dem Umsortieren in Waiting", before, tasks["A"], tasks["C"], tasks["X"])
	env.assertPlaces(t, "nach dem Umsortieren in Waiting", board, places{"To do": {"B", "C", "A"}, "Review": {"X"}})
}

// Ziehen nach Done löst dasselbe aus wie Complete: Der Server gibt blockierte Tasks frei (Spec M5).
func TestMovingToDoneFreesBlockedTasks(t *testing.T) {
	env := newM2Env(t)
	project := env.newProjectID(t, "Werkstatt einrichten")
	board := env.newWorkshopBoard(t, project)
	blocker, _ := env.newCard(t, board, "Doing", "Grundriss ausmessen")
	blocked, _ := env.newCard(t, board, "To do", "Regale aussuchen")
	entry := env.block(t, blocked, blocker)
	before := env.snapshot(t, blocked)

	env.moveCard(t, board, blocker, "Waiting")
	env.assertUntouched(t, "Blocker wartet", before, blocked)
	env.moveCard(t, board, blocker, "Done")
	env.assertFreed(t, "Blocker nach Done", before, blocked)
	env.assertBlockedBy(t, "nach Done", entry)
}

func TestMovingRefusesInvalidTargets(t *testing.T) {
	env := newM2Env(t)
	project := env.newProjectID(t, "Werkstatt einrichten")
	board, other := env.newWorkshopBoard(t, project), env.newBoard(t, project, "Einkauf")
	task, card := env.newCard(t, board, "To do", "Boden streichen")
	trashed, trashedCard := env.newCard(t, board, "To do", "im Trash")
	env.patch(t, trashed, map[string]any{"deleted_at": appSuppliedTime})

	for _, c := range []struct{ why, card, column string }{
		{"Spalte eines anderen Board", card, other.columns["Doing"]},
		{"Done eines anderen Board", card, other.columns["Done"]},
		{"unbekannte Spalte", card, "gibtesnicht0000"},
		{"ohne Spalte", card, ""},
		{"unbekannte Karte", "gibtesnicht0000", board.columns["Doing"]},
		// Im Trash steht die Karte auf keinem Board.
		{"Task im Trash", trashedCard, board.columns["Doing"]},
		{"Task im Trash nach Done", trashedCard, board.columns["Done"]},
	} {
		env.assertRejected(t, c.why, http.MethodPost, cardCallURL+"/"+c.card+"/move", env.tokenA, map[string]any{"column": c.column}, task, trashed)
	}
}

// Platz und Zustand ändern sich zusammen oder gar nicht.
func TestFailedMoveChangesNothing(t *testing.T) {
	env := newM2Env(t)
	project := env.newProjectID(t, "Werkstatt einrichten")
	board := env.newWorkshopBoard(t, project)
	task, card := env.newCard(t, board, "To do", "Zusage vom Elektriker")
	_, first := env.newCard(t, board, "Review", "liegt schon da")
	env.moveCard(t, board, task, "Waiting")
	before, state := env.snapshot(t, task), env.boardState(t)
	payload := map[string]any{"column": board.columns["Review"], "before": first}

	for _, table := range []string{"tasks", "cards"} {
		repair := env.breakWrites(t, "UPDATE", table)
		status, _ := env.call(t, http.MethodPost, cardCallURL+"/"+card+"/move", env.tokenA, payload)
		repair()
		if isSuccess(status) {
			t.Fatalf("Verschieben trotz Fehler an %s gelungen", table)
		}
		env.assertUntouched(t, "nach dem Fehler an "+table, before, task)
		env.assertBoardsUnchanged(t, "nach dem Fehler an "+table, state)
	}
	env.moveCard(t, board, task, "Review", first)
	env.assertPlaces(t, "danach", board, places{"Review": {"Zusage vom Elektriker", "liegt schon da"}})
}

// undoMoveOf schickt das Undo eines Verschiebens zurück: Die App gibt genau das zurück, was der Server unter
// undo geantwortet hat, ohne den Inhalt zu kennen.
func (env m2Env) undoMoveOf(t *testing.T, card, token string, moved map[string]any) (int, map[string]any) {
	t.Helper()

	return env.call(t, http.MethodPost, cardCallURL+"/"+card+"/undo-move", token, map[string]any{"undo": moved["undo"]})
}

// Undo nach Done oder Waiting nimmt nur diese eine Änderung zurück (GLOSSARY.md, Undo).
func TestUndoOfAMoveTakesBackOnlyThatMove(t *testing.T) {
	avoidBerlinMidnight(t)
	for _, state := range taskStates {
		for _, target := range []string{"Done", "Waiting"} {
			// Dort steht die Karte schon: Es gibt nichts zurückzunehmen.
			done := slices.ContainsFunc(state.patches, func(p map[string]any) bool { return p["status"] == "done" })
			if target == "Done" && done || target == "Waiting" && state.name == "wartend" {
				continue
			}
			// Der Stern einer erledigten Task ist nirgends zu sehen; ob Undo ihn zurückholt, ist frei.
			if state.name == "erledigt mit Stern" {
				continue
			}
			t.Run(state.name+" nach "+target, func(t *testing.T) {
				env := newM2Env(t)
				project := env.newProjectID(t, "Werkstatt einrichten")
				board := env.newWorkshopBoard(t, project)
				env.newCard(t, board, "Review", "davor")
				task, card := env.newCard(t, board, "Review", "Regale aussuchen")
				bystander, _ := env.newCard(t, board, "Review", "danach")
				for _, patch := range state.patches {
					env.patch(t, task, patch)
				}
				env.force(t, task, dbx.Params{"inbox_at": longAgo})
				before := env.get(t, task)

				moved := env.moveCard(t, board, task, target)

				// Dazwischen ändern sich andere Angaben dieser Task, andere Tasks und das Board.
				env.patch(t, task, map[string]any{"title": "Regale vergleichen", "note": "Traglast beachten", "due_date": berlinDay(9)})
				env.patch(t, bystander, map[string]any{"status": "done"})
				env.newCard(t, board, "Doing", "neu")
				boards, others := env.boardState(t), env.snapshot(t, bystander)

				status, answer := env.undoMoveOf(t, card, env.tokenA, moved)
				if status != http.StatusOK || answer["applied"] != true {
					t.Fatalf("Undo: %d %v", status, answer)
				}
				got := env.get(t, task)
				if !reflect.DeepEqual(answer["task"], any(got)) {
					t.Fatalf("Antwort %v, gespeichert %v", answer["task"], got)
				}
				want := maps.Clone(before)
				want["title"], want["note"], want["due_date"] = "Regale vergleichen", "Traglast beachten", berlinDay(9)
				for _, m := range []map[string]any{got, want} {
					delete(m, "updated")
					// Wann eine Task erledigt wurde, setzt nur der Server: Nach Undo zählt jetzt.
					m["completed_at"] = str(m, "completed_at") != ""
				}
				if !reflect.DeepEqual(got, want) {
					t.Fatalf("nach Undo:\n%v\nerwartet\n%v", got, want)
				}
				env.assertBoardsUnchanged(t, "nach Undo", boards)
				env.assertUntouched(t, "nach Undo", others, bystander)

				// Zweimal Undo nimmt nichts Weiteres zurück.
				after := env.snapshot(t, task)
				if status, answer := env.undoMoveOf(t, card, env.tokenA, moved); status != http.StatusOK || answer["applied"] != false {
					t.Fatalf("zweites Undo: %d %v, erwartet ohne Wirkung", status, answer)
				}
				env.assertUntouched(t, "nach dem zweiten Undo", after, task)
			})
		}
	}
}

// Steht die Task nicht mehr so da, wie das Verschieben sie hinterlassen hat, ändert Undo nichts.
func TestUndoOfAMoveLeavesLaterChangesAlone(t *testing.T) {
	for _, target := range []string{"Done", "Waiting"} {
		changes := map[string]map[string]any{
			"in den Trash gelegt": {"deleted_at": appSuppliedTime},
			"zurückgestellt":      {"status": "open", "availability": "snoozed", "snooze_date": "tomorrow"},
			"zurückgeholt":        {"status": "open", "availability": "available"},
		}
		if target == "Waiting" {
			changes["erledigt"] = map[string]any{"status": "done"}
		}
		for name, later := range changes {
			t.Run(target+", danach "+name, func(t *testing.T) {
				env := newM2Env(t)
				board := env.newWorkshopBoard(t, env.newProjectID(t, "Werkstatt einrichten"))
				task, card := env.newCard(t, board, "Review", "Regale aussuchen")
				moved := env.moveCard(t, board, task, target)
				env.patch(t, task, later)
				before, boards := env.snapshot(t, task), env.boardState(t)

				if status, answer := env.undoMoveOf(t, card, env.tokenA, moved); status != http.StatusOK || answer["applied"] != false {
					t.Fatalf("Undo: %d %v, erwartet ohne Wirkung", status, answer)
				}
				env.assertUntouched(t, "nach Undo", before, task)
				env.assertBoardsUnchanged(t, "nach Undo", boards)
			})
		}
	}
}

// Undo gibt es nur nach Done und Waiting. Alles andere zieht man einfach zurück. Fremde nehmen nichts
// zurück, und erfundene Angaben lehnt der Server ab.
func TestUndoOfAMoveIsLimited(t *testing.T) {
	env := newM2Env(t)
	board := env.newWorkshopBoard(t, env.newProjectID(t, "Werkstatt einrichten"))
	task, card := env.newCard(t, board, "Review", "Regale aussuchen")

	for _, target := range []string{"Doing", "Review", "Waiting", "Waiting", "To do", "Done", "Done", "To do"} {
		already := map[string]bool{"Waiting": str(env.get(t, task), "availability") == "waiting", "Done": str(env.get(t, task), "status") == "done"}
		offered := (target == "Waiting" || target == "Done") && !already[target]
		if moved := env.moveCard(t, board, task, target); (moved["undo"] != nil) != offered {
			t.Fatalf("nach %s: undo = %v, erwartet angeboten: %t", target, moved["undo"], offered)
		}
	}

	moved := env.moveCard(t, board, task, "Done")
	url := cardCallURL + "/" + card + "/undo-move"
	env.assertRejected(t, "anonymes Undo", http.MethodPost, url, "", map[string]any{"undo": moved["undo"]}, task)
	env.assertRejected(t, "fremdes Undo", http.MethodPost, url, env.tokenB, map[string]any{"undo": moved["undo"]}, task)
	for why, undo := range map[string]any{"ohne undo": nil, "leeres undo": map[string]any{}, "Unsinn": "Unsinn"} {
		env.assertRejected(t, why, http.MethodPost, url, env.tokenA, map[string]any{"undo": undo}, task)
	}

	// Ist die Karte inzwischen vom Board verschwunden, bleibt auch die Task, wie sie ist.
	env.mustCall(t, http.MethodDelete, cardsURL+"/"+card, env.tokenA, nil)
	env.assertRejected(t, "Karte ist weg", http.MethodPost, url, env.tokenA, map[string]any{"undo": moved["undo"]}, task)
}

// Zwei Geräte ziehen gleichzeitig Karten desselben Board: Keine geht verloren, keine liegt doppelt.
func TestSimultaneousMovesKeepEveryCard(t *testing.T) {
	env := newM2Env(t)
	project := env.newProjectID(t, "Werkstatt einrichten")

	for range 5 {
		board := env.newWorkshopBoard(t, project)
		cards := map[string]string{}
		var tasks []string
		for _, title := range []string{"A", "B", "C", "D"} {
			task, card := env.newCard(t, board, "To do", title)
			cards[title] = card
			tasks = append(tasks, task)
		}
		move := func(title, column string, before ...string) request {
			payload := map[string]any{"column": board.columns[column]}
			if len(before) > 0 {
				payload["before"] = cards[before[0]]
			}
			return request{http.MethodPost, cardCallURL + "/" + cards[title] + "/move", payload}
		}
		statuses := env.simultaneously(t,
			// Verschiedene Karten an dieselbe Stelle und dieselbe Karte an zwei Orte.
			move("B", "To do", "A"), move("C", "To do", "A"), move("D", "Review"), move("D", "Doing"),
			move("A", "Waiting"), move("A", "Done"),
			// Dazu eine Spalte, die gerade verschwindet, während eine Karte hineinkommt.
			move("C", "Review", "D"), request{http.MethodDelete, columnsURL + "/" + board.columns["Review"], nil},
		)
		for i, status := range statuses {
			// Nur das Verschieben in die gelöschte Spalte darf scheitern, als Absage an die App.
			if !isSuccess(status) && (status >= 500 || (i != 2 && i != 6)) {
				t.Fatalf("Antworten %v", statuses)
			}
		}
		env.assertSound(t, "nach gleichzeitigen Änderungen", board)
		var got []string
		for _, card := range env.cardsOf(t, board) {
			got = append(got, str(card, "id"))
		}
		if want := slices.Sorted(maps.Values(cards)); !slices.Equal(slices.Sorted(slices.Values(got)), want) {
			t.Fatalf("Karten: %v, erwartet %v", got, want)
		}
		if after := env.get(t, tasks[0]); str(after, "status") != "done" && str(after, "availability") != "waiting" {
			t.Fatalf("Task A: %v, erwartet erledigt oder wartend", after)
		}
	}
}
