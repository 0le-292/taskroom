package main

import (
	"net/http"
	"testing"

	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tools/hook"
)

// Simulate a second device saving after PocketBase loaded the PATCH target,
// but before Taskroom validates and writes it. No timing or goroutines needed.
func TestPatchPreservesConcurrentTaskContent(t *testing.T) {
	avoidBerlinMidnight(t)
	env := newM2Env(t)
	task := str(env.newTask(t, "Umzug planen"), "id")
	item := str(env.newChecklistItem(t, task, "Packen"), "id")
	env.app.OnRecordUpdateRequest("tasks", "checklist_items").Bind(&hook.Handler[*core.RecordRequestEvent]{
		Priority: -10,
		Func: func(e *core.RecordRequestEvent) error {
			current, err := e.App.FindRecordById(e.Collection, e.Record.Id)
			if err != nil {
				return err
			}
			if e.Collection.Name == "tasks" {
				current.Set("note", "Neue Adresse")
				current.Set("due_date", "tomorrow")
			} else {
				current.Set("done", true)
			}
			if err := e.App.Save(current); err != nil {
				return err
			}
			return e.Next()
		},
	})

	snoozed := env.patch(t, task, map[string]any{"availability": "snoozed", "snooze_date": berlinDay(5)})
	for _, got := range []map[string]any{snoozed, env.get(t, task)} {
		if str(got, "note") != "Neue Adresse" || str(got, "due_date") != berlinDay(1) ||
			str(got, "availability") != "snoozed" || str(got, "snooze_date") != berlinDay(1) {
			t.Errorf("snooze lost a concurrent edit or missed the new due date: %v", got)
		}
	}

	url := checklistURL + "/" + item
	renamed := env.mustCall(t, http.MethodPatch, url, env.tokenA, map[string]any{"title": "Kartons packen"})
	for _, got := range []map[string]any{renamed, env.mustCall(t, http.MethodGet, url, env.tokenA, nil)} {
		if !flag(got, "done") || str(got, "title") != "Kartons packen" {
			t.Errorf("rename lost a concurrent check: %v", got)
		}
	}
}

func TestProgressRejectsMalformedCreationDate(t *testing.T) {
	env := newM2Env(t)
	task := str(env.newTask(t, "Umzug planen"), "id")
	status, _ := env.call(t, http.MethodPost, progressURL, env.tokenA, map[string]any{
		"owner": env.userA.Id, "task": task, "text": "Kartons bestellt", "written_at": "not-a-date",
	})
	if status != http.StatusBadRequest || env.count(t, "progress_updates") != 0 {
		t.Fatalf("invalid written_at should not create a progress update: %d", status)
	}
}

func TestDeleteProgressUpdateOnlyForOwner(t *testing.T) {
	env := newM2Env(t)
	task := str(env.newTask(t, "Umzug planen"), "id")
	update := env.newProgress(t, task, "Kartons bestellt")
	url := "/api/taskroom/progress-updates/" + str(update, "id")

	if status, _ := env.call(t, http.MethodDelete, url, "", nil); status != http.StatusUnauthorized {
		t.Errorf("anonymous delete: %d, want 401", status)
	}
	if status, _ := env.call(t, http.MethodDelete, url, env.tokenB, nil); status != http.StatusNotFound {
		t.Errorf("foreign delete: %d, want 404", status)
	}
	if env.count(t, "progress_updates") != 1 {
		t.Fatal("a rejected delete removed the progress update")
	}

	// The response carries everything Undo needs to restore this exact entry.
	deleted := env.mustCall(t, http.MethodDelete, url, env.tokenA, nil)
	for _, key := range []string{"id", "task", "text", "written_at"} {
		if str(deleted, key) != str(update, key) {
			t.Errorf("deleted %s = %q, want %q", key, str(deleted, key), str(update, key))
		}
	}
	if env.count(t, "progress_updates") != 0 {
		t.Error("the owner's delete kept the progress update")
	}
	if status, _ := env.call(t, http.MethodDelete, url, env.tokenA, nil); status != http.StatusNotFound {
		t.Errorf("repeated delete: %d, want 404", status)
	}
}
