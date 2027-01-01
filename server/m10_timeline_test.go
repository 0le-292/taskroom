package main

import (
	"maps"
	"net/http"
	"reflect"
	"strings"
	"testing"
	"time"
)

// Vorgabe M10 (Issue #141) für #143: Timeline und Period (Spec M10, Stories 2, 4, 6, 9 und 13 bis 15; ADR 0008). Zwei
// Collections, direkt über sie lässt sich nur lesen und der Name der Timeline ändern:
//
//   - timelines: owner, project, name, höchstens eine je Project
//   - periods:   owner, timeline, task, starts_on, ends_on ("2027-01-14"), höchstens eine je Task
//
// Anlegen, Umbenennen, Löschen und Undo sind dieselben wie bei der Matrix (m10_tools_env_test.go). Dazu kommen
//
//	POST /api/taskroom/timelines/{id}/tasks     {"id", "title", "starts_on", "ends_on"}     →   {"task", "period"}
//	POST /api/taskroom/tasks/{id}/period        {"timeline", "starts_on", "ends_on"}        →   {"task", "period", "undo"}
//	POST /api/taskroom/tasks/{id}/undo-period   {"undo": wie erhalten}                      →   {"task", "period", "applied"}
//
// Was das für Snoozed bedeutet, steht in m10_timeline_snooze_test.go.

func TestNewTimeline(t *testing.T)                { checkNewTool(t, testTimelines) }
func TestRenameTimeline(t *testing.T)             { checkRenameTool(t, testTimelines) }
func TestTimelineOnlyForOwner(t *testing.T)       { checkToolAccess(t, testTimelines, fillTimeline) }
func TestDeleteTimelineAndUndo(t *testing.T)      { checkDeleteTool(t, testTimelines, fillTimeline) }
func TestDeletedTimelineIsCleanedUp(t *testing.T) { checkDeletedToolsAreCleanedUp(t, testTimelines) }
func TestProjectWithTimeline(t *testing.T)        { checkProjectWithTool(t, testTimelines, fillTimeline) }
func TestPeriodsFollowTheTask(t *testing.T) {
	checkContentFollowsTheTask(t, testTimelines, fillTimeline)
}
func TestPeriodsAfterAMoveUnderM9(t *testing.T) {
	checkMoveWhileOnM9(t, testTimelines, fillTimeline)
}
func TestTimelineOnAnotherDevice(t *testing.T) { checkOtherDevice(t, testTimelines, fillTimeline) }
func TestPeriodProtectsTheNextTask(t *testing.T) {
	checkProtectsTheNextTask(t, testTimelines, fillTimeline)
}

// Der Wechsel auf die Timeline legt nur zwei leere Collections an, nach denen der Matrix.
func TestMigrationToTimelinePreservesM9Data(t *testing.T) {
	checkMigrationKeepsM9Data(t, 9, "timelines", "periods")
}

func TestOnlyOneTimelinePerProject(t *testing.T) {
	setBerlinNoon(t, "2027-01-04")
	env := newM2Env(t)
	project, timeline := env.newTimeline(t, "Werkstatt einrichten")
	task := env.newTaskIn(t, project, "Boden streichen")
	env.plan(t, timeline, task, "2027-01-06", "2027-01-08")
	conflict := func(why, url string, payload map[string]any) {
		t.Helper()
		env.assertToolRefuses(t, why, testTimelines, http.StatusConflict, http.MethodPost, url, env.tokenA, payload, task)
	}
	conflict("zweite Timeline", testTimelines.callURL, newToolCall(project, "Noch eine"))

	// Hat inzwischen jemand eine neue angelegt, lässt sich die gelöschte nicht zurückholen.
	deletedAt := env.deleteTool(t, testTimelines, timeline)
	second := env.newTool(t, testTimelines, project, "Neu")
	env.assertPeriod(t, "in der neuen Timeline", task, "", "")
	env.plan(t, second, task, "2027-02-01", "2027-02-02")
	undo := testTimelines.callURL + "/" + timeline + "/undo-delete"
	conflict("Undo neben einer neuen Timeline", undo, map[string]any{"deleted_at": deletedAt})
	conflict("Undo neben einer neuen Timeline, noch einmal", undo, map[string]any{"deleted_at": deletedAt})

	// Ist die neue auch wieder weg, geht es doch noch, mit den alten Periods. Für die neue ist es dann zu spät.
	secondDeletedAt := env.deleteTool(t, testTimelines, second)
	env.undoDelete(t, testTimelines, timeline, deletedAt)
	env.assertPeriod(t, "nach Undo", task, "2027-01-06", "2027-01-08")
	conflict("Undo der neuen", testTimelines.callURL+"/"+second+"/undo-delete", map[string]any{"deleted_at": secondDeletedAt})
}

// Snoozed Tasks behalten ihr Snooze date, auch ohne Timeline: Sonst kämen sie nie zurück.
func TestDeletingATimelineKeepsTasksSnoozed(t *testing.T) {
	setBerlinNoon(t, "2027-01-04")
	env := newM2Env(t)
	_, timeline := env.newTimeline(t, "Werkstatt einrichten")
	task := env.newPlannedTask(t, timeline, "Lampen anbringen", "2027-01-14", "2027-01-16")
	before := env.snapshot(t, task)

	deletedAt := env.deleteTool(t, testTimelines, timeline)
	env.assertUntouched(t, "nach dem Löschen", before, task)
	assertPlace(t, "nach dem Löschen", env.get(t, task), "2027-01-14")

	// Inzwischen von Hand anders zurückgestellt: Undo holt nur den Balken zurück.
	env.patch(t, task, map[string]any{"snooze_date": "2027-01-20"})
	before = env.snapshot(t, task)
	env.undoDelete(t, testTimelines, timeline, deletedAt)
	env.assertUntouched(t, "nach Undo", before, task)
	env.assertPeriod(t, "nach Undo", task, "2027-01-14", "2027-01-16")
}

func TestPlanningATask(t *testing.T) {
	setBerlinNoon(t, "2027-01-04")
	env := newM2Env(t)
	project, timeline := env.newTimeline(t, "Werkstatt einrichten")
	task := env.newTaskIn(t, project, "Boden streichen")

	// Ein Tag, mehrere Wochen, über den Jahreswechsel, in der Vergangenheit: alles erlaubt.
	for _, days := range [][2]string{
		{"2027-01-14", "2027-01-14"}, {"2027-01-14", "2027-03-31"}, {"2026-12-28", "2027-01-03"}, {"2024-02-29", "2024-02-29"},
	} {
		env.plan(t, timeline, task, days[0], days[1])
		period := env.period(t, task)
		for key, want := range map[string]any{"owner": env.userA.Id, "timeline": timeline, "task": task} {
			if period[key] != want {
				t.Fatalf("Period: %s = %v, erwartet %v", key, period[key], want)
			}
		}
	}

	// Zweimal senden ergibt dasselbe wie einmal, und es gibt nichts zurückzunehmen.
	state, before := env.toolState(t, testTimelines), env.snapshot(t, task)
	if undo := env.plan(t, timeline, task, "2024-02-29", "2024-02-29"); undo != nil {
		t.Fatalf("undo ohne Änderung: %v", undo)
	}
	env.assertToolsUnchanged(t, "nach zweimal Senden", testTimelines, state)
	env.assertUntouched(t, "nach zweimal Senden", before, task)

	// Entfernen, auch zweimal.
	if undo := env.plan(t, timeline, task, "", ""); undo == nil {
		t.Fatal("kein undo nach dem Entfernen")
	}
	if undo := env.plan(t, timeline, task, "", ""); undo != nil {
		t.Fatalf("undo ohne Änderung: %v", undo)
	}
	env.assertUntouched(t, "nach dem Entfernen", before, task)
}

// invalidPeriods sind Angaben, die der Server ablehnt. Nur echte Kalendertage, das Ende nie vor dem Beginn.
var invalidPeriods = map[string][2]string{
	"Ende vor Beginn":     {"2027-01-14", "2027-01-13"},
	"ohne Ende":           {"2027-01-14", ""},
	"ohne Beginn":         {"", "2027-01-14"},
	"30. Februar":         {"2027-02-30", "2027-03-02"},
	"Ende am 29.02.2027":  {"2027-02-01", "2027-02-29"},
	"deutsches Datum":     {"14.01.2027", "16.01.2027"},
	"ohne führende Null":  {"2027-1-14", "2027-1-16"},
	"mit Uhrzeit":         {"2027-01-14 10:00:00.000Z", "2027-01-16 10:00:00.000Z"},
	"Wort statt Datum":    {"today", "tomorrow"},
	"Leerzeichen am Rand": {" 2027-01-14", "2027-01-16"},
	"nur Leerzeichen":     {" ", " "},
}

func TestPlanningRefusesInvalidPeriods(t *testing.T) {
	setBerlinNoon(t, "2027-01-04")
	env := newM2Env(t)
	project, timeline := env.newTimeline(t, "Werkstatt einrichten")
	otherProject, otherTimeline := env.newTimeline(t, "Homelab")
	task, elsewhere := env.newTaskIn(t, project, "Boden streichen"), env.newTaskIn(t, otherProject, "Netzwerkplan zeichnen")
	loose, trashed := env.newTaskIn(t, "", "ohne Project"), env.newTaskIn(t, project, "im Trash")
	env.plan(t, timeline, task, "2027-01-06", "2027-01-08")
	env.patch(t, task, map[string]any{"availability": "snoozed", "snooze_date": "2027-01-10"})
	env.patch(t, trashed, map[string]any{"deleted_at": appSuppliedTime})
	gone := env.newTool(t, testTimelines, env.newProjectID(t, "Alt"), "Timeline")
	env.deleteTool(t, testTimelines, gone)
	tasks := []string{task, elsewhere, loose, trashed}

	refuse := func(why string, status int, task, token string, payload map[string]any) {
		t.Helper()
		env.assertToolRefuses(t, why, testTimelines, status, http.MethodPost, periodCallURL(task), token, payload, tasks...)
	}
	for why, days := range invalidPeriods {
		refuse(why, http.StatusBadRequest, task, env.tokenA, periodCall(timeline, days[0], days[1]))
	}
	good := periodCall(timeline, "2027-01-14", "2027-01-16")
	// Eine Task kommt nie durch Planen in ein Project. Auch nicht, wenn sie auf einem anderen Gerät gerade umgezogen ist.
	refuse("Task eines anderen Project", http.StatusBadRequest, elsewhere, env.tokenA, good)
	refuse("Task ohne Project", http.StatusBadRequest, loose, env.tokenA, good)
	refuse("Timeline eines anderen Project", http.StatusBadRequest, task, env.tokenA, periodCall(otherTimeline, "2027-01-14", "2027-01-16"))
	refuse("Entfernen in der falschen Timeline", http.StatusBadRequest, task, env.tokenA, periodCall(otherTimeline, "", ""))
	refuse("unbekannte Timeline", http.StatusNotFound, task, env.tokenA, periodCall("gibtesnicht0000", "2027-01-14", "2027-01-16"))
	refuse("gelöschte Timeline", http.StatusNotFound, task, env.tokenA, periodCall(gone, "2027-01-14", "2027-01-16"))
	refuse("ohne Timeline", http.StatusBadRequest, task, env.tokenA, periodCall("", "2027-01-14", "2027-01-16"))
	refuse("Task im Trash", http.StatusBadRequest, trashed, env.tokenA, good)
	refuse("unbekannte Task", http.StatusNotFound, "gibtesnicht0000", env.tokenA, good)
	refuse("anonym", http.StatusUnauthorized, task, "", good)
	refuse("fremd", http.StatusNotFound, task, env.tokenB, good)

	// Am Aufruf vorbei bliebe Snoozed ungeprüft.
	id := str(env.period(t, task), "id")
	for why, r := range map[string]request{
		"anlegen":  {http.MethodPost, periodsURL, map[string]any{"owner": env.userA.Id, "timeline": timeline, "task": task, "starts_on": "2027-01-14", "ends_on": "2027-01-16"}},
		"ändern":   {http.MethodPatch, periodsURL + "/" + id, map[string]any{"starts_on": "2027-01-07"}},
		"löschen":  {http.MethodDelete, periodsURL + "/" + id, nil},
		"umhängen": {http.MethodPatch, periodsURL + "/" + id, map[string]any{"task": elsewhere}},
	} {
		env.assertToolRefuses(t, "direkt "+why, testTimelines, 0, r.method, r.url, env.tokenA, r.payload, tasks...)
	}
}

// In der Timeline angelegt, entstehen Task, Period und Snoozed zusammen (Stories 9 und 15).
func TestNewTaskInTheTimeline(t *testing.T) {
	setBerlinNoon(t, "2027-01-04")
	env := newM2Env(t)
	project, timeline := env.newTimeline(t, "Werkstatt einrichten")
	env.newTaskIn(t, "", "schon da")
	titles := []string{"schon da"}
	for _, c := range []struct{ title, startsOn, endsOn, snoozedUntil string }{
		{"Lampen anbringen", "2027-01-14", "2027-01-16", "2027-01-14"},
		{"beginnt morgen", "2027-01-05", "2027-01-05", "2027-01-05"},
		{"beginnt heute", "2027-01-04", "2027-01-06", ""},
		{"läuft schon", "2027-01-01", "2027-01-06", ""},
		{"schon vorbei", "2026-12-28", "2026-12-30", ""},
	} {
		got := env.get(t, env.newPlannedTask(t, timeline, "  "+c.title+" ", c.startsOn, c.endsOn))
		assertPlace(t, c.title, got, c.snoozedUntil)
		for key, want := range map[string]any{
			"owner": env.userA.Id, "title": c.title, "project": project, "area": "side_projects", "status": "open", "inbox_at": clockText(),
			"due_date": "", "note": "", "today_mark": "", "deleted_at": "", "completed_at": "", "repeat": "", "next_task": "",
		} {
			if got[key] != want {
				t.Fatalf("%s: %s = %v, erwartet %v", c.title, key, got[key], want)
			}
		}
		// Gleich dran heißt: oben in der Inbox.
		if c.snoozedUntil == "" {
			titles = append([]string{c.title}, titles...)
		}
		env.assertWidgetTitles(t, "nach „"+c.title+"“", titles...)
		setClock(t, clock().Add(time.Second).UTC().Format(time.RFC3339))
	}
}

func TestNewTaskInTheTimelineRefusesInvalidInput(t *testing.T) {
	setBerlinNoon(t, "2027-01-04")
	env := newM2Env(t)
	_, timeline := env.newTimeline(t, "Werkstatt einrichten")
	gone := env.newTool(t, testTimelines, env.newProjectID(t, "Alt"), "Timeline")
	env.deleteTool(t, testTimelines, gone)
	tasks := env.count(t, "tasks")
	refuse := func(why string, status int, timeline, token string, change map[string]any) {
		t.Helper()
		call := plannedTaskCall("Lampen anbringen", "2027-01-14", "2027-01-16")
		maps.Copy(call, change)
		env.assertToolRefuses(t, why, testTimelines, status, http.MethodPost, plannedTaskURL(timeline), token, call)
		if n := env.count(t, "tasks"); n != tasks {
			t.Fatalf("%s: %d Tasks statt %d", why, n, tasks)
		}
	}
	for why, days := range invalidPeriods {
		refuse(why, http.StatusBadRequest, timeline, env.tokenA, map[string]any{"starts_on": days[0], "ends_on": days[1]})
	}
	refuse("ohne Tage", http.StatusBadRequest, timeline, env.tokenA, map[string]any{"starts_on": "", "ends_on": ""})
	refuse("ohne Titel", http.StatusBadRequest, timeline, env.tokenA, map[string]any{"title": "  "})
	refuse("Titel zu lang", http.StatusBadRequest, timeline, env.tokenA, map[string]any{"title": strings.Repeat("ü", 501)})
	refuse("ohne id", http.StatusBadRequest, timeline, env.tokenA, map[string]any{"id": ""})
	refuse("unbekannte Timeline", http.StatusNotFound, "gibtesnicht0000", env.tokenA, nil)
	refuse("gelöschte Timeline", http.StatusNotFound, gone, env.tokenA, nil)
	refuse("anonym", http.StatusUnauthorized, timeline, "", nil)
	refuse("fremd", http.StatusNotFound, timeline, env.tokenB, nil)

	// Scheitert ein Teil, entsteht nichts. Derselbe Aufruf gelingt danach.
	state := env.toolState(t, testTimelines)
	call := plannedTaskCall("Lampen anbringen", "2027-01-14", "2027-01-16")
	for _, table := range []string{"periods", "tasks"} {
		repair := env.breakWrites(t, "INSERT", table)
		status, _ := env.call(t, http.MethodPost, plannedTaskURL(timeline), env.tokenA, call)
		repair()
		if isSuccess(status) || env.count(t, "tasks") != tasks {
			t.Fatalf("Fehler an %s: Status %d, %d Tasks statt %d", table, status, env.count(t, "tasks"), tasks)
		}
		env.assertToolsUnchanged(t, "nach dem Fehler an "+table, testTimelines, state)
	}
	env.mustCall(t, http.MethodPost, plannedTaskURL(timeline), env.tokenA, call)
}

// Antwort verloren und wiederholt: genau eine Task. Auch eine späte Wiederholung setzt nichts zurück und antwortet mit dem,
// was jetzt gilt.
func TestSendingAPlannedTaskTwiceEqualsOnce(t *testing.T) {
	for name, later := range map[string]func(t *testing.T, env m2Env, timeline, task string){
		"sofort": func(*testing.T, m2Env, string, string) {},
		"umbenannt": func(t *testing.T, env m2Env, _, task string) {
			env.patch(t, task, map[string]any{"title": "Lampen"})
		},
		"verschoben": func(t *testing.T, env m2Env, timeline, task string) {
			env.plan(t, timeline, task, "2027-01-18", "2027-01-20")
		},
		"Period entfernt": func(t *testing.T, env m2Env, timeline, task string) { env.plan(t, timeline, task, "", "") },
		"in der Inbox": func(t *testing.T, env m2Env, _, task string) {
			env.patch(t, task, map[string]any{"availability": "available"})
		},
		"erledigt": func(t *testing.T, env m2Env, _, task string) { env.patch(t, task, map[string]any{"status": "done"}) },
		"im Trash": func(t *testing.T, env m2Env, _, task string) {
			env.patch(t, task, map[string]any{"deleted_at": appSuppliedTime})
		},
		"umgezogen": func(t *testing.T, env m2Env, _, task string) {
			env.patch(t, task, map[string]any{"project": env.newProjectID(t, "Homelab")})
		},
	} {
		t.Run(name, func(t *testing.T) {
			setBerlinNoon(t, "2027-01-04")
			env := newM2Env(t)
			_, timeline := env.newTimeline(t, "Werkstatt einrichten")
			call := plannedTaskCall("Lampen anbringen", "2027-01-14", "2027-01-16")
			env.mustCall(t, http.MethodPost, plannedTaskURL(timeline), env.tokenA, call)
			task := str(call, "id")
			later(t, env, timeline, task)
			state, before := env.toolState(t, testTimelines), env.snapshot(t, task)

			answer := env.mustCall(t, http.MethodPost, plannedTaskURL(timeline), env.tokenA, call)
			env.assertPeriodAnswer(t, "Wiederholung", task, answer)
			env.assertToolsUnchanged(t, "nach der Wiederholung", testTimelines, state)
			env.assertUntouched(t, "nach der Wiederholung", before, task)
			if n := env.count(t, "tasks"); n != 1 {
				t.Fatalf("%d Tasks statt einer", n)
			}
		})
	}

	// Die id einer fremden Task legt nichts an und verrät nichts.
	env := newM2Env(t)
	_, timeline := env.newTimeline(t, "Werkstatt einrichten")
	foreign := env.plant(t, env.userB, map[string]any{"inbox_at": longAgo})
	call := plannedTaskCall("Lampen anbringen", "2027-01-14", "2027-01-16")
	call["id"] = foreign.Id
	env.assertToolRefuses(t, "id einer fremden Task", testTimelines, anyRefusal, http.MethodPost, plannedTaskURL(timeline), env.tokenA, call)
	if after := env.reload(t, foreign.Id); after.GetString("title") != foreign.GetString("title") || after.GetString("project") != "" {
		t.Fatalf("fremde Task geändert: %v", after)
	}
}

// Boards, Columns und Cards merken von der Timeline nichts, und die Task bleibt auf ihrem Board, wo sie ist.
func TestPlanningLeavesBoardsAlone(t *testing.T) {
	setBerlinNoon(t, "2027-01-04")
	env := newM2Env(t)
	project, timeline := env.newTimeline(t, "Werkstatt einrichten")
	board := env.newWorkshopBoard(t, project)
	task, _ := env.newCard(t, board, "Review", "Regale aussuchen")
	env.patch(t, task, map[string]any{"availability": "snoozed", "snooze_date": "2027-02-01"})
	before := env.boardState(t)

	undo := env.plan(t, timeline, task, "2027-01-14", "2027-01-16")
	env.undoPeriod(t, task, undo)
	env.plan(t, timeline, task, "2027-01-04", "2027-01-16")
	env.newPlannedTask(t, timeline, "Lampen anbringen", "2027-01-14", "2027-01-16")
	env.undoDelete(t, testTimelines, timeline, env.deleteTool(t, testTimelines, timeline))
	if got := env.boardState(t); !reflect.DeepEqual(got, before) {
		t.Fatalf("Boards geändert:\n%v\nvorher\n%v", got, before)
	}
}

// Zwei Geräte gleichzeitig: nie zwei Timelines in einem Project, nie zwei Periods an einer Task, nie eine im falschen Project.
func TestSimultaneousChangesInATimeline(t *testing.T) {
	for range 5 {
		setBerlinNoon(t, "2027-01-04")
		env := newM2Env(t)
		run := func(why string, requests ...request) []int {
			t.Helper()
			statuses := env.simultaneously(t, requests...)
			for _, status := range statuses {
				if status >= 500 {
					t.Fatalf("%s: Serverfehler in %v", why, statuses)
				}
			}
			env.assertTimelinesSound(t, why)
			return statuses
		}
		successes := func(statuses []int) (n int) {
			for _, status := range statuses {
				if isSuccess(status) {
					n++
				}
			}
			return n
		}
		post := func(url string, payload map[string]any) request { return request{http.MethodPost, url, payload} }

		project := env.newProjectID(t, "Werkstatt einrichten")
		first, second := newToolCall(project, "von hier"), newToolCall(project, "von dort")
		statuses := run("zwei Timelines", post(testTimelines.callURL, first), post(testTimelines.callURL, second))
		if successes(statuses) != 1 {
			t.Fatalf("zwei Timelines: %v, erwartet genau einen Erfolg", statuses)
		}
		timeline := str(env.toolState(t, testTimelines)[testTimelines.recordsURL][0], "id")

		tasks := env.count(t, "tasks")
		call := plannedTaskCall("Lampen anbringen", "2027-01-14", "2027-01-16")
		statuses = run("dieselbe neue Task", post(plannedTaskURL(timeline), call), post(plannedTaskURL(timeline), call))
		if successes(statuses) != 2 || env.count(t, "tasks") != tasks+1 {
			t.Fatalf("dieselbe neue Task zweimal: %v, %d Tasks", statuses, env.count(t, "tasks")-tasks)
		}
		task := str(call, "id")

		statuses = run("zwei Periods", post(periodCallURL(task), periodCall(timeline, "2027-01-18", "2027-01-19")),
			post(periodCallURL(task), periodCall(timeline, "2027-01-25", "2027-01-26")))
		if successes(statuses) != 2 {
			t.Fatalf("zwei Periods: %v", statuses)
		}
		assertPlace(t, "zwei Periods", env.get(t, task), str(env.period(t, task), "starts_on"))

		loser := env.newTaskIn(t, project, "zieht dabei um")
		run("Umzug beim Planen", post(periodCallURL(loser), periodCall(timeline, "2027-01-18", "2027-01-19")),
			request{http.MethodPatch, tasksURL + "/" + loser, map[string]any{"project": env.newProjectID(t, "Homelab")}})
		env.assertPeriod(t, "nach dem Umzug", loser, "", "")

		run("Löschen beim Planen", post(testTimelines.callURL+"/"+timeline+"/delete", map[string]any{}),
			post(periodCallURL(task), periodCall(timeline, "2027-02-01", "2027-02-02")))
		env.assertPeriod(t, "nach dem Löschen", task, "", "")

		deletedAt := env.deleteTool(t, testTimelines, timeline)
		statuses = run("Undo neben einer neuen", post(testTimelines.callURL, newToolCall(project, "neu")),
			post(testTimelines.callURL+"/"+timeline+"/undo-delete", map[string]any{"deleted_at": deletedAt}))
		if successes(statuses) != 1 {
			t.Fatalf("Undo neben einer neuen Timeline: %v, erwartet genau einen Erfolg", statuses)
		}
	}
}
