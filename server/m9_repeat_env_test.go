package main

import (
	"maps"
	"net/http"
	"reflect"
	"slices"
	"testing"
)

// Testhelfer für die Vorgabe M9 (Issue #120), Repeat.

// repeatFields sind die Felder, die M9 an tasks ergänzt.
var repeatFields = []string{"repeat", "repeat_day", "show_in_inbox", "next_task"}

func undoCompleteURL(task string) string { return "/api/taskroom/tasks/" + task + "/undo-complete" }

// repeating erfasst für Nutzer A eine Task mit Due date und Repeat, wie die App: erst die Task, dann die Angaben. Die Uhr
// darf dafür höchstens am Due date stehen.
func (env m2Env) repeating(t *testing.T, title, due, repeat string, showInInbox int) string {
	t.Helper()

	id := str(env.newTask(t, title), "id")
	env.patch(t, id, map[string]any{"due_date": due, "repeat": repeat, "show_in_inbox": showInInbox})
	return id
}

// assertRepeat erwartet Due date, Repeat, den gemerkten Tag und Show in inbox einer Task.
func assertRepeat(t *testing.T, when string, task map[string]any, due, repeat string, day, showInInbox int) {
	t.Helper()

	for _, name := range repeatFields {
		if _, ok := task[name]; !ok {
			t.Fatalf("%s: Task ohne Feld %s: %v", when, name, task)
		}
	}
	if str(task, "due_date") != due || str(task, "repeat") != repeat ||
		num(task, "repeat_day") != float64(day) || num(task, "show_in_inbox") != float64(showInInbox) {
		t.Fatalf("%s: due %q, repeat %q, Tag %v, Vorlauf %v; erwartet due %q, repeat %q, Tag %d, Vorlauf %d", when,
			str(task, "due_date"), str(task, "repeat"), task["repeat_day"], task["show_in_inbox"], due, repeat, day, showInInbox)
	}
}

// complete erledigt eine Task wie Kästchen und Knopf und meldet sie und, falls entstanden, die nächste.
func (env m2Env) complete(t *testing.T, id string) (done, next map[string]any) {
	t.Helper()

	before := env.count(t, "tasks")
	done = env.patch(t, id, map[string]any{"status": "done"})
	return done, env.nextOf(t, done, before)
}

// nextOf prüft eine gerade erledigte Task und liest die nächste. before ist die Anzahl der Tasks davor.
func (env m2Env) nextOf(t *testing.T, done map[string]any, before int) map[string]any {
	t.Helper()

	if stored := env.get(t, str(done, "id")); !reflect.DeepEqual(done, stored) {
		t.Fatalf("Antwort nach Complete:\n%v\ngespeichert ist\n%v", done, stored)
	}
	if str(done, "status") != "done" || str(done, "completed_at") != clockText() {
		t.Fatalf("nicht erledigt: %v", done)
	}
	created := env.count(t, "tasks") - before
	if str(done, "next_task") == "" {
		if created != 0 {
			t.Fatalf("%d Tasks entstanden, next_task ist leer: %v", created, done)
		}
		return nil
	}
	if created != 1 {
		t.Fatalf("%d Tasks entstanden, erwartet genau eine", created)
	}
	// Repeat ist auf die neue übergegangen, die erledigte ist eine normale.
	assertRepeat(t, "erledigte Task", done, str(done, "due_date"), "", 0, 0)
	next := env.get(t, str(done, "next_task"))
	if str(next, "status") != "open" || str(next, "deleted_at") != "" || str(next, "completed_at") != "" || str(next, "next_task") != "" {
		t.Fatalf("die nächste Task ist keine frische offene: %v", next)
	}
	return next
}

// mustComplete erwartet, dass beim Erledigen eine nächste Task entsteht.
func (env m2Env) mustComplete(t *testing.T, id string) (done, next map[string]any) {
	t.Helper()

	done, next = env.complete(t, id)
	if next == nil {
		t.Fatalf("keine nächste Task: %v", done)
	}
	return done, next
}

// nextID ist die ID der Task, die beim Erledigen dieser Task entstanden ist. Gibt es keine, ist der Test gescheitert.
func (env m2Env) nextID(t *testing.T, task string) string {
	t.Helper()

	done := env.get(t, task)
	id := str(done, "next_task")
	if id == "" {
		t.Fatalf("keine nächste Task: %v", done)
	}
	return id
}

// assertPlace erwartet, wo eine offene Task steht: bis zu diesem Tag unter Snoozed, bei "" in der Inbox.
func assertPlace(t *testing.T, when string, task map[string]any, snoozedUntil string) {
	t.Helper()

	want := "available"
	if snoozedUntil != "" {
		want = "snoozed"
	}
	if str(task, "availability") != want || str(task, "snooze_date") != snoozedUntil {
		t.Fatalf("%s: %s bis %q, erwartet %s bis %q", when, str(task, "availability"), str(task, "snooze_date"), want, snoozedUntil)
	}
}

// undoComplete nimmt ein Complete zurück, so wie die App es gesehen hat (done ist die Antwort darauf), und meldet, ob
// es gegriffen hat. Die Antwort enthält die Task, so wie sie jetzt gespeichert ist.
func (env m2Env) undoComplete(t *testing.T, done map[string]any) (task map[string]any, applied bool) {
	t.Helper()

	answer := env.mustCall(t, http.MethodPost, undoCompleteURL(str(done, "id")), env.tokenA, map[string]any{"completed_at": done["completed_at"]})
	task = env.get(t, str(done, "id"))
	if !reflect.DeepEqual(answer["task"], any(task)) {
		t.Fatalf("Undo: Antwort\n%v\ngespeichert ist\n%v", answer["task"], task)
	}
	applied, ok := answer["applied"].(bool)
	if !ok {
		t.Fatalf("Undo ohne applied: %v", answer)
	}
	return task, applied
}

// world ist alles, was an Tasks samt Inhalt, Verbindungen und Boards von Nutzer A gespeichert ist, ohne updated.
func (env m2Env) world(t *testing.T) map[string][]map[string]any {
	t.Helper()

	state := map[string][]map[string]any{}
	for _, base := range []string{tasksURL, checklistURL, progressURL, blockersURL, boardsURL, columnsURL, cardsURL} {
		list := items(env.mustCall(t, http.MethodGet, base+"?perPage=500&sort=id", env.tokenA, nil))
		for _, record := range list {
			delete(record, "updated")
		}
		state[base] = list
	}
	return state
}

func (env m2Env) assertWorld(t *testing.T, when string, want map[string][]map[string]any) {
	t.Helper()

	got := env.world(t)
	for _, base := range slices.Sorted(maps.Keys(want)) {
		if !reflect.DeepEqual(got[base], want[base]) {
			t.Fatalf("%s, %s:\n%v\nerwartet\n%v", when, base, got[base], want[base])
		}
	}
}

// assertRepeatRefused erwartet genau diesen Statuscode und dass sich nichts ändert.
func (env m2Env) assertRepeatRefused(t *testing.T, why string, want int, method, url, token string, payload any) {
	t.Helper()

	before := env.world(t)
	if status, body := env.call(t, method, url, token, payload); status != want {
		t.Errorf("%s: %d %v, erwartet %d", why, status, body, want)
	}
	env.assertWorld(t, why, before)
}

// openTitles sind die Titel aller offenen Tasks von Nutzer A außerhalb des Trash, sortiert.
func (env m2Env) openTitles(t *testing.T) []string {
	t.Helper()

	out := []string{}
	for _, task := range env.world(t)[tasksURL] {
		if str(task, "status") == "open" && str(task, "deleted_at") == "" {
			out = append(out, str(task, "title"))
		}
	}
	slices.Sort(out)
	return out
}
