package main

import (
	"net/http"
	"net/url"
	"reflect"
	"slices"
	"sync"
	"testing"
	"time"

	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tools/hook"
)

// Testhelfer für die Vorgabe M6 (Issue #75). Sie bauen auf newM2Env auf und sprechen die
// HTTP-Schnittstelle an wie die App.

const (
	boardsURL  = "/api/collections/boards/records"
	columnsURL = "/api/collections/columns/records"
	cardsURL   = "/api/collections/cards/records"

	// Eigene Aufrufe, die mehrere Datensätze in einer Transaktion ändern.
	newBoardURL   = "/api/taskroom/boards"
	columnCallURL = "/api/taskroom/columns"
	cardCallURL   = "/api/taskroom/cards"
)

// testBoard ist ein Board mit den IDs seiner Spalten nach Namen.
type testBoard struct {
	id, project string
	columns     map[string]string
}

// newBoardCall ist der Aufruf, mit dem die App ein Board anlegt. Die Namen der drei Spalten kommen aus
// ihrer Sprachdatei.
func newBoardCall(project, name string) map[string]any {
	return map[string]any{
		"id": core.GenerateDefaultRandomId(), "project": project, "name": name,
		"columns": []string{"To do", "Doing", "Done"},
	}
}

// newBoard legt für Nutzer A ein Board mit To do, Doing und Done an.
func (env m2Env) newBoard(t *testing.T, project, name string) testBoard {
	t.Helper()

	answer := env.mustCall(t, http.MethodPost, newBoardURL, env.tokenA, newBoardCall(project, name))
	created, _ := answer["board"].(map[string]any)
	board := testBoard{id: str(created, "id"), project: project, columns: map[string]string{}}
	for _, column := range entries(answer, "columns") {
		board.columns[str(column, "name")] = str(column, "id")
	}
	if board.id == "" || len(board.columns) != 3 {
		t.Fatalf("neues Board: %v", answer)
	}
	return board
}

// newWorkshopBoard ist das Board „Umbau“ der Spec: To do, Doing, Review, Waiting, Done.
func (env m2Env) newWorkshopBoard(t *testing.T, project string) testBoard {
	t.Helper()

	board := env.newBoard(t, project, "Umbau")
	env.newColumn(t, board, "Review", "")
	env.newColumn(t, board, "Waiting", "waiting")
	return board
}

// columnRecord ist der Datensatz einer neuen Spalte, wie die App ihn anlegt: ohne position.
func (env m2Env) columnRecord(board, name, sets string) map[string]any {
	return map[string]any{
		"id": core.GenerateDefaultRandomId(), "owner": env.userA.Id, "board": board, "name": name, "sets": sets,
	}
}

// newColumn legt für Nutzer A eine Spalte an und merkt sie sich im Board.
func (env m2Env) newColumn(t *testing.T, board testBoard, name, sets string) string {
	t.Helper()

	id := str(env.mustCall(t, http.MethodPost, columnsURL, env.tokenA, env.columnRecord(board.id, name, sets)), "id")
	board.columns[name] = id
	return id
}

// listOfBoard liest Spalten oder Karten eines Board von Nutzer A in ihrer Reihenfolge.
func (env m2Env) listOfBoard(t *testing.T, base, board string) []map[string]any {
	t.Helper()

	query := "?perPage=500&sort=position&filter=" + url.QueryEscape("board = '"+board+"'")
	return items(env.mustCall(t, http.MethodGet, base+query, env.tokenA, nil))
}

func (env m2Env) columnsOf(t *testing.T, board testBoard) []map[string]any {
	t.Helper()

	return env.listOfBoard(t, columnsURL, board.id)
}

func (env m2Env) cardsOf(t *testing.T, board testBoard) []map[string]any {
	t.Helper()

	return env.listOfBoard(t, cardsURL, board.id)
}

// cardOf ist die Karte einer Task auf einem Board; fehlt sie, ist der Test gescheitert.
func (env m2Env) cardOf(t *testing.T, board testBoard, task string) map[string]any {
	t.Helper()

	for _, card := range env.cardsOf(t, board) {
		if str(card, "task") == task {
			return card
		}
	}
	t.Fatalf("Task %s hat keine Karte auf dem Board", task)
	return nil
}

// newCardCall ist der Aufruf, mit dem die App eine Task auf ein Board legt.
func newCardCall(task, column, before string) map[string]any {
	return map[string]any{
		"id": core.GenerateDefaultRandomId(), "task": task, "column": column, "before": before,
	}
}

// addCard legt eine Task von Nutzer A ans Ende einer Spalte und meldet die ID der Karte.
func (env m2Env) addCard(t *testing.T, board testBoard, task, column string) string {
	t.Helper()

	call := newCardCall(task, board.columns[column], "")
	env.cardCall(t, board, task, cardCallURL, call)
	return str(call, "id")
}

// newCard erfasst eine Task im Project des Board und legt sie ans Ende einer Spalte. Meldet die IDs von
// Task und Karte. inbox_at der Task ist longAgo.
func (env m2Env) newCard(t *testing.T, board testBoard, column, title string) (task, card string) {
	t.Helper()

	task = env.newTaskIn(t, board.project, title)
	return task, env.addCard(t, board, task, column)
}

// cardCall ruft einen der Aufrufe für Karten auf und erwartet Erfolg. Die Antwort enthält die Task und
// alle Karten des Board, so wie sie jetzt gespeichert sind: Die App übernimmt beides ohne Nachladen.
func (env m2Env) cardCall(t *testing.T, board testBoard, task, url string, payload any) map[string]any {
	t.Helper()

	answer := env.mustCall(t, http.MethodPost, url, env.tokenA, payload)
	if stored := env.get(t, task); !reflect.DeepEqual(answer["task"], any(stored)) {
		t.Fatalf("POST %s: Antwort enthält als Task\n%v\ngespeichert ist\n%v", url, answer["task"], stored)
	}
	if stored := env.cardsOf(t, board); !reflect.DeepEqual(entries(answer, "cards"), stored) {
		t.Fatalf("POST %s: Antwort enthält als Karten\n%v\ngespeichert sind\n%v", url, answer["cards"], stored)
	}
	return answer
}

// moveCard verschiebt die Karte einer Task in eine Spalte. Ohne before wie im Menü der Karte: Steht sie schon
// dort, ändert sich nichts, sonst kommt sie ans Ende. Mit before an genau diesen Platz: vor diese Karte,
// "" = ans Ende.
func (env m2Env) moveCard(t *testing.T, board testBoard, task, column string, before ...string) map[string]any {
	t.Helper()

	payload := map[string]any{"column": board.columns[column]}
	if len(before) > 0 {
		payload["before"] = before[0]
	}
	return env.cardCall(t, board, task, cardCallURL+"/"+str(env.cardOf(t, board, task), "id")+"/move", payload)
}

// places sind die Titel der Tasks je gemerkter Spalte, in ihrer Reihenfolge. Leere Spalten fehlen.
type places map[string][]string

// assertPlaces erwartet genau diese gemerkten Plätze und prüft dabei alle Regeln (assertSound).
func (env m2Env) assertPlaces(t *testing.T, when string, board testBoard, want places) {
	t.Helper()

	env.assertSound(t, when, board)
	names := map[string]string{}
	for _, column := range env.columnsOf(t, board) {
		names[str(column, "id")] = str(column, "name")
	}
	got := places{}
	for _, card := range env.cardsOf(t, board) {
		name := names[str(card, "column")]
		got[name] = append(got[name], env.reload(t, str(card, "task")).GetString("title"))
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("Plätze %s: %v, erwartet %v", when, got, want)
	}
}

// assertColumns erwartet genau diese Spalten eines Board, in dieser Reihenfolge.
func (env m2Env) assertColumns(t *testing.T, when string, board testBoard, want ...string) {
	t.Helper()

	env.assertSound(t, when, board)
	if got := field(env.columnsOf(t, board), "name"); !slices.Equal(got, want) {
		t.Fatalf("Spalten %s: %v, erwartet %v", when, got, want)
	}
}

// assertSound prüft, was für ein Board immer gilt, egal was vorher geschah (Spec M6, Datenmodell).
func (env m2Env) assertSound(t *testing.T, when string, board testBoard) {
	t.Helper()

	columns := env.columnsOf(t, board)
	states := map[string]int{}
	remembered := map[string]bool{}
	positions := map[float64]bool{}
	for _, column := range columns {
		sets := str(column, "sets")
		states[sets]++
		remembered[str(column, "id")] = sets == "" || sets == "in_progress"
		if positions[num(column, "position")] {
			t.Fatalf("%s: zwei Spalten an derselben Stelle: %v", when, columns)
		}
		positions[num(column, "position")] = true
	}
	if states["done"] != 1 || str(columns[len(columns)-1], "sets") != "done" {
		t.Fatalf("%s: Done steht nicht genau einmal am Ende: %v", when, columns)
	}
	if states["in_progress"] > 1 || states["waiting"] > 1 {
		t.Fatalf("%s: zwei Spalten setzen denselben Zustand: %v", when, columns)
	}
	if states[""]+states["in_progress"] == 0 {
		t.Fatalf("%s: keine Spalte ohne Waiting und Done: %v", when, columns)
	}

	cards := env.cardsOf(t, board)
	tasks := map[string]bool{}
	clear(positions)
	for _, card := range cards {
		if !remembered[str(card, "column")] {
			t.Fatalf("%s: Karte merkt sich keine Spalte ohne Waiting und Done: %v in %v", when, card, columns)
		}
		if tasks[str(card, "task")] || positions[num(card, "position")] {
			t.Fatalf("%s: Task oder Stelle doppelt: %v", when, cards)
		}
		tasks[str(card, "task")] = true
		positions[num(card, "position")] = true
		if task := env.reload(t, str(card, "task")); task.GetString("project") != board.project {
			t.Fatalf("%s: Karte einer Task aus einem anderen Project: %v", when, card)
		}
	}
}

// boardState ist alles, was von den Boards von Nutzer A gespeichert ist.
func (env m2Env) boardState(t *testing.T) map[string][]map[string]any {
	t.Helper()

	state := map[string][]map[string]any{}
	for _, base := range []string{boardsURL, columnsURL, cardsURL} {
		state[base] = items(env.mustCall(t, http.MethodGet, base+"?perPage=500&sort=id", env.tokenA, nil))
	}
	return state
}

// assertBoardsUnchanged erwartet, dass an den Boards seit before nichts geändert wurde.
func (env m2Env) assertBoardsUnchanged(t *testing.T, when string, before map[string][]map[string]any) {
	t.Helper()

	if got := env.boardState(t); !reflect.DeepEqual(got, before) {
		t.Fatalf("%s: Boards geändert:\n%v\nvorher\n%v", when, got, before)
	}
}

// assertRejected erwartet, dass der Server eine Anfrage ablehnt: eine Absage an die App, kein Serverfehler, und
// an den Boards und den genannten Tasks ändert sich nichts.
func (env m2Env) assertRejected(t *testing.T, why, method, url, token string, payload any, tasks ...string) {
	t.Helper()

	boards, before := env.boardState(t), env.snapshot(t, tasks...)
	if status, body := env.call(t, method, url, token, payload); status < 400 || status >= 500 {
		t.Fatalf("%s: %d %v, erwartet eine Ablehnung", why, status, body)
	}
	env.assertBoardsUnchanged(t, why, boards)
	env.assertUntouched(t, why, before, tasks...)
}

// entries liest eine Liste von Datensätzen aus einer Antwort.
func entries(body map[string]any, key string) []map[string]any {
	return items(map[string]any{"items": body[key]})
}

// breakWrites lässt jedes INSERT, UPDATE oder DELETE auf einer Tabelle scheitern, bis repair läuft. Das
// wirkt in der Datenbank selbst, gleich wie der Server schreibt.
func (env m2Env) breakWrites(t *testing.T, event, table string) (repair func()) {
	t.Helper()

	run := func(sql string) {
		t.Helper()
		if _, err := env.app.DB().NewQuery(sql).Execute(); err != nil {
			t.Fatalf("%s: %v", sql, err)
		}
	}
	run("CREATE TRIGGER broken BEFORE " + event + " ON `" + table + "` BEGIN SELECT RAISE(ABORT, 'Fehler im Test'); END")
	return func() { run("DROP TRIGGER broken") }
}

// request ist eine Anfrage von Nutzer A.
type request struct {
	method, url string
	payload     any
}

// simultaneously schickt Anfragen gleichzeitig ab und meldet ihre Statuscodes. Jedes Speichern hält
// zwischen Prüfung und Schreiben kurz an: Prüft der Server nicht in derselben Transaktion, in der er
// schreibt, kommen sich die Anfragen in die Quere.
func (env m2Env) simultaneously(t *testing.T, requests ...request) []int {
	t.Helper()

	// Hohe Priority: läuft nach den Prüfungen des Servers.
	pause := func() *hook.Handler[*core.RecordEvent] {
		return &hook.Handler[*core.RecordEvent]{Priority: 999, Func: func(e *core.RecordEvent) error {
			time.Sleep(5 * time.Millisecond)
			return e.Next()
		}}
	}
	tables := []string{"boards", "columns", "cards", "tasks", "teps", "matrices", "matrix_cards", "timelines", "periods"}
	for _, saving := range []*hook.TaggedHook[*core.RecordEvent]{
		env.app.OnRecordValidate(tables...), env.app.OnRecordCreateExecute(tables...),
		env.app.OnRecordUpdateExecute(tables...), env.app.OnRecordDeleteExecute(tables...),
	} {
		id := saving.Bind(pause())
		defer saving.Unbind(id)
	}

	start := make(chan struct{})
	statuses := make([]int, len(requests))
	var wg sync.WaitGroup
	for i, r := range requests {
		wg.Go(func() {
			<-start
			statuses[i] = do(t, env.mux, r.method, r.url, env.tokenA, r.payload).status
		})
	}
	close(start)
	wg.Wait()
	return statuses
}
