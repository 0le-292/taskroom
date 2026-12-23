package main

import (
	"net/http"
	"testing"
)

// Eine Note, die inzwischen woanders geändert wurde, wird nie still überschrieben (Spec M3, User
// Story 3 mit Nachtrag vom 23.12.2026; Issue #44). Die App schickt mit note_base den gespeicherten Text, auf
// dem die neue Fassung aufbaut.
func TestNoteChangedElsewhereIsNotOverwritten(t *testing.T) {
	env := newM2Env(t)
	id := str(env.newTask(t, "Umzug planen"), "id")
	save := func(note, base string) (int, map[string]any) {
		return env.call(t, http.MethodPatch, tasksURL+"/"+id, env.tokenA, map[string]any{"note": note, "note_base": base})
	}
	saved := func() string {
		return str(env.mustCall(t, http.MethodGet, tasksURL+"/"+id, env.tokenA, nil), "note")
	}

	if status, body := save("Am PC", ""); status != http.StatusOK || str(body, "note") != "Am PC" {
		t.Fatalf("erste Fassung: %d %v", status, body)
	}
	if status, body := save("Am PC. Am iPhone ergänzt", "Am PC"); status != http.StatusOK {
		t.Fatalf("Fassung auf aktuellem Stand: %d %v", status, body)
	}

	// Der PC baut noch auf seiner alten Fassung auf.
	if status, body := save("Am PC. Weiter am PC", "Am PC"); status != http.StatusConflict {
		t.Fatalf("Fassung auf altem Stand: %d %v, erwartet 409", status, body)
	}
	if got := saved(); got != "Am PC. Am iPhone ergänzt" {
		t.Fatalf("nach der Abweisung gespeichert: %q", got)
	}

	// Wiederholen nach verlorener Antwort: Der Text steht schon da, das ist kein Konflikt.
	if status, body := save("Am PC. Am iPhone ergänzt", "Am PC"); status != http.StatusOK {
		t.Fatalf("wiederholter Versuch: %d %v, erwartet 200", status, body)
	}
}

func TestNoteBaseChecksOnlyTheNote(t *testing.T) {
	env := newM2Env(t)
	id := str(env.newTask(t, "Umzug planen"), "id")

	// Eine andere Änderung an der Task ist kein Konflikt für die Note.
	env.mustCall(t, http.MethodPatch, tasksURL+"/"+id, env.tokenA, map[string]any{"title": "Umzug nach Hamburg"})
	task := env.mustCall(t, http.MethodPatch, tasksURL+"/"+id, env.tokenA, map[string]any{"note": "Neu", "note_base": ""})
	if str(task, "title") != "Umzug nach Hamburg" || str(task, "note") != "Neu" {
		t.Fatalf("Task nach beiden Änderungen: %v", task)
	}
	if _, stored := task["note_base"]; stored {
		t.Fatalf("note_base steht in der Antwort: %v", task)
	}

	// Ohne note_base gilt weiter die zuletzt gespeicherte Fassung.
	task = env.mustCall(t, http.MethodPatch, tasksURL+"/"+id, env.tokenA, map[string]any{"note": "Ohne Angabe"})
	if str(task, "note") != "Ohne Angabe" {
		t.Fatalf("ohne note_base: %v", task)
	}
}
