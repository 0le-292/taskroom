package main

import (
	"encoding/json"
	"net/http"
	"testing"
	"time"

	"github.com/pocketbase/pocketbase/tools/types"
)

// Fachliche Regeln der Collection tasks gegen eine echte, frisch migrierte Testdatenbank
// (Spec M1, Prüfungen; Issue M1.2). Die Tests sprechen die HTTP-Schnittstelle so an wie die App.

// readTask liest eine Task über die Schnittstelle.
func readTask(t *testing.T, env accessEnv, id string) map[string]any {
	t.Helper()

	res := do(t, env.mux, http.MethodGet, tasksURL+"/"+id, env.tokenA, nil)
	if res.status != http.StatusOK {
		t.Fatalf("Task lesen: %d %s", res.status, res.body)
	}
	var task map[string]any
	if err := json.Unmarshal([]byte(res.body), &task); err != nil {
		t.Fatalf("Task unlesbar: %v (%s)", err, res.body)
	}
	return task
}

// patchTask ändert eine Task über die Schnittstelle und erwartet Erfolg.
func patchTask(t *testing.T, env accessEnv, id string, payload map[string]any) map[string]any {
	t.Helper()

	res := do(t, env.mux, http.MethodPatch, tasksURL+"/"+id, env.tokenA, payload)
	if res.status != http.StatusOK {
		t.Fatalf("Ändern %v: %d %s", payload, res.status, res.body)
	}
	var task map[string]any
	if err := json.Unmarshal([]byte(res.body), &task); err != nil {
		t.Fatalf("Antwort unlesbar: %v (%s)", err, res.body)
	}
	return task
}

// assertRecent prüft, dass ein Zeitstempel gesetzt ist und von "jetzt" stammt (eine Minute Spiel).
func assertRecent(t *testing.T, field string, value any) {
	t.Helper()

	text, _ := value.(string)
	if text == "" {
		t.Fatalf("%s ist leer, erwartet ein Zeitstempel des Servers", field)
	}
	parsed, err := types.ParseDateTime(text)
	if err != nil {
		t.Fatalf("%s unlesbar: %q", field, text)
	}
	if age := time.Since(parsed.Time()); age < -time.Minute || age > time.Minute {
		t.Fatalf("%s = %q, erwartet etwa jetzt", field, text)
	}
}

// Ein Zeitpunkt, den die App nie ernsthaft senden würde: weit in der Vergangenheit.
const appSuppliedTime = "2001-02-03 04:05:06.000Z"

func TestServerSetsCompletedAt(t *testing.T) {
	env := newAccessEnv(t)

	// Beim Anlegen einer offenen Task ignoriert der Server einen mitgeschickten Zeitstempel.
	created := do(t, env.mux, http.MethodPost, tasksURL, env.tokenA, map[string]any{
		"owner": env.userA, "title": "Offen", "status": "open", "availability": "available",
		"completed_at": appSuppliedTime,
	})
	if created.status != http.StatusOK {
		t.Fatalf("Anlegen: %d %s", created.status, created.body)
	}
	var fresh map[string]any
	_ = json.Unmarshal([]byte(created.body), &fresh)
	if fresh["completed_at"] != "" {
		t.Fatalf("completed_at beim Anlegen = %v, erwartet leer", fresh["completed_at"])
	}

	// Complete: der Server setzt die Zeit, der Wert der App zählt nicht.
	done := patchTask(t, env, env.taskA, map[string]any{"status": "done", "completed_at": appSuppliedTime})
	assertRecent(t, "completed_at", done["completed_at"])
	first := done["completed_at"]

	// Weitere Änderungen an einer erledigten Task lassen den Zeitstempel stehen.
	renamed := patchTask(t, env, env.taskA, map[string]any{"title": "Wocheneinkauf Rewe", "completed_at": appSuppliedTime})
	if renamed["completed_at"] != first {
		t.Fatalf("completed_at nach Umbenennen = %v, erwartet %v", renamed["completed_at"], first)
	}
	// Zweimal Complete hat dasselbe Ergebnis wie einmal (ADR 0002).
	again := patchTask(t, env, env.taskA, map[string]any{"status": "done"})
	if again["completed_at"] != first {
		t.Fatalf("completed_at nach erneutem Complete = %v, erwartet %v", again["completed_at"], first)
	}

	// Reopen leert den Zeitstempel, auch wenn die App einen mitschickt.
	reopened := patchTask(t, env, env.taskA, map[string]any{"status": "open", "completed_at": appSuppliedTime})
	if reopened["completed_at"] != "" {
		t.Fatalf("completed_at nach Reopen = %v, erwartet leer", reopened["completed_at"])
	}
}

func TestServerSetsDeletedAt(t *testing.T) {
	env := newAccessEnv(t)

	// Delete: die App zeigt nur an, dass die Task in den Trash soll; die Zeit setzt der Server.
	deleted := patchTask(t, env, env.taskA, map[string]any{"deleted_at": appSuppliedTime})
	assertRecent(t, "deleted_at", deleted["deleted_at"])
	first := deleted["deleted_at"]

	// Ein zweites Delete verschiebt die Frist bis zum Purge nicht.
	again := patchTask(t, env, env.taskA, map[string]any{"deleted_at": appSuppliedTime})
	if again["deleted_at"] != first {
		t.Fatalf("deleted_at nach erneutem Delete = %v, erwartet %v", again["deleted_at"], first)
	}

	restored := patchTask(t, env, env.taskA, map[string]any{"deleted_at": ""})
	if restored["deleted_at"] != "" {
		t.Fatalf("deleted_at nach Restore = %v, erwartet leer", restored["deleted_at"])
	}

	// Beim Anlegen landet eine Task nie direkt im Trash.
	created := do(t, env.mux, http.MethodPost, tasksURL, env.tokenA, map[string]any{
		"owner": env.userA, "title": "Neu", "status": "open", "availability": "available",
		"deleted_at": appSuppliedTime,
	})
	var fresh map[string]any
	_ = json.Unmarshal([]byte(created.body), &fresh)
	if created.status != http.StatusOK || fresh["deleted_at"] != "" {
		t.Fatalf("Anlegen mit deleted_at: %d %s, erwartet leer", created.status, created.body)
	}
}

func TestRestoreReturnsToPreviousPlace(t *testing.T) {
	env := newAccessEnv(t)

	// Offen → Trash → Restore: wieder offen und verfügbar, also in der Inbox.
	patchTask(t, env, env.taskA, map[string]any{"deleted_at": appSuppliedTime})
	open := patchTask(t, env, env.taskA, map[string]any{"deleted_at": ""})
	if open["status"] != "open" || open["availability"] != "available" || open["deleted_at"] != "" {
		t.Fatalf("Restore einer offenen Task: %v", open)
	}

	// Erledigt → Trash → Restore: wieder erledigt, mit dem ursprünglichen Erledigt-Zeitpunkt.
	done := patchTask(t, env, env.taskA, map[string]any{"status": "done"})
	patchTask(t, env, env.taskA, map[string]any{"deleted_at": appSuppliedTime})
	back := patchTask(t, env, env.taskA, map[string]any{"deleted_at": ""})
	if back["status"] != "done" || back["completed_at"] != done["completed_at"] || back["deleted_at"] != "" {
		t.Fatalf("Restore einer erledigten Task: %v, erwartet done mit %v", back, done["completed_at"])
	}
}

// Undo-Testfall der Spec: A erledigen, Titel von B ändern, Undo an A → A offen, B behält den
// neuen Titel. Undo ist eine gezielte Gegenaktion an genau einer Task.
func TestUndoCompleteKeepsOtherChanges(t *testing.T) {
	env := newAccessEnv(t)
	b := do(t, env.mux, http.MethodPost, tasksURL, env.tokenA, map[string]any{
		"owner": env.userA, "title": "Angebot prüfen", "status": "open", "availability": "available",
	})
	var taskB map[string]any
	_ = json.Unmarshal([]byte(b.body), &taskB)
	idB, _ := taskB["id"].(string)

	patchTask(t, env, env.taskA, map[string]any{"status": "done"})
	patchTask(t, env, idB, map[string]any{"title": "Angebot Müller prüfen"})
	patchTask(t, env, env.taskA, map[string]any{"status": "open"})

	if a := readTask(t, env, env.taskA); a["status"] != "open" || a["completed_at"] != "" {
		t.Fatalf("A nach Undo: %v", a)
	}
	if got := readTask(t, env, idB); got["title"] != "Angebot Müller prüfen" || got["status"] != "open" {
		t.Fatalf("B nach Undo an A: %v", got)
	}
}

func TestPurgeRemovesOnlyTasksLongerThan30DaysInTrash(t *testing.T) {
	app := newMigratedApp(t)
	owner := createUser(t, app, "a@example.test")
	kept := createTask(t, app, owner, "Nicht gelöscht")
	trashed := createTask(t, app, owner, "Im Trash")
	restored := createTask(t, app, owner, "Wiederhergestellt")

	for _, r := range []string{trashed.Id, restored.Id} {
		record, err := app.FindRecordById("tasks", r)
		if err != nil {
			t.Fatalf("Task lesen: %v", err)
		}
		record.Set("deleted_at", types.NowDateTime())
		if err := app.Save(record); err != nil {
			t.Fatalf("Delete: %v", err)
		}
	}
	back, _ := app.FindRecordById("tasks", restored.Id)
	back.Set("deleted_at", "")
	if err := app.Save(back); err != nil {
		t.Fatalf("Restore: %v", err)
	}

	exists := func(id string) bool {
		_, err := app.FindRecordById("tasks", id)
		return err == nil
	}

	// 29 Tage nach dem Delete: noch nichts entfernt.
	if n, err := purgeTrash(app, time.Now().Add(29*24*time.Hour)); err != nil || n != 0 {
		t.Fatalf("Purge nach 29 Tagen: %d entfernt, Fehler %v; erwartet 0", n, err)
	}
	if !exists(trashed.Id) {
		t.Fatalf("Task nach 29 Tagen im Trash entfernt")
	}

	// 31 Tage danach: nur die Task im Trash ist weg.
	if n, err := purgeTrash(app, time.Now().Add(31*24*time.Hour)); err != nil || n != 1 {
		t.Fatalf("Purge nach 31 Tagen: %d entfernt, Fehler %v; erwartet 1", n, err)
	}
	if exists(trashed.Id) {
		t.Fatalf("Task im Trash nach 31 Tagen noch vorhanden")
	}
	if !exists(kept.Id) || !exists(restored.Id) {
		t.Fatalf("Purge hat eine Task außerhalb des Trash entfernt")
	}
}

func TestPurgeRunsDaily(t *testing.T) {
	app := newMigratedApp(t)

	for _, job := range app.Cron().Jobs() {
		if job.Id() == purgeJobID {
			if job.Expression() != purgeSchedule {
				t.Fatalf("Zeitplan = %q, erwartet %q", job.Expression(), purgeSchedule)
			}
			return
		}
	}
	t.Fatalf("Aufräumjob %q ist nicht eingeplant", purgeJobID)
}
