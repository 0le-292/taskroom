package main

import (
	"io"
	"net/http"
	"net/http/httptest"
	"slices"
	"testing"
	"testing/fstest"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/apis"
)

// Vorgabe M7.2: die Liste für das Widget (Spec M7, „Entscheidungen zur Umsetzung“).
//
// GET /api/taskroom/widget liefert {"inbox": [...]}: genau die Tasks der Inbox ohne Area filter, in
// derselben Reihenfolge wie in Taskroom (GLOSSARY.md, Inbox). Today und Area wählt das Widget selbst
// daraus aus. Je Task genau diese Felder:
//
//	id, title, area, due_date, today_mark    wie an der Task
//	checklist_done, checklist_total          Zähler der Checklist, 0 und 0 ohne Checklist
//
// Der Aufruf liest nur. Ohne gültige Anmeldung antwortet er mit 401, nie mit einer leeren Liste:
// Das Widget zeigte sonst fälschlich „Inbox zero“ (Befund aus #68).

const widgetURL = "/api/taskroom/widget"

// widgetInbox liest die Liste für das Widget. Sie muss auch leer eine Liste sein, nicht null.
func (env m2Env) widgetInbox(t *testing.T, token string) []map[string]any {
	t.Helper()

	body := env.mustCall(t, http.MethodGet, widgetURL, token, nil)
	raw, ok := body["inbox"].([]any)
	if !ok {
		t.Fatalf("Antwort ohne Liste „inbox“: %v", body)
	}
	out := make([]map[string]any, 0, len(raw))
	for _, item := range raw {
		task, ok := item.(map[string]any)
		if !ok {
			t.Fatalf("Eintrag ist kein Objekt: %v", item)
		}
		out = append(out, task)
	}
	return out
}

func (env m2Env) assertWidgetTitles(t *testing.T, when string, want ...string) {
	t.Helper()

	if got := field(env.widgetInbox(t, env.tokenA), "title"); !slices.Equal(got, want) {
		t.Fatalf("%s: %v, erwartet %v", when, got, want)
	}
}

func TestWidgetNeedsValidSession(t *testing.T) {
	env := newM2Env(t)
	env.newTask(t, "Angebot prüfen")

	for name, token := range map[string]string{"ohne Anmeldung": "", "ungültige Anmeldung": env.tokenA + "x"} {
		if status, body := env.call(t, http.MethodGet, widgetURL, token, nil); status != http.StatusUnauthorized {
			t.Errorf("%s: %d %v, erwartet 401", name, status, body)
		}
	}
}

func TestWidgetEmptyInboxIsAnEmptyList(t *testing.T) {
	env := newM2Env(t)
	env.assertWidgetTitles(t, "ohne Tasks")
}

// Nur was in der Inbox steht, nur vom angemeldeten Nutzer.
func TestWidgetShowsExactlyTheInbox(t *testing.T) {
	env := newM2Env(t)
	plant := func(title, inboxAt string, fields map[string]any) {
		t.Helper()
		all := map[string]any{"title": title, "inbox_at": inboxAt}
		for key, value := range fields {
			all[key] = value
		}
		env.plant(t, env.userA, all)
	}
	// Absichtlich nicht in der Reihenfolge der Inbox angelegt.
	plant("mitte", "2026-12-02 08:00:00.000Z", nil)
	plant("neu", "2026-12-03 08:00:00.000Z", map[string]any{"area": "work"})
	plant("alt", "2026-12-01 08:00:00.000Z", nil)
	plant("wartet", "2026-12-04 08:00:00.000Z", map[string]any{"availability": "waiting"})
	plant("zurückgestellt", "2026-12-04 08:00:00.000Z", map[string]any{"availability": "snoozed", "snooze_date": berlinDay(3)})
	plant("erledigt", "2026-12-04 08:00:00.000Z", map[string]any{"status": "done", "completed_at": longAgo})
	plant("gelöscht", "2026-12-04 08:00:00.000Z", map[string]any{"deleted_at": longAgo})
	env.plant(t, env.userB, map[string]any{"title": "fremd", "inbox_at": "2026-12-04 08:00:00.000Z"})

	env.assertWidgetTitles(t, "Inbox", "neu", "mitte", "alt")
	if got := field(env.widgetInbox(t, env.tokenB), "title"); !slices.Equal(got, []string{"fremd"}) {
		t.Fatalf("Nutzer B: %v", got)
	}
}

// Gleich alte Tasks stehen wie in der App nach ID, größte zuerst (web/src/lib/workset.ts).
func TestWidgetOrdersSameMomentLikeTheApp(t *testing.T) {
	env := newM2Env(t)
	want := []string{}
	for range 6 {
		want = append(want, env.newTaskIn(t, "", "gleich alt"))
	}
	slices.Sort(want)
	slices.Reverse(want)

	if got := field(env.widgetInbox(t, env.tokenA), "id"); !slices.Equal(got, want) {
		t.Fatalf("Reihenfolge %v, erwartet %v", got, want)
	}
}

// Blocked gilt nach derselben Regel wie in der App (Spec M5, Stories 5 und 6).
func TestWidgetLeavesOutBlockedTasks(t *testing.T) {
	env := newM2Env(t)
	project := env.newProjectID(t, "Werkstatt einrichten")
	measure := env.newTaskIn(t, project, "Grundriss ausmessen")
	promise := env.newTaskIn(t, project, "Zusage vom Elektriker")
	build := env.newTaskIn(t, project, "Regale aufbauen")
	env.block(t, build, measure)
	env.block(t, build, promise)
	env.force(t, measure, dbx.Params{"inbox_at": "2026-12-02 08:00:00.000Z"})
	env.assertWidgetTitles(t, "zwei offene Blocker", "Grundriss ausmessen", "Zusage vom Elektriker")

	// Auch ein wartender Blocker hält auf, steht aber selbst nicht in der Inbox.
	env.patch(t, promise, map[string]any{"availability": "waiting"})
	env.patch(t, measure, map[string]any{"status": "done"})
	env.assertWidgetTitles(t, "nur noch ein wartender Blocker")

	// Ein Blocker im Trash hält nicht mehr auf.
	env.patch(t, promise, map[string]any{"deleted_at": appSuppliedTime})
	env.assertWidgetTitles(t, "kein offener Blocker mehr", "Regale aufbauen")
}

func TestWidgetTaskHasExactlyTheseFields(t *testing.T) {
	avoidBerlinMidnight(t)
	env := newM2Env(t)
	plain := env.newTaskIn(t, "", "Wocheneinkauf erledigen")
	full := env.newTaskIn(t, "", "Umzug planen")
	env.patch(t, full, map[string]any{"area": "personal", "due_date": "today"})
	env.force(t, full, dbx.Params{"inbox_at": "2026-12-02 08:00:00.000Z", "today_mark": berlinDay(0)})
	for i, title := range []string{"Transporter reservieren", "Kartons packen", "Strom ummelden"} {
		item := env.newChecklistItem(t, full, title)
		if i == 0 {
			env.mustCall(t, http.MethodPatch, checklistURL+"/"+str(item, "id"), env.tokenA, map[string]any{"done": true})
		}
	}

	list := env.widgetInbox(t, env.tokenA)
	if len(list) != 2 {
		t.Fatalf("%d Tasks statt 2: %v", len(list), list)
	}
	want := []map[string]any{
		{
			"id": full, "title": "Umzug planen", "area": "personal", "due_date": berlinDay(0), "today_mark": berlinDay(0),
			"checklist_done": 1.0, "checklist_total": 3.0,
		},
		{
			"id": plain, "title": "Wocheneinkauf erledigen", "area": "", "due_date": "", "today_mark": "",
			"checklist_done": 0.0, "checklist_total": 0.0,
		},
	}
	for i := range want {
		if len(list[i]) != len(want[i]) {
			t.Errorf("Task %d hat andere Felder: %v, erwartet %v", i, list[i], want[i])
		}
		for key, value := range want[i] {
			if list[i][key] != value {
				t.Errorf("Task %d, %s = %v, erwartet %v", i, key, list[i][key], value)
			}
		}
	}
}

// Das Widget zeigt die Anzahl der Inbox. Eine stillschweigend gekürzte Liste wäre falsch.
func TestWidgetListIsNotCutOff(t *testing.T) {
	env := newM2Env(t)
	const total = 1005 // mehr als die größte Seite der gewöhnlichen Schnittstelle
	for range total {
		env.plant(t, env.userA, map[string]any{"inbox_at": longAgo})
	}
	if got := len(env.widgetInbox(t, env.tokenA)); got != total {
		t.Fatalf("%d Tasks statt %d", got, total)
	}
}

func TestWidgetOnlyReads(t *testing.T) {
	env := newM2Env(t)
	task := env.newTaskIn(t, "", "Angebot prüfen")
	before := env.snapshot(t, task)

	env.widgetInbox(t, env.tokenA)
	env.assertUntouched(t, "nach dem Lesen", before, task)
	for _, method := range []string{http.MethodPost, http.MethodPatch, http.MethodDelete} {
		if status, body := env.call(t, method, widgetURL, env.tokenA, map[string]any{"title": "neu"}); isSuccess(status) {
			t.Errorf("%s: %d %v, erwartet eine Ablehnung", method, status, body)
		}
	}
	env.assertUntouched(t, "nach Schreibversuchen", before, task)
	if n := env.count(t, "tasks"); n != 1 {
		t.Fatalf("%d Tasks statt 1", n)
	}
}

// Eine neue Fassung auf dem Server erscheint beim nächsten Öffnen (Spec M7, Story 1). Dafür darf kein
// Gerät die Startseite aufheben; sie nennt die Dateien der Fassung. Ein Vergleich nach Datum reicht
// nicht: Nach dem Zurückgehen auf ein älteres Image hielte ein Gerät seine neuere Seite für aktuell.
func TestStartPageIsNeverStored(t *testing.T) {
	fsys := fstest.MapFS{
		"index.html":           {Data: []byte(`<!doctype html><title>Taskroom</title>`)},
		"assets/index-abc1.js": {Data: []byte("export {}")},
	}
	router, err := apis.NewRouter(newMigratedApp(t))
	if err != nil {
		t.Fatalf("apis.NewRouter: %v", err)
	}
	router.GET("/{path...}", staticHandler(fsys))
	mux, err := router.BuildMux()
	if err != nil {
		t.Fatalf("BuildMux: %v", err)
	}
	get := func(path string) *http.Response {
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, path, nil))
		return rec.Result()
	}

	for _, path := range []string{"/", "/tasks/abc", "/login"} {
		res := get(path)
		body, _ := io.ReadAll(res.Body)
		if res.StatusCode != http.StatusOK || string(body) != string(fsys["index.html"].Data) {
			t.Fatalf("%s: %d %q", path, res.StatusCode, body)
		}
		if got := res.Header.Get("Cache-Control"); got != "no-store" {
			t.Errorf("%s: Cache-Control = %q, erwartet no-store", path, got)
		}
	}
	// Die Dateien einer Fassung heißen je Fassung anders und dürfen gespeichert bleiben.
	if got := get("/assets/index-abc1.js").Header.Get("Cache-Control"); got == "no-store" {
		t.Errorf("Dateien der Fassung: Cache-Control = %q", got)
	}
}
