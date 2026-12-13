package main

import (
	"encoding/base64"
	"encoding/json"
	"net/http"
	"strings"
	"testing"
	"time"
)

// Zugriffsregeln gegen eine echte, frisch migrierte Testdatenbank (Spec M1, Abschnitt
// "Zugriff"; Issue M1.1, Nachweis). Jeder Test spricht die HTTP-Schnittstelle so an, wie es die
// App oder ein Fremder tun wuerde.

type accessEnv struct {
	mux    http.Handler
	taskA  string
	userA  string
	userB  string
	tokenA string
	tokenB string
	count  func() int
}

func newAccessEnv(t *testing.T) accessEnv {
	t.Helper()

	app := newMigratedApp(t)
	a := createUser(t, app, "a@example.test")
	b := createUser(t, app, "b@example.test")
	task := createTask(t, app, a, "Wocheneinkauf erledigen")

	return accessEnv{
		mux:    buildMux(t, app),
		taskA:  task.Id,
		userA:  a.Id,
		userB:  b.Id,
		tokenA: mintToken(t, a),
		tokenB: mintToken(t, b),
		count: func() int {
			n, err := app.CountRecords("tasks")
			if err != nil {
				t.Fatalf("CountRecords: %v", err)
			}
			return int(n)
		},
	}
}

const tasksURL = "/api/collections/tasks/records"

func isSuccess(status int) bool { return status >= 200 && status < 300 }

func TestAnonymousSeesAndChangesNothing(t *testing.T) {
	env := newAccessEnv(t)

	list := do(t, env.mux, http.MethodGet, tasksURL, "", nil)
	if list.status != http.StatusOK || len(listItems(t, list)) != 0 {
		t.Fatalf("anonyme Liste: %d %s, erwartet 200 ohne Eintraege", list.status, list.body)
	}

	if res := do(t, env.mux, http.MethodGet, tasksURL+"/"+env.taskA, "", nil); res.status != http.StatusNotFound {
		t.Fatalf("anonymes Lesen: %d, erwartet 404", res.status)
	}

	create := do(t, env.mux, http.MethodPost, tasksURL, "", map[string]any{
		"owner": env.userA, "title": "Fremd", "status": "open", "availability": "available",
	})
	if isSuccess(create.status) {
		t.Fatalf("anonymes Anlegen gelang: %d %s", create.status, create.body)
	}

	update := do(t, env.mux, http.MethodPatch, tasksURL+"/"+env.taskA, "", map[string]any{"title": "Geaendert"})
	if isSuccess(update.status) {
		t.Fatalf("anonymes Aendern gelang: %d %s", update.status, update.body)
	}

	if env.count() != 1 {
		t.Fatalf("Anzahl Tasks = %d, erwartet 1", env.count())
	}
}

func TestOwnerReadsOwnTasks(t *testing.T) {
	env := newAccessEnv(t)

	list := do(t, env.mux, http.MethodGet, tasksURL, env.tokenA, nil)
	items := listItems(t, list)
	if list.status != http.StatusOK || len(items) != 1 || items[0]["id"] != env.taskA {
		t.Fatalf("eigene Liste: %d %s", list.status, list.body)
	}
}

func TestNoForeignTasks(t *testing.T) {
	env := newAccessEnv(t)

	list := do(t, env.mux, http.MethodGet, tasksURL, env.tokenB, nil)
	if list.status != http.StatusOK || len(listItems(t, list)) != 0 {
		t.Fatalf("fremde Liste: %d %s, erwartet 200 ohne Eintraege", list.status, list.body)
	}

	if res := do(t, env.mux, http.MethodGet, tasksURL+"/"+env.taskA, env.tokenB, nil); res.status != http.StatusNotFound {
		t.Fatalf("fremdes Lesen: %d, erwartet 404", res.status)
	}

	update := do(t, env.mux, http.MethodPatch, tasksURL+"/"+env.taskA, env.tokenB, map[string]any{"title": "Uebernommen"})
	if isSuccess(update.status) {
		t.Fatalf("fremdes Aendern gelang: %d %s", update.status, update.body)
	}

	// Eine Task fuer jemand anderen anlegen geht ebenfalls nicht.
	create := do(t, env.mux, http.MethodPost, tasksURL, env.tokenB, map[string]any{
		"owner": env.userA, "title": "Untergeschoben", "status": "open", "availability": "available",
	})
	if isSuccess(create.status) {
		t.Fatalf("Anlegen fuer Fremde gelang: %d %s", create.status, create.body)
	}

	view := do(t, env.mux, http.MethodGet, tasksURL+"/"+env.taskA, env.tokenA, nil)
	if !strings.Contains(view.body, "Wocheneinkauf erledigen") {
		t.Fatalf("Titel wurde veraendert: %s", view.body)
	}
	if env.count() != 1 {
		t.Fatalf("Anzahl Tasks = %d, erwartet 1", env.count())
	}
}

func TestNoDirectDelete(t *testing.T) {
	env := newAccessEnv(t)

	for name, token := range map[string]string{"Eigentuemer": env.tokenA, "anonym": ""} {
		res := do(t, env.mux, http.MethodDelete, tasksURL+"/"+env.taskA, token, nil)
		if res.status != http.StatusForbidden {
			t.Fatalf("Loeschen (%s): %d %s, erwartet 403", name, res.status, res.body)
		}
	}

	if env.count() != 1 {
		t.Fatalf("Task wurde geloescht")
	}
}

func TestOwnerIsImmutable(t *testing.T) {
	env := newAccessEnv(t)

	res := do(t, env.mux, http.MethodPatch, tasksURL+"/"+env.taskA, env.tokenA, map[string]any{"owner": env.userB})
	if isSuccess(res.status) {
		t.Fatalf("owner liess sich aendern: %d %s", res.status, res.body)
	}

	view := do(t, env.mux, http.MethodGet, tasksURL+"/"+env.taskA, env.tokenA, nil)
	if view.status != http.StatusOK || !strings.Contains(view.body, `"owner":"`+env.userA+`"`) {
		t.Fatalf("owner nach Versuch: %d %s", view.status, view.body)
	}

	// Ein normales Umbenennen bleibt erlaubt.
	rename := do(t, env.mux, http.MethodPatch, tasksURL+"/"+env.taskA, env.tokenA, map[string]any{"title": "Wocheneinkauf Rewe"})
	if rename.status != http.StatusOK {
		t.Fatalf("Umbenennen: %d %s", rename.status, rename.body)
	}
}

func TestOwnerCreatesWithAppAssignedID(t *testing.T) {
	env := newAccessEnv(t)

	const id = "k3x9p2m7q4w8z1a"
	payload := map[string]any{
		"id": id, "owner": env.userA, "title": "  Wocheneinkauf erledigen  ",
		"status": "open", "availability": "available",
	}
	res := do(t, env.mux, http.MethodPost, tasksURL, env.tokenA, payload)
	if res.status != http.StatusOK {
		t.Fatalf("Anlegen: %d %s", res.status, res.body)
	}
	if !strings.Contains(res.body, `"id":"`+id+`"`) {
		t.Fatalf("ID der App nicht uebernommen: %s", res.body)
	}
	// Der Titel wird ohne fuehrende und folgende Leerzeichen gespeichert (GLOSSARY.md, Title).
	if !strings.Contains(res.body, `"title":"Wocheneinkauf erledigen"`) {
		t.Fatalf("Titel nicht getrimmt: %s", res.body)
	}

	// Ein zweites Senden derselben ID legt keine zweite Task an.
	again := do(t, env.mux, http.MethodPost, tasksURL, env.tokenA, payload)
	if isSuccess(again.status) {
		t.Fatalf("zweites Anlegen gelang: %d %s", again.status, again.body)
	}
	if env.count() != 2 {
		t.Fatalf("Anzahl Tasks = %d, erwartet 2", env.count())
	}
}

func TestTaskFieldsAreValidated(t *testing.T) {
	env := newAccessEnv(t)

	cases := map[string]map[string]any{
		"leerer Titel":            {"title": "   ", "status": "open", "availability": "available"},
		"Titel ueber 500 Zeichen": {"title": strings.Repeat("x", 501), "status": "open", "availability": "available"},
		"unbekannter Status":      {"title": "A", "status": "started", "availability": "available"},
		"unbekannte Availability": {"title": "A", "status": "open", "availability": "someday"},
	}
	for name, payload := range cases {
		payload["owner"] = env.userA
		res := do(t, env.mux, http.MethodPost, tasksURL, env.tokenA, payload)
		if res.status != http.StatusBadRequest {
			t.Errorf("%s: %d %s, erwartet 400", name, res.status, res.body)
		}
	}

	// Availability: available, waiting, snoozed (mit Rückkehrtag); planned entfällt seit M2
	// (ADR 0003, Nachtrag). Einzelheiten in m2_availability_test.go.
	for _, payload := range []map[string]any{
		{"availability": "available"},
		{"availability": "waiting"},
		{"availability": "snoozed", "snooze_date": "tomorrow"},
	} {
		payload["owner"], payload["title"], payload["status"] = env.userA, "A", "open"
		res := do(t, env.mux, http.MethodPost, tasksURL, env.tokenA, payload)
		if res.status != http.StatusOK {
			t.Errorf("Availability %v: %d %s", payload["availability"], res.status, res.body)
		}
	}
	res := do(t, env.mux, http.MethodPost, tasksURL, env.tokenA, map[string]any{
		"owner": env.userA, "title": "A", "status": "open", "availability": "planned",
	})
	if res.status != http.StatusBadRequest {
		t.Errorf("Availability planned: %d %s, erwartet 400", res.status, res.body)
	}
}

func TestNoRegistration(t *testing.T) {
	app := newMigratedApp(t)
	mux := buildMux(t, app)

	res := do(t, mux, http.MethodPost, "/api/collections/users/records", "", map[string]any{
		"email": "neu@example.test", "password": testPassword, "passwordConfirm": testPassword,
	})
	if isSuccess(res.status) {
		t.Fatalf("Registrierung gelang: %d %s", res.status, res.body)
	}
	if n, _ := app.CountRecords("users"); n != 0 {
		t.Fatalf("Anzahl Nutzer = %d, erwartet 0", n)
	}
}

func TestUsersSeeOnlyThemselvesAndCannotChangeAccounts(t *testing.T) {
	env := newAccessEnv(t)

	list := do(t, env.mux, http.MethodGet, "/api/collections/users/records", env.tokenA, nil)
	items := listItems(t, list)
	if len(items) != 1 || items[0]["id"] != env.userA {
		t.Fatalf("Nutzerliste: %d %s", list.status, list.body)
	}

	update := do(t, env.mux, http.MethodPatch, "/api/collections/users/records/"+env.userA, env.tokenA, map[string]any{"email": "x@example.test"})
	if isSuccess(update.status) {
		t.Fatalf("Konto liess sich aendern: %d %s", update.status, update.body)
	}
	del := do(t, env.mux, http.MethodDelete, "/api/collections/users/records/"+env.userA, env.tokenA, nil)
	if isSuccess(del.status) {
		t.Fatalf("Konto liess sich loeschen: %d %s", del.status, del.body)
	}
}

func TestSignInWithPasswordLasts14Days(t *testing.T) {
	app := newMigratedApp(t)
	createUser(t, app, "a@example.test")
	mux := buildMux(t, app)

	res := do(t, mux, http.MethodPost, "/api/collections/users/auth-with-password", "", map[string]any{
		"identity": "a@example.test", "password": testPassword,
	})
	if res.status != http.StatusOK {
		t.Fatalf("Anmeldung: %d %s", res.status, res.body)
	}

	var parsed struct {
		Token string `json:"token"`
	}
	if err := json.Unmarshal([]byte(res.body), &parsed); err != nil || parsed.Token == "" {
		t.Fatalf("kein Token: %s", res.body)
	}
	parts := strings.Split(parsed.Token, ".")
	if len(parts) != 3 {
		t.Fatalf("Token unlesbar")
	}
	raw, err := base64.RawURLEncoding.DecodeString(parts[1])
	if err != nil {
		t.Fatalf("Nutzlast: %v", err)
	}
	var claims struct {
		Exp int64 `json:"exp"`
	}
	if err := json.Unmarshal(raw, &claims); err != nil {
		t.Fatalf("Nutzlast: %v", err)
	}

	// Das Token traegt nur den Ablauf; gemessen wird gegen die Uhr, mit einer Minute Spiel.
	const fourteenDays = 14 * 24 * 3600
	lifetime := claims.Exp - time.Now().Unix()
	if lifetime < fourteenDays-60 || lifetime > fourteenDays {
		t.Fatalf("Gueltigkeit = %d s, erwartet etwa %d s", lifetime, fourteenDays)
	}

	// Kein Anmelden per E-Mail-Code (Spec M1, User Story 1).
	otp := do(t, mux, http.MethodPost, "/api/collections/users/request-otp", "", map[string]any{"email": "a@example.test"})
	if isSuccess(otp.status) {
		t.Fatalf("E-Mail-Code angeboten: %d %s", otp.status, otp.body)
	}
}
