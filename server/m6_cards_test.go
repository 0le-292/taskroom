package main

import (
	"net/http"
	"reflect"
	"slices"
	"testing"
	"time"
)

// Vorgabe M6 (Issue #75): Karten hinzufügen und entfernen (Spec M6, Stories 4 bis 6 und 20). Eine Karte
// merkt sich nur ihre Spalte (ADR 0004); position ordnet alle Karten eines Board, über die Spalten hinweg.

func TestAddingATaskToABoard(t *testing.T) {
	env := newM2Env(t)
	project := env.newProjectID(t, "Werkstatt einrichten")
	board := env.newWorkshopBoard(t, project)
	other := env.newBoard(t, project, "Einkauf")
	paint := env.newTaskIn(t, project, "Boden streichen")
	shelves := env.newTaskIn(t, project, "Regale aussuchen")
	measure := env.newTaskIn(t, project, "Grundriss ausmessen")
	before := env.snapshot(t, paint, shelves, measure)

	call := newCardCall(paint, board.columns["Review"], "")
	env.cardCall(t, board, paint, cardCallURL, call)
	card := env.cardOf(t, board, paint)
	for key, want := range map[string]any{"id": call["id"], "owner": env.userA.Id, "board": board.id, "task": paint, "column": board.columns["Review"]} {
		if card[key] != want {
			t.Fatalf("Karte: %s = %v, erwartet %v", key, card[key], want)
		}
	}

	// Ohne Angabe ans Ende, sonst direkt vor eine andere Karte.
	env.addCard(t, board, shelves, "Review")
	env.cardCall(t, board, measure, cardCallURL, newCardCall(measure, board.columns["Review"], str(env.cardOf(t, board, shelves), "id")))
	want := places{"Review": {"Boden streichen", "Grundriss ausmessen", "Regale aussuchen"}}
	env.assertPlaces(t, "nach dem Hinzufügen", board, want)

	// Eine Task darf auf mehreren Boards liegen, je Board einmal.
	env.addCard(t, other, paint, "Doing")
	env.assertRejected(t, "zweite Karte derselben Task", http.MethodPost, cardCallURL, env.tokenA, newCardCall(paint, board.columns["To do"], ""), paint)

	// Eine Spalte ohne Waiting ändert an der Task nichts, auch eine, die In progress setzt.
	env.assertUntouched(t, "nach dem Hinzufügen", before, paint, shelves, measure)
}

func TestAddingATaskWithoutProjectBringsItIntoTheProject(t *testing.T) {
	env := newM2Env(t)
	project := env.newProjectID(t, "Werkstatt einrichten")
	board := env.newWorkshopBoard(t, project)
	task := env.newTaskIn(t, "", "Farbreste zum Recyclinghof bringen")
	env.patch(t, task, map[string]any{"area": "personal"})
	before := env.snapshot(t, task)

	// Beides zusammen oder nichts davon.
	state := env.boardState(t)
	for table, event := range map[string]string{"cards": "INSERT", "tasks": "UPDATE"} {
		repair := env.breakWrites(t, event, table)
		status, _ := env.call(t, http.MethodPost, cardCallURL, env.tokenA, newCardCall(task, board.columns["To do"], ""))
		repair()
		if isSuccess(status) {
			t.Fatalf("Hinzufügen trotz Fehler an %s gelungen", table)
		}
		env.assertBoardsUnchanged(t, "nach dem Fehler", state)
		env.assertUntouched(t, "nach dem Fehler", before, task)
	}

	env.addCard(t, board, task, "To do")
	got := env.get(t, task)
	if str(got, "project") != project || str(got, "area") != "side_projects" {
		t.Fatalf("Task nach dem Hinzufügen: %v", got)
	}
	if str(got, "status") != "open" || str(got, "availability") != "available" || str(got, "inbox_at") != longAgo {
		t.Fatalf("Hinzufügen hat mehr geändert als das Project: %v", got)
	}
	env.assertPlaces(t, "nach dem Hinzufügen", board, places{"To do": {"Farbreste zum Recyclinghof bringen"}})
}

// In die Waiting-Spalte gelegt, wartet die Task (Story 14). Die Karte merkt sich die erste Spalte ohne
// Waiting und Done.
func TestAddingToTheWaitingColumnSetsWaiting(t *testing.T) {
	env := newM2Env(t)
	project := env.newProjectID(t, "Werkstatt einrichten")
	board := env.newWorkshopBoard(t, project)
	env.moveColumn(t, board.columns["Waiting"], board.columns["To do"])

	task, _ := env.newCard(t, board, "Waiting", "Zusage vom Elektriker")
	if got := env.get(t, task); str(got, "availability") != "waiting" || str(got, "status") != "open" {
		t.Fatalf("Task in der Waiting-Spalte: %v", got)
	}
	env.assertPlaces(t, "nach dem Hinzufügen", board, places{"To do": {"Zusage vom Elektriker"}})

	// Auch eine zurückgestellte wartet danach.
	snoozed := env.newTaskIn(t, project, "Rückruf")
	env.patch(t, snoozed, map[string]any{"availability": "snoozed", "snooze_date": "tomorrow"})
	env.addCard(t, board, snoozed, "Waiting")
	if got := env.get(t, snoozed); str(got, "availability") != "waiting" || str(got, "snooze_date") != "" {
		t.Fatalf("zurückgestellte Task in der Waiting-Spalte: %v", got)
	}
}

// In jeder anderen Spalte holt Hinzufügen eine Task nicht aus Waiting, Snoozed oder Done: Die Karte steht dann unter Waiting bzw.
// Done oder zeigt „Snoozed“, bis der Nutzer die Task selbst zurückholt.
func TestAddingKeepsTheStateOfTheTask(t *testing.T) {
	env := newM2Env(t)
	project := env.newProjectID(t, "Werkstatt einrichten")
	board := env.newWorkshopBoard(t, project)
	for title, state := range map[string]map[string]any{
		"wartet":         {"availability": "waiting"},
		"zurückgestellt": {"availability": "snoozed", "snooze_date": "tomorrow"},
		"erledigt":       {"status": "done"},
	} {
		task := env.newTaskIn(t, project, title)
		env.patch(t, task, state)
		before := env.snapshot(t, task)
		env.addCard(t, board, task, "Review")
		env.assertUntouched(t, title, before, task)
		if got := str(env.cardOf(t, board, task), "column"); got != board.columns["Review"] {
			t.Fatalf("%s: gemerkte Spalte %s, erwartet Review", title, got)
		}
	}
}

func TestAddingRefusesInvalidCards(t *testing.T) {
	env := newM2Env(t)
	project := env.newProjectID(t, "Werkstatt einrichten")
	board := env.newWorkshopBoard(t, project)
	task := env.newTaskIn(t, project, "Boden streichen")
	elsewhere := env.newTaskIn(t, env.newProjectID(t, "Homelab"), "Netzwerkplan zeichnen")
	trashed := env.newTaskIn(t, project, "im Trash")
	env.patch(t, trashed, map[string]any{"deleted_at": appSuppliedTime})
	todo := board.columns["To do"]

	for why, call := range map[string]map[string]any{
		"Task eines anderen Project": newCardCall(elsewhere, todo, ""),
		"unbekannte Task":            newCardCall("gibtesnicht0000", todo, ""),
		"ohne Task":                  newCardCall("", todo, ""),
		"Task im Trash":              newCardCall(trashed, todo, ""),
		"unbekannte Spalte":          newCardCall(task, "gibtesnicht0000", ""),
		"ohne Spalte":                newCardCall(task, "", ""),
		// In Done entstehen Karten nur, indem eine Task erledigt wird.
		"in die Spalte Done": newCardCall(task, board.columns["Done"], ""),
	} {
		env.assertRejected(t, why, http.MethodPost, cardCallURL, env.tokenA, call, task, elsewhere, trashed)
	}
	env.assertRejected(t, "am Aufruf vorbei", http.MethodPost, cardsURL, env.tokenA, map[string]any{
		"owner": env.userA.Id, "board": board.id, "task": elsewhere, "column": todo, "position": 1,
	}, elsewhere)

	// Auch ändern lässt sich eine Karte nur über das Verschieben.
	second := env.newColumn(t, env.newBoard(t, project, "Einkauf"), "Review", "")
	card := cardsURL + "/" + env.addCard(t, board, task, "To do")
	for _, change := range []map[string]any{
		{"column": board.columns["Done"]}, {"column": second}, {"task": elsewhere}, {"position": 7}, {"owner": env.userB.Id},
	} {
		env.assertRejected(t, "Karte direkt ändern", http.MethodPatch, card, env.tokenA, change, task)
	}
}

// Kommt die erste Antwort nicht an, sendet die App dieselbe Karte mit derselben id noch einmal (ADR 0002).
func TestSendingACardTwiceEqualsOnce(t *testing.T) {
	env := newM2Env(t)
	project := env.newProjectID(t, "Werkstatt einrichten")
	board := env.newWorkshopBoard(t, project)
	env.newCard(t, board, "To do", "davor")
	waiting := env.newTaskIn(t, project, "Zusage vom Elektriker")
	call := newCardCall(waiting, board.columns["Waiting"], "")
	env.cardCall(t, board, waiting, cardCallURL, call)
	env.newCard(t, board, "To do", "danach")

	assertOnce := func(when string) {
		t.Helper()
		state, before := env.boardState(t), env.snapshot(t, waiting)
		env.cardCall(t, board, waiting, cardCallURL, call)
		env.assertBoardsUnchanged(t, when, state)
		env.assertUntouched(t, when, before, waiting)
	}
	assertOnce("nach zweimal Senden")

	// Eine späte Wiederholung setzt weder Platz noch Zustand zurück.
	env.moveCard(t, board, waiting, "Review")
	assertOnce("nach später Wiederholung")

	// Dieselbe id für eine andere Task schreibt die Karte nicht um.
	other := newCardCall(env.newTaskIn(t, project, "Boden streichen"), board.columns["To do"], "")
	other["id"] = call["id"]
	env.assertRejected(t, "vergebene id mit anderer Task", http.MethodPost, cardCallURL, env.tokenA, other, waiting, str(other, "task"))
}

// Remove from board ändert die Task nicht. Undo legt dieselbe Karte mit gemerkter Spalte und Nachbarin
// wieder hin, auch wenn ihre Task gerade erledigt ist oder wartet.
func TestRemovingACardAndUndo(t *testing.T) {
	env := newM2Env(t)
	project := env.newProjectID(t, "Werkstatt einrichten")
	board := env.newWorkshopBoard(t, project)
	other := env.newBoard(t, project, "Einkauf")
	tasks := map[string]string{}
	for _, title := range []string{"eins", "zwei", "drei", "vier"} {
		tasks[title], _ = env.newCard(t, board, "Review", title)
	}
	// Die Nachbarin darf in einer anderen Spalte liegen: Die Reihenfolge gilt für das ganze Board.
	tasks["nebenan"], _ = env.newCard(t, board, "Doing", "nebenan")
	order := field(env.cardsOf(t, board), "id")
	env.addCard(t, other, tasks["zwei"], "To do")
	env.patch(t, tasks["zwei"], map[string]any{"status": "done"})
	env.patch(t, tasks["drei"], map[string]any{"availability": "waiting"})
	want := places{"Review": {"eins", "zwei", "drei", "vier"}, "Doing": {"nebenan"}}
	env.assertPlaces(t, "Ausgangslage", board, want)

	for _, title := range []string{"eins", "zwei", "drei", "vier", "nebenan"} {
		task := tasks[title]
		before := env.snapshot(t, task)
		cards := env.cardsOf(t, board)
		at := slices.IndexFunc(cards, func(card map[string]any) bool { return str(card, "task") == task })
		card, next := cards[at], ""
		if at+1 < len(cards) {
			next = str(cards[at+1], "id")
		}

		env.mustCall(t, http.MethodDelete, cardsURL+"/"+str(card, "id"), env.tokenA, nil)
		env.assertUntouched(t, title+" vom Board genommen", before, task)
		if len(env.cardsOf(t, board)) != 4 {
			t.Fatalf("%s vom Board genommen: %v", title, env.cardsOf(t, board))
		}

		env.cardCall(t, board, task, cardCallURL, map[string]any{
			"id": card["id"], "task": task, "column": card["column"], "before": next,
		})
		env.assertUntouched(t, "Undo für "+title, before, task)
		env.assertPlaces(t, "Undo für "+title, board, want)
		if got := field(env.cardsOf(t, board), "id"); !slices.Equal(got, order) {
			t.Fatalf("Undo für %s: Reihenfolge %v, erwartet %v", title, got, order)
		}
	}
	env.assertPlaces(t, "auf dem anderen Board", other, places{"To do": {"zwei"}})
}

// Wo eine Karte erscheint, leitet die App ab. Was in Inbox, List oder Trash mit der Task geschieht, ändert
// deshalb keine Karte: Der gemerkte Platz übersteht alles (ADR 0004, Story 15).
func TestChangesOfTheTaskKeepItsCard(t *testing.T) {
	env := newM2Env(t)
	project := env.newProjectID(t, "Werkstatt einrichten")
	board := env.newWorkshopBoard(t, project)
	env.newCard(t, board, "Review", "davor")
	task, _ := env.newCard(t, board, "Review", "Regale aussuchen")
	env.newCard(t, board, "Review", "danach")
	before := env.boardState(t)

	for _, step := range []struct {
		name  string
		patch map[string]any
	}{
		{"Complete", map[string]any{"status": "done"}},
		{"Reopen", map[string]any{"status": "open"}},
		{"Waiting", map[string]any{"availability": "waiting"}},
		{"Complete einer wartenden Task", map[string]any{"status": "done"}},
		{"Reopen einer wartenden Task", map[string]any{"status": "open"}},
		{"Back to inbox", map[string]any{"availability": "available"}},
		{"Snooze", map[string]any{"availability": "snoozed", "snooze_date": "tomorrow"}},
		{"Back to inbox nach Snooze", map[string]any{"availability": "available"}},
		{"Delete", map[string]any{"deleted_at": appSuppliedTime}},
		{"Restore", map[string]any{"deleted_at": ""}},
		{"Umbenennen", map[string]any{"title": "Regale vergleichen"}},
		{"dasselbe Project", map[string]any{"project": project}},
	} {
		env.patch(t, task, step.patch)
		env.assertBoardsUnchanged(t, "nach "+step.name, before)
	}
}

// Wechselt oder entfällt das Project einer Task, verlässt sie alle Boards des alten (Story 20).
func TestChangingProjectRemovesItsCards(t *testing.T) {
	for _, target := range []string{"anderes Project", "kein Project"} {
		t.Run(target, func(t *testing.T) {
			env := newM2Env(t)
			project := env.newProjectID(t, "Werkstatt einrichten")
			destination := ""
			if target == "anderes Project" {
				destination = env.newProjectID(t, "Homelab")
				env.newBoard(t, destination, "Netzplan")
			}
			board, other := env.newWorkshopBoard(t, project), env.newBoard(t, project, "Einkauf")
			stays, _ := env.newCard(t, board, "Review", "bleibt")
			moved, _ := env.newCard(t, board, "Review", "zieht um")
			staysToo, _ := env.newCard(t, board, "Review", "bleibt auch")
			env.addCard(t, other, moved, "Doing")
			env.addCard(t, other, stays, "Doing")
			env.block(t, staysToo, moved)
			before := env.snapshot(t, stays)

			// Ein abgewiesener oder gescheiterter Umzug ändert nichts.
			url := tasksURL + "/" + moved
			env.assertRejected(t, "unbekanntes Project", http.MethodPatch, url, env.tokenA, map[string]any{"project": "gibtesnicht0000"}, moved)
			state, movedBefore := env.boardState(t), env.snapshot(t, moved)
			repair := env.breakWrites(t, "DELETE", "cards")
			status, _ := env.call(t, http.MethodPatch, url, env.tokenA, map[string]any{"project": destination})
			repair()
			if isSuccess(status) {
				t.Fatal("Umzug trotz Fehler an den Karten gelungen")
			}
			env.assertBoardsUnchanged(t, "nach dem Fehler", state)
			env.assertUntouched(t, "nach dem Fehler", movedBefore, moved)

			env.patch(t, moved, map[string]any{"project": destination})

			env.assertPlaces(t, "nach dem Umzug", board, places{"Review": {"bleibt", "bleibt auch"}})
			env.assertPlaces(t, "nach dem Umzug, anderes Board", other, places{"Doing": {"bleibt"}})
			if n := env.count(t, "cards"); n != 3 {
				t.Fatalf("%d Karten nach dem Umzug, erwartet 3", n)
			}
			env.assertUntouched(t, "nach dem Umzug", before, stays)
			env.assertBlockedBy(t, "nach dem Umzug")

			// Zurück im alten Project liegt sie nicht von selbst wieder auf den Boards.
			env.patch(t, moved, map[string]any{"project": project})
			env.assertPlaces(t, "nach der Rückkehr", board, places{"Review": {"bleibt", "bleibt auch"}})
		})
	}
}

func TestPurgeRemovesOnlyCardsOfTheTask(t *testing.T) {
	env := newM2Env(t)
	project := env.newProjectID(t, "Werkstatt einrichten")
	board, other := env.newWorkshopBoard(t, project), env.newBoard(t, project, "Einkauf")
	first, _ := env.newCard(t, board, "Review", "davor")
	purged, _ := env.newCard(t, board, "Review", "wird endgültig gelöscht")
	last, _ := env.newCard(t, board, "Review", "danach")
	env.addCard(t, other, purged, "To do")
	env.patch(t, purged, map[string]any{"deleted_at": appSuppliedTime})
	before := env.snapshot(t, first, last)
	kept := env.cardsOf(t, board)

	if n, err := purgeTrash(env.app, time.Now().Add(31*24*time.Hour)); err != nil || n != 1 {
		t.Fatalf("Purge: %d entfernt, Fehler %v; erwartet 1", n, err)
	}
	if got, want := env.cardsOf(t, board), []map[string]any{kept[0], kept[2]}; !reflect.DeepEqual(got, want) {
		t.Fatalf("Karten nach Purge: %v, erwartet %v", got, want)
	}
	env.assertPlaces(t, "nach Purge", other, places{})
	env.assertUntouched(t, "nach Purge", before, first, last)
}
