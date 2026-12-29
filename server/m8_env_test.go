package main

import (
	"net/http"
	"testing"

	"github.com/pocketbase/pocketbase/core"
)

// Testhelfer für die Vorgabe M8 (Issue #95). Sie bauen auf newM2Env auf und sprechen die HTTP-Schnittstelle an
// wie die App.

const projectProgressURL = "/api/taskroom/project-progress"

// projectFields sind die Pflichtangaben eines neuen Project von Nutzer A, ergänzt um fields.
func (env m2Env) projectFields(fields map[string]any) map[string]any {
	all := map[string]any{"owner": env.userA.Id, "name": "Werkstatt einrichten", "area": "side_projects"}
	for key, value := range fields {
		all[key] = value
	}
	return all
}

// getProject liest ein Project von Nutzer A.
func (env m2Env) getProject(t *testing.T, id string) map[string]any {
	t.Helper()

	return env.mustCall(t, http.MethodGet, projectsURL+"/"+id, env.tokenA, nil)
}

// patchProject ändert ein Project von Nutzer A und erwartet Erfolg.
func (env m2Env) patchProject(t *testing.T, id string, fields map[string]any) map[string]any {
	t.Helper()

	return env.mustCall(t, http.MethodPatch, projectsURL+"/"+id, env.tokenA, fields)
}

// doneOfTotal ist der Fortschritt eines Project: erledigte und alle Tasks.
type doneOfTotal struct{ done, total int }

// projectProgress liest den Fortschritt aller Projects eines Nutzers nach ID. Jedes darf nur einmal vorkommen, mit
// genau den Feldern id, done und total.
func (env m2Env) projectProgress(t *testing.T, token string) map[string]doneOfTotal {
	t.Helper()

	body := env.mustCall(t, http.MethodGet, projectProgressURL, token, nil)
	if _, ok := body["projects"].([]any); !ok {
		t.Fatalf("Antwort ohne Liste „projects“: %v", body)
	}
	out := map[string]doneOfTotal{}
	for _, entry := range entries(body, "projects") {
		_, hasDone := entry["done"].(float64)
		_, hasTotal := entry["total"].(float64)
		if len(entry) != 3 || str(entry, "id") == "" || !hasDone || !hasTotal {
			t.Fatalf("Eintrag %v, erwartet genau id, done und total", entry)
		}
		if _, twice := out[str(entry, "id")]; twice {
			t.Fatalf("Project doppelt: %v", body)
		}
		out[str(entry, "id")] = doneOfTotal{int(num(entry, "done")), int(num(entry, "total"))}
	}
	return out
}

// assertProgress erwartet für ein Project von Nutzer A genau diesen Fortschritt.
func (env m2Env) assertProgress(t *testing.T, when, project string, done, total int) {
	t.Helper()

	got, ok := env.projectProgress(t, env.tokenA)[project]
	if want := (doneOfTotal{done, total}); !ok || got != want {
		t.Fatalf("Fortschritt %s: %+v (vorhanden: %v), erwartet %+v", when, got, ok, want)
	}
}

// fieldsBeforeM8 sind alle gespeicherten Felder eines Datensatzes, ohne die zwei, die M8 an Projects ergänzt.
func fieldsBeforeM8(r *core.Record) map[string]any {
	fields := r.FieldsData()
	if r.Collection().Name == "projects" {
		delete(fields, "symbol")
		delete(fields, "hide_progress")
	}
	return fields
}
