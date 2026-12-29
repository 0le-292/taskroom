package main

import (
	"net/http"
	"testing"

	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tools/hook"
)

func TestProjectRejectsInvalidDisplayTypes(t *testing.T) {
	env := newM2Env(t)
	id := env.newProjectID(t, "Umzug")
	env.patchProject(t, id, map[string]any{"symbol": "lucide:truck", "hide_progress": true})
	for _, fields := range []map[string]any{
		{"symbol": nil}, {"symbol": []string{"logo:github"}}, {"symbol": map[string]string{"name": "truck"}},
		{"hide_progress": nil}, {"hide_progress": "no"}, {"hide_progress": 2},
	} {
		if status, _ := env.call(t, http.MethodPost, projectsURL, env.tokenA, env.projectFields(fields)); status != http.StatusBadRequest {
			t.Errorf("POST %#v: got %d, want 400", fields, status)
		}
		if status, _ := env.call(t, http.MethodPatch, projectsURL+"/"+id, env.tokenA, fields); status != http.StatusBadRequest {
			t.Errorf("PATCH %#v: got %d, want 400", fields, status)
		}
	}
	got := env.getProject(t, id)
	if got["symbol"] != "lucide:truck" || got["hide_progress"] != true {
		t.Errorf("invalid updates changed the Project: %v", got)
	}
}

func TestProjectRenamePreservesConcurrentDisplayChanges(t *testing.T) {
	env := newM2Env(t)
	id := env.newProjectID(t, "Umzug")
	// Another device saves after PocketBase has already read the Project for the rename.
	env.app.OnRecordUpdateRequest("projects").Bind(&hook.Handler[*core.RecordRequestEvent]{
		Priority: -10,
		Func: func(e *core.RecordRequestEvent) error {
			current, err := e.App.FindRecordById(e.Collection, e.Record.Id)
			if err != nil {
				return err
			}
			current.Set("symbol", "lucide:truck")
			current.Set("hide_progress", true)
			current.Set("color", "lime")
			if err := e.App.Save(current); err != nil {
				return err
			}
			return e.Next()
		},
	})
	env.patchProject(t, id, map[string]any{"name": "Umzug 2027"})
	got := env.getProject(t, id)
	if got["name"] != "Umzug 2027" || got["symbol"] != "lucide:truck" || got["hide_progress"] != true || got["color"] != "lime" {
		t.Errorf("rename lost concurrent changes: %v", got)
	}
}
