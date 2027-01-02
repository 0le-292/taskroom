package main

import (
	"bytes"
	"maps"
	"net/http"
	"testing"
	"time"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/core"
)

// Beispieldaten für die Abnahme (Issue M1.3) gegen eine echte, frisch migrierte Testdatenbank.
// Geprüft wird der Befehl so, wie ihn der Betreiber per "docker exec" aufruft.

// runSample führt "taskroom sample <args>" aus und liefert Ausgabe und Fehler.
func runSample(t *testing.T, app core.App, args ...string) (string, error) {
	t.Helper()

	var out bytes.Buffer
	cmd := newSampleCommand(app)
	cmd.SetArgs(args)
	cmd.SetOut(&out)
	cmd.SetErr(&out)
	err := cmd.Execute()
	return out.String(), err
}

// tasksOf liefert alle Tasks eines Nutzers, auch erledigte und solche im Trash.
func tasksOf(t *testing.T, app core.App, owner *core.Record) []*core.Record {
	t.Helper()

	records, err := app.FindAllRecords("tasks")
	if err != nil {
		t.Fatalf("Tasks lesen: %v", err)
	}
	var own []*core.Record
	for _, r := range records {
		if r.GetString("owner") == owner.Id {
			own = append(own, r)
		}
	}
	return own
}

// lists zählt die Tasks eines Nutzers je Ort: Inbox (offen), Done list, Trash.
func lists(records []*core.Record) (open, done, trash int) {
	for _, r := range records {
		switch {
		case !r.GetDateTime("deleted_at").IsZero():
			trash++
		case r.GetString("status") == "done":
			done++
		case r.GetString("availability") == "available":
			open++
		}
	}
	return open, done, trash
}

func TestSampleAddFillsInboxDoneListAndTrash(t *testing.T) {
	app := newMigratedApp(t)
	user := createUser(t, app, "nutzer@example.test")
	before := time.Now()

	if out, err := runSample(t, app, "add", "nutzer@example.test"); err != nil {
		t.Fatalf("sample add: %v (%s)", err, out)
	}
	after := time.Now()

	records := tasksOf(t, app, user)
	open, done, trash := lists(records)
	if open < 3 || done < 1 || trash < 1 {
		t.Fatalf("Inbox %d, Done list %d, Trash %d; erwartet mind. 3, 1, 1", open, done, trash)
	}
	areas := map[string]bool{}
	inboxAreas := map[string]bool{}
	waiting, snoozed, olderDone := 0, 0, 0
	for _, r := range records {
		if r.GetString("status") == "done" {
			completed := r.GetDateTime("completed_at")
			if completed.IsZero() {
				t.Fatalf("Erledigte Beispiel-Task %q ohne completed_at", r.GetString("title"))
			}
			if r.GetDateTime("deleted_at").IsZero() && completed.Time().Before(before.Add(-7*24*time.Hour)) {
				olderDone++
			}
		}
		if id := r.GetString("project"); id != "" {
			project, err := app.FindRecordById("projects", id)
			if err != nil || project.GetString("owner") != user.Id || project.GetString("area") != r.GetString("area") {
				t.Fatalf("falsche Zuordnung für %q: %v", r.GetString("title"), err)
			}
			areas[r.GetString("area")] = true
		}
		switch r.GetString("availability") {
		case "available":
			if r.GetString("status") == "open" && r.GetDateTime("deleted_at").IsZero() {
				inboxAreas[r.GetString("area")] = true
			}
			continue
		case "waiting":
			waiting++
		case "snoozed":
			snoozed++
			if r.GetString("title") == "Lampen anbringen" {
				break // follows its period, see TestSampleTimeline
			}
			firstTomorrow := before.In(berlin).AddDate(0, 0, 1).Format(time.DateOnly)
			lastTomorrow := after.In(berlin).AddDate(0, 0, 1).Format(time.DateOnly)
			if date := r.GetString("snooze_date"); date != firstTomorrow && date != lastTomorrow {
				t.Fatalf("Rückkehrtag %q, erwartet morgen (%s bis %s)", date, firstTomorrow, lastTomorrow)
			}
		default:
			t.Fatalf("unbekannte Availability bei %q", r.GetString("title"))
		}
		if r.GetString("status") != "open" || !r.GetDateTime("deleted_at").IsZero() {
			t.Fatalf("Beispiel %q fehlt in Waiting oder Snoozed", r.GetString("title"))
		}
	}
	if waiting == 0 || snoozed == 0 || !areas["work"] || !areas["personal"] || !areas["side_projects"] {
		t.Fatalf("Waiting %d, Snoozed %d, Areas %v", waiting, snoozed, areas)
	}
	if olderDone != 1 {
		t.Fatalf("%d vor mehr als sieben Tagen erledigte Beispiele, erwartet genau eins", olderDone)
	}
	for _, area := range []string{"work", "personal", "side_projects"} {
		if !inboxAreas[area] {
			t.Errorf("Für %s fehlt ein Beispiel in der Inbox", area)
		}
	}
	for n := range 8 {
		task, err := app.FindRecordById("tasks", sampleID(user.Id, n))
		if err != nil || task.GetString("availability") != "available" {
			t.Fatalf("M1-Beispiel %d fehlt oder ist nicht verfügbar: %v", n, err)
		}
	}
}

func TestSampleAddTwiceCreatesNoDuplicates(t *testing.T) {
	app := newMigratedApp(t)
	user := createUser(t, app, "nutzer@example.test")

	if _, err := runSample(t, app, "add", "nutzer@example.test"); err != nil {
		t.Fatalf("erstes sample add: %v", err)
	}
	first := len(tasksOf(t, app, user))

	if out, err := runSample(t, app, "add", "nutzer@example.test"); err != nil {
		t.Fatalf("zweites sample add: %v (%s)", err, out)
	}
	if again := len(tasksOf(t, app, user)); again != first {
		t.Fatalf("nach zweitem add %d Tasks, vorher %d", again, first)
	}
}

// Das Entfernen trifft nur Beispiel-Tasks: eigene Tasks des Nutzers (auch im Trash und auch
// mit einem Titel, der wie ein Beispiel klingt) und Tasks anderer Nutzer bleiben.
func TestSampleRemoveDeletesOnlySampleTasks(t *testing.T) {
	app := newMigratedApp(t)
	user := createUser(t, app, "nutzer@example.test")
	other := createUser(t, app, "andere@example.test")

	own := createTask(t, app, user, "Wocheneinkauf erledigen")
	ownTrashed := createTask(t, app, user, "Steuer abgeben")
	ownTrashed.Set("deleted_at", "2026-12-01 10:00:00.000Z")
	if err := app.Save(ownTrashed); err != nil {
		t.Fatalf("eigene Task in den Trash: %v", err)
	}
	foreign := createTask(t, app, other, "Fremde Task")

	if _, err := runSample(t, app, "add", "nutzer@example.test"); err != nil {
		t.Fatalf("sample add: %v", err)
	}
	if _, err := runSample(t, app, "add", "andere@example.test"); err != nil {
		t.Fatalf("sample add für andere: %v", err)
	}

	// Der Nutzer benennt eine Beispiel-Task während der Abnahme um: sie bleibt ein Beispiel.
	for _, r := range tasksOf(t, app, user) {
		if r.Id != own.Id && r.Id != ownTrashed.Id {
			r.Set("title", "Umbenannt bei der Abnahme")
			if err := app.Save(r); err != nil {
				t.Fatalf("umbenennen: %v", err)
			}
			break
		}
	}

	if out, err := runSample(t, app, "remove", "nutzer@example.test"); err != nil {
		t.Fatalf("sample remove: %v (%s)", err, out)
	}

	left := tasksOf(t, app, user)
	if len(left) != 2 {
		titles := []string{}
		for _, r := range left {
			titles = append(titles, r.GetString("title"))
		}
		t.Fatalf("nach remove %d Tasks %v, erwartet genau die zwei eigenen", len(left), titles)
	}
	for _, r := range left {
		if r.Id != own.Id && r.Id != ownTrashed.Id {
			t.Fatalf("unerwartete Task %q übrig", r.GetString("title"))
		}
	}

	// Beim anderen Nutzer ist alles noch da: die eigene Task und seine Beispiele.
	otherTasks := tasksOf(t, app, other)
	if len(otherTasks) < 2 {
		t.Fatalf("beim anderen Nutzer nur %d Tasks übrig", len(otherTasks))
	}
	if _, err := app.FindRecordById("tasks", foreign.Id); err != nil {
		t.Fatalf("fremde Task fehlt: %v", err)
	}
}

func TestSampleUnknownEmailChangesNothing(t *testing.T) {
	app := newMigratedApp(t)
	createUser(t, app, "nutzer@example.test")

	for _, action := range []string{"add", "remove"} {
		if _, err := runSample(t, app, action, "falsch@example.test"); err == nil {
			t.Fatalf("sample %s mit unbekannter Adresse ohne Fehler", action)
		}
	}
	if n, _ := app.CountRecords("tasks"); n != 0 {
		t.Fatalf("%d Tasks angelegt, erwartet keine", n)
	}
	if _, err := runSample(t, app, "add"); err == nil {
		t.Fatal("sample add ohne Adresse ohne Fehler")
	}
}

func TestSampleRemoveKeepsProjectWithOwnTask(t *testing.T) {
	env := newM2Env(t)
	for range 2 {
		if _, err := addSampleTasks(env.app, env.userA); err != nil {
			t.Fatal(err)
		}
	}
	projects, err := env.app.FindAllRecords("projects")
	if err != nil || len(projects) != 4 {
		t.Fatalf("erwartet vier Beispielprojekte, erhalten %d: %v", len(projects), err)
	}
	id := projects[0].Id
	task := str(env.newTask(t, "Eigene Aufgabe"), "id")
	env.patch(t, task, map[string]any{"project": id})
	if _, err := removeSampleTasks(env.app, env.userA); err != nil {
		t.Fatal(err)
	}
	left, err := env.app.FindAllRecords("projects")
	if err != nil || len(left) != 1 || left[0].Id != id || str(env.get(t, task), "project") != id {
		t.Fatalf("erwartet nur das weiter genutzte Beispielprojekt: %v", err)
	}
}

func TestSampleTaskContent(t *testing.T) {
	avoidBerlinMidnight(t)
	env := newM2Env(t)
	for range 2 {
		if _, err := addSampleTasks(env.app, env.userA); err != nil {
			t.Fatal(err)
		}
	}

	var moving, shopping string
	for _, task := range tasksOf(t, env.app, env.userA) {
		switch task.GetString("title") {
		case "Umzug planen":
			moving = task.Id
		case "Wocheneinkauf erledigen":
			shopping = task.Id
		}
	}
	if moving == "" || shopping == "" {
		t.Fatal("Beispiel für große oder einfache Task fehlt")
	}
	if got := env.contentOf(t, shopping); got.note != "" || got.dueDate != "" || len(got.items)+len(got.updates) != 0 {
		t.Fatalf("Wocheneinkauf mit Zusatzinhalt: %+v", got)
	}
	got := env.contentOf(t, moving)
	if got.note == "" || got.dueDate != berlinDay(1) || len(got.items) != 3 || len(got.updates) != 1 {
		t.Fatalf("Umzug nach zweimaligem Anlegen: %+v", got)
	}
	done := 0
	for _, item := range env.checklist(t, moving) {
		if flag(item, "done") {
			done++
		}
	}
	if done != 1 {
		t.Fatalf("%d abgehakte Punkte, erwartet einer", done)
	}
	if _, err := removeSampleTasks(env.app, env.userA); err != nil {
		t.Fatal(err)
	}
	if env.count(t, "checklist_items") != 0 || env.count(t, "progress_updates") != 0 {
		t.Fatal("Inhalt nach Entfernen der Beispiele übrig")
	}
}

func TestSampleWorkshop(t *testing.T) {
	env := newM2Env(t)
	for range 2 {
		if _, err := addSampleTasks(env.app, env.userA); err != nil {
			t.Fatal(err)
		}
	}

	project, err := env.app.FindFirstRecordByData("projects", "name", "Werkstatt einrichten")
	if err != nil || project.GetString("area") != "side_projects" {
		t.Fatalf("Werkstatt fehlt in Side projects: %v", err)
	}
	steps := map[string]string{}
	for _, task := range tasksOf(t, env.app, env.userA) {
		if task.GetString("project") != project.Id {
			continue
		}
		title := task.GetString("title")
		steps[title] = task.Id
		want := "available"
		switch title {
		case "Zusage vom Elektriker":
			want = "waiting"
		case "Lampen anbringen":
			want = "snoozed"
		}
		if task.GetString("availability") != want || !isOpen(task) {
			t.Fatalf("Werkstattschritt %q ist nicht offen und %s", title, want)
		}
	}
	if len(steps) != 9 || steps["Inventarliste schreiben"] == "" || env.count(t, "blockers") != 6 {
		t.Fatalf("erwartet neun Schritte und sechs Verbindungen, erhalten %v", steps)
	}
	for _, pair := range [][2]string{
		{"Regale aussuchen", "Grundriss ausmessen"},
		{"Regale aufbauen", "Regale aussuchen"},
		{"Regale aufbauen", "Boden streichen"},
		{"Steckdosen prüfen", "Zusage vom Elektriker"},
		{"Werkbank aufstellen", "Regale aufbauen"},
		{"Werkbank aufstellen", "Steckdosen prüfen"},
	} {
		if _, err := env.app.FindFirstRecordByFilter("blockers", "task = {:task} && blocker = {:blocker}",
			dbx.Params{"task": steps[pair[0]], "blocker": steps[pair[1]]}); err != nil {
			t.Fatalf("Verbindung %v fehlt: %v", pair, err)
		}
	}
	if _, err := removeSampleTasks(env.app, env.userA); err != nil || env.count(t, "blockers") != 0 {
		t.Fatalf("Werkstatt nicht vollständig entfernt: %v", err)
	}
}

// Die Zeile einer blockierten Task nennt den Blocker, dessen Verbindung zuerst angelegt wurde. Zwei
// Beispiele aus derselben Millisekunde ließen das den Zufall entscheiden.
func TestSampleBlockersKeepTheirOrder(t *testing.T) {
	env := newM2Env(t)
	if _, err := addSampleTasks(env.app, env.userA); err != nil {
		t.Fatal(err)
	}
	pairs, err := env.app.FindRecordsByFilter("blockers", "", "@rowid", 0, 0)
	if err != nil || len(pairs) != 6 {
		t.Fatalf("erwartet sechs Verbindungen, erhalten %d: %v", len(pairs), err)
	}
	for i, pair := range pairs[1:] {
		if previous := pairs[i].GetDateTime("created"); !pair.GetDateTime("created").After(previous) {
			t.Fatalf("Verbindung %d angelegt um %s, die davor um %s", i+2, pair.GetDateTime("created"), previous)
		}
	}
}

func TestSampleBoard(t *testing.T) {
	env := newM2Env(t)
	for range 2 {
		if _, err := addSampleTasks(env.app, env.userA); err != nil {
			t.Fatal(err)
		}
	}
	board, err := env.app.FindFirstRecordByData("boards", "name", "Umbau")
	if err != nil {
		t.Fatal(err)
	}
	workshop := sampleProjectID(env.userA.Id, "workshop")
	if board.GetString("project") != workshop || env.count(t, "boards") != 1 || env.count(t, "cards") != 8 {
		t.Fatal("expected one workshop board with eight cards")
	}
	sample := testBoard{id: board.Id, project: workshop}
	env.assertColumns(t, "sample", sample, "To do", "Doing", "Review", "Waiting", "Done")
	env.assertPlaces(t, "sample", sample, places{
		"To do":  {"Grundriss ausmessen", "Zusage vom Elektriker", "Regale aussuchen", "Regale aufbauen", "Steckdosen prüfen", "Werkbank aufstellen"},
		"Doing":  {"Boden streichen"},
		"Review": {"Inventarliste schreiben"},
	})
	if _, err := removeSampleTasks(env.app, env.userA); err != nil {
		t.Fatal(err)
	}
	for _, collection := range []string{"boards", "columns", "cards"} {
		if env.count(t, collection) != 0 {
			t.Errorf("%s still present", collection)
		}
	}
}

func TestSampleRemoveKeepsUserBoards(t *testing.T) {
	env := newM2Env(t)
	if _, err := addSampleTasks(env.app, env.userA); err != nil {
		t.Fatal(err)
	}
	board := env.newBoard(t, sampleProjectID(env.userA.Id, "workshop"), "Umbau")
	if _, err := removeSampleTasks(env.app, env.userA); err != nil {
		t.Fatal(err)
	}
	env.assertColumns(t, "after sample remove", board, "To do", "Doing", "Done")
	if env.count(t, "boards") != 1 {
		t.Fatal("only the user's board should remain")
	}
}

func TestSampleBoardForExistingWorkshop(t *testing.T) {
	env := newM2Env(t)
	if _, err := addSampleTasks(env.app, env.userA); err != nil {
		t.Fatal(err)
	}
	// M5 has the workshop tasks but no board. Two tasks are no longer eligible.
	board, err := env.app.FindFirstRecordByData("boards", "name", "Umbau")
	if err != nil {
		t.Fatal(err)
	}
	if err := env.app.Delete(board); err != nil {
		t.Fatal(err)
	}
	for title, changes := range map[string]map[string]any{
		"Grundriss ausmessen": {"project": ""},
		"Regale aussuchen":    {"deleted_at": appSuppliedTime},
	} {
		task, err := env.app.FindFirstRecordByData("tasks", "title", title)
		if err != nil {
			t.Fatal(err)
		}
		env.patch(t, task.Id, changes)
	}
	if _, err := addSampleTasks(env.app, env.userA); err != nil {
		t.Fatal(err)
	}
	if env.count(t, "boards") != 1 || env.count(t, "cards") != 6 {
		t.Fatal("expected a board for the six remaining workshop tasks")
	}
	card := env.cardsOf(t, testBoard{id: board.Id})[0]
	env.mustCall(t, http.MethodDelete, cardsURL+"/"+str(card, "id"), env.tokenA, nil)
	before := env.boardState(t)
	if _, err := addSampleTasks(env.app, env.userA); err != nil {
		t.Fatal(err)
	}
	env.assertBoardsUnchanged(t, "after sample add", before)
}

func TestSampleRemoveKeepsBoardWithUserContent(t *testing.T) {
	for _, content := range []string{"column", "card"} {
		t.Run(content, func(t *testing.T) {
			env := newM2Env(t)
			if _, err := addSampleTasks(env.app, env.userA); err != nil {
				t.Fatal(err)
			}
			board := testBoard{
				id: sampleID(env.userA.Id+":board", 0), project: sampleProjectID(env.userA.Id, "workshop"),
				columns: map[string]string{"To do": sampleID(env.userA.Id+":column", 0)},
			}
			if content == "column" {
				env.newColumn(t, board, "Planung", "")
			} else {
				env.newCard(t, board, "To do", "Eigene Aufgabe")
			}
			if _, err := removeSampleTasks(env.app, env.userA); err != nil {
				t.Fatal(err)
			}
			if content == "column" {
				env.assertColumns(t, "after sample remove", board, "To do", "Doing", "Review", "Waiting", "Planung", "Done")
			} else {
				env.assertPlaces(t, "after sample remove", board, places{"To do": {"Eigene Aufgabe"}})
			}
		})
	}
}

func TestSampleMatrix(t *testing.T) {
	env := newM2Env(t)
	for range 2 {
		if _, err := addSampleTasks(env.app, env.userA); err != nil {
			t.Fatal(err)
		}
	}
	workshop := sampleProjectID(env.userA.Id, "workshop")
	matrix := sampleID(env.userA.Id+":matrix", 0)
	env.assertQuadrants(t, "sample", matrix, places{
		"do_first":    {"Grundriss ausmessen", "Boden streichen"},
		"plan":        {"Regale aussuchen", "Regale aufbauen"},
		"squeeze_in":  {"Inventarliste schreiben"},
		"maybe_never": {"Werkbank aufstellen"},
	})
	own := env.newTool(t, testMatrices, workshop, "Prioritäten")
	if _, err := removeSampleTasks(env.app, env.userA); err != nil {
		t.Fatal(err)
	}
	if env.count(t, "matrices") != 1 || env.count(t, "matrix_cards") != 0 {
		t.Fatal("expected only the user's own matrix")
	}
	env.assertQuadrants(t, "after removal", own, places{})
}

// The sample timeline shows something running, something ahead and a task that stays Snoozed until it starts.
func TestSampleTimeline(t *testing.T) {
	setBerlinNoon(t, "2027-01-04")
	env := newM2Env(t)
	for range 2 {
		if _, err := addSampleTasks(env.app, env.userA); err != nil {
			t.Fatal(err)
		}
	}
	workshop := sampleProjectID(env.userA.Id, "workshop")
	timeline := sampleID(env.userA.Id+":timeline", 0)
	planned := map[string]string{}
	for _, period := range env.toolContent(t, testTimelines, timeline) {
		task := env.get(t, str(period, "task"))
		planned[str(task, "title")] = str(period, "starts_on") + " " + str(period, "ends_on")
		if str(task, "title") == "Lampen anbringen" {
			assertPlace(t, "sample", task, "2027-01-14")
		} else {
			assertPlace(t, "sample", task, "")
		}
	}
	if want := map[string]string{
		"Grundriss ausmessen": "2026-12-30 2027-01-02",
		"Boden streichen":     "2027-01-03 2027-01-06",
		"Regale aussuchen":    "2027-01-07 2027-01-08",
		"Regale aufbauen":     "2027-01-11 2027-01-13",
		"Lampen anbringen":    "2027-01-14 2027-01-16",
	}; !maps.Equal(planned, want) {
		t.Fatalf("sample periods: %v", planned)
	}

	// Once deleted, the sample does not come back, and the user's own timeline stays.
	env.deleteTool(t, testTimelines, timeline)
	if _, err := addSampleTasks(env.app, env.userA); err != nil {
		t.Fatal(err)
	}
	if env.count(t, "timelines") != 0 {
		t.Fatal("the deleted sample timeline came back")
	}
	env.newTool(t, testTimelines, workshop, "Mein Plan")
	if _, err := removeSampleTasks(env.app, env.userA); err != nil {
		t.Fatal(err)
	}
	if env.count(t, "timelines") != 1 || env.count(t, "periods") != 0 || env.count(t, "projects") != 1 {
		t.Fatal("expected only the user's own timeline in its project")
	}
}

func TestSampleTimelineLeavesAnExistingOneAlone(t *testing.T) {
	env := newM2Env(t)
	if _, err := addSampleTasks(env.app, env.userA); err != nil {
		t.Fatal(err)
	}
	if _, err := removeSampleTasks(env.app, env.userA); err != nil {
		t.Fatal(err)
	}
	if env.count(t, "timelines") != 0 || env.count(t, "projects") != 0 {
		t.Fatal("the sample timeline was not removed")
	}
	if err := addSampleProjects(env.app, env.userA.Id); err != nil {
		t.Fatal(err)
	}
	own := env.newTool(t, testTimelines, sampleProjectID(env.userA.Id, "workshop"), "Mein Plan")
	if _, err := addSampleTasks(env.app, env.userA); err != nil {
		t.Fatal(err)
	}
	if env.count(t, "timelines") != 1 || len(env.toolContent(t, testTimelines, own)) != 0 {
		t.Fatal("the user's own timeline was changed")
	}
}

func TestSampleTimelineRespectsASnoozeOfTheUser(t *testing.T) {
	setBerlinNoon(t, "2027-01-04")
	env := newM2Env(t)
	if _, err := addSampleTasks(env.app, env.userA); err != nil {
		t.Fatal(err)
	}
	// As if the samples were older than the timeline.
	timeline, err := env.app.FindRecordById("timelines", sampleID(env.userA.Id+":timeline", 0))
	if err != nil {
		t.Fatal(err)
	}
	if err := env.app.Delete(timeline); err != nil {
		t.Fatal(err)
	}
	var floor string
	for n, sample := range sampleTasks {
		if sample.title == "Boden streichen" {
			floor = sampleID(env.userA.Id, n)
		}
	}
	env.patch(t, floor, map[string]any{"availability": "snoozed", "snooze_date": "2027-02-15"})
	if _, err := addSampleTasks(env.app, env.userA); err != nil {
		t.Fatal(err)
	}
	if env.count(t, "timelines") != 1 {
		t.Fatal("the sample timeline did not come back")
	}
	assertPlace(t, "snoozed by the user", env.get(t, floor), "2027-02-15")
}
