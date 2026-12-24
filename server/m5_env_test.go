package main

import (
	"maps"
	"net/http"
	"reflect"
	"slices"
	"testing"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/core"
)

// Testhelfer für die Vorgabe M5 (Issue #52). Sie bauen auf newM2Env auf und sprechen die
// HTTP-Schnittstelle an wie die App.

const blockersURL = "/api/collections/blockers/records"

// longAgo ist ein fester alter Zeitpunkt für inbox_at. So fällt auf, wenn der Server ihn neu setzt.
const longAgo = "2026-12-01 08:00:00.000Z"

// newProjectID legt für Nutzer A ein Project an.
func (env m2Env) newProjectID(t *testing.T, name string) string {
	t.Helper()

	return str(env.newProject(t, env.tokenA, env.userA, name, "side_projects"), "id")
}

// newTaskIn erfasst für Nutzer A eine offene, verfügbare Task direkt in einem Project ("" = ohne) und
// setzt ihr inbox_at auf longAgo.
func (env m2Env) newTaskIn(t *testing.T, project, title string) string {
	t.Helper()

	id := str(env.mustCall(t, http.MethodPost, tasksURL, env.tokenA, map[string]any{
		"owner": env.userA.Id, "title": title, "status": "open", "availability": "available", "project": project,
	}), "id")
	env.resetInboxAt(t, id)
	return id
}

// force schreibt Felder einer Task an allen Regeln und Hooks vorbei in die Datenbank.
func (env m2Env) force(t *testing.T, task string, fields dbx.Params) {
	t.Helper()

	if _, err := env.app.DB().Update("tasks", fields, dbx.HashExp{"id": task}).Execute(); err != nil {
		t.Fatalf("Task %s auf %v setzen: %v", task, fields, err)
	}
}

// resetInboxAt setzt inbox_at der Tasks auf longAgo.
func (env m2Env) resetInboxAt(t *testing.T, tasks ...string) {
	t.Helper()

	for _, task := range tasks {
		env.force(t, task, dbx.Params{"inbox_at": longAgo})
	}
}

// blockedBy ist der Datensatz einer Verbindung, wie die App ihn anlegt: task wird von blocker aufgehalten.
func (env m2Env) blockedBy(task, blocker string) map[string]any {
	return map[string]any{
		"id": core.GenerateDefaultRandomId(), "owner": env.userA.Id, "task": task, "blocker": blocker,
	}
}

// block legt für Nutzer A eine Verbindung an und meldet ihre ID.
func (env m2Env) block(t *testing.T, task, blocker string) string {
	t.Helper()

	return str(env.mustCall(t, http.MethodPost, blockersURL, env.tokenA, env.blockedBy(task, blocker)), "id")
}

// unblock entfernt eine Verbindung von Nutzer A.
func (env m2Env) unblock(t *testing.T, id string) {
	t.Helper()

	if status, body := env.call(t, http.MethodDelete, blockersURL+"/"+id, env.tokenA, nil); !isSuccess(status) {
		t.Fatalf("Verbindung entfernen: %d %v", status, body)
	}
}

// assertRefused erwartet, dass der Server payload als Verbindung ablehnt: eine Absage an die App, kein
// Serverfehler, und an den Verbindungen ändert sich nichts.
func (env m2Env) assertRefused(t *testing.T, why, token string, payload map[string]any) {
	t.Helper()

	before := env.count(t, "blockers")
	status, body := env.call(t, http.MethodPost, blockersURL, token, payload)
	if status < 400 || status >= 500 {
		t.Fatalf("%s: %d %v, erwartet eine Ablehnung", why, status, body)
	}
	if after := env.count(t, "blockers"); after != before {
		t.Fatalf("%s: %d Verbindungen statt %d", why, after, before)
	}
}

// blockedByIDs liest die IDs aller Verbindungen von Nutzer A, sortiert.
func (env m2Env) blockedByIDs(t *testing.T) []string {
	t.Helper()

	return ids(env.mustCall(t, http.MethodGet, blockersURL+"?perPage=500&sort=id", env.tokenA, nil))
}

// assertBlockedBy erwartet genau diese Verbindungen von Nutzer A.
func (env m2Env) assertBlockedBy(t *testing.T, when string, want ...string) {
	t.Helper()

	want = slices.Sorted(slices.Values(want))
	if got := env.blockedByIDs(t); !slices.Equal(got, want) {
		t.Fatalf("Verbindungen %s: %v, erwartet %v", when, got, want)
	}
}

// snapshot liest Tasks von Nutzer A vollständig, um sie später zu vergleichen.
func (env m2Env) snapshot(t *testing.T, tasks ...string) map[string]map[string]any {
	t.Helper()

	out := map[string]map[string]any{}
	for _, task := range tasks {
		out[task] = env.get(t, task)
	}
	return out
}

// assertUntouched erwartet, dass die Tasks seit before in keinem Feld geändert wurden, auch nicht updated.
func (env m2Env) assertUntouched(t *testing.T, when string, before map[string]map[string]any, tasks ...string) {
	t.Helper()

	for _, task := range tasks {
		if got := env.get(t, task); !reflect.DeepEqual(got, before[task]) {
			t.Fatalf("%s: Task %q geändert:\n%v\nvorher\n%v", when, str(before[task], "title"), got, before[task])
		}
	}
}

// assertFreed erwartet, dass eine Task gerade frei geworden ist: inbox_at ist jetzt, alles andere steht
// noch da wie vorher.
func (env m2Env) assertFreed(t *testing.T, when string, before map[string]map[string]any, task string) {
	t.Helper()

	got := env.get(t, task)
	if str(got, "inbox_at") == str(before[task], "inbox_at") {
		t.Fatalf("%s: Task %q ist nicht frei geworden, inbox_at noch %s", when, str(got, "title"), str(got, "inbox_at"))
	}
	assertRecent(t, "inbox_at", got["inbox_at"])

	want := maps.Clone(before[task])
	for _, m := range []map[string]any{got, want} {
		delete(m, "inbox_at")
		delete(m, "updated")
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("%s: beim Freiwerden hat sich mehr geändert als inbox_at:\n%v\nvorher\n%v", when, got, want)
	}
}
