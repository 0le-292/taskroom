package main

import (
	"fmt"
	"net/http"
	"reflect"
	"slices"
	"strings"
	"testing"
)

// Vorgabe M6 (Issue #75): Spalten (Spec M6, Stories 9 bis 11). Anlegen, Umbenennen, Zustand ändern und
// Löschen gehen über die Collection columns, Umsortieren über einen eigenen Aufruf. Die position vergibt
// nur der Server.

func (env m2Env) moveColumn(t *testing.T, column, before string) map[string]any {
	t.Helper()

	return env.mustCall(t, http.MethodPost, columnCallURL+"/"+column+"/move", env.tokenA, map[string]any{"before": before})
}

func (env m2Env) setColumn(t *testing.T, column string, change map[string]any) map[string]any {
	t.Helper()

	return env.mustCall(t, http.MethodPatch, columnsURL+"/"+column, env.tokenA, change)
}

func TestNewColumnComesBeforeDone(t *testing.T) {
	env := newM2Env(t)
	project := env.newProjectID(t, "Werkstatt einrichten")
	board := env.newBoard(t, project, "Umbau")

	record := env.columnRecord(board.id, "  Review ", "")
	created := env.mustCall(t, http.MethodPost, columnsURL, env.tokenA, record)
	if str(created, "id") != str(record, "id") || str(created, "name") != "Review" || str(created, "sets") != "" {
		t.Fatalf("neue Spalte: %v", created)
	}
	env.assertColumns(t, "mit Review", board, "To do", "Doing", "Review", "Done")

	// Zweimal gesendet: Der Server darf ablehnen, gespeichert ist sie einmal und unverändert (ADR 0002).
	before := env.boardState(t)
	if status, body := env.call(t, http.MethodPost, columnsURL, env.tokenA, record); status >= 500 {
		t.Fatalf("zweites Senden: %d %v", status, body)
	}
	env.assertBoardsUnchanged(t, "nach zweimal Senden", before)

	env.newColumn(t, board, "Waiting", "waiting")
	env.assertColumns(t, "mit Waiting", board, "To do", "Doing", "Review", "Waiting", "Done")

	for why, change := range map[string]map[string]any{
		"ohne Namen":          {"name": " "},
		"Name mit 61 Zeichen": {"name": strings.Repeat("ü", 61)},
		"unbekannter Zustand": {"sets": "snoozed"},
		"zweites Done":        {"sets": "done"},
		"zweites In progress": {"sets": "in_progress"},
		"zweites Waiting":     {"sets": "waiting"},
		"ohne Board":          {"board": ""},
		"unbekanntes Board":   {"board": "gibtesnicht0000"},
	} {
		column := env.columnRecord(board.id, "Neu", "")
		for key, value := range change {
			column[key] = value
		}
		env.assertRejected(t, why, http.MethodPost, columnsURL, env.tokenA, column)
	}
}

// Eine mitgeschickte position zählt nie: Der Server darf sie ablehnen oder übergehen.
func TestOnlyTheServerSetsPositions(t *testing.T) {
	env := newM2Env(t)
	board := env.newWorkshopBoard(t, env.newProjectID(t, "Werkstatt einrichten"))
	order := []string{"To do", "Doing", "Review", "Waiting", "Done"}

	for _, position := range []float64{-1000, 0, 1000} {
		for _, column := range []string{"To do", "Done"} {
			env.call(t, http.MethodPatch, columnsURL+"/"+board.columns[column], env.tokenA, map[string]any{"position": position})
			env.assertColumns(t, "nach position an "+column, board, order...)
		}
	}
	column := env.columnRecord(board.id, "Neu", "")
	column["position"] = 1000
	if status, _ := env.call(t, http.MethodPost, columnsURL, env.tokenA, column); isSuccess(status) {
		order = slices.Insert(order, 4, "Neu")
	}
	env.assertColumns(t, "nach position an einer neuen", board, order...)
}

func TestEachStateBelongsToOneColumn(t *testing.T) {
	env := newM2Env(t)
	project := env.newProjectID(t, "Werkstatt einrichten")
	board := env.newWorkshopBoard(t, project)
	other := env.newBoard(t, project, "Einkauf")
	review := columnsURL + "/" + board.columns["Review"]

	for _, sets := range []string{"in_progress", "waiting", "done", "snoozed"} {
		env.assertRejected(t, "Review soll "+sets+" setzen", http.MethodPatch, review, env.tokenA, map[string]any{"sets": sets})
	}
	// Derselbe Zustand noch einmal ist kein zweiter.
	env.setColumn(t, board.columns["Doing"], map[string]any{"sets": "in_progress"})
	env.setColumn(t, board.columns["Waiting"], map[string]any{"sets": "waiting", "name": "Wartet"})
	env.assertColumns(t, "nach Umbenennen", board, "To do", "Doing", "Review", "Wartet", "Done")

	// Auf einem anderen Board ist er frei, und hier auch, sobald ihn keine Spalte mehr setzt.
	env.newColumn(t, other, "Waiting", "waiting")
	env.setColumn(t, board.columns["Doing"], map[string]any{"sets": ""})
	env.setColumn(t, board.columns["Review"], map[string]any{"sets": "in_progress"})
	env.mustCall(t, http.MethodDelete, columnsURL+"/"+board.columns["Waiting"], env.tokenA, nil)
	env.newColumn(t, board, "Lieferung", "waiting")
	env.assertColumns(t, "nach dem Tausch", board, "To do", "Doing", "Review", "Lieferung", "Done")
}

func TestDoneCanOnlyBeRenamed(t *testing.T) {
	env := newM2Env(t)
	project := env.newProjectID(t, "Werkstatt einrichten")
	board := env.newWorkshopBoard(t, project)
	done := board.columns["Done"]

	env.setColumn(t, done, map[string]any{"name": " Fertig "})
	env.assertColumns(t, "nach dem Umbenennen", board, "To do", "Doing", "Review", "Waiting", "Fertig")

	for _, sets := range []string{"", "in_progress", "waiting"} {
		env.assertRejected(t, "Done soll "+sets+" setzen", http.MethodPatch, columnsURL+"/"+done, env.tokenA, map[string]any{"sets": sets})
	}
	env.assertRejected(t, "Done verschieben", http.MethodPost, columnCallURL+"/"+done+"/move", env.tokenA, map[string]any{"before": board.columns["To do"]})
	env.assertRejected(t, "Done löschen", http.MethodDelete, columnsURL+"/"+done, env.tokenA, nil)
}

func TestColumnStaysOnItsBoard(t *testing.T) {
	env := newM2Env(t)
	project := env.newProjectID(t, "Werkstatt einrichten")
	board := env.newWorkshopBoard(t, project)
	other := env.newBoard(t, project, "Einkauf")

	for why, change := range map[string]map[string]any{
		"anderes Board":       {"board": other.id},
		"anderer Eigentümer":  {"owner": env.userB.Id},
		"leerer Name":         {"name": " "},
		"Name mit 61 Zeichen": {"name": strings.Repeat("ü", 61)},
	} {
		env.assertRejected(t, why, http.MethodPatch, columnsURL+"/"+board.columns["Review"], env.tokenA, change)
	}
}

// Ohne eine Spalte, die weder Waiting noch Done setzt, hätte keine Karte einen Platz (ADR 0004).
func TestOneColumnAlwaysTakesCards(t *testing.T) {
	env := newM2Env(t)
	project := env.newProjectID(t, "Werkstatt einrichten")

	for _, last := range []string{"To do", "Doing"} {
		board := env.newBoard(t, project, "Umbau")
		first := map[string]string{"To do": "Doing", "Doing": "To do"}[last]
		env.mustCall(t, http.MethodDelete, columnsURL+"/"+board.columns[first], env.tokenA, nil)
		env.assertColumns(t, "mit nur noch "+last, board, last, "Done")

		url := columnsURL + "/" + board.columns[last]
		env.assertRejected(t, last+" löschen", http.MethodDelete, url, env.tokenA, nil)
		env.assertRejected(t, last+" auf Waiting", http.MethodPatch, url, env.tokenA, map[string]any{"sets": "waiting"})
		env.newColumn(t, board, "Waiting", "waiting")
		env.assertRejected(t, last+" löschen, Waiting ist da", http.MethodDelete, url, env.tokenA, nil)

		// Zwischen nichts und In progress darf auch die letzte wechseln.
		env.setColumn(t, board.columns[last], map[string]any{"sets": ""})
		env.setColumn(t, board.columns[last], map[string]any{"sets": "in_progress"})
	}
}

// Waiting bekommt oder verliert eine Spalte nur, solange keine Karte in ihr steht: Sonst würden viele
// Tasks auf einmal umgestellt. In progress ist nur abgeleitet und lässt sich immer ändern.
func TestWaitingChangesOnlyOnAnEmptyColumn(t *testing.T) {
	env := newM2Env(t)
	project := env.newProjectID(t, "Werkstatt einrichten")
	board := env.newWorkshopBoard(t, project)
	review, waiting := board.columns["Review"], board.columns["Waiting"]
	inReview, _ := env.newCard(t, board, "Review", "Boden streichen")
	inWaiting, _ := env.newCard(t, board, "Waiting", "Zusage vom Elektriker")
	inDoing, _ := env.newCard(t, board, "Doing", "Regale aussuchen")
	tasks := []string{inReview, inWaiting, inDoing}

	env.assertRejected(t, "Waiting nehmen, solange eine Task darin wartet", http.MethodPatch, columnsURL+"/"+waiting, env.tokenA, map[string]any{"sets": ""}, tasks...)
	env.assertRejected(t, "Waiting durch In progress ersetzen", http.MethodPatch, columnsURL+"/"+waiting, env.tokenA, map[string]any{"sets": "in_progress"}, tasks...)

	// Leer: Waiting geht weg, und eine andere leere Spalte kann es bekommen.
	env.patch(t, inWaiting, map[string]any{"availability": "available"})
	env.setColumn(t, waiting, map[string]any{"sets": ""})
	env.assertRejected(t, "Waiting geben, solange eine Karte darin liegt", http.MethodPatch, columnsURL+"/"+review, env.tokenA, map[string]any{"sets": "waiting"}, tasks...)
	env.moveCard(t, board, inReview, "Doing")
	env.setColumn(t, review, map[string]any{"sets": "waiting"})

	// In progress nehmen und geben, auch mit Karten: Keine Task ändert sich.
	before := env.snapshot(t, tasks...)
	env.setColumn(t, board.columns["Doing"], map[string]any{"sets": ""})
	env.setColumn(t, board.columns["Doing"], map[string]any{"sets": "in_progress"})
	env.assertUntouched(t, "nach dem Wechsel von In progress", before, tasks...)
}

// Auch eine zurückgestellte Karte ist zu sehen, und auf einem Board ohne Waiting-Spalte eine wartende.
func TestSnoozedAndWaitingCardsCountAsVisible(t *testing.T) {
	for name, state := range map[string]map[string]any{
		"zurückgestellt": {"availability": "snoozed", "snooze_date": "tomorrow"},
		"wartend":        {"availability": "waiting"},
	} {
		t.Run(name, func(t *testing.T) {
			env := newM2Env(t)
			board := env.newBoard(t, env.newProjectID(t, "Werkstatt einrichten"), "Umbau")
			review := env.newColumn(t, board, "Review", "")
			task, _ := env.newCard(t, board, "Review", "Regale aussuchen")
			env.patch(t, task, state)
			env.assertRejected(t, name, http.MethodPatch, columnsURL+"/"+review, env.tokenA, map[string]any{"sets": "waiting"}, task)
		})
	}
}

// Waiting nehmen geht auch, wenn wartende Tasks nur noch unter Done stehen oder im Trash liegen.
func TestHiddenWaitingTasksDoNotKeepWaiting(t *testing.T) {
	env := newM2Env(t)
	board := env.newWorkshopBoard(t, env.newProjectID(t, "Werkstatt einrichten"))
	done, _ := env.newCard(t, board, "Waiting", "erledigt")
	trashed, _ := env.newCard(t, board, "Waiting", "im Trash")
	env.patch(t, done, map[string]any{"status": "done"})
	env.patch(t, trashed, map[string]any{"deleted_at": appSuppliedTime})
	before := env.snapshot(t, done, trashed)

	env.setColumn(t, board.columns["Waiting"], map[string]any{"sets": ""})
	env.assertUntouched(t, "nach dem Wechsel", before, done, trashed)
	env.assertPlaces(t, "nach dem Wechsel", board, places{"To do": {"erledigt", "im Trash"}})
}

// Leer heißt: Der Nutzer sieht keine Karte darin. Karten, die sich die Spalte nur merken, weil ihre Task
// gerade unter Done steht oder im Trash liegt, rücken wie beim Löschen in die Spalte daneben.
// Sonst wäre die Änderung gesperrt, ohne dass ein Grund zu sehen ist.
func TestHiddenCardsDoNotBlockWaiting(t *testing.T) {
	env := newM2Env(t)
	project := env.newProjectID(t, "Werkstatt einrichten")
	board := env.newBoard(t, project, "Umbau")
	review := env.newColumn(t, board, "Review", "")
	done, _ := env.newCard(t, board, "Review", "erledigt")
	trashed, _ := env.newCard(t, board, "Review", "im Trash")
	env.newCard(t, board, "Doing", "daneben")
	env.patch(t, done, map[string]any{"status": "done"})
	env.patch(t, trashed, map[string]any{"deleted_at": appSuppliedTime})
	before := env.snapshot(t, done, trashed)

	env.setColumn(t, review, map[string]any{"sets": "waiting"})

	env.assertUntouched(t, "nach dem Wechsel auf Waiting", before, done, trashed)
	env.assertSound(t, "nach dem Wechsel auf Waiting", board)
	for _, task := range []string{done, trashed} {
		if got := str(env.cardOf(t, board, task), "column"); got != board.columns["Doing"] {
			t.Fatalf("Karte von %q merkt sich %s, erwartet Doing %s", str(before[task], "title"), got, board.columns["Doing"])
		}
	}
}

func TestColumnsAreReordered(t *testing.T) {
	env := newM2Env(t)
	project := env.newProjectID(t, "Werkstatt einrichten")
	board := env.newWorkshopBoard(t, project)
	other := env.newBoard(t, project, "Einkauf")
	task, _ := env.newCard(t, board, "Review", "Boden streichen")
	before := env.snapshot(t, task)
	id := board.columns

	for _, step := range []struct {
		column, before string
		want           []string
	}{
		{id["Review"], id["To do"], []string{"Review", "To do", "Doing", "Waiting", "Done"}},
		{id["To do"], id["Waiting"], []string{"Review", "Doing", "To do", "Waiting", "Done"}},
		{id["Doing"], id["Done"], []string{"Review", "To do", "Waiting", "Doing", "Done"}},
		{id["Review"], "", []string{"To do", "Waiting", "Doing", "Review", "Done"}},
		{id["Review"], "", []string{"To do", "Waiting", "Doing", "Review", "Done"}},
		{id["Waiting"], id["To do"], []string{"Waiting", "To do", "Doing", "Review", "Done"}},
		{id["Waiting"], id["To do"], []string{"Waiting", "To do", "Doing", "Review", "Done"}},
	} {
		answer := env.moveColumn(t, step.column, step.before)
		env.assertColumns(t, fmt.Sprintf("nach %v", step), board, step.want...)
		if stored := env.columnsOf(t, board); !reflect.DeepEqual(entries(answer, "columns"), stored) {
			t.Fatalf("Antwort %v, gespeichert %v", answer["columns"], stored)
		}
	}
	env.assertUntouched(t, "nach dem Umsortieren", before, task)
	env.assertPlaces(t, "nach dem Umsortieren", board, places{"Review": {"Boden streichen"}})

	// Die Nachbarin hat ein anderes Gerät inzwischen gelöscht: Die Spalte kommt vor Done.
	for _, gone := range []string{"gibtesnicht0000", other.columns["To do"]} {
		env.moveColumn(t, id["Waiting"], id["To do"])
		env.moveColumn(t, id["Waiting"], gone)
		env.assertColumns(t, "Nachbarin fehlt", board, "To do", "Doing", "Review", "Waiting", "Done")
	}
	env.assertColumns(t, "am anderen Board", other, "To do", "Doing", "Done")

	// Beliebig oft an dieselbe Stelle: Zwischen zwei Spalten geht der Platz nie aus.
	want := []string{"Review", "Doing"}
	for i := range 60 {
		slices.Reverse(want)
		env.moveColumn(t, id[want[0]], id[want[1]])
		if i%10 == 9 {
			env.assertColumns(t, "nach vielen Wechseln", board, "To do", want[0], want[1], "Waiting", "Done")
		}
	}
}

// Beim Löschen einer Spalte rücken ihre Karten in die nächste Spalte daneben, die weder Waiting noch Done
// setzt; bei gleichem Abstand in die linke (Story 11).
func TestDeletingAColumnMovesItsCardsNextDoor(t *testing.T) {
	for _, c := range []struct {
		deleted string
		order   []string
		next    string
	}{
		{"Doing", []string{"To do", "Doing", "Review", "Waiting", "Done"}, "To do"},
		{"To do", []string{"To do", "Doing", "Review", "Waiting", "Done"}, "Doing"},
		{"Review", []string{"To do", "Doing", "Review", "Waiting", "Done"}, "Doing"},
		{"Review", []string{"To do", "Waiting", "Review", "Doing", "Done"}, "Doing"},
		{"Review", []string{"To do", "Doing", "Waiting", "Review", "Done"}, "Doing"},
	} {
		t.Run(fmt.Sprintf("%s aus %v", c.deleted, c.order), func(t *testing.T) {
			env := newM2Env(t)
			project := env.newProjectID(t, "Werkstatt einrichten")
			board := env.newWorkshopBoard(t, project)
			for _, name := range c.order[:len(c.order)-1] {
				env.moveColumn(t, board.columns[name], "")
			}
			env.assertColumns(t, "Ausgangslage", board, c.order...)

			var tasks []string
			for _, title := range []string{"eins", "erledigt", "zwei", "wartet", "im Trash", "drei"} {
				task, _ := env.newCard(t, board, c.deleted, title)
				tasks = append(tasks, task)
			}
			env.patch(t, tasks[1], map[string]any{"status": "done"})
			env.patch(t, tasks[3], map[string]any{"availability": "waiting"})
			env.patch(t, tasks[4], map[string]any{"deleted_at": appSuppliedTime})
			neighbour, _ := env.newCard(t, board, c.next, "daneben")
			before := env.snapshot(t, append(tasks, neighbour)...)

			// Scheitert das Löschen, bleibt auch jede Karte, wo sie war.
			state := env.boardState(t)
			repair := env.breakWrites(t, "DELETE", "columns")
			if status, _ := env.call(t, http.MethodDelete, columnsURL+"/"+board.columns[c.deleted], env.tokenA, nil); isSuccess(status) {
				t.Fatal("Löschen trotz Fehler gelungen")
			}
			repair()
			env.assertBoardsUnchanged(t, "nach dem Fehler", state)

			env.mustCall(t, http.MethodDelete, columnsURL+"/"+board.columns[c.deleted], env.tokenA, nil)

			env.assertUntouched(t, "nach dem Löschen der Spalte", before, append(tasks, neighbour)...)
			env.assertSound(t, "nach dem Löschen der Spalte", board)
			var moved []string
			for _, card := range env.cardsOf(t, board) {
				if str(card, "column") != board.columns[c.next] {
					t.Fatalf("Karte nicht in %s: %v", c.next, card)
				}
				if title := env.reload(t, str(card, "task")).GetString("title"); title != "daneben" {
					moved = append(moved, title)
				}
			}
			// Untereinander behalten die Karten ihre Reihenfolge.
			if want := []string{"eins", "erledigt", "zwei", "wartet", "im Trash", "drei"}; !slices.Equal(moved, want) {
				t.Fatalf("umgezogene Karten: %v, erwartet %v", moved, want)
			}
		})
	}
}

// Ohne Waiting-Spalte liegen wartende Karten wieder in ihrer gemerkten Spalte. Die Tasks warten weiter.
func TestDeletingTheWaitingColumnKeepsTasksWaiting(t *testing.T) {
	env := newM2Env(t)
	project := env.newProjectID(t, "Werkstatt einrichten")
	board := env.newWorkshopBoard(t, project)
	task, _ := env.newCard(t, board, "Review", "Zusage vom Elektriker")
	env.moveCard(t, board, task, "Waiting")
	before := env.snapshot(t, task)

	env.mustCall(t, http.MethodDelete, columnsURL+"/"+board.columns["Waiting"], env.tokenA, nil)

	env.assertUntouched(t, "nach dem Löschen", before, task)
	env.assertPlaces(t, "nach dem Löschen", board, places{"Review": {"Zusage vom Elektriker"}})
}
