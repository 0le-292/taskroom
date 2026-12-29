package main

import (
	"encoding/json"
	"net/http"
	"testing"
	"time"

	"github.com/pocketbase/pocketbase/core"
)

// Testhelfer für die Vorgabe M2 (Issue #7). Sie sprechen die HTTP-Schnittstelle an wie die App;
// plant legt Ausgangslagen direkt in der Datenbank an, ohne Prüfungen und ohne Hooks.

const (
	projectsURL = "/api/collections/projects/records"
	searchURL   = "/api/taskroom/search"
)

// Feste Farbpalette der Projects in dieser Reihenfolge (Spec M2, User Story 6; orange und lime ab M8). Die Werte sind
// Namen; die Farbe selbst liefert ein Design-Wert (--project-<name> in tokens.css).
var projectPalette = []string{"blue", "green", "violet", "amber", "rose", "teal", "orange", "lime"}

type m2Env struct {
	app    core.App
	mux    http.Handler
	userA  *core.Record
	userB  *core.Record
	tokenA string
	tokenB string
}

func newM2Env(t *testing.T) m2Env {
	t.Helper()

	app := newMigratedApp(t)
	a := createUser(t, app, "a@example.test")
	b := createUser(t, app, "b@example.test")

	return m2Env{
		app:    app,
		mux:    buildMux(t, app),
		userA:  a,
		userB:  b,
		tokenA: mintToken(t, a),
		tokenB: mintToken(t, b),
	}
}

// call sendet eine Anfrage und liest die Antwort als Objekt (leer, wenn keins kommt).
func (env m2Env) call(t *testing.T, method, url, token string, payload any) (int, map[string]any) {
	t.Helper()

	res := do(t, env.mux, method, url, token, payload)
	body := map[string]any{}
	_ = json.Unmarshal([]byte(res.body), &body)
	return res.status, body
}

// mustCall erwartet Erfolg.
func (env m2Env) mustCall(t *testing.T, method, url, token string, payload any) map[string]any {
	t.Helper()

	status, body := env.call(t, method, url, token, payload)
	if !isSuccess(status) {
		t.Fatalf("%s %s %v: %d %v", method, url, payload, status, body)
	}
	return body
}

// newProject legt über die Schnittstelle ein Project an und erwartet Erfolg.
func (env m2Env) newProject(t *testing.T, token string, owner *core.Record, name, area string) map[string]any {
	t.Helper()

	return env.mustCall(t, http.MethodPost, projectsURL, token, map[string]any{
		"owner": owner.Id, "name": name, "area": area,
	})
}

// newTask erfasst für Nutzer A eine Task wie die App: nur Titel, offen, verfügbar.
func (env m2Env) newTask(t *testing.T, title string) map[string]any {
	t.Helper()

	return env.mustCall(t, http.MethodPost, tasksURL, env.tokenA, map[string]any{
		"owner": env.userA.Id, "title": title, "status": "open", "availability": "available",
	})
}

// patch ändert eine Task von Nutzer A und erwartet Erfolg.
func (env m2Env) patch(t *testing.T, id string, payload map[string]any) map[string]any {
	t.Helper()

	return env.mustCall(t, http.MethodPatch, tasksURL+"/"+id, env.tokenA, payload)
}

// get liest eine Task von Nutzer A.
func (env m2Env) get(t *testing.T, id string) map[string]any {
	t.Helper()

	return env.mustCall(t, http.MethodGet, tasksURL+"/"+id, env.tokenA, nil)
}

// plant legt eine Task von owner direkt an, ohne Hooks: für Ausgangslagen mit festen Zeiten.
func (env m2Env) plant(t *testing.T, owner *core.Record, fields map[string]any) *core.Record {
	t.Helper()

	collection, err := env.app.FindCollectionByNameOrId("tasks")
	if err != nil {
		t.Fatalf("tasks-Collection: %v", err)
	}
	r := core.NewRecord(collection)
	r.Set("owner", owner.Id)
	r.Set("title", "Gepflanzt")
	r.Set("status", "open")
	r.Set("availability", "available")
	for key, value := range fields {
		r.Set(key, value)
	}
	if err := env.app.SaveNoValidate(r); err != nil {
		t.Fatalf("Task pflanzen %v: %v", fields, err)
	}
	return r
}

// reload liest eine Task direkt aus der Datenbank.
func (env m2Env) reload(t *testing.T, id string) *core.Record {
	t.Helper()

	r, err := env.app.FindRecordById("tasks", id)
	if err != nil {
		t.Fatalf("Task %s lesen: %v", id, err)
	}
	return r
}

// str liest ein Textfeld aus einer Antwort; fehlt es, ist es leer.
func str(m map[string]any, key string) string {
	s, _ := m[key].(string)
	return s
}

// ids liest die IDs aus einer Listenantwort in ihrer Reihenfolge.
func ids(body map[string]any) []string {
	raw, _ := body["items"].([]any)
	out := make([]string, 0, len(raw))
	for _, item := range raw {
		if m, ok := item.(map[string]any); ok {
			out = append(out, str(m, "id"))
		}
	}
	return out
}

// berlinTZ ist die Zeitzone aller Tagesgrenzen (CLAUDE.md).
var berlinTZ = func() *time.Location {
	loc, err := time.LoadLocation("Europe/Berlin")
	if err != nil {
		panic(err)
	}
	return loc
}()

// berlinDay ist der Kalendertag in Berlin, n Tage nach dem heutigen (nach Serverzeit).
func berlinDay(n int) string {
	y, m, d := time.Now().In(berlinTZ).Date()
	return time.Date(y, m, d+n, 12, 0, 0, 0, berlinTZ).Format(time.DateOnly)
}

// berlinNextMonday ist der erste Montag nach heute in Berlin.
func berlinNextMonday() string {
	y, m, d := time.Now().In(berlinTZ).Date()
	for n := 1; ; n++ {
		day := time.Date(y, m, d+n, 12, 0, 0, 0, berlinTZ)
		if day.Weekday() == time.Monday {
			return day.Format(time.DateOnly)
		}
	}
}

// utc liest einen festen Zeitpunkt für Tests mit vorgegebener Uhr.
func utc(t *testing.T, value string) time.Time {
	t.Helper()

	parsed, err := time.Parse(time.RFC3339, value)
	if err != nil {
		t.Fatalf("Zeitpunkt %q: %v", value, err)
	}
	return parsed
}
