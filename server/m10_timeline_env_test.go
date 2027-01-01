package main

import (
	"net/http"
	"net/url"
	"reflect"
	"testing"

	"github.com/pocketbase/pocketbase/core"
)

// Testhelfer für die Vorgabe M10 (Issue #141) für #143: die Timeline (Spec M10, Stories 6 bis 18 und Datenmodell).

const periodsURL = "/api/collections/periods/records"

func periodCallURL(task string) string { return "/api/taskroom/tasks/" + task + "/period" }
func undoPeriodURL(task string) string { return "/api/taskroom/tasks/" + task + "/undo-period" }
func plannedTaskURL(timeline string) string {
	return "/api/taskroom/timelines/" + timeline + "/tasks"
}

func periodCall(timeline, startsOn, endsOn string) map[string]any {
	return map[string]any{"timeline": timeline, "starts_on": startsOn, "ends_on": endsOn}
}

// period liest die Period einer Task von Nutzer A, nil = keine. Mehr als eine darf es nie geben.
func (env m2Env) period(t *testing.T, task string) map[string]any {
	t.Helper()

	list := items(env.mustCall(t, http.MethodGet, periodsURL+"?filter="+url.QueryEscape("task = '"+task+"'"), env.tokenA, nil))
	if len(list) > 1 {
		t.Fatalf("mehrere Periods an einer Task: %v", list)
	}
	if len(list) == 0 {
		return nil
	}
	return list[0]
}

// assertPeriodAnswer erwartet, dass eine Antwort Task und Period so nennt, wie sie gespeichert sind (ohne Period: null).
func (env m2Env) assertPeriodAnswer(t *testing.T, when, task string, answer map[string]any) {
	t.Helper()

	if stored := env.get(t, task); !reflect.DeepEqual(answer["task"], any(stored)) {
		t.Fatalf("%s: Antwort enthält als Task\n%v\ngespeichert ist\n%v", when, answer["task"], stored)
	}
	got, named := answer["period"]
	stored := env.period(t, task)
	if !named || (stored == nil && got != nil) || (stored != nil && !reflect.DeepEqual(got, any(stored))) {
		t.Fatalf("%s: Antwort enthält als Period\n%v\ngespeichert ist\n%v", when, answer, stored)
	}
}

// plan gibt einer Task eine Period oder ändert sie. Zweimal "" entfernt sie. Meldet, was die App für Undo zurückschickt.
func (env m2Env) plan(t *testing.T, timeline, task, startsOn, endsOn string) (undo any) {
	t.Helper()

	answer := env.mustCall(t, http.MethodPost, periodCallURL(task), env.tokenA, periodCall(timeline, startsOn, endsOn))
	env.assertPeriodAnswer(t, "Period setzen", task, answer)
	env.assertPeriod(t, "nach dem Setzen", task, startsOn, endsOn)
	undo, named := answer["undo"]
	if !named {
		t.Fatalf("Antwort ohne undo: %v", answer)
	}
	return undo
}

// undoPeriod nimmt eine Änderung an der Period zurück und meldet, ob es gegriffen hat.
func (env m2Env) undoPeriod(t *testing.T, task string, undo any) (applied bool) {
	t.Helper()

	answer := env.mustCall(t, http.MethodPost, undoPeriodURL(task), env.tokenA, map[string]any{"undo": undo})
	env.assertPeriodAnswer(t, "Undo", task, answer)
	applied, ok := answer["applied"].(bool)
	if !ok {
		t.Fatalf("Undo ohne applied: %v", answer)
	}
	return applied
}

// assertPeriod erwartet Beginn und Ende einer Task in der Timeline, zweimal "" = keine Period.
func (env m2Env) assertPeriod(t *testing.T, when, task, startsOn, endsOn string) {
	t.Helper()

	period := env.period(t, task)
	if (period == nil) != (startsOn == "") || str(period, "starts_on") != startsOn || str(period, "ends_on") != endsOn {
		t.Fatalf("Period %s: %v, erwartet %q bis %q", when, period, startsOn, endsOn)
	}
}

func plannedTaskCall(title, startsOn, endsOn string) map[string]any {
	return map[string]any{"id": core.GenerateDefaultRandomId(), "title": title, "starts_on": startsOn, "ends_on": endsOn}
}

// newPlannedTask legt in der Timeline eine neue Task an und meldet ihre ID.
func (env m2Env) newPlannedTask(t *testing.T, timeline, title, startsOn, endsOn string) string {
	t.Helper()

	call := plannedTaskCall(title, startsOn, endsOn)
	answer := env.mustCall(t, http.MethodPost, plannedTaskURL(timeline), env.tokenA, call)
	id := str(call, "id")
	env.assertPeriodAnswer(t, "in der Timeline angelegt", id, answer)
	env.assertPeriod(t, "nach dem Anlegen", id, startsOn, endsOn)
	return id
}

// newTimeline legt ein Project mit Timeline an.
func (env m2Env) newTimeline(t *testing.T, name string) (project, timeline string) {
	t.Helper()

	project = env.newProjectID(t, name)
	return project, env.newTool(t, testTimelines, project, "Timeline")
}

// assertTimelinesSound: je Project höchstens eine Timeline, je Task höchstens eine Period, nur für Tasks ihres Project.
func (env m2Env) assertTimelinesSound(t *testing.T, when string) {
	t.Helper()

	state := env.toolState(t, testTimelines)
	projects, tasks := map[string]string{}, map[string]bool{}
	for _, timeline := range state[testTimelines.records] {
		for _, project := range projects {
			if project == str(timeline, "project") {
				t.Fatalf("%s: zwei Timelines in einem Project: %v", when, state)
			}
		}
		projects[str(timeline, "id")] = str(timeline, "project")
	}
	for _, period := range state[testTimelines.content] {
		task := str(period, "task")
		if tasks[task] || env.reload(t, task).GetString("project") != projects[str(period, "timeline")] {
			t.Fatalf("%s: Task doppelt oder aus einem anderen Project: %v in %v", when, period, state)
		}
		tasks[task] = true
	}
}

// fillTimeline gibt Tasks eine Period ab dem 10.03.2027, für die gemeinsamen Prüfungen.
func fillTimeline(t *testing.T) func(env m2Env, tool, task string) {
	return func(env m2Env, tool, task string) {
		t.Helper()
		env.plan(t, tool, task, "2027-03-10", "2027-03-12")
	}
}
