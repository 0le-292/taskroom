package main

import (
	"bytes"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/pocketbase/pocketbase/apis"
	"github.com/pocketbase/pocketbase/core"
)

// Testhelfer, uebernommen aus Life OS (b9da192, server/testapp_test.go) und gekuerzt.

const testPassword = "Passwort-1234-lang"

// newMigratedApp baut eine App mit frischer Datenbank in einem temporaeren Verzeichnis, den
// Migrationen und derselben Verdrahtung wie das ausgelieferte Binary.
func newMigratedApp(t *testing.T) core.App {
	t.Helper()

	app := core.NewBaseApp(core.BaseAppConfig{DataDir: t.TempDir()})
	if err := app.Bootstrap(); err != nil {
		t.Fatalf("Bootstrap: %v", err)
	}
	if err := app.RunAllMigrations(); err != nil {
		t.Fatalf("RunAllMigrations: %v", err)
	}
	// Kein Hintergrundschreiber fuer Anfrageprotokolle, der nach dem Test noch auf die Datenbank
	// zugreift (wie PocketBase in tests/app.go).
	app.Settings().Logs.MaxDays = 0

	registerHooks(app)

	t.Cleanup(func() {
		terminateEvent := new(core.TerminateEvent)
		terminateEvent.App = app
		_ = app.OnTerminate().Trigger(terminateEvent, func(e *core.TerminateEvent) error {
			return e.Next()
		})
		_ = app.ResetBootstrapState()
	})

	return app
}

// buildMux erzeugt den HTTP-Einstieg wie apis.Serve, ohne einen Port zu belegen.
func buildMux(t *testing.T, app core.App) http.Handler {
	t.Helper()

	baseRouter, err := apis.NewRouter(app)
	if err != nil {
		t.Fatalf("apis.NewRouter: %v", err)
	}

	serveEvent := new(core.ServeEvent)
	serveEvent.App = app
	serveEvent.Router = baseRouter

	var mux http.Handler
	err = app.OnServe().Trigger(serveEvent, func(e *core.ServeEvent) error {
		built, err := e.Router.BuildMux()
		if err != nil {
			return err
		}
		mux = built
		return nil
	})
	if err != nil {
		t.Fatalf("OnServe: %v", err)
	}

	return mux
}

func createUser(t *testing.T, app core.App, email string) *core.Record {
	t.Helper()

	collection, err := app.FindCollectionByNameOrId("users")
	if err != nil {
		t.Fatalf("users-Collection: %v", err)
	}

	r := core.NewRecord(collection)
	r.SetEmail(email)
	r.SetPassword(testPassword)
	r.SetVerified(true)
	if err := app.Save(r); err != nil {
		t.Fatalf("Nutzeranlage %s: %v", email, err)
	}

	return r
}

func createTask(t *testing.T, app core.App, owner *core.Record, title string) *core.Record {
	t.Helper()

	collection, err := app.FindCollectionByNameOrId("tasks")
	if err != nil {
		t.Fatalf("tasks-Collection: %v", err)
	}

	r := core.NewRecord(collection)
	r.Set("owner", owner.Id)
	r.Set("title", title)
	r.Set("status", "open")
	r.Set("availability", "available")
	if err := app.Save(r); err != nil {
		t.Fatalf("Task anlegen: %v", err)
	}

	return r
}

func mintToken(t *testing.T, record *core.Record) string {
	t.Helper()

	token, err := record.NewAuthToken()
	if err != nil || token == "" {
		t.Fatalf("Token fuer %s: %v", record.Email(), err)
	}

	return token
}

type apiResult struct {
	status int
	body   string
	header http.Header
}

func do(t *testing.T, mux http.Handler, method, url, token string, payload any) apiResult {
	t.Helper()

	var body io.Reader
	if payload != nil {
		raw, err := json.Marshal(payload)
		if err != nil {
			t.Fatalf("Payload: %v", err)
		}
		body = bytes.NewReader(raw)
	}

	req := httptest.NewRequest(method, url, body)
	req.Header.Set("content-type", "application/json")
	if token != "" {
		req.Header.Set("Authorization", token)
	}

	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)

	res := rec.Result()
	defer res.Body.Close()
	out, _ := io.ReadAll(res.Body)

	return apiResult{status: res.StatusCode, body: string(out), header: res.Header}
}

// listItems liest die Eintraege einer Listenantwort.
func listItems(t *testing.T, res apiResult) []map[string]any {
	t.Helper()

	var parsed struct {
		Items []map[string]any `json:"items"`
	}
	if err := json.Unmarshal([]byte(res.body), &parsed); err != nil {
		t.Fatalf("Listenantwort nicht lesbar: %v (%s)", err, res.body)
	}

	return parsed.Items
}
