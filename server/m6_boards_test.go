package main

import (
	"maps"
	"net/http"
	"slices"
	"strings"
	"testing"
)

// Vorgabe M6 (Issue #75): Boards (Spec M6, Datenmodell; ADR 0002 und 0004). Drei Collections:
//
//   - boards:  owner, project, name
//   - columns: owner, board, name, sets ("", "in_progress", "waiting", "done"), position
//   - cards:   owner, board, task, column (die gemerkte Spalte, nie Waiting oder Done), position
//
// Status und Availability stehen nur an der Task. Tasks bekommen kein neues Feld.

func TestBoardsOnlyForOwner(t *testing.T) {
	env := newM2Env(t)
	project := env.newProjectID(t, "Werkstatt einrichten")
	board := env.newWorkshopBoard(t, project)
	task, card := env.newCard(t, board, "To do", "Boden streichen")
	other := env.newTaskIn(t, project, "Regale aussuchen")
	todo, review := board.columns["To do"], board.columns["Review"]

	for _, base := range []string{boardsURL, columnsURL, cardsURL} {
		for _, entry := range env.boardState(t)[base] {
			if str(entry, "owner") != env.userA.Id {
				t.Fatalf("owner in %s: %v", base, entry)
			}
		}
	}

	records := map[string]string{boardsURL: board.id, columnsURL: review, cardsURL: card}
	for _, stranger := range []struct{ name, token string }{{"anonym", ""}, {"Nutzer B", env.tokenB}} {
		for base, id := range records {
			if status, body := env.call(t, http.MethodGet, base, stranger.token, nil); status != http.StatusOK || len(ids(body)) != 0 {
				t.Fatalf("%s, Liste %s: %d %v, erwartet 200 ohne Einträge", stranger.name, base, status, body)
			}
			if status, _ := env.call(t, http.MethodGet, base+"/"+id, stranger.token, nil); status != http.StatusNotFound {
				t.Fatalf("%s, Lesen %s: %d, erwartet 404", stranger.name, base, status)
			}
			env.assertRejected(t, stranger.name+" löscht in "+base, http.MethodDelete, base+"/"+id, stranger.token, nil, task)
			env.assertRejected(t, stranger.name+" benennt um in "+base, http.MethodPatch, base+"/"+id, stranger.token, map[string]any{"name": "Übernommen"}, task)
		}
		foreignColumn := env.columnRecord(board.id, "Fremd", "")
		foreignColumn["owner"] = env.userB.Id
		for _, c := range []struct {
			why, url string
			payload  any
		}{
			{"legt ein Board an", newBoardURL, newBoardCall(project, "Fremd")},
			{"legt für A eine Spalte an", columnsURL, env.columnRecord(board.id, "Fremd", "")},
			{"legt an A's Board eine Spalte an", columnsURL, foreignColumn},
			{"verschiebt eine Spalte", columnCallURL + "/" + review + "/move", map[string]any{"before": todo}},
			{"legt eine Karte an", cardCallURL, newCardCall(other, todo, "")},
			{"verschiebt eine Karte", cardCallURL + "/" + card + "/move", map[string]any{"column": board.columns["Done"]}},
		} {
			env.assertRejected(t, stranger.name+" "+c.why, http.MethodPost, c.url, stranger.token, c.payload, task, other)
		}
	}
}

// Eine fremde Task oder ein fremdes Project ist auch dann nicht verwendbar, wenn sie (nur in diesem Test
// möglich) im selben Project liegt: Der Eigentümer wird für sich geprüft.
func TestBoardsNeverReachForeignTasksOrProjects(t *testing.T) {
	env := newM2Env(t)
	project := env.newProjectID(t, "Werkstatt einrichten")
	board := env.newWorkshopBoard(t, project)
	foreignProject := str(env.newProject(t, env.tokenB, env.userB, "Umzug von B", "personal"), "id")
	env.assertRejected(t, "Board an fremdem Project", http.MethodPost, newBoardURL, env.tokenA, newBoardCall(foreignProject, "Umbau"))

	todo := board.columns["To do"]
	for why, fields := range map[string]map[string]any{
		"fremde Task im eigenen Project": {"project": project, "inbox_at": longAgo},
		"fremde Task ohne Project":       {"inbox_at": longAgo},
	} {
		foreign := env.plant(t, env.userB, fields)
		env.assertRejected(t, why, http.MethodPost, cardCallURL, env.tokenA, newCardCall(foreign.Id, todo, ""))
		if after := env.reload(t, foreign.Id); after.GetString("project") != foreign.GetString("project") {
			t.Fatalf("%s: Project geändert: %v", why, after)
		}
	}

	// Spalten und Karten lassen sich nicht auf einen anderen Eigentümer schreiben.
	column := env.columnRecord(board.id, "Fremd", "")
	column["owner"] = env.userB.Id
	env.assertRejected(t, "Spalte für B", http.MethodPost, columnsURL, env.tokenA, column)
}

func TestNewBoardStartsWithToDoDoingAndDone(t *testing.T) {
	env := newM2Env(t)
	project := env.newProjectID(t, "Werkstatt einrichten")

	call := newBoardCall(project, "  Umbau ")
	answer := env.mustCall(t, http.MethodPost, newBoardURL, env.tokenA, call)
	created, _ := answer["board"].(map[string]any)
	for key, want := range map[string]any{"id": call["id"], "owner": env.userA.Id, "project": project, "name": "Umbau"} {
		if created[key] != want {
			t.Fatalf("Board: %s = %v, erwartet %v", key, created[key], want)
		}
	}
	assertRecent(t, "created", created["created"])

	board := testBoard{id: str(created, "id"), project: project}
	env.assertColumns(t, "nach dem Anlegen", board, "To do", "Doing", "Done")
	stored := env.columnsOf(t, board)
	if got := field(stored, "sets"); !slices.Equal(got, []string{"", "in_progress", "done"}) {
		t.Fatalf("Zustände der Spalten: %v", got)
	}
	if got := field(entries(answer, "columns"), "id"); !slices.Equal(got, field(stored, "id")) {
		t.Fatalf("Spalten in der Antwort: %v, gespeichert %v", got, field(stored, "id"))
	}

	// Ein zweites Board im selben Project hat eigene Spalten; das erste bleibt, wie es ist.
	second := env.newBoard(t, project, "Einkauf")
	env.assertColumns(t, "am zweiten Board", second, "To do", "Doing", "Done")
	env.assertColumns(t, "am ersten Board", board, "To do", "Doing", "Done")

	// Die Tasks des Project landen nicht von selbst auf einem Board, auch neue nicht (Story 5).
	env.newTaskIn(t, project, "Boden streichen")
	if n := env.count(t, "cards"); n != 0 {
		t.Fatalf("%d Karten, erwartet keine", n)
	}
}

func TestNewBoardRefusesInvalidInput(t *testing.T) {
	env := newM2Env(t)
	project := env.newProjectID(t, "Werkstatt einrichten")

	for why, change := range map[string]map[string]any{
		"ohne Namen":                   {"name": ""},
		"Name nur aus Leerzeichen":     {"name": "   "},
		"Name mit 61 Zeichen":          {"name": strings.Repeat("ü", 61)},
		"ohne Project":                 {"project": ""},
		"unbekanntes Project":          {"project": "gibtesnicht0000"},
		"ohne Spalten":                 {"columns": []string{}},
		"zwei Spalten":                 {"columns": []string{"To do", "Done"}},
		"vier Spalten":                 {"columns": []string{"To do", "Doing", "Review", "Done"}},
		"letzte Spalte ohne Namen":     {"columns": []string{"To do", "Doing", " "}},
		"letzte Spalte mit 61 Zeichen": {"columns": []string{"To do", "Doing", strings.Repeat("ü", 61)}},
	} {
		call := newBoardCall(project, "Umbau")
		maps.Copy(call, change)
		env.assertRejected(t, why, http.MethodPost, newBoardURL, env.tokenA, call)
	}
	longest := newBoardCall(project, strings.Repeat("ü", 60))
	env.mustCall(t, http.MethodPost, newBoardURL, env.tokenA, longest)

	// Am Aufruf vorbei gäbe es ein Board ohne Spalten und Karten ohne Prüfung.
	env.assertRejected(t, "Board direkt anlegen", http.MethodPost, boardsURL, env.tokenA, map[string]any{
		"owner": env.userA.Id, "project": project, "name": "Umbau",
	})

	// Scheitert eine Spalte, bleibt auch kein leeres Board zurück.
	before := env.boardState(t)
	repair := env.breakWrites(t, "INSERT", "columns")
	call := newBoardCall(project, "Umbau")
	if status, _ := env.call(t, http.MethodPost, newBoardURL, env.tokenA, call); isSuccess(status) {
		t.Fatal("Board trotz Fehler an den Spalten angelegt")
	}
	repair()
	env.assertBoardsUnchanged(t, "nach dem Fehler", before)
	env.mustCall(t, http.MethodPost, newBoardURL, env.tokenA, call)
}

// Kommt die erste Antwort nicht an, sendet die App dasselbe Board mit derselben id noch einmal (ADR 0002).
func TestSendingANewBoardTwiceEqualsOnce(t *testing.T) {
	env := newM2Env(t)
	project := env.newProjectID(t, "Werkstatt einrichten")
	call := newBoardCall(project, "Umbau")
	first := env.mustCall(t, http.MethodPost, newBoardURL, env.tokenA, call)
	saved := env.boardState(t)

	again := env.mustCall(t, http.MethodPost, newBoardURL, env.tokenA, call)
	env.assertBoardsUnchanged(t, "nach zweimal Senden", saved)
	if got, want := field(entries(again, "columns"), "id"), field(entries(first, "columns"), "id"); !slices.Equal(got, want) {
		t.Fatalf("zweite Antwort nennt die Spalten %v, erste %v", got, want)
	}

	// Auch eine späte Wiederholung setzt nichts zurück, was inzwischen geändert wurde.
	board := testBoard{id: str(call, "id"), project: project, columns: map[string]string{}}
	env.mustCall(t, http.MethodPatch, boardsURL+"/"+board.id, env.tokenA, map[string]any{"name": "Umbau Keller"})
	env.newColumn(t, board, "Review", "")
	saved = env.boardState(t)
	env.mustCall(t, http.MethodPost, newBoardURL, env.tokenA, call)
	env.assertBoardsUnchanged(t, "nach später Wiederholung", saved)

	// Dieselbe id für ein anderes Project schreibt das Board nicht um.
	other := newBoardCall(env.newProjectID(t, "Homelab"), "Umbau")
	other["id"] = board.id
	env.assertRejected(t, "vergebene id mit anderem Project", http.MethodPost, newBoardURL, env.tokenA, other)
	foreign := newBoardCall(str(env.newProject(t, env.tokenB, env.userB, "Umzug von B", "personal"), "id"), "Umbau")
	foreign["id"] = board.id
	env.assertRejected(t, "vergebene id von B", http.MethodPost, newBoardURL, env.tokenB, foreign)
}

func TestBoardCanOnlyBeRenamed(t *testing.T) {
	env := newM2Env(t)
	project := env.newProjectID(t, "Werkstatt einrichten")
	homelab := env.newProjectID(t, "Homelab")
	board := env.newWorkshopBoard(t, project)
	task, _ := env.newCard(t, board, "Review", "Boden streichen")
	before := env.snapshot(t, task)
	url := boardsURL + "/" + board.id

	renamed := env.mustCall(t, http.MethodPatch, url, env.tokenA, map[string]any{"name": " Umbau Keller "})
	if str(renamed, "name") != "Umbau Keller" {
		t.Fatalf("name = %q", str(renamed, "name"))
	}
	env.assertUntouched(t, "nach dem Umbenennen", before, task)
	env.assertPlaces(t, "nach dem Umbenennen", board, places{"Review": {"Boden streichen"}})

	for why, change := range map[string]map[string]any{
		"leerer Name":         {"name": "  "},
		"Name mit 61 Zeichen": {"name": strings.Repeat("ü", 61)},
		"anderes Project":     {"project": homelab},
		"anderer Eigentümer":  {"owner": env.userB.Id},
	} {
		env.assertRejected(t, why, http.MethodPatch, url, env.tokenA, change, task)
	}
}

// Löschen eines Board entfernt Spalten und Karten, aber ändert keine Task (Story 3).
func TestDeletingABoardKeepsItsTasks(t *testing.T) {
	env := newM2Env(t)
	project := env.newProjectID(t, "Werkstatt einrichten")
	board := env.newWorkshopBoard(t, project)
	other := env.newBoard(t, project, "Einkauf")
	var tasks []string
	for _, column := range []string{"To do", "Doing", "Review", "Waiting"} {
		task, _ := env.newCard(t, board, column, "in "+column)
		tasks = append(tasks, task)
	}
	done, _ := env.newCard(t, board, "Doing", "erledigt")
	trashed, _ := env.newCard(t, board, "Review", "im Trash")
	env.patch(t, done, map[string]any{"status": "done"})
	env.patch(t, trashed, map[string]any{"deleted_at": appSuppliedTime})
	tasks = append(tasks, done, trashed)
	env.addCard(t, other, tasks[0], "Doing")
	env.addCard(t, other, done, "To do")
	before := env.snapshot(t, tasks...)
	otherCards := env.cardsOf(t, other)

	env.mustCall(t, http.MethodDelete, boardsURL+"/"+board.id, env.tokenA, nil)

	env.assertUntouched(t, "nach dem Löschen des Board", before, tasks...)
	if columns, cards := env.columnsOf(t, board), env.cardsOf(t, board); len(columns)+len(cards) != 0 {
		t.Fatalf("Reste des Board: %v %v", columns, cards)
	}
	env.assertPlaces(t, "auf dem anderen Board", other, places{"To do": {"erledigt"}, "Doing": {"in To do"}})
	if got := env.cardsOf(t, other); !slices.Equal(field(got, "id"), field(otherCards, "id")) {
		t.Fatalf("Karten des anderen Board: %v, vorher %v", got, otherCards)
	}
	if status, _ := env.call(t, http.MethodDelete, boardsURL+"/"+board.id, env.tokenA, nil); status != http.StatusNotFound {
		t.Fatalf("zweites Löschen: %d, erwartet 404", status)
	}
}

func TestProjectWithBoardsIsDeletableOnceEmpty(t *testing.T) {
	env := newM2Env(t)
	project := env.newProjectID(t, "Werkstatt einrichten")
	board := env.newWorkshopBoard(t, project)
	homelab := env.newBoard(t, env.newProjectID(t, "Homelab"), "Netzplan")
	task, _ := env.newCard(t, board, "To do", "Boden streichen")

	env.assertRejected(t, "Project mit Task", http.MethodDelete, projectsURL+"/"+project, env.tokenA, nil, task)

	env.patch(t, task, map[string]any{"project": ""})
	env.mustCall(t, http.MethodDelete, projectsURL+"/"+project, env.tokenA, nil)
	if state := env.boardState(t); len(state[boardsURL]) != 1 || len(state[columnsURL]) != 3 || len(state[cardsURL]) != 0 {
		t.Fatalf("Boards nach dem Löschen des Project: %v", state)
	}
	env.assertColumns(t, "am Board des anderen Project", homelab, "To do", "Doing", "Done")
	if got := env.get(t, task); str(got, "title") != "Boden streichen" || str(got, "status") != "open" {
		t.Fatalf("Task nach dem Löschen des Project: %v", got)
	}
}

// Die Regeln eines Board halten auch, wenn zwei Geräte gleichzeitig ändern: Erst beide Änderungen
// zusammen würden sie verletzen.
func TestSimultaneousChangesKeepTheRulesOfABoard(t *testing.T) {
	for _, c := range []struct {
		name     string
		requests func(t *testing.T, env m2Env, board testBoard, task string) []request
	}{
		{"zwei Spalten setzen Waiting", func(t *testing.T, env m2Env, board testBoard, _ string) []request {
			a, b := env.newColumn(t, board, "Lieferung", ""), env.newColumn(t, board, "Rückruf", "")
			return []request{
				{http.MethodPatch, columnsURL + "/" + a, map[string]any{"sets": "waiting"}},
				{http.MethodPatch, columnsURL + "/" + b, map[string]any{"sets": "waiting"}},
			}
		}},
		{"die letzten beiden Spalten ohne Waiting und Done gelöscht", func(t *testing.T, env m2Env, board testBoard, _ string) []request {
			return []request{
				{http.MethodDelete, columnsURL + "/" + board.columns["To do"], nil},
				{http.MethodDelete, columnsURL + "/" + board.columns["Doing"], nil},
			}
		}},
		{"zwei neue Spalten", func(t *testing.T, env m2Env, board testBoard, _ string) []request {
			return []request{
				{http.MethodPost, columnsURL, env.columnRecord(board.id, "Review", "")},
				{http.MethodPost, columnsURL, env.columnRecord(board.id, "Test", "")},
			}
		}},
		{"zwei Spalten umsortiert", func(t *testing.T, env m2Env, board testBoard, _ string) []request {
			review := env.newColumn(t, board, "Review", "")
			return []request{
				{http.MethodPost, columnCallURL + "/" + board.columns["Doing"] + "/move", map[string]any{"before": ""}},
				{http.MethodPost, columnCallURL + "/" + review + "/move", map[string]any{"before": board.columns["To do"]}},
			}
		}},
		{"dieselbe Task zweimal hinzugefügt", func(t *testing.T, env m2Env, board testBoard, task string) []request {
			return []request{
				{http.MethodPost, cardCallURL, newCardCall(task, board.columns["To do"], "")},
				{http.MethodPost, cardCallURL, newCardCall(task, board.columns["Doing"], "")},
			}
		}},
		{"dasselbe Board zweimal angelegt", func(_ *testing.T, _ m2Env, board testBoard, _ string) []request {
			call := newBoardCall(board.project, "Doppelt")
			return []request{{http.MethodPost, newBoardURL, call}, {http.MethodPost, newBoardURL, call}}
		}},
		{"Task zieht um, während sie aufs Board kommt", func(t *testing.T, env m2Env, board testBoard, task string) []request {
			return []request{
				{http.MethodPost, cardCallURL, newCardCall(task, board.columns["To do"], "")},
				{http.MethodPatch, tasksURL + "/" + task, map[string]any{"project": env.newProjectID(t, "Homelab")}},
			}
		}},
	} {
		t.Run(c.name, func(t *testing.T) {
			for range 5 {
				env := newM2Env(t)
				project := env.newProjectID(t, "Werkstatt einrichten")
				board := env.newBoard(t, project, "Umbau")
				task := env.newTaskIn(t, project, "Boden streichen")
				statuses := env.simultaneously(t, c.requests(t, env, board, task)...)
				if !slices.ContainsFunc(statuses, isSuccess) || slices.Max(statuses) >= 500 {
					t.Fatalf("Antworten %v, erwartet mindestens ein Erfolg und kein Serverfehler", statuses)
				}
				for _, stored := range env.boardState(t)[boardsURL] {
					env.assertSound(t, c.name, testBoard{id: str(stored, "id"), project: str(stored, "project")})
				}
			}
		})
	}
}
