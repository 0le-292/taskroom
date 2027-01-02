package main

import (
	"maps"
	"net/http"
	"net/url"
	"reflect"
	"slices"
	"testing"

	"github.com/pocketbase/pocketbase/core"
)

// Vorgabe M10 (Issue #141) für #142: die Matrix (Spec M10, Stories 4, 19 bis 23 und Datenmodell). Zwei Collections:
//
//   - matrices:     owner, project, name
//   - matrix_cards: owner, matrix, task, quadrant ("do_first", "plan", "squeeze_in", "maybe_never"), position
//
// Anlegen, Umbenennen, Löschen und Undo sind dieselben wie bei der Timeline (m10_tools_env_test.go). Dazu kommen
//
//	POST /api/taskroom/matrix-cards             {"id", "task", "matrix", "quadrant", "before"}, wahlweise "restoreOnly"
//	POST /api/taskroom/matrix-cards/{id}/move   {"quadrant"}, wahlweise "before"
//
// Beide antworten {"task", "cards"}: die Task und alle Cards der Matrix in ihrer Reihenfolge. DELETE auf matrix_cards ist
// Remove from matrix. Ein Feld ändert an der Task nie etwas.

const (
	matrixCardsURL    = "/api/collections/matrix_cards/records"
	matrixCardCallURL = "/api/taskroom/matrix-cards"
)

var testQuadrants = []string{"do_first", "plan", "squeeze_in", "maybe_never"}

// matrixCards liest die Cards einer Matrix von Nutzer A in ihrer Reihenfolge.
func (env m2Env) matrixCards(t *testing.T, matrix string) []map[string]any {
	t.Helper()

	query := "?perPage=500&sort=position&filter=" + url.QueryEscape("matrix = '"+matrix+"'")
	return items(env.mustCall(t, http.MethodGet, matrixCardsURL+query, env.tokenA, nil))
}

// matrixCardID ist die ID der Card einer Task auf einer Matrix; fehlt sie, ist der Test gescheitert.
func (env m2Env) matrixCardID(t *testing.T, matrix, task string) string {
	t.Helper()

	for _, card := range env.matrixCards(t, matrix) {
		if str(card, "task") == task {
			return str(card, "id")
		}
	}
	t.Fatalf("Task %s hat keine Card auf der Matrix", task)
	return ""
}

func newMatrixCardCall(task, matrix, quadrant, before string) map[string]any {
	return map[string]any{
		"id": core.GenerateDefaultRandomId(), "task": task, "matrix": matrix, "quadrant": quadrant, "before": before,
	}
}

// matrixCall ruft einen der Aufrufe für Cards auf und erwartet als Antwort, was danach gespeichert ist.
func (env m2Env) matrixCall(t *testing.T, matrix, task, url string, payload map[string]any) {
	t.Helper()

	answer := env.mustCall(t, http.MethodPost, url, env.tokenA, payload)
	if stored := env.get(t, task); !reflect.DeepEqual(answer["task"], any(stored)) {
		t.Fatalf("POST %s: Antwort enthält als Task\n%v\ngespeichert ist\n%v", url, answer["task"], stored)
	}
	if stored := env.matrixCards(t, matrix); !reflect.DeepEqual(entries(answer, "cards"), stored) {
		t.Fatalf("POST %s: Antwort enthält als Cards\n%v\ngespeichert sind\n%v", url, answer["cards"], stored)
	}
}

// addToMatrix legt eine Task ans Ende eines Quadrant und meldet die ID der Card.
func (env m2Env) addToMatrix(t *testing.T, matrix, task, quadrant string) string {
	t.Helper()

	call := newMatrixCardCall(task, matrix, quadrant, "")
	env.matrixCall(t, matrix, task, matrixCardCallURL, call)
	return str(call, "id")
}

// moveOnMatrix verschiebt die Card einer Task: ohne before wie im Menü der Card, sonst vor diese Card ("" = ans Ende).
func (env m2Env) moveOnMatrix(t *testing.T, matrix, task, quadrant string, before ...string) {
	t.Helper()

	payload := map[string]any{"quadrant": quadrant}
	if len(before) > 0 {
		payload["before"] = before[0]
	}
	env.matrixCall(t, matrix, task, matrixCardCallURL+"/"+env.matrixCardID(t, matrix, task)+"/move", payload)
}

// assertQuadrants erwartet genau diese gemerkten Plätze (Titel je Quadrant) und prüft, was für eine Matrix immer gilt.
func (env m2Env) assertQuadrants(t *testing.T, when, matrix string, want places) {
	t.Helper()

	env.assertMatrixSound(t, when, matrix)
	got := places{}
	for _, card := range env.matrixCards(t, matrix) {
		got[str(card, "quadrant")] = append(got[str(card, "quadrant")], env.reload(t, str(card, "task")).GetString("title"))
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("Plätze %s: %v, erwartet %v", when, got, want)
	}
}

// assertMatrixSound: jede Task einmal, jede Stelle einmal, nur die vier Felder, nur Tasks dieses Project.
func (env m2Env) assertMatrixSound(t *testing.T, when, matrix string) {
	t.Helper()

	project := str(env.mustCall(t, http.MethodGet, testMatrices.recordsURL+"/"+matrix, env.tokenA, nil), "project")
	tasks, positions := map[string]bool{}, map[float64]bool{}
	for _, card := range env.matrixCards(t, matrix) {
		task, position := str(card, "task"), num(card, "position")
		if tasks[task] || positions[position] || !slices.Contains(testQuadrants, str(card, "quadrant")) ||
			env.reload(t, task).GetString("project") != project {
			t.Fatalf("%s: Task oder Stelle doppelt, falsches Feld oder fremdes Project: %v", when, card)
		}
		tasks[task], positions[position] = true, true
	}
}

// fillMatrix legt Tasks reihum in die vier Felder, für die gemeinsamen Prüfungen.
func fillMatrix(t *testing.T, env m2Env, tool, task string) {
	t.Helper()

	env.addToMatrix(t, tool, task, testQuadrants[len(env.matrixCards(t, tool))%len(testQuadrants)])
}

func TestNewMatrix(t *testing.T)                { checkNewTool(t, testMatrices) }
func TestRenameMatrix(t *testing.T)             { checkRenameTool(t, testMatrices) }
func TestMatrixOnlyForOwner(t *testing.T)       { checkToolAccess(t, testMatrices, fillMatrix) }
func TestDeleteMatrixAndUndo(t *testing.T)      { checkDeleteTool(t, testMatrices, fillMatrix) }
func TestDeletedMatrixIsCleanedUp(t *testing.T) { checkDeletedToolsAreCleanedUp(t, testMatrices) }
func TestProjectWithMatrix(t *testing.T)        { checkProjectWithTool(t, testMatrices, fillMatrix) }
func TestPlacesFollowTheTask(t *testing.T) {
	checkContentFollowsTheTask(t, testMatrices, fillMatrix)
}
func TestPlacesAfterAMoveUnderM9(t *testing.T) { checkMoveWhileOnM9(t, testMatrices, fillMatrix) }
func TestMatrixOnAnotherDevice(t *testing.T)   { checkOtherDevice(t, testMatrices, fillMatrix) }
func TestPlaceProtectsTheNextTask(t *testing.T) {
	checkProtectsTheNextTask(t, testMatrices, fillMatrix)
}

// Beliebig viele Matrizen je Project (Story 2). Eine Task darf auf jeder liegen, je Matrix einmal (Story 23).
func TestSeveralMatricesInOneProject(t *testing.T) {
	env := newM2Env(t)
	project := env.newProjectID(t, "Werkstatt einrichten")
	first, second := env.newTool(t, testMatrices, project, "Prioritäten"), env.newTool(t, testMatrices, project, "Prioritäten")
	task := env.newTaskIn(t, project, "Boden streichen")
	before := env.snapshot(t, task)

	env.addToMatrix(t, first, task, "do_first")
	env.addToMatrix(t, second, task, "maybe_never")
	env.assertToolRefuses(t, "zweite Card auf derselben Matrix", testMatrices, anyRefusal, http.MethodPost, matrixCardCallURL, env.tokenA,
		newMatrixCardCall(task, first, "plan", ""), task)
	env.moveOnMatrix(t, second, task, "plan")
	env.assertQuadrants(t, "erste Matrix", first, places{"do_first": {"Boden streichen"}})
	env.assertQuadrants(t, "zweite Matrix", second, places{"plan": {"Boden streichen"}})
	env.assertUntouched(t, "auf beiden Matrizen", before, task)
}

// Keine Aktion auf der Matrix ändert an der Task etwas (Story 21), egal in welchem Zustand sie ist.
func TestMatrixNeverTouchesTheTask(t *testing.T) {
	setClock(t, noon)
	env := newM2Env(t)
	project := env.newProjectID(t, "Werkstatt einrichten")
	matrix, board := env.newTool(t, testMatrices, project, "Prioritäten"), env.newBoard(t, project, "Umbau")
	blocker := env.newTaskIn(t, project, "Blocker")
	for title, state := range map[string]map[string]any{
		"verfügbar":                 {},
		"mit Stern und fällig":      {"today_mark": "today", "due_date": "2027-03-03"},
		"wartet":                    {"availability": "waiting"},
		"zurückgestellt und fällig": {"availability": "snoozed", "snooze_date": "2027-03-10", "due_date": "2027-03-20"},
		"blockiert":                 {},
	} {
		task, _ := env.newCard(t, board, "Doing", title)
		if len(state) > 0 {
			env.patch(t, task, state)
		}
		if title == "blockiert" {
			env.block(t, task, blocker)
		}
		before, boards := env.snapshot(t, task), env.boardState(t)
		card := env.addToMatrix(t, matrix, task, "maybe_never")
		for _, quadrant := range testQuadrants {
			env.moveOnMatrix(t, matrix, task, quadrant)
		}
		env.moveOnMatrix(t, matrix, task, "plan", "")
		env.mustCall(t, http.MethodDelete, matrixCardsURL+"/"+card, env.tokenA, nil)
		env.assertUntouched(t, title, before, task)
		env.assertBoardsUnchanged(t, title, boards)
	}
}

func TestAddingToAMatrix(t *testing.T) {
	env := newM2Env(t)
	project := env.newProjectID(t, "Werkstatt einrichten")
	matrix := env.newTool(t, testMatrices, project, "Prioritäten")
	paint, shelves := env.newTaskIn(t, project, "Boden streichen"), env.newTaskIn(t, project, "Regale aussuchen")
	measure := env.newTaskIn(t, project, "Grundriss ausmessen")

	call := newMatrixCardCall(paint, matrix, "plan", "")
	env.matrixCall(t, matrix, paint, matrixCardCallURL, call)
	card := env.matrixCards(t, matrix)[0]
	for key, want := range map[string]any{"id": call["id"], "owner": env.userA.Id, "matrix": matrix, "task": paint, "quadrant": "plan"} {
		if card[key] != want {
			t.Fatalf("Card: %s = %v, erwartet %v", key, card[key], want)
		}
	}
	// Ohne Angabe ans Ende, sonst direkt vor eine andere Card.
	env.addToMatrix(t, matrix, shelves, "plan")
	env.matrixCall(t, matrix, measure, matrixCardCallURL, newMatrixCardCall(measure, matrix, "plan", env.matrixCardID(t, matrix, shelves)))
	env.assertQuadrants(t, "nach dem Hinzufügen", matrix, places{"plan": {"Boden streichen", "Grundriss ausmessen", "Regale aussuchen"}})
}

// Eine Task ohne Project kommt mit der Card ins Project, wie am Board: beides zusammen oder nichts davon.
func TestAddingToAMatrixBringsTheTaskIntoTheProject(t *testing.T) {
	env := newM2Env(t)
	project := env.newProjectID(t, "Werkstatt einrichten")
	matrix := env.newTool(t, testMatrices, project, "Prioritäten")
	task := env.newTaskIn(t, "", "Farbreste zum Recyclinghof bringen")
	env.patch(t, task, map[string]any{"area": "personal"})
	before, state := env.snapshot(t, task), env.toolState(t, testMatrices)

	for table, event := range map[string]string{"matrix_cards": "INSERT", "tasks": "UPDATE"} {
		repair := env.breakWrites(t, event, table)
		status, _ := env.call(t, http.MethodPost, matrixCardCallURL, env.tokenA, newMatrixCardCall(task, matrix, "plan", ""))
		repair()
		if isSuccess(status) {
			t.Fatalf("Hinzufügen trotz Fehler an %s gelungen", table)
		}
		env.assertToolsUnchanged(t, "nach dem Fehler", testMatrices, state)
		env.assertUntouched(t, "nach dem Fehler", before, task)
	}

	env.addToMatrix(t, matrix, task, "plan")
	want := maps.Clone(before[task])
	maps.Copy(want, map[string]any{"project": project, "area": "side_projects"})
	got := env.get(t, task)
	for _, record := range []map[string]any{got, want} {
		delete(record, "updated")
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("Hinzufügen hat mehr geändert als das Project:\n%v\nerwartet\n%v", got, want)
	}
}

func TestMatrixRefusesInvalidCards(t *testing.T) {
	env := newM2Env(t)
	project := env.newProjectID(t, "Werkstatt einrichten")
	matrix := env.newTool(t, testMatrices, project, "Prioritäten")
	task := env.newTaskIn(t, project, "Boden streichen")
	elsewhere := env.newTaskIn(t, env.newProjectID(t, "Homelab"), "Netzwerkplan zeichnen")
	trashed, done := env.newTaskIn(t, project, "im Trash"), env.newTaskIn(t, project, "erledigt")
	env.patch(t, trashed, map[string]any{"deleted_at": appSuppliedTime})
	env.patch(t, done, map[string]any{"status": "done"})
	foreign := env.plant(t, env.userB, map[string]any{"inbox_at": longAgo})
	gone := env.newTool(t, testMatrices, project, "gelöscht")
	env.deleteTool(t, testMatrices, gone)

	tasks := []string{task, elsewhere, trashed, done}
	for why, call := range map[string]map[string]any{
		"Task eines anderen Project": newMatrixCardCall(elsewhere, matrix, "plan", ""),
		"unbekannte Task":            newMatrixCardCall("gibtesnicht0000", matrix, "plan", ""),
		"ohne Task":                  newMatrixCardCall("", matrix, "plan", ""),
		"Task im Trash":              newMatrixCardCall(trashed, matrix, "plan", ""),
		"erledigte Task":             newMatrixCardCall(done, matrix, "plan", ""),
		"fremde Task":                newMatrixCardCall(foreign.Id, matrix, "plan", ""),
		"unbekannte Matrix":          newMatrixCardCall(task, "gibtesnicht0000", "plan", ""),
		"gelöschte Matrix":           newMatrixCardCall(task, gone, "plan", ""),
		"ohne Feld":                  newMatrixCardCall(task, matrix, "", ""),
		"unbekanntes Feld":           newMatrixCardCall(task, matrix, "Plan", ""),
	} {
		env.assertToolRefuses(t, why, testMatrices, anyRefusal, http.MethodPost, matrixCardCallURL, env.tokenA, call, tasks...)
	}
	if env.reload(t, foreign.Id).GetString("project") != "" {
		t.Fatal("die fremde Task ist ins Project gekommen")
	}
	withoutID := newMatrixCardCall(task, matrix, "plan", "")
	withoutID["id"] = ""
	env.assertToolRefuses(t, "ohne id", testMatrices, anyRefusal, http.MethodPost, matrixCardCallURL, env.tokenA, withoutID, tasks...)
	env.assertToolRefuses(t, "am Aufruf vorbei", testMatrices, anyRefusal, http.MethodPost, matrixCardsURL, env.tokenA, map[string]any{
		"owner": env.userA.Id, "matrix": matrix, "task": task, "quadrant": "plan", "position": 1,
	}, tasks...)

	id := env.addToMatrix(t, matrix, task, "plan")
	for _, change := range []map[string]any{{"quadrant": "do_first"}, {"task": elsewhere}, {"position": 7}, {"owner": env.userB.Id}} {
		env.assertToolRefuses(t, "Card direkt ändern", testMatrices, anyRefusal, http.MethodPatch, matrixCardsURL+"/"+id, env.tokenA, change, tasks...)
	}
	move := matrixCardCallURL + "/" + id + "/move"
	for why, payload := range map[string]map[string]any{"ohne Feld": {}, "unbekanntes Feld": {"quadrant": "done"}} {
		env.assertToolRefuses(t, "verschieben "+why, testMatrices, anyRefusal, http.MethodPost, move, env.tokenA, payload, tasks...)
	}
	env.assertToolRefuses(t, "anonym verschieben", testMatrices, http.StatusUnauthorized, http.MethodPost, move, "", map[string]any{"quadrant": "plan"}, tasks...)
	env.assertToolRefuses(t, "fremde Card verschieben", testMatrices, http.StatusNotFound, http.MethodPost, move, env.tokenB, map[string]any{"quadrant": "plan"}, tasks...)
	env.assertToolRefuses(t, "B legt die Task von A hin", testMatrices, anyRefusal, http.MethodPost, matrixCardCallURL, env.tokenB, newMatrixCardCall(task, matrix, "plan", ""), tasks...)

	env.patch(t, task, map[string]any{"deleted_at": appSuppliedTime})
	env.assertToolRefuses(t, "Task im Trash verschieben", testMatrices, anyRefusal, http.MethodPost, move, env.tokenA, map[string]any{"quadrant": "do_first"}, tasks...)
}

func TestMovingOnAMatrix(t *testing.T) {
	env := newM2Env(t)
	project := env.newProjectID(t, "Werkstatt einrichten")
	matrix := env.newTool(t, testMatrices, project, "Prioritäten")
	tasks := map[string]string{}
	for _, title := range []string{"A", "B", "C", "D"} {
		tasks[title] = env.newTaskIn(t, project, title)
		env.addToMatrix(t, matrix, tasks[title], "plan")
	}
	for _, step := range []struct {
		name, title, quadrant string
		before                []string // Titel der Card, vor die sie soll; "" = ans Ende; keiner = wie im Menü
		want                  places
	}{
		{"im Menü in ein leeres Feld", "B", "do_first", nil, places{"do_first": {"B"}, "plan": {"A", "C", "D"}}},
		{"im Menü ans Ende", "A", "do_first", nil, places{"do_first": {"B", "A"}, "plan": {"C", "D"}}},
		{"im Menü ins eigene Feld: nichts", "C", "plan", nil, places{"do_first": {"B", "A"}, "plan": {"C", "D"}}},
		{"innerhalb nach oben", "D", "plan", []string{"C"}, places{"do_first": {"B", "A"}, "plan": {"D", "C"}}},
		{"innerhalb ans Ende", "D", "plan", []string{""}, places{"do_first": {"B", "A"}, "plan": {"C", "D"}}},
		{"in ein anderes Feld vor eine Card", "D", "do_first", []string{"A"}, places{"do_first": {"B", "D", "A"}, "plan": {"C"}}},
		{"vor sich selbst: nichts", "D", "do_first", []string{"D"}, places{"do_first": {"B", "D", "A"}, "plan": {"C"}}},
	} {
		var before []string
		for _, title := range step.before {
			id := ""
			if title != "" {
				id = env.matrixCardID(t, matrix, tasks[title])
			}
			before = append(before, id)
		}
		env.moveOnMatrix(t, matrix, tasks[step.title], step.quadrant, before...)
		env.assertQuadrants(t, step.name, matrix, step.want)
		// Zweimal senden ergibt dasselbe wie einmal.
		state := env.toolState(t, testMatrices)
		env.moveOnMatrix(t, matrix, tasks[step.title], step.quadrant, before...)
		env.assertToolsUnchanged(t, step.name+", zweimal gesendet", testMatrices, state)
	}
	// Die genannte Card ist inzwischen weg: ans Ende.
	env.moveOnMatrix(t, matrix, tasks["C"], "do_first", "gibtesnicht0000")
	env.assertQuadrants(t, "vor eine Card, die es nicht gibt", matrix, places{"do_first": {"B", "D", "A", "C"}})
}

// Eine erledigte Task ist auf der Matrix nicht zu sehen (das leitet die App ab, web/src/lib/matrix.test.ts). Gemerkt
// bleibt ihr Platz zwischen den anderen, auch wenn diese sich inzwischen bewegen (Story 22).
func TestReopenedTaskReturnsToItsPlace(t *testing.T) {
	env := newM2Env(t)
	project := env.newProjectID(t, "Werkstatt einrichten")
	matrix := env.newTool(t, testMatrices, project, "Prioritäten")
	tasks := map[string]string{}
	for _, title := range []string{"A", "B", "C"} {
		tasks[title] = env.newTaskIn(t, project, title)
		env.addToMatrix(t, matrix, tasks[title], "plan")
	}
	env.patch(t, tasks["B"], map[string]any{"status": "done"})
	env.moveOnMatrix(t, matrix, tasks["A"], "plan", "")
	env.patch(t, tasks["B"], map[string]any{"status": "open"})
	env.assertQuadrants(t, "nach Reopen", matrix, places{"plan": {"B", "C", "A"}})

	// Wird sie auf einem Gerät erledigt, während ein anderes sie zieht, merkt sich die Card das neue Feld.
	env.patch(t, tasks["B"], map[string]any{"status": "done"})
	before := env.snapshot(t, tasks["B"])
	env.moveOnMatrix(t, matrix, tasks["B"], "do_first")
	env.assertUntouched(t, "erledigt und verschoben", before, tasks["B"])
	env.assertQuadrants(t, "erledigt und verschoben", matrix, places{"do_first": {"B"}, "plan": {"C", "A"}})
}

// Kommt die erste Antwort nicht an, sendet die App dieselbe Card noch einmal (ADR 0002).
func TestSendingAMatrixCardTwiceEqualsOnce(t *testing.T) {
	env := newM2Env(t)
	project := env.newProjectID(t, "Werkstatt einrichten")
	matrix := env.newTool(t, testMatrices, project, "Prioritäten")
	task, other := env.newTaskIn(t, "", "Boden streichen"), env.newTaskIn(t, project, "Regale aussuchen")
	call := newMatrixCardCall(task, matrix, "plan", "")
	env.matrixCall(t, matrix, task, matrixCardCallURL, call)
	assertOnce := func(when string) {
		t.Helper()
		state, before := env.toolState(t, testMatrices), env.snapshot(t, task)
		env.matrixCall(t, matrix, task, matrixCardCallURL, call)
		env.assertToolsUnchanged(t, when, testMatrices, state)
		env.assertUntouched(t, when, before, task)
	}
	assertOnce("nach zweimal Senden")
	env.moveOnMatrix(t, matrix, task, "do_first")
	assertOnce("nach später Wiederholung")
	env.patch(t, task, map[string]any{"status": "done"})
	assertOnce("inzwischen erledigt")

	taken := newMatrixCardCall(other, matrix, "plan", "")
	taken["id"] = call["id"]
	env.assertToolRefuses(t, "vergebene id mit anderer Task", testMatrices, anyRefusal, http.MethodPost, matrixCardCallURL, env.tokenA, taken, task, other)
}

// Remove from matrix und Undo. Mit restoreOnly lehnt der Server ab, wenn das die Task ändern würde.
func TestRemovingAMatrixCardAndUndo(t *testing.T) {
	env := newM2Env(t)
	project, other := env.newProjectID(t, "Werkstatt einrichten"), env.newProjectID(t, "Homelab")
	matrix := env.newTool(t, testMatrices, project, "Prioritäten")
	tasks := map[string]string{}
	for _, title := range []string{"A", "B", "C"} {
		tasks[title] = env.newTaskIn(t, project, title)
		env.addToMatrix(t, matrix, tasks[title], "plan")
	}
	order := field(env.matrixCards(t, matrix), "id")
	remove := func() map[string]any {
		t.Helper()
		env.mustCall(t, http.MethodDelete, matrixCardsURL+"/"+order[1], env.tokenA, nil)
		env.assertQuadrants(t, "nach Remove from matrix", matrix, places{"plan": {"A", "C"}})
		restore := newMatrixCardCall(tasks["B"], matrix, "plan", order[2])
		restore["id"], restore["restoreOnly"] = order[1], true
		return restore
	}
	for _, state := range []map[string]any{{"availability": "waiting"}, {"status": "done"}} {
		before := env.snapshot(t, tasks["B"])
		restore := remove()
		env.assertUntouched(t, "nach Remove from matrix", before, tasks["B"])
		// Was inzwischen mit der Task geschieht, hindert Undo nicht.
		env.patch(t, tasks["B"], state)
		before = env.snapshot(t, tasks["B"])
		env.matrixCall(t, matrix, tasks["B"], matrixCardCallURL, restore)
		env.assertUntouched(t, "nach Undo", before, tasks["B"])
		if got := field(env.matrixCards(t, matrix), "id"); !slices.Equal(got, order) {
			t.Fatalf("Reihenfolge nach Undo: %v, erwartet %v", got, order)
		}
	}
	restore := remove()
	for _, destination := range []string{"", other} {
		env.patch(t, tasks["B"], map[string]any{"project": destination})
		env.assertToolRefuses(t, "Undo nach einem Umzug", testMatrices, anyRefusal, http.MethodPost, matrixCardCallURL, env.tokenA, restore, tasks["B"])
	}
	env.patch(t, tasks["B"], map[string]any{"project": project, "deleted_at": appSuppliedTime})
	env.assertToolRefuses(t, "Undo für eine Task im Trash", testMatrices, anyRefusal, http.MethodPost, matrixCardCallURL, env.tokenA, restore, tasks["B"])
}

// Zwei Geräte gleichzeitig: Nichts liegt doppelt, nichts geht verloren.
func TestSimultaneousChangesOnAMatrix(t *testing.T) {
	for range 5 {
		env := newM2Env(t)
		project, other := env.newProjectID(t, "Werkstatt einrichten"), env.newProjectID(t, "Homelab")
		matrix := env.newTool(t, testMatrices, project, "Prioritäten")
		var tasks, cards []string
		for _, title := range []string{"A", "B", "C"} {
			tasks = append(tasks, env.newTaskIn(t, project, title))
			cards = append(cards, env.addToMatrix(t, matrix, tasks[len(tasks)-1], "plan"))
		}
		added, leaving := env.newTaskIn(t, project, "kommt zweimal dazu"), env.newTaskIn(t, project, "zieht dabei um")
		twice := newToolCall(project, "zweimal angelegt")
		statuses := env.simultaneously(t,
			request{http.MethodPost, matrixCardCallURL + "/" + cards[1] + "/move", map[string]any{"quadrant": "plan", "before": cards[0]}},
			request{http.MethodPost, matrixCardCallURL + "/" + cards[2] + "/move", map[string]any{"quadrant": "plan", "before": cards[0]}},
			request{http.MethodPost, testMatrices.callURL, twice},
			request{http.MethodPost, testMatrices.callURL, twice},
			request{http.MethodPost, matrixCardCallURL, newMatrixCardCall(added, matrix, "plan", "")},
			request{http.MethodPost, matrixCardCallURL, newMatrixCardCall(added, matrix, "do_first", "")},
			request{http.MethodPost, matrixCardCallURL, newMatrixCardCall(leaving, matrix, "do_first", "")},
			request{http.MethodPatch, tasksURL + "/" + leaving, map[string]any{"project": other}},
		)
		for i, status := range statuses {
			// Scheitern darf nur, was das andere Gerät gerade überholt hat, und zwar als Absage.
			if !isSuccess(status) && (status >= 500 || i < 4 || i == 7) {
				t.Fatalf("Antworten %v", statuses)
			}
		}
		if isSuccess(statuses[4]) == isSuccess(statuses[5]) {
			t.Fatalf("dieselbe Task zweimal hinzugefügt: %v, erwartet genau einen Erfolg", statuses[4:6])
		}
		env.assertMatrixSound(t, "nach gleichzeitigen Änderungen", matrix)
		got := field(env.matrixCards(t, matrix), "task")
		if len(got) != 4 || !slices.Contains(got, added) || slices.Contains(got, leaving) {
			t.Fatalf("Tasks auf der Matrix: %v", got)
		}
		if n := len(env.toolState(t, testMatrices)[testMatrices.recordsURL]); n != 2 {
			t.Fatalf("%d Matrizen, erwartet 2", n)
		}
	}
}

// Der Wechsel auf die Matrix legt nur zwei leere Collections an. Alles Vorhandene bleibt in jedem Feld gleich, und keine
// vorhandene Collection bekommt ein Feld dazu (ADR 0008).
func TestMigrationToMatrixPreservesM9Data(t *testing.T) {
	checkMigrationKeepsM9Data(t, 8, "matrices", "matrix_cards")
}
